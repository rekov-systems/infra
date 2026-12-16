<?php

defined('FROM_POST_HANDLER') || die("Direct file access is not allowed");

if (isset($_POST['save_external_fiscal_document'])) {
    validateCSRFToken();
    enforceUserPermission('module_sales', 2);

    $invoice_id = intval($_POST['invoice_id'] ?? 0);
    $invoice = billingRow('invoice', $invoice_id);
    if (!$invoice) {
        flashAlert('No se encontró el registro comercial asociado.', 'error');
        redirect('invoices.php');
    }
    $client_id = intval($invoice['client_id']);
    enforceClientAccess();

    $document_id = intval($_POST['external_fiscal_document_id'] ?? 0);
    $existing = null;
    if ($document_id) {
        $query = mysqli_query($mysqli, "SELECT * FROM external_fiscal_documents WHERE external_fiscal_document_id = $document_id AND invoice_id = $invoice_id AND client_id = $client_id LIMIT 1");
        $existing = $query ? mysqli_fetch_assoc($query) : null;
        if (!$existing) {
            flashAlert('No se encontró el documento externo que intentas actualizar.', 'error');
            redirect("invoice.php?invoice_id=$invoice_id");
        }
    }

    $kind = (string) ($_POST['document_kind'] ?? '');
    $statuses = ['unknown', 'issued', 'accepted', 'rejected', 'cancelled'];
    $status = (string) ($_POST['external_status'] ?? 'unknown');
    $provider = trim((string) ($_POST['provider_name'] ?? ''));
    $prefix = trim((string) ($_POST['fiscal_prefix'] ?? ''));
    $number = trim((string) ($_POST['fiscal_number'] ?? ''));
    $cufe = trim((string) ($_POST['cufe'] ?? ''));
    $issue_date = (string) ($_POST['issue_date'] ?? '');
    $due_date = trim((string) ($_POST['due_date'] ?? ''));
    $currency = strtoupper(trim((string) ($_POST['currency_code'] ?? '')));
    $legacy_currency_scale = null;
    if ((externalFiscalCurrencyMinorUnits()[$currency] ?? null) === null) {
        if (($existing && $currency === (string) $existing['currency_code']) || isset($currencies_array[$currency])) {
            // Preserve editing of legacy codes that were accepted before ISO minor-unit validation.
            $legacy_currency_scale = 2;
        }
    }
    $notes = trim((string) ($_POST['notes'] ?? ''));
    $related_id = intval($_POST['related_external_document_id'] ?? 0);
    $amounts = [];
    foreach (['subtotal', 'discount_amount', 'tax_amount', 'withholding_amount', 'total_amount', 'outstanding_amount'] as $field) {
        $raw = str_replace(',', '.', trim((string) ($_POST[$field] ?? '')));
        $amount = externalFiscalNormalizeAmount($raw, $currency, $legacy_currency_scale);
        if ($amount === null && $existing && $currency === (string) $existing['currency_code']) {
            $submitted_legacy_amount = externalFiscalNormalizeStoredAmount($raw);
            $stored_legacy_amount = externalFiscalNormalizeStoredAmount($existing[$field]);
            if ($submitted_legacy_amount !== null && $submitted_legacy_amount === $stored_legacy_amount) {
                $amount = $stored_legacy_amount;
            }
        }
        if ($amount === null) {
            flashAlert('Revisa los valores monetarios: usa la precisión de la moneda ISO 4217 seleccionada y no incluyas separadores de miles.', 'error');
            redirect("invoice.php?invoice_id=$invoice_id");
        }
        $amounts[$field] = $amount;
    }
    $valid_date = static function ($date) {
        $parsed = DateTime::createFromFormat('!Y-m-d', $date);
        return $parsed && $parsed->format('Y-m-d') === $date;
    };

    $error = '';
    if (!in_array($kind, ['invoice', 'credit_note', 'debit_note'], true)) $error = 'El tipo de documento no es válido.';
    elseif ($existing && $kind !== (string) $existing['document_kind']) $error = 'El tipo del documento no se puede cambiar después de registrarlo. Crea un registro nuevo si seleccionaste el tipo equivocado.';
    elseif (!in_array($status, $statuses, true)) $error = 'El estado ingresado no es válido.';
    elseif ($provider === '' || mb_strlen($provider) > 160 || $number === '' || mb_strlen($number) > 80 || mb_strlen($prefix) > 40 || mb_strlen($cufe) > 160) $error = 'Completa el proveedor y número fiscal, y verifica sus longitudes.';
    elseif (!preg_match('/^[A-Z]{3}$/', $currency) || (externalFiscalCurrencyMinorUnits()[$currency] ?? null) === null && $legacy_currency_scale === null) $error = 'Selecciona una moneda ISO 4217 vigente con precisión decimal definida.';
    elseif (!$valid_date($issue_date) || ($due_date !== '' && !$valid_date($due_date))) $error = 'Las fechas no tienen un formato válido.';
    elseif (externalFiscalAmountGreaterThan($amounts['outstanding_amount'], $amounts['total_amount'])) $error = 'El saldo pendiente no puede superar el total registrado.';
    elseif ($kind === 'invoice' && $related_id > 0) $error = 'Solo las notas crédito o débito pueden relacionarse con una factura externa.';
    elseif ($kind !== 'invoice' && !$related_id) $error = 'Vincula la nota crédito o débito con la factura externa relacionada.';
    elseif ($related_id > 0 && $document_id > 0 && $related_id === $document_id) $error = 'Un documento no puede relacionarse consigo mismo.';

    if ($error === '' && $related_id) {
        $related_query = mysqli_query($mysqli, "SELECT external_fiscal_document_id, document_kind FROM external_fiscal_documents WHERE external_fiscal_document_id = $related_id AND invoice_id = $invoice_id AND client_id = $client_id LIMIT 1");
        $related = $related_query ? mysqli_fetch_assoc($related_query) : null;
        if (!$related || $related['document_kind'] !== 'invoice') $error = 'El documento relacionado debe ser una factura externa de la misma operación y cliente.';
    }

    $file_fields = [
        'pdf_file_id' => ['pdf'],
        'xml_file_id' => ['xml'],
        'validation_file_id' => ['pdf', 'xml', 'json'],
    ];
    $file_ids = [];
    foreach ($file_fields as $field => $extensions) {
        $file_ids[$field] = intval($_POST[$field] ?? 0);
        if ($error === '' && !externalFiscalFileOwnedByClient($file_ids[$field], $client_id, $extensions)) $error = 'Uno de los adjuntos no pertenece a este cliente o tiene un tipo de archivo no permitido.';
    }

    if ($error !== '') {
        flashAlert(escapeHtml($error), 'error');
        redirect("invoice.php?invoice_id=$invoice_id");
    }

    $provider_sql = escapeSql($provider);
    $prefix_sql = $prefix === '' ? 'NULL' : "'" . escapeSql($prefix) . "'";
    $cufe_sql = $cufe === '' ? 'NULL' : "'" . escapeSql($cufe) . "'";
    $due_sql = $due_date === '' ? 'NULL' : "'" . escapeSql($due_date) . "'";
    $related_sql = $related_id ? $related_id : 'NULL';
    $notes_sql = $notes === '' ? 'NULL' : "'" . escapeSql(mb_substr($notes, 0, 10000)) . "'";
    $file_sql = [];
    foreach ($file_ids as $field => $file_id) $file_sql[$field] = $file_id ?: 'NULL';

    $fields_sql = "client_id = $client_id, invoice_id = $invoice_id, related_external_document_id = $related_sql,
        document_kind = '" . escapeSql($kind) . "', provider_name = '$provider_sql', fiscal_prefix = $prefix_sql,
        fiscal_number = '" . escapeSql($number) . "', cufe = $cufe_sql, issue_date = '" . escapeSql($issue_date) . "', due_date = $due_sql,
        currency_code = '" . escapeSql($currency) . "', subtotal = '{$amounts['subtotal']}', discount_amount = '{$amounts['discount_amount']}',
        tax_amount = '{$amounts['tax_amount']}', withholding_amount = '{$amounts['withholding_amount']}', total_amount = '{$amounts['total_amount']}',
        outstanding_amount = '{$amounts['outstanding_amount']}', external_status = '" . escapeSql($status) . "', pdf_file_id = {$file_sql['pdf_file_id']},
        xml_file_id = {$file_sql['xml_file_id']}, validation_file_id = {$file_sql['validation_file_id']}, notes = $notes_sql";

    if ($existing) {
        mysqli_query($mysqli, "UPDATE external_fiscal_documents SET $fields_sql WHERE external_fiscal_document_id = $document_id AND client_id = $client_id AND invoice_id = $invoice_id");
        $saved_id = $document_id;
        $action = 'Edit';
    } else {
        mysqli_query($mysqli, "INSERT INTO external_fiscal_documents SET $fields_sql, created_by = " . intval($session_user_id));
        $saved_id = mysqli_insert_id($mysqli);
        $action = 'Create';
    }
    if (!empty($mysqli->error)) {
        logApp('External fiscal document', 'error', 'Could not save manually entered external document: ' . $mysqli->error);
        flashAlert('No se pudo guardar. Revisa que la migración de base de datos esté aplicada.', 'error');
        redirect("invoice.php?invoice_id=$invoice_id");
    }

    logAudit('External Fiscal Document', $action, escapeSql("$session_name recorded external $kind $prefix$number for internal reference " . billingNumber('invoice', $invoice)), $client_id, $saved_id);
    flashAlert('Se guardó el registro manual del documento externo. El estado no fue verificado automáticamente.');
    redirect("invoice.php?invoice_id=$invoice_id#external-fiscal-documents");
}
