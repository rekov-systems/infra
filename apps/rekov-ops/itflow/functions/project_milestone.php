<?php

/* Rekov Ops: project delivery milestones and their link to a draft invoice. */

function projectMilestonesReady() {
    return defined('CURRENT_DATABASE_VERSION') && version_compare((string) CURRENT_DATABASE_VERSION, '4.4.12', '>=');
}

function projectMilestoneAcceptanceReady() {
    return defined('CURRENT_DATABASE_VERSION') && version_compare((string) CURRENT_DATABASE_VERSION, '4.4.18', '>=');
}

function projectMilestoneAcceptanceLatest($milestone_id) {
    global $mysqli;
    if (!projectMilestoneAcceptanceReady()) return null;
    return mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT * FROM project_milestone_acceptances WHERE acceptance_milestone_id = " . intval($milestone_id) . " ORDER BY acceptance_id DESC LIMIT 1")) ?: null;
}

function projectMilestoneAcceptanceByKey($id, $key) {
    global $mysqli;
    $key = is_string($key) ? $key : '';
    if (!projectMilestoneAcceptanceReady() || $key === '') return null;
    $row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT a.*, m.milestone_id, m.milestone_status, m.milestone_requires_acceptance, p.project_id, p.project_client_id, p.project_name
        FROM project_milestone_acceptances a JOIN project_milestones m ON m.milestone_id = a.acceptance_milestone_id
        JOIN projects p ON p.project_id = m.milestone_project_id
        WHERE a.acceptance_id = " . intval($id) . " LIMIT 1"));
    if (!$row || !hash_equals((string) $row['acceptance_url_key'], $key) || !intval($row['project_client_id']) || !intval($row['milestone_requires_acceptance'])) return null;
    return $row;
}

function projectMilestoneAcceptanceUrl(array $round) {
    global $config_base_url;
    $path = '/guest/guest_view_milestone_acceptance.php?id=' . intval($round['acceptance_id']) . '&key=' . rawurlencode((string) $round['acceptance_url_key']);
    return !empty($config_base_url) ? 'https://' . $config_base_url . $path : $path;
}

