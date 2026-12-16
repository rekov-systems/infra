<?php

/*
 * ITFlow - GET/POST request handler for quotes
 */

defined('FROM_POST_HANDLER') || die("Direct file access is not allowed");

if (isset($_POST['add_quote'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 2);

    require_once 'quote_model.php';

    $client_id = intval($_POST['client_id']);

    enforceClientAccess();

    $quote_currency_code = strtoupper(trim((string) ($_POST['quote_currency_code'] ?? $session_company_currency)));
    if (!isset($currencies_array[$quote_currency_code])) {
        flashAlert('Selecciona una moneda válida para la cotización.', 'error');
        redirect();
    }
    $quote_currency_code = escapeSql($quote_currency_code);

    $commercial_error = '';
    if (!billingQuoteDraftAmountsCheck([], $quote_discount, $commercial_error)) {
        flashAlert(escapeHtml($commercial_error), 'error');
        redirect();
    }

    // Atomically increment and get the new quote number
    mysqli_query($mysqli, "
        UPDATE settings
        SET
            config_quote_next_number = LAST_INSERT_ID(config_quote_next_number),
            config_quote_next_number = config_quote_next_number + 1
        WHERE company_id = 1
    ");

    $quote_number = mysqli_insert_id($mysqli);

    //Generate a unique URL key for clients to access
    $quote_url_key = randomString(32);

    mysqli_query($mysqli,"INSERT INTO quotes SET quote_prefix = '$config_quote_prefix', quote_number = $quote_number, quote_scope = '$scope', $quote_proposal_sql, quote_date = '$date', quote_expire = '$expire', quote_discount_amount = 0, quote_amount = 0, quote_currency_code = '$quote_currency_code', quote_category_id = $category, quote_status = 'Draft', quote_url_key = '$quote_url_key', quote_client_id = $client_id");

    $quote_id = mysqli_insert_id($mysqli);

    mysqli_query($mysqli,"INSERT INTO history SET history_status = 'Draft', history_description = 'Quote created!', history_quote_id = $quote_id");

    logAudit("Quote", "Create", "$session_name created quote $config_quote_prefix$quote_number", $client_id, $quote_id);

    triggerCustomAction('quote_create', $quote_id);

    flashAlert("Quote <strong>$config_quote_prefix$quote_number</strong> created");

    redirect("quote.php?quote_id=$quote_id");

}

if (isset($_POST['quote_create_contract'])) {

    validateCSRFToken();
    enforceUserPermission('module_sales', 2);
    if (!contractClientPickReady()) {
        flashAlert('Crear un contrato requiere el módulo de contratos y permisos de ventas.', 'error');
        redirect('quote.php?quote_id=' . intval($_POST['quote_id'] ?? 0));
    }

    $quote_id = intval($_POST['quote_id'] ?? 0);
    $template_id = intval($_POST['contract_template_id'] ?? 0);
    $start = trim((string) ($_POST['contract_start'] ?? ''));
    mysqli_begin_transaction($mysqli);
    $quote = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT * FROM quotes WHERE quote_id = $quote_id FOR UPDATE"));
    if (!$quote || $quote['quote_status'] !== 'Accepted' || intval($quote['quote_contract_id']) > 0) {
        mysqli_rollback($mysqli);
        flashAlert('La cotización debe estar aceptada y aún no tener contrato asociado.', 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    $client_id = intval($quote['quote_client_id']);
    enforceClientAccess($client_id);
    $template = contractTemplateRow($template_id);
    if (!$template || !empty($template['contract_template_archived_at'])) {
        mysqli_rollback($mysqli);
        flashAlert('Selecciona una plantilla de contrato activa.', 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    $owner_id = mysqli_num_rows(mysqli_query($mysqli, "SELECT user_id FROM users WHERE user_id = " . intval($session_user_id) . " AND user_type = 1 AND user_archived_at IS NULL")) ? intval($session_user_id) : 0;
    $source_note = 'Origen: cotización ' . $quote['quote_prefix'] . $quote['quote_number'] . "\nObjeto: " . ($quote['quote_object'] ?: $quote['quote_scope']);
    if (!empty($quote['quote_deliverables'])) $source_note .= "\nEntregables: " . $quote['quote_deliverables'];
    if (!empty($quote['quote_payment_terms'])) $source_note .= "\nCondiciones comerciales: " . $quote['quote_payment_terms'];
    [$contract_id, $error] = contractFromTemplateAdd($client_id, $template_id, $start, $owner_id, $source_note, 'Draft');
    if (!$contract_id) {
        mysqli_rollback($mysqli);
        flashAlert(escapeHtml($error), 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    $created_contract = contractRow($contract_id);
    if (!$created_contract) {
        mysqli_rollback($mysqli);
        flashAlert('No se pudo recuperar el borrador del contrato creado.', 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    $contract_details = contractDetailsWithAcceptedQuote((string) ($created_contract['contract_details'] ?? ''), $quote, quoteGroups($quote));
    $contract_details_sql = mysqli_real_escape_string($mysqli, $contract_details);
    if (!mysqli_query($mysqli, "UPDATE contracts SET contract_details = '$contract_details_sql' WHERE contract_id = $contract_id AND contract_client_id = $client_id")) {
        mysqli_rollback($mysqli);
        flashAlert('No se pudieron copiar las condiciones aceptadas al contrato.', 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    mysqli_query($mysqli, "UPDATE quotes SET quote_contract_id = $contract_id WHERE quote_id = $quote_id AND quote_contract_id IS NULL");
    if (mysqli_affected_rows($mysqli) !== 1) {
        mysqli_rollback($mysqli);
        flashAlert('No se pudo asociar el contrato; no se guardaron cambios.', 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    mysqli_commit($mysqli);
    logAudit('Contract', 'Create', "$session_name creó un borrador desde la cotización " . escapeSql($quote['quote_prefix'] . $quote['quote_number']), $client_id, $contract_id);
    flashAlert('Borrador de contrato creado y vinculado a la cotización aceptada. Se copiaron al documento sus condiciones comerciales; revísalo antes de activar o enviar a firma.');
    redirect('quote.php?quote_id=' . $quote_id);
}

if (isset($_POST['quote_create_project'])) {

    validateCSRFToken();
    enforceUserPermission('module_sales', 2);
    enforceUserPermission('module_support', 2);

    $quote_id = intval($_POST['quote_id'] ?? 0);
    $template_id = intval($_POST['project_template_id'] ?? 0);
    mysqli_begin_transaction($mysqli);
    $quote = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT * FROM quotes WHERE quote_id = $quote_id FOR UPDATE"));
    if (!$quote || $quote['quote_status'] !== 'Accepted' || intval($quote['quote_project_id']) > 0) {
        mysqli_rollback($mysqli);
        flashAlert('La cotización debe estar aceptada y aún no tener proyecto asociado.', 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    $client_id = intval($quote['quote_client_id']);
    enforceClientAccess($client_id);
    if ($template_id && !mysqli_num_rows(mysqli_query($mysqli, "SELECT 1 FROM project_templates WHERE project_template_id = $template_id AND project_template_archived_at IS NULL"))) {
        mysqli_rollback($mysqli);
        flashAlert('La plantilla de proyecto seleccionada ya no está disponible.', 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    $project_name = mb_substr(trim((string) ($quote['quote_object'] ?: $quote['quote_scope'])), 0, 255);
    if ($project_name === '') $project_name = 'Ejecución cotización ' . $quote['quote_prefix'] . $quote['quote_number'];
    $sections = [
        'Origen comercial' => 'Cotización ' . $quote['quote_prefix'] . $quote['quote_number'],
        'Objeto' => $quote['quote_object'] ?: $quote['quote_scope'],
        'Requerimientos' => $quote['quote_requirements'], 'Entregables' => $quote['quote_deliverables'],
        'Exclusiones y supuestos' => $quote['quote_exclusions'], 'Cronograma' => $quote['quote_timeline'],
        'Garantía y soporte' => $quote['quote_warranty'], 'Aceptación' => $quote['quote_acceptance'],
    ];
    $description = '';
    foreach ($sections as $label => $value) if (trim((string) $value) !== '') $description .= "$label:\n$value\n\n";
    $description = escapeSql(trim($description));
    $project_name_sql = escapeSql($project_name);
    $project_number = projectNextNumber();
    $project_prefix = escapeSql($config_project_prefix);
    $contact = mysqli_fetch_row(mysqli_query($mysqli, "SELECT contact_id FROM contacts WHERE contact_client_id = $client_id AND contact_archived_at IS NULL ORDER BY contact_primary DESC, contact_id ASC LIMIT 1"));
    $contact_id = projectContactId(intval($contact[0] ?? 0), $client_id);
    $manager = ticketAgentId($session_user_id);
    mysqli_query($mysqli, "INSERT INTO projects SET project_prefix = '$project_prefix', project_number = $project_number, project_name = '$project_name_sql',
        project_description = '$description', project_start = CURDATE(), project_manager = $manager, project_contact_id = $contact_id, project_client_id = $client_id");
    $project_id = intval(mysqli_insert_id($mysqli));
    if (!$project_id) {
        mysqli_rollback($mysqli);
        flashAlert('No se pudo crear el proyecto.', 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    $project = projectRow($project_id);
    if ($template_id) projectApplyTemplate($project, $template_id, $manager);
    mysqli_query($mysqli, "UPDATE quotes SET quote_project_id = $project_id WHERE quote_id = $quote_id AND quote_project_id IS NULL");
    if (mysqli_affected_rows($mysqli) !== 1) {
        mysqli_rollback($mysqli);
        flashAlert('No se pudo asociar el proyecto; no se guardaron cambios.', 'error');
        redirect('quote.php?quote_id=' . $quote_id);
    }
    mysqli_commit($mysqli);
    logAudit('Project', 'Create', "$session_name creó el proyecto " . escapeSql(projectReference($project)) . ' desde la cotización ' . escapeSql($quote['quote_prefix'] . $quote['quote_number']), $client_id, $project_id);
    flashAlert('Proyecto creado y vinculado a la cotización aceptada. La facturación no se inicia automáticamente.');
    redirect('quote.php?quote_id=' . $quote_id);
}

if (isset($_POST['add_quote_copy'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 2);

    $quote_id = intval($_POST['quote_id']);
    $client_id = intval($_POST['client_id']);
    $date = escapeSql($_POST['date']);
    $expire = escapeSql($_POST['expire']);

    // Source: can you read the quote you're copying FROM?
    $source_client_id = intval(getFieldById('quotes', $quote_id, 'quote_client_id'));
    enforceClientAccess($source_client_id);

    // Destination: can you write to the client you're copying INTO?
    enforceClientAccess($client_id);

    $config_quote_prefix = escapeSql($config_quote_prefix);

    // Atomically increment and get the new quote number
    mysqli_query($mysqli, "
        UPDATE settings
        SET
            config_quote_next_number = LAST_INSERT_ID(config_quote_next_number),
            config_quote_next_number = config_quote_next_number + 1
        WHERE company_id = 1
    ");

    $quote_number = mysqli_insert_id($mysqli);

    $sql = mysqli_query($mysqli,"SELECT quote_amount, quote_category_id, quote_currency_code, quote_discount_amount, quote_note,
        quote_number, quote_prefix, quote_scope, quote_object, quote_requirements, quote_deliverables, quote_exclusions,
        quote_timeline, quote_payment_terms, quote_warranty, quote_acceptance FROM quotes WHERE quote_id = $quote_id");
    $row = mysqli_fetch_assoc($sql);
    if (!$row) {
        flashAlert('That quote no longer exists.', 'error');
        redirect();
    }
    $original_quote_prefix = escapeSql($row['quote_prefix']);
    $original_quote_number = escapeSql($row['quote_number']);
    // A copy for another client is a reusable starting point, not a revision
    // in the same commercial negotiation. Keep revision links within a client.
    $revision_source_id = $client_id === $source_client_id ? $quote_id : 0;
    $revision_source_sql = $revision_source_id > 0 ? (string) $revision_source_id : 'NULL';
    $quote_discount_amount = floatval($row['quote_discount_amount']);
    $quote_amount = floatval($row['quote_amount']);
    $quote_currency_code = escapeSql($row['quote_currency_code']);
    $quote_scope = escapeSql($row['quote_scope']);
    $quote_note = escapeSql($row['quote_note']);
    $category_id = intval($row['quote_category_id']);
    foreach (['object', 'requirements', 'deliverables', 'exclusions', 'timeline', 'payment_terms', 'warranty', 'acceptance'] as $proposal_field) {
        ${"quote_$proposal_field"} = escapeSql($row["quote_$proposal_field"] ?? '');
    }
    $copy_proposal_sql = "quote_object = '$quote_object', quote_requirements = '$quote_requirements', quote_deliverables = '$quote_deliverables', quote_exclusions = '$quote_exclusions', quote_timeline = '$quote_timeline', quote_payment_terms = '$quote_payment_terms', quote_warranty = '$quote_warranty', quote_acceptance = '$quote_acceptance'";

    //Generate a unique URL key for clients to access
    $quote_url_key = randomString(32);

    mysqli_query($mysqli,"INSERT INTO quotes SET quote_prefix = '$config_quote_prefix', quote_number = $quote_number, quote_scope = '$quote_scope', $copy_proposal_sql, quote_date = '$date', quote_expire = '$expire', quote_category_id = $category_id, quote_status = 'Draft', quote_discount_amount = $quote_discount_amount, quote_amount = $quote_amount, quote_currency_code = '$quote_currency_code', quote_note = '$quote_note', quote_url_key = '$quote_url_key', quote_revised_from_id = $revision_source_sql, quote_client_id = $client_id");

    $new_quote_id = mysqli_insert_id($mysqli);

    mysqli_query($mysqli,"INSERT INTO history SET history_status = 'Draft', history_description = 'Quote copied!', history_quote_id = $new_quote_id");

    $sql_items = mysqli_query($mysqli,"SELECT item_description, item_id, item_name, item_order, item_price, item_quantity, item_subtotal,
        item_tax, item_tax_id, item_total, item_frequency, item_product_id" . (quotePricingReady() ? ', item_cost, item_price_method, item_price_percent' : '') . (quoteImagesReady() ? ', item_image' : '') . " FROM quote_items WHERE item_quote_id = $quote_id");
    while($row = mysqli_fetch_assoc($sql_items)) {
        $item_id = intval($row['item_id']);
        $item_name = escapeSql($row['item_name']);
        $item_description = escapeSql($row['item_description']);
        $item_quantity = floatval($row['item_quantity']);
        $item_price = floatval($row['item_price']);
        $item_subtotal = floatval($row['item_subtotal']);
        $item_tax = floatval($row['item_tax']);
        $item_total = floatval($row['item_total']);
        $item_order = intval($row['item_order']);
        $tax_id = intval($row['item_tax_id']);
        $item_frequency = quoteFrequency($row['item_frequency']);
        $item_frequency = $item_frequency === '' ? 'NULL' : "'$item_frequency'";
        // The product it came from, while there is one, and its cost and how it is priced (functions/quote_pricing.php)
        $item_product_id = intval($row['item_product_id']);
        if ($item_product_id && !getFieldById('products', $item_product_id, 'product_id')) {
            $item_product_id = 0;
        }
        $item_pricing = quotePricingCopySql($row) . quoteImageCopySql($row);

        mysqli_query($mysqli,"INSERT INTO quote_items SET item_name = '$item_name', item_description = '$item_description', item_quantity = $item_quantity, item_price = $item_price, item_subtotal = $item_subtotal, item_tax = $item_tax, item_total = $item_total, item_order = $item_order, item_tax_id = $tax_id, item_frequency = $item_frequency, item_product_id = $item_product_id$item_pricing, item_quote_id = $new_quote_id");
    }
    billingRecalc('quote', $new_quote_id);

    logAudit("Quote", "Create", "$session_name created quote $config_quote_prefix$quote_number from quote $original_quote_prefix$original_quote_number", $client_id, $new_quote_id);

    triggerCustomAction('quote_create', $new_quote_id);

    flashAlert("Quote copied");

    redirect("quote.php?quote_id=$new_quote_id");

}

/*
 * Make Invoice / Start Billing - an accepted quote's one-time lines on a
 * draft invoice, and its monthly, quarterly and yearly lines on recurring
 * invoices (new, or added to the client's). quoteConvert() does it.
 */
if (isset($_POST['add_quote_to_invoice'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 2);

    $quote = billingRow('quote', intval($_POST['quote_id'] ?? 0));
    if (!$quote) {
        flashAlert('That quote no longer exists.', 'error');
        redirect();
    }
    $client_id = intval($quote['client_id']);

    enforceClientAccess();

    $recurring = [];
    foreach ((array) ($_POST['recurring'] ?? []) as $frequency => $choice) {
        $choice = (array) $choice;
        $recurring[(string) $frequency] = [
            'to' => intval($choice['to'] ?? 0),
            'start' => (string) ($choice['start'] ?? ''),
            'auto_send' => intval($choice['auto_send'] ?? 1),
        ];
    }
    $result = quoteConvert($quote['quote_id'], [
        'date' => (string) ($_POST['date'] ?? ''),
        'first_period' => !empty($_POST['first_period']),
        'recurring' => $recurring,
        'by' => stripslashes($session_name),
    ], $error);
    if (!$result) {
        flashAlert(escapeHtml($error), 'error');
        redirect();
    }

    $message = '<strong>' . escapeHtml(billingNumber('quote', $quote)) . '</strong> ' . escapeHtml(rekovT('was converted into')) . ' ' . escapeHtml(implode(', ', $result['numbers']));
    if (!empty($result['contract_recurring_linked'])) {
        $message .= '. ' . escapeHtml(rekovT('The recurring charge is linked to its contract and follows its active dates.'));
    }
    flashAlert($message);

    if ($result['invoice_id']) {
        redirect("invoice.php?invoice_id={$result['invoice_id']}");
    }
    redirect('recurring_invoice.php?recurring_invoice_id=' . array_key_first($result['recurring']));

}

if (isset($_POST['edit_quote'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 2);

    require_once 'quote_model.php';

    $quote_id = intval($_POST['quote_id']);

    // Get Quote Details for logging
    $sql = mysqli_query($mysqli,"SELECT quote_client_id, quote_number, quote_prefix, quote_currency_code, quote_status FROM quotes WHERE quote_id = $quote_id");
    $row = mysqli_fetch_assoc($sql);
    if (!$row) {
        flashAlert('That quote no longer exists.', 'error');
        redirect();
    }
    if ($row['quote_status'] !== 'Draft') {
        flashAlert(escapeHtml(rekovT('Only draft quotes can be edited. Copy a sent quote to prepare a new offer.')), 'error');
        redirect("quote.php?quote_id=$quote_id");
    }
    $quote_prefix = escapeSql($row['quote_prefix']);
    $quote_number = escapeSql($row['quote_number']);
    $client_id = intval($row['quote_client_id']);

    enforceClientAccess();

    $quote_currency_code = strtoupper(trim((string) ($_POST['quote_currency_code'] ?? '')));
    $existing_currency_code = strtoupper((string) $row['quote_currency_code']);
    if (!isset($currencies_array[$quote_currency_code]) && $quote_currency_code !== $existing_currency_code) {
        flashAlert('Selecciona una moneda válida para la cotización.', 'error');
        redirect("quote.php?quote_id=$quote_id");
    }
    $quote_currency_code = escapeSql($quote_currency_code);

    $commercial_error = '';
    if (!billingQuoteDraftAmountsCheck(billingItems('quote', $quote_id), $quote_discount, $commercial_error)) {
        flashAlert(escapeHtml($commercial_error), 'error');
        redirect("quote.php?quote_id=$quote_id");
    }

    mysqli_query($mysqli,"UPDATE quotes SET quote_scope = '$scope', $quote_proposal_sql, quote_date = '$date', quote_expire = '$expire', quote_discount_amount = $quote_discount, quote_category_id = $category, quote_currency_code = '$quote_currency_code' WHERE quote_id = $quote_id");

    billingRecalc('quote', $quote_id);

    logAudit("Quote", "Edit", "$session_name edited quote $quote_prefix$quote_number", $client_id, $quote_id);

    flashAlert("Quote <strong>$quote_prefix$quote_number</strong> saved");

    redirect();

}

if (isset($_POST['extend_quote'])) {

    validateCSRFToken();
    enforceUserPermission('module_sales', 2);

    $quote_id = intval($_POST['quote_id'] ?? 0);
    $row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT quote_client_id, quote_number, quote_prefix, quote_status, quote_expire FROM quotes WHERE quote_id = $quote_id AND quote_archived_at IS NULL"));
    if (!$row) {
        flashAlert('That quote no longer exists.', 'error');
        redirect();
    }
    enforceClientAccess(intval($row['quote_client_id']));
    if (!in_array($row['quote_status'], ['Sent', 'Viewed'], true) || !quoteExpired($row)) {
        flashAlert(escapeHtml(rekovT('Only expired sent quotes can have their validity extended.')), 'error');
        redirect("quote.php?quote_id=$quote_id");
    }

    $new_expiry_raw = trim((string) ($_POST['quote_expire'] ?? ''));
    $new_expiry = DateTimeImmutable::createFromFormat('!Y-m-d', $new_expiry_raw);
    if (!$new_expiry || $new_expiry->format('Y-m-d') !== $new_expiry_raw || $new_expiry_raw <= date('Y-m-d') || $new_expiry_raw <= $row['quote_expire']) {
        flashAlert(escapeHtml(rekovT('The new date must be valid, in the future, and later than the current deadline.')), 'error');
        redirect("quote.php?quote_id=$quote_id");
    }

    $new_expiry_sql = escapeSql($new_expiry_raw);
    if (!mysqli_query($mysqli, "UPDATE quotes SET quote_expire = '$new_expiry_sql' WHERE quote_id = $quote_id AND quote_status IN ('Sent','Viewed') AND quote_expire = '" . escapeSql($row['quote_expire']) . "'")) {
        flashAlert(escapeHtml(rekovT('The quote validity could not be updated.')), 'error');
        redirect("quote.php?quote_id=$quote_id");
    }
    if (mysqli_affected_rows($mysqli) !== 1) {
        flashAlert(escapeHtml(rekovT('The quote changed at the same time. Reload it and try again.')), 'error');
        redirect("quote.php?quote_id=$quote_id");
    }

    logAudit('Quote', 'Extend', "$session_name extended quote " . escapeSql($row['quote_prefix'] . $row['quote_number']) . " through $new_expiry_sql", intval($row['quote_client_id']), $quote_id);
    billingLog('quote', $quote_id, $row['quote_status'], 'Validity extended from ' . $row['quote_expire'] . ' to ' . $new_expiry_raw . ' by ' . stripslashes($session_name));
    flashAlert(escapeHtml(rekovT('The deadline is updated. Its sent prices and terms did not change.')));
    redirect("quote.php?quote_id=$quote_id");
}

if (isset($_GET['delete_quote'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 3);

    $quote_id = intval($_GET['delete_quote']);

    // Get Quote Details for logging
    $sql = mysqli_query($mysqli,"SELECT quote_client_id, quote_number, quote_prefix, quote_status FROM quotes WHERE quote_id = $quote_id");
    $row = mysqli_fetch_assoc($sql);
    if (!$row) {
        flashAlert('That quote no longer exists.', 'error');
        redirect();
    }
    if ($row['quote_status'] !== 'Draft') {
        flashAlert('A sent or answered quote is part of the commercial record. Copy it to prepare revised terms.', 'error');
        redirect("quote.php?quote_id=$quote_id");
    }
    $quote_prefix = escapeSql($row['quote_prefix']);
    $quote_number = escapeSql($row['quote_number']);
    $client_id = intval($row['quote_client_id']);

    enforceClientAccess();

    mysqli_query($mysqli,"DELETE FROM quotes WHERE quote_id = $quote_id");

    //Delete Items Associated with the Quote - and their pictures (functions/quote_images.php)
    quoteImagesDeleteFor("item_quote_id = $quote_id");
    $sql = mysqli_query($mysqli,"SELECT item_id FROM quote_items WHERE item_quote_id = $quote_id");
    while($row = mysqli_fetch_assoc($sql)) {;
        $item_id = intval($row['item_id']);
        mysqli_query($mysqli,"DELETE FROM quote_items WHERE item_id = $item_id");
    }

    //Delete History Associated with the Quote - a recurring invoice's entry for the lines it added stays theirs
    mysqli_query($mysqli,"DELETE FROM history WHERE history_quote_id = $quote_id AND history_recurring_invoice_id = 0");
    mysqli_query($mysqli,"UPDATE history SET history_quote_id = 0 WHERE history_quote_id = $quote_id");

    // What was made from it no longer points at it
    mysqli_query($mysqli,"UPDATE invoices SET invoice_quote_id = 0 WHERE invoice_quote_id = $quote_id");
    mysqli_query($mysqli,"UPDATE recurring_invoices SET recurring_invoice_quote_id = 0 WHERE recurring_invoice_quote_id = $quote_id");

    logAudit("Quote", "Delete", "$session_name deleted quote $quote_prefix$quote_number", $client_id);

    flashAlert("Quote <strong>$quote_prefix$quote_number</strong> deleted", 'error');

    if (isset($_GET['client_id'])) {
        $client_id = intval($_GET['client_id']);
        redirect("client_quotes.php?client_id=$client_id");
    } else {
        redirect("quotes.php");
    }

}

if (isset($_POST['mark_quote_sent'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 2);

    $quote_id = intval($_POST['quote_id']);

    $sql = mysqli_query($mysqli,"SELECT quote_client_id, quote_number, quote_prefix FROM quotes WHERE quote_id = $quote_id");
    $row = mysqli_fetch_assoc($sql);
    if (!$row) {
        flashAlert('That quote no longer exists.', 'error');
        redirect();
    }
    $quote_prefix = escapeSql($row['quote_prefix']);
    $quote_number = escapeSql($row['quote_number']);
    $client_id = intval($row['quote_client_id']);

    enforceClientAccess();

    $quote_for_delivery = billingRow('quote', $quote_id, false);
    $quote_validation_error = '';
    if (!$quote_for_delivery || !billingQuoteCommercialCheck($quote_for_delivery, $quote_validation_error)) {
        flashAlert(escapeHtml($quote_validation_error ?: 'No se puede enviar esta cotización.'), 'error');
        redirect();
    }

    // The modal offers a fixed list, so anything else is a tampered form
    $sent_method = $_POST['sent_method'] ?? '';
    if (!in_array($sent_method, getSentMethods(), true)) {
        flashAlert("Invalid delivery method", 'error');
        redirect();
    }
    $sent_method = escapeSql($sent_method);

    $note = escapeSql(substr(trim($_POST['note'] ?? ''), 0, 500));

    mysqli_query($mysqli,"UPDATE quotes SET quote_status = 'Sent' WHERE quote_id = $quote_id");

    $history_description = "Quote marked sent by $session_name - $sent_method";
    if (!empty($note)) {
        $history_description .= "\nNote: $note";
    }

    logHistory('Sent', $history_description, 0, $quote_id);

    logAudit("Quote", "Send", "$session_name marked quote $quote_prefix$quote_number as sent - $sent_method", $client_id, $quote_id);

    flashAlert("Quote marked sent");

    redirect();

}

if (isset($_GET['accept_quote'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 2);

    $quote_id = intval($_GET['accept_quote']);

    $sql = mysqli_query($mysqli,"SELECT quote_client_id, quote_number, quote_prefix FROM quotes WHERE quote_id = $quote_id");
    $row = mysqli_fetch_assoc($sql);
    if (!$row) {
        flashAlert('That quote no longer exists.', 'error');
        redirect();
    }
    $quote_prefix = escapeSql($row['quote_prefix']);
    $quote_number = escapeSql($row['quote_number']);
    $client_id = intval($row['quote_client_id']);

    enforceClientAccess();

    $quote_for_acceptance = billingRow('quote', $quote_id, false);
    $quote_validation_error = '';
    if (!$quote_for_acceptance || !billingQuoteCommercialCheck($quote_for_acceptance, $quote_validation_error)) {
        flashAlert(escapeHtml($quote_validation_error ?: 'No se puede aceptar esta cotización.'), 'error');
        redirect();
    }

    mysqli_query($mysqli,"UPDATE quotes SET quote_status = 'Accepted' WHERE quote_id = $quote_id");

    mysqli_query($mysqli,"INSERT INTO history SET history_status = 'Accepted', history_description = 'Quote accepted by $session_name', history_quote_id = $quote_id");

    logAudit("Quote", "Edit", "$session_name marked quote $quote_prefix$quote_number as accepted", $client_id, $quote_id);

    triggerCustomAction('quote_accept', $quote_id);

    flashAlert("Quote accepted");

    redirect();

}

if (isset($_GET['decline_quote'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 2);

    $quote_id = intval($_GET['decline_quote']);

    $sql = mysqli_query($mysqli,"SELECT quote_client_id, quote_number, quote_prefix FROM quotes WHERE quote_id = $quote_id");
    $row = mysqli_fetch_assoc($sql);
    if (!$row) {
        flashAlert('That quote no longer exists.', 'error');
        redirect();
    }
    $quote_prefix = escapeSql($row['quote_prefix']);
    $quote_number = escapeSql($row['quote_number']);
    $client_id = intval($row['quote_client_id']);

    enforceClientAccess();

    mysqli_query($mysqli,"UPDATE quotes SET quote_status = 'Declined' WHERE quote_id = $quote_id");

    mysqli_query($mysqli,"INSERT INTO history SET history_status = 'Cancelled', history_description = 'Quote declined by $session_name', history_quote_id = $quote_id");

    triggerCustomAction('quote_decline', $quote_id);

    logAudit("Quote", "Edit", "$session_name marked quote $quote_prefix$quote_number as declined", $client_id, $quote_id);

    flashAlert("Quote declined", 'error');

    redirect();

}

if (isset($_POST['email_quote'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 2);

    $quote = billingRow('quote', intval($_POST['quote_id'] ?? 0));
    if (!$quote) {
        flashAlert('That quote no longer exists.', 'error');
        redirect('quotes.php');
    }
    $quote_id = intval($quote['quote_id']);
    $client_id = intval($quote['client_id']);
    $number = billingNumber('quote', $quote);

    enforceClientAccess();

    $quote_validation_error = '';
    if (!billingQuoteCommercialCheck($quote, $quote_validation_error)) {
        flashAlert(escapeHtml($quote_validation_error), 'error');
        redirect();
    }

    // Two ways in. Quick Send skips the window and goes to the primary
    // contact; the window posts the contacts picked. Either way only this
    // client's contacts can match, so a tampered id finds nobody.
    if (!empty($_POST['quick_send'])) {
        $recipients = billingEmailRecipients($client_id, null, 'quote');
        if (!$recipients) {
            flashAlert("No default contacts to quick send to - use Send to choose recipients", 'error');
            redirect();
        }
    } else {
        // The contacts ticked, and any address typed in Also send to - for this once
        $extra = billingEmailExtraRecipients($_POST['extra_emails'] ?? '', $extra_bad);
        if ($extra_bad) {
            flashAlert('Not an email address: ' . escapeHtml(implode(', ', $extra_bad)), 'error');
            redirect();
        }
        $recipients = billingEmailMergeRecipients(empty($_POST['contacts']) ? [] : billingEmailRecipients($client_id, (array) $_POST['contacts']), $extra);
        if (!$recipients) {
            flashAlert(empty($_POST['contacts']) ? "Tick a contact or type an address to send it to" : "None of the selected contacts have a usable email address", 'error');
            redirect();
        }
    }

    // functions/billing_email.php - the quote, with the agent's note and the PDF
    [$subject, $email] = billingQuoteEmail($quote, ['note' => trim(mb_substr((string) ($_POST['note'] ?? ''), 0, 2000))]);
    $attach_pdf = !empty($_POST['quick_send']) ? billingReminderRules()['attach_pdf'] : !empty($_POST['attach_pdf']);
    $attach = [];
    if ($attach_pdf && ($file = billingEmailPdf(billingPdf('quote', $quote)))) {
        $attach[] = $file;
    }
    $sent = billingEmailQueue($recipients, $subject, $email, ['from' => 'quote', 'attach' => $attach, 'about' => 'quote:' . intval($quote['quote_id'])]);

    billingLog('quote', $quote_id, $quote['quote_status'] === 'Draft' ? 'Sent' : $quote['quote_status'], 'Quote emailed by ' . stripslashes($session_name) . ' to ' . implode(', ', $sent) . ($attach ? ' with the PDF' : ''));
    foreach ($recipients as $recipient) {
        logAudit("Quote", "Email", "$session_name emailed quote " . escapeSql($number) . " to " . escapeSql($recipient['email']), $client_id, $quote_id);
    }

    // Sending a draft sends it - anything further along keeps its status
    if ($quote['quote_status'] === 'Draft') {
        mysqli_query($mysqli, "UPDATE quotes SET quote_status = 'Sent' WHERE quote_id = $quote_id");
    }

    flashAlert("Quote queued to " . count($sent) . " " . (count($sent) === 1 ? "recipient" : "recipients"));

    redirect();

}

if (isset($_GET['mark_quote_invoiced'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales', 2);

    $quote_id = intval($_GET['mark_quote_invoiced']);

    $sql = mysqli_query($mysqli,"SELECT quote_client_id, quote_number, quote_prefix FROM quotes WHERE quote_id = $quote_id");
    $row = mysqli_fetch_assoc($sql);
    if (!$row) {
        flashAlert('That quote no longer exists.', 'error');
        redirect();
    }
    $quote_prefix = escapeSql($row['quote_prefix']);
    $quote_number = escapeSql($row['quote_number']);
    $client_id = intval($row['quote_client_id']);

    enforceClientAccess();

    mysqli_query($mysqli,"UPDATE quotes SET quote_status = 'Invoiced' WHERE quote_id = $quote_id");

    mysqli_query($mysqli,"INSERT INTO history SET history_status = 'Invoiced', history_description = 'Quote marked as invoiced', history_quote_id = $quote_id");

    logAudit("Quote", "Send", "$session_name marked quote $quote_prefix$quote_number as invoiced", $client_id, $quote_id);

    flashAlert("Quote marked invoiced");

    redirect();

}

if (isExportRequest('export_quotes')) {

    validateCSRFToken();

    // Exports are reads - see CONTRIBUTING.md
    enforceUserPermission('module_sales');

    $format = resolveExportFormat($_POST['export_quotes']);

    // Filters inherited from the quotes page - mirrors agent/quotes.php
    $filter_summary = [];

    if (!empty($_POST['client_id'])) {
        $client_id = intval($_POST['client_id']);
        $client_query = "AND quote_client_id = $client_id";
        $client_name = getFieldById('clients', $client_id, 'client_name');
        $file_name_prepend = "$client_name-";
        $filter_summary['Client'] = $client_name;

        enforceClientAccess();
    } else {
        $client_query = '';
        $client_id = 0; // for Logging
        $file_name_prepend = "$session_company_name-";
    }

    // Date Filter
    $dtf = escapeSql(!empty($_POST['dtf']) ? $_POST['dtf'] : '1970-01-01');
    $dtt = escapeSql(!empty($_POST['dtt']) ? $_POST['dtt'] : '2099-12-31');
    $date_range = formatExportDateRange($dtf, $dtt);
    if ($date_range) {
        $filter_summary['Dated'] = $date_range;
    }

    // Search Filter
    $q = escapeSql($_POST['q'] ?? '');
    if (!empty($q)) {
        $filter_summary['Search'] = $_POST['q'];
    }

    // Category Filter
    $category_query = '';
    if (!empty($_POST['category'])) {
        $filter_category_id = intval($_POST['category']);
        $category_query = "AND quote_category_id = $filter_category_id";
        $filter_summary['Category'] = getFieldById('categories', $filter_category_id, 'category_name');
    }

    $sql = mysqli_query(
        $mysqli,
        "SELECT client_name, quote_id, quote_amount, quote_discount_amount, quote_monthly_amount, quote_date, quote_number, quote_prefix, quote_scope,
        quote_status, category_name FROM quotes
        LEFT JOIN clients ON quote_client_id = client_id
        LEFT JOIN categories ON quote_category_id = category_id
        WHERE (CONCAT(quote_prefix,quote_number) LIKE '%$q%' OR quote_scope LIKE '%$q%' OR category_name LIKE '%$q%' OR quote_status LIKE '%$q%' OR quote_amount LIKE '%$q%' OR client_name LIKE '%$q%')
        AND DATE(quote_date) BETWEEN '$dtf' AND '$dtt'
        " . clientScopeSql('quote_client_id') . "
        $client_query
        $category_query
        ORDER BY quote_number ASC"
    );

    $num_rows = mysqli_num_rows($sql);

    guardExportHasRows($num_rows, 'quotes');

    if ($num_rows > 0) {

        guardExportPdfRowCount($format, $num_rows);

        $export = beginExport('quotes', $format, $file_name_prepend . 'Quotes', 'Quotes', summarizeExportFilters($filter_summary));

        while ($row = mysqli_fetch_assoc($sql)) {
            $row['quote_number_display'] = $row['quote_prefix'] . $row['quote_number'];
            if (isset($export['columns']['quote_tax'])) {
                // The tax on what it bills up front, beside its amount
                $quote_groups = quoteLineGroups(billingItems('quote', $row['quote_id']), floatval($row['quote_discount_amount']));
                $row['quote_tax'] = round(floatval($quote_groups['']['tax'] ?? 0), 2);
            }
            addExportRow($export, $row);
        }

        finishExport($export);
    }

    logAudit("Quote", "Export", "$session_name exported $num_rows quote(s) to a " . strtoupper($format) . " file", $client_id);

    exit;

}

if (isset($_GET['export_quote_pdf'])) {

    validateCSRFToken();

    enforceUserPermission('module_sales');

    $quote = billingRow('quote', intval($_GET['export_quote_pdf']));
    if (!$quote) {
        flashAlert('That quote no longer exists.', 'error');
        redirect('quotes.php');
    }
    $client_id = intval($quote['client_id']);

    enforceClientAccess();

    billingPdfSend(billingPdf('quote', $quote));

}