function projectMilestoneAcceptanceSend($milestone_id, $project_id, $user_id, &$error = '') {
    global $mysqli;
    $error = '';
    if (!projectMilestoneAcceptanceReady()) { $error = 'Acceptance storage is not available.'; return false; }
    $row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT m.*, p.project_name, p.project_client_id, p.project_contact_id,
        c.client_name, ct.contact_name, ct.contact_email FROM project_milestones m JOIN projects p ON p.project_id = m.milestone_project_id
        JOIN clients c ON c.client_id = p.project_client_id LEFT JOIN contacts ct ON ct.contact_id = p.project_contact_id
        WHERE m.milestone_id = " . intval($milestone_id) . " AND m.milestone_project_id = " . intval($project_id) . " LIMIT 1"));
    if (!$row || $row['milestone_status'] !== 'ready' || !intval($row['milestone_requires_acceptance'])) { $error = 'This milestone is not ready for customer acceptance.'; return false; }
    $latest = projectMilestoneAcceptanceLatest($milestone_id);
    if ($latest && $latest['acceptance_response'] === 'accepted' && empty($latest['acceptance_withdrawn_at'])) { $error = 'This delivery was already accepted. Create a revised milestone if the scope changes.'; return false; }
    $email = trim((string) ($row['contact_email'] ?? ''));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { $error = 'Set a valid email on the project contact before requesting acceptance.'; return false; }
    $snapshot = '<article><h1>' . escapeHtml($row['milestone_name']) . '</h1><p><strong>Project:</strong> ' . escapeHtml($row['project_name']) . '</p><p><strong>Customer:</strong> ' . escapeHtml($row['client_name']) . '</p>'
        . '<p><strong>Delivery details:</strong><br>' . nl2br(escapeHtml($row['milestone_description'] ?? '')) . '</p><p><strong>Service:</strong> ' . escapeHtml($row['milestone_product_name']) . '</p>'
        . '<p><strong>Quantity:</strong> ' . escapeHtml($row['milestone_quantity']) . ' · <strong>Unit price:</strong> ' . escapeHtml(billingMoney($row['milestone_unit_price'], $row['milestone_currency_code'])) . '</p></article>';
    $hash = hash('sha256', $snapshot);
    $key = bin2hex(random_bytes(24));
    $name = trim((string) ($row['contact_name'] ?? $email));
    mysqli_query($mysqli, "UPDATE project_milestone_acceptances SET acceptance_withdrawn_at = NOW(), acceptance_withdrawn_reason = 'Replaced by a new request'
        WHERE acceptance_milestone_id = " . intval($milestone_id) . " AND acceptance_response = 'pending' AND acceptance_withdrawn_at IS NULL");
    mysqli_query($mysqli, "INSERT INTO project_milestone_acceptances SET acceptance_milestone_id = " . intval($milestone_id) . ", acceptance_url_key = '$key',
        acceptance_snapshot = '" . mysqli_real_escape_string($mysqli, $snapshot) . "', acceptance_snapshot_hash = '$hash',
        acceptance_sent_to_name = '" . escapeSql($name) . "', acceptance_sent_to_email = '" . escapeSql($email) . "', acceptance_sent_by = " . intval($user_id));
    $id = intval(mysqli_insert_id($mysqli));
    if (!$id) { $error = 'Could not save the acceptance request.'; return false; }
    $url = projectMilestoneAcceptanceUrl(['acceptance_id' => $id, 'acceptance_url_key' => $key]);
    $queued = emailQueue([['email' => $email, 'name' => $name, 'footnote' => rekovT('This private link is for reviewing the project delivery.')]], rekovT('Review project milestone') . ': ' . $row['milestone_name'], [
        'kind' => rekovT('Project'), 'tone' => 'primary', 'title' => rekovT('Project delivery ready for your review'),
        'intro' => [rekovT('Please review the delivery details and accept them electronically, or request changes.')],
        'summary' => [rekovT('Project') => $row['project_name'], rekovT('Milestone') => $row['milestone_name']],
        'button' => ['label' => rekovT('Review and respond'), 'url' => $url],
    ], ['from' => contractEmailFrom(), 'sensitive' => true]);
    if (!$queued) {
        mysqli_query($mysqli, "UPDATE project_milestone_acceptances SET acceptance_withdrawn_at = NOW(), acceptance_withdrawn_reason = 'Email could not be queued' WHERE acceptance_id = $id AND acceptance_response = 'pending'");
        $error = 'The acceptance was recorded, but the email could not be queued. You can resend it from the milestone.';
        return false;
    }
    return true;
}

/** Revise a ready milestone only after the customer requested changes; prior acceptance rounds remain immutable. */
function projectMilestoneRevise($milestone_id, $project_id, array $input, &$error = '') {
    global $mysqli;
    $error = '';
    $milestone_id = intval($milestone_id); $project_id = intval($project_id);
    $current = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT m.*, p.project_client_id, c.client_currency_code FROM project_milestones m
        JOIN projects p ON p.project_id = m.milestone_project_id LEFT JOIN clients c ON c.client_id = p.project_client_id
        WHERE m.milestone_id = $milestone_id AND m.milestone_project_id = $project_id LIMIT 1"));
    $latest = projectMilestoneAcceptanceLatest($milestone_id);
    if (!$current || $current['milestone_status'] !== 'ready' || empty($current['milestone_requires_acceptance']) || !$latest || $latest['acceptance_response'] !== 'changes_requested' || !empty($latest['acceptance_withdrawn_at'])) {
        $error = 'A milestone can be revised only after the customer requests changes.'; return false;
    }
    if (mysqli_num_rows(mysqli_query($mysqli, "SELECT 1 FROM invoices WHERE invoice_project_milestone_id = $milestone_id LIMIT 1"))) { $error = 'This milestone already has an invoice and cannot be revised.'; return false; }
    $name = trim(strip_tags((string) ($input['name'] ?? '')));
    $description = trim((string) ($input['description'] ?? ''));
    $product_id = intval($input['product_id'] ?? 0);
    $quantity = billingNumberInput($input['quantity'] ?? '1');
    $due = trim((string) ($input['due_date'] ?? ''));
    $product = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT product_id, product_name, product_price, product_currency_code, product_frequency, product_tax_id, product_track_stock FROM products WHERE product_id = $product_id AND product_archived_at IS NULL LIMIT 1"));
    if ($name === '' || mb_strlen($name) > 255 || !$product || !empty($product['product_frequency']) || !empty($product['product_track_stock'])) { $error = 'Choose a valid name and active one-time, non-inventory catalog item.'; return false; }
    if ($quantity === null || $quantity <= 0 || $quantity >= 1e7) { $error = 'The quantity must be greater than zero.'; return false; }
    if ($due !== '' && (!(($parsed = DateTime::createFromFormat('!Y-m-d', $due))) || $parsed->format('Y-m-d') !== $due)) { $error = 'Give a valid due date.'; return false; }
    $currency = (string) ($current['client_currency_code'] ?: $product['product_currency_code']);
    if ($currency !== (string) $product['product_currency_code'] || floatval($product['product_price']) <= 0 || (intval($product['product_tax_id']) && !taxRow(intval($product['product_tax_id'])))) { $error = 'Review the catalog price, currency and tax profile before revising this milestone.'; return false; }
    $due_sql = $due === '' ? 'NULL' : "'" . escapeSql($due) . "'";
    mysqli_query($mysqli, "UPDATE project_milestones SET milestone_name = '" . escapeSql($name) . "', milestone_description = '" . escapeSql($description) . "',
        milestone_due_date = $due_sql, milestone_product_id = $product_id, milestone_product_name = '" . escapeSql($product['product_name']) . "',
        milestone_quantity = " . number_format($quantity, 2, '.', '') . ", milestone_unit_price = " . number_format(floatval($product['product_price']), 2, '.', '') . ",
        milestone_tax_id = " . intval($product['product_tax_id']) . ", milestone_currency_code = '" . escapeSql($currency) . "'
        WHERE milestone_id = $milestone_id AND milestone_status = 'ready'");
    return mysqli_affected_rows($mysqli) === 1;
}

function projectMilestoneAcceptanceViewed(array $round) {
    global $mysqli;
    if (($round['acceptance_response'] ?? '') === 'pending' && empty($round['acceptance_withdrawn_at'])) {
        $ip = escapeSql(getIP());
        $agent = escapeSql(mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250));
        mysqli_query($mysqli, "UPDATE project_milestone_acceptances SET
            acceptance_viewed_ip = IF(acceptance_viewed_at IS NULL, '$ip', acceptance_viewed_ip),
            acceptance_viewed_user_agent = IF(acceptance_viewed_at IS NULL, '$agent', acceptance_viewed_user_agent),
            acceptance_viewed_at = COALESCE(acceptance_viewed_at, NOW()) WHERE acceptance_id = " . intval($round['acceptance_id']));
    }
}

function projectMilestoneAcceptanceRespond(array $round, array $input, $response, &$error = '') {
    global $mysqli, $session_ip, $session_user_agent;
    $error = '';
    if (!in_array($response, ['accepted', 'changes_requested'], true) || $round['acceptance_response'] !== 'pending' || !empty($round['acceptance_withdrawn_at'])) { $error = 'This acceptance request is no longer open.'; return false; }
    if (!hash_equals((string) $round['acceptance_snapshot_hash'], hash('sha256', (string) $round['acceptance_snapshot']))) { $error = 'The delivery record failed its integrity check.'; return false; }
    if ($response === 'accepted') {
        [$signature, $error] = contractSignatureFromInput($input);
        if ($error !== '') return false;
        $name = $signature['name']; $title = $signature['title']; $image = $signature['image'];
        $note = '';
    } else {
        $name = mb_substr(trim(strip_tags((string) ($input['signer_name'] ?? ''))), 0, 200);
        $title = ''; $image = null;
        $note = mb_substr(trim(strip_tags((string) ($input['response_note'] ?? ''))), 0, 2000);
        if ($name === '' || $note === '') { $error = 'Enter your name and describe the changes requested.'; return false; }
    }
    $image_sql = $image === null ? 'NULL' : "'" . mysqli_real_escape_string($mysqli, $image) . "'";
    $via = 'link';
    $ok = mysqli_query($mysqli, "UPDATE project_milestone_acceptances SET acceptance_response = '$response', acceptance_client_name = '" . escapeSql($name) . "',
        acceptance_client_title = '" . escapeSql($title) . "', acceptance_client_image = $image_sql, acceptance_client_note = '" . escapeSql($note) . "',
        acceptance_client_signed_at = NOW(), acceptance_client_via = '$via', acceptance_client_ip = '" . escapeSql($session_ip ?? getIP()) . "',
        acceptance_client_user_agent = '" . escapeSql(mb_substr((string) ($session_user_agent ?? ($_SERVER['HTTP_USER_AGENT'] ?? '')), 0, 250)) . "'
        WHERE acceptance_id = " . intval($round['acceptance_id']) . " AND acceptance_response = 'pending' AND acceptance_withdrawn_at IS NULL");
    return $ok && mysqli_affected_rows($mysqli) === 1;
}

function projectMilestones($project_id) {
    global $mysqli;
    $project_id = intval($project_id);
    if (!$project_id || !projectMilestonesReady()) return [];
    $rows = [];
    $sql = mysqli_query($mysqli, "SELECT m.*, u.user_name AS approved_by_name,
            i.invoice_id, i.invoice_prefix, i.invoice_number, i.invoice_status, i.invoice_jcflow_status,
            i.invoice_jcflow_prefix, i.invoice_jcflow_number, i.invoice_jcflow_fiscal_id
        FROM project_milestones m
        LEFT JOIN users u ON u.user_id = m.milestone_approved_by
        LEFT JOIN invoices i ON i.invoice_project_milestone_id = m.milestone_id
        WHERE m.milestone_project_id = $project_id
        ORDER BY COALESCE(m.milestone_due_date, '9999-12-31'), m.milestone_id");
    while ($sql && ($row = mysqli_fetch_assoc($sql))) $rows[] = $row;
    return $rows;
}

function projectMilestoneStatusText($status) {
    return [
        'planned' => 'Planned', 'in_progress' => 'In progress', 'ready' => 'Ready for review',
        'approved_to_bill' => 'Approved for billing', 'invoice_draft_created' => 'Draft invoice created',
        'cancelled' => 'Cancelled',
    ][(string) $status] ?? 'Unknown';
}

function projectMilestoneStart($milestone_id, $project_id, &$error = '') {
    global $mysqli;
    $error = '';
    $milestone_id = intval($milestone_id);
    $project_id = intval($project_id);
    mysqli_query($mysqli, "UPDATE project_milestones SET milestone_status = 'in_progress'
        WHERE milestone_id = $milestone_id AND milestone_project_id = $project_id AND milestone_status = 'planned'");
    if (mysqli_affected_rows($mysqli) > 0) return true;
    $row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT milestone_status FROM project_milestones WHERE milestone_id = $milestone_id AND milestone_project_id = $project_id"));
    if (($row['milestone_status'] ?? '') === 'in_progress') return true;
    $error = 'Only a planned milestone can be started.';
    return false;
}

function projectMilestoneMarkReady($milestone_id, $project_id, &$error = '') {
    global $mysqli;
    $error = '';
    $milestone_id = intval($milestone_id);
    $project_id = intval($project_id);
    mysqli_query($mysqli, "UPDATE project_milestones SET milestone_status = 'ready'
        WHERE milestone_id = $milestone_id AND milestone_project_id = $project_id AND milestone_status IN ('planned','in_progress')");
    if (mysqli_affected_rows($mysqli) > 0) return true;
    $row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT milestone_status FROM project_milestones WHERE milestone_id = $milestone_id AND milestone_project_id = $project_id"));
    if (($row['milestone_status'] ?? '') === 'ready') return true;
    $error = 'Only a planned or in-progress milestone can be marked ready for review.';
    return false;
}

function projectMilestoneCreate($project_id, array $input, $created_by, &$error = '') {
    global $mysqli;
    $error = '';
    $project_id = intval($project_id);
    $project = projectRow($project_id);
    if (!$project || !projectMilestonesReady()) { $error = 'Project milestone storage is not available.'; return null; }
    $name = trim(strip_tags((string) ($input['name'] ?? '')));
    $description = trim((string) ($input['description'] ?? ''));
    $product_id = intval($input['product_id'] ?? 0);
    $quantity = billingNumberInput($input['quantity'] ?? '1');
    $due = trim((string) ($input['due_date'] ?? ''));
    $product = $product_id ? mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT product_id, product_name, product_description, product_price, product_currency_code, product_frequency, product_tax_id, product_track_stock
        FROM products WHERE product_id = $product_id AND product_archived_at IS NULL LIMIT 1")) : null;
    if ($name === '' || mb_strlen($name) > 255) { $error = 'Give the milestone a name of up to 255 characters.'; return null; }
    if (!$product || !empty($product['product_frequency'])) { $error = 'Choose an active, one-time service or product from the catalog.'; return null; }
    if (!empty($product['product_track_stock'])) { $error = 'Inventory-tracked items must be billed through the standard invoice flow so stock is adjusted correctly.'; return null; }
    if ($quantity === null || $quantity <= 0 || $quantity >= 1e7) { $error = 'The quantity must be greater than zero.'; return null; }
    if ($due !== '' && (!(($parsed = DateTime::createFromFormat('!Y-m-d', $due))) || $parsed->format('Y-m-d') !== $due)) { $error = 'Give a valid due date.'; return null; }
    $client_currency = (string) ($project['client_currency_code'] ?? '');
    $currency = $client_currency !== '' ? $client_currency : (string) ($product['product_currency_code'] ?? '');
    if ($currency === '' || $currency !== (string) $product['product_currency_code']) { $error = 'The catalog item currency must match the project client currency.'; return null; }
    $price = round(floatval($product['product_price']), 2);
    if ($price <= 0 || $price >= 1e11) { $error = 'The selected catalog item needs a valid positive price.'; return null; }
    if (intval($product['product_tax_id']) && !taxRow(intval($product['product_tax_id']))) { $error = 'Review the selected catalog item tax profile before creating this milestone.'; return null; }

    $name_sql = escapeSql($name);
    $description_sql = escapeSql($description);
    $product_name_sql = escapeSql((string) $product['product_name']);
    $due_sql = $due === '' ? 'NULL' : "'" . escapeSql($due) . "'";
    $currency_sql = escapeSql($currency);
    $requires_acceptance = !empty($input['requires_acceptance']) ? 1 : 0;
    mysqli_query($mysqli, "INSERT INTO project_milestones SET milestone_project_id = $project_id, milestone_name = '$name_sql',
        milestone_description = '$description_sql', milestone_due_date = $due_sql, milestone_product_id = $product_id,
        milestone_product_name = '$product_name_sql', milestone_quantity = " . number_format($quantity, 2, '.', '') . ",
        milestone_unit_price = " . number_format($price, 2, '.', '') . ", milestone_tax_id = " . intval($product['product_tax_id']) . ",
        milestone_currency_code = '$currency_sql', milestone_requires_acceptance = $requires_acceptance, milestone_created_by = " . intval($created_by));
    $id = intval(mysqli_insert_id($mysqli));
    if (!$id) { $error = 'Could not save the project milestone.'; return null; }
    return $id;
}

function projectMilestoneApprove($milestone_id, $project_id, $approved_by, $note, &$error = '') {
    global $mysqli;
    $error = '';
    $milestone_id = intval($milestone_id);
    $project_id = intval($project_id);
    $note = trim(strip_tags((string) $note));
    if (mb_strlen($note) > 1000) { $error = 'The approval note must be 1,000 characters or fewer.'; return false; }
    $milestone = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT milestone_requires_acceptance FROM project_milestones WHERE milestone_id = $milestone_id AND milestone_project_id = $project_id"));
    if (!$milestone) { $error = 'Project milestone not found.'; return false; }
    if (!empty($milestone['milestone_requires_acceptance'])) {
        $latest = projectMilestoneAcceptanceLatest($milestone_id);
        if (!$latest || $latest['acceptance_response'] !== 'accepted' || !empty($latest['acceptance_withdrawn_at'])) { $error = 'The customer must accept the current delivery record before it can be approved for billing.'; return false; }
    }
    $sql_note = escapeSql($note);
    mysqli_query($mysqli, "UPDATE project_milestones SET milestone_status = 'approved_to_bill', milestone_approval_note = '$sql_note',
        milestone_approved_by = " . intval($approved_by) . ", milestone_approved_at = NOW()
        WHERE milestone_id = $milestone_id AND milestone_project_id = $project_id AND milestone_status = 'ready'");
    if (mysqli_affected_rows($mysqli) > 0) return true;
    $row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT milestone_status FROM project_milestones WHERE milestone_id = $milestone_id AND milestone_project_id = $project_id"));
    if (in_array(($row['milestone_status'] ?? ''), ['approved_to_bill', 'invoice_draft_created'], true)) return true;
    $error = 'Mark the milestone ready for review before approving it for billing.';
    return false;
}

/** Create one internal invoice draft for an approved milestone. JCFlow issuance remains a separate, explicit action. */
function projectMilestoneCreateInvoiceDraft($milestone_id, $project_id, $by, &$error = '', &$created = false) {
    global $mysqli, $config_invoice_prefix, $session_company_currency;
    $error = '';
    $created = false;
    $milestone_id = intval($milestone_id);
    $project_id = intval($project_id);
    mysqli_begin_transaction($mysqli);
    try {
        $row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT m.*, p.project_client_id, p.project_name, c.client_currency_code
            FROM project_milestones m JOIN projects p ON p.project_id = m.milestone_project_id
            LEFT JOIN clients c ON c.client_id = p.project_client_id
            WHERE m.milestone_id = $milestone_id AND m.milestone_project_id = $project_id FOR UPDATE"));
        if (!$row) throw new RuntimeException('Project milestone not found.');
        $existing = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT invoice_id FROM invoices WHERE invoice_project_milestone_id = $milestone_id LIMIT 1"));
        if ($existing) {
            mysqli_commit($mysqli);
            return intval($existing['invoice_id']);
        }
        if ($row['milestone_status'] !== 'approved_to_bill') throw new RuntimeException('Approve the milestone for billing first.');
        $client_id = intval($row['project_client_id']);
        if (!$client_id) throw new RuntimeException('A customer project is required for an invoice.');
        if (trim((string) $row['milestone_currency_code']) !== trim((string) ($row['client_currency_code'] ?: $session_company_currency))) {
            throw new RuntimeException('The milestone currency no longer matches the customer billing currency.');
        }
        $category = mysqli_fetch_row(mysqli_query($mysqli, "SELECT category_id FROM categories WHERE category_type = 'Income' ORDER BY category_id LIMIT 1"));
        if (!intval($category[0] ?? 0)) throw new RuntimeException('Create an income category before invoicing this milestone.');
        $invoice_number = billingNextNumber('invoice');
        $prefix = escapeSql((string) $config_invoice_prefix);
        $scope = escapeSql(mb_substr((string) $row['milestone_name'], 0, 255));
        $currency = escapeSql((string) $row['milestone_currency_code']);
        $date = date('Y-m-d');
        $terms = function_exists('contractNetTerms') ? contractNetTerms($client_id, $date) : billingDefaults()['net_terms'];
        $url_key = escapeSql(randomString(32));
        mysqli_query($mysqli, "INSERT INTO invoices SET invoice_prefix = '$prefix', invoice_number = $invoice_number, invoice_scope = '$scope',
            invoice_date = '$date', invoice_due = DATE_ADD('$date', INTERVAL " . intval($terms) . " DAY), invoice_amount = 0,
            invoice_currency_code = '$currency', invoice_category_id = " . intval($category[0]) . ", invoice_status = 'Draft',
            invoice_url_key = '$url_key', invoice_client_id = $client_id, invoice_project_milestone_id = $milestone_id");
        $invoice_id = intval(mysqli_insert_id($mysqli));
        if (!$invoice_id) throw new RuntimeException('Could not create the invoice draft.');
        $line_description = trim((string) $row['milestone_description']);
        if ($line_description === '') $line_description = 'Hito de proyecto: ' . (string) $row['project_name'];
        $line_error = '';
        $item_id = billingItemSave('invoice', $invoice_id, [
            'name' => (string) $row['milestone_product_name'], 'description' => $line_description,
            'qty' => (string) $row['milestone_quantity'], 'price' => (string) $row['milestone_unit_price'],
            'tax_id' => intval($row['milestone_tax_id']), 'product_id' => intval($row['milestone_product_id']),
        ], 0, $line_error);
        if (!$item_id) throw new RuntimeException($line_error ?: 'Could not copy the selected catalog item to the invoice.');
        billingRecalc('invoice', $invoice_id);
        mysqli_query($mysqli, "UPDATE project_milestones SET milestone_status = 'invoice_draft_created'
            WHERE milestone_id = $milestone_id AND milestone_status = 'approved_to_bill'");
        if (mysqli_affected_rows($mysqli) !== 1) throw new RuntimeException('The milestone changed while its invoice was being created.');
        billingLog('invoice', $invoice_id, 'Draft', 'Created from approved project milestone #' . $milestone_id);
        logAudit('Invoice', 'Create', escapeSql("$by created a draft invoice from project milestone #$milestone_id"), $client_id, $invoice_id);
        mysqli_commit($mysqli);
        $created = true;
        return $invoice_id;
    } catch (Throwable $e) {
        mysqli_rollback($mysqli);
        $error = $e->getMessage();
        return null;
    }
}

function projectHasInvoicedMilestones($project_id) {
    global $mysqli;
    $project_id = intval($project_id);
    if (!$project_id || !projectMilestonesReady()) return false;
    $row = mysqli_fetch_row(mysqli_query($mysqli, "SELECT COUNT(*) FROM invoices i JOIN project_milestones m ON m.milestone_id = i.invoice_project_milestone_id WHERE m.milestone_project_id = $project_id"));
    return intval($row[0] ?? 0) > 0;
}
