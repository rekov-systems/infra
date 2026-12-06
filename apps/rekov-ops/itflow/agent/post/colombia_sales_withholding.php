<?php

/* Internal ledger for actual customer-certified sales withholdings. */
defined('FROM_POST_HANDLER') || die("Direct file access is not allowed");

if (isset($_POST['add_colombia_sales_withholding'])) {
    validateCSRFToken();
    enforceBillingMoney('withholding');
    $invoice_id = intval($_POST['invoice_id'] ?? 0);
    $invoice = billingRow('invoice', $invoice_id);
    if (!$invoice) billingNotFound('invoice');
    $client_id = intval($invoice['client_id']);
    enforceClientAccess();

    try { $entry = colombiaSalesWithholdingInput($_POST); }
    catch (InvalidArgumentException $e) {
        flashAlert(escapeHtml($e->getMessage()), 'error');
        redirect("invoice.php?invoice_id=$invoice_id");
    }
    if (($invoice['invoice_currency_code'] ?? '') !== 'COP'
        || intval($invoice['invoice_jcflow_document_id'] ?? 0) < 1
        || intval($invoice['invoice_jcflow_state_code'] ?? 0) !== 2) {
        flashAlert('Solo se pueden registrar retenciones de una factura COP aceptada por la DIAN mediante JCFlow.', 'error');
        redirect("invoice.php?invoice_id=$invoice_id");
    }

    mysqli_begin_transaction($mysqli);
    try {
        $locked = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT invoice_amount, invoice_client_id, invoice_currency_code, invoice_jcflow_document_id,
            invoice_jcflow_state_code FROM invoices WHERE invoice_id = $invoice_id FOR UPDATE"));
        if (!$locked || intval($locked['invoice_client_id']) !== $client_id || $locked['invoice_currency_code'] !== 'COP'
            || intval($locked['invoice_jcflow_document_id']) < 1 || intval($locked['invoice_jcflow_state_code']) !== 2) {
            throw new RuntimeException('La factura dejó de cumplir los requisitos para registrar la retención.');
        }
        $file_id = intval($entry['file_id']);
        $file = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT file_id FROM files WHERE file_id = $file_id
            AND file_client_id = $client_id AND file_archived_at IS NULL AND file_ext IN ('pdf','png','jpg','jpeg') LIMIT 1"));
        if (!$file) throw new RuntimeException('El soporte seleccionado no pertenece a los archivos vigentes de este cliente.');

        $cash = floatval(mysqli_fetch_row(mysqli_query($mysqli, "SELECT COALESCE(SUM(payment_amount),0) FROM payments WHERE payment_invoice_id = $invoice_id"))[0]);
        $already_reported = floatval(mysqli_fetch_row(mysqli_query($mysqli, "SELECT COALESCE(SUM(withheld_amount),0) FROM colombia_sales_withholdings
            WHERE invoice_id = $invoice_id AND status <> 'rejected'"))[0]);
        $available = round(floatval($locked['invoice_amount']) - $cash - $already_reported, 2);
        if ($entry['amount'] > $available) throw new RuntimeException('El valor supera el saldo después de pagos y certificados ya registrados.');

        $stmt = mysqli_prepare($mysqli, "INSERT INTO colombia_sales_withholdings
            (invoice_id,client_id,withholding_type,certificate_number,withholding_date,taxable_base,rate_percent,withheld_amount,file_id,status,notes,created_by)
            VALUES (?,?,?,?,?,?,?,?,?,'reported',NULLIF(?,''),?)");
        if (!$stmt) throw new RuntimeException('No fue posible preparar el registro del certificado.');
        $type = $entry['type']; $certificate = $entry['certificate']; $date = $entry['date'];
        $base = $entry['base']; $rate = $entry['rate']; $amount = $entry['amount']; $notes = $entry['notes'];
        mysqli_stmt_bind_param($stmt, 'iisssdddisi', $invoice_id, $client_id, $type, $certificate, $date,
            $base, $rate, $amount, $file_id, $notes, $session_user_id);
        if (!mysqli_stmt_execute($stmt)) {
            if (mysqli_errno($mysqli) === 1062) throw new RuntimeException('Ese certificado ya está registrado para este tipo y factura.');
            throw new RuntimeException('No fue posible guardar el certificado.');
        }
        mysqli_query($mysqli, "INSERT INTO history SET history_status = 'Retention reported', history_description = 'Customer withholding certificate recorded for review', history_invoice_id = $invoice_id");
        logAudit('Invoice', 'Withholding', 'Customer tax withholding certificate recorded for review', $client_id, $invoice_id);
        mysqli_commit($mysqli);
        flashAlert('Certificado registrado y pendiente de revisión. No se ha contado como efectivo ni pago aplicado.');
    } catch (Throwable $e) {
        mysqli_rollback($mysqli);
        flashAlert(escapeHtml($e->getMessage()), 'error');
    }
    redirect("invoice.php?invoice_id=$invoice_id");
}

if (isset($_POST['review_colombia_sales_withholding']) || isset($_POST['reject_colombia_sales_withholding'])) {
    validateCSRFToken();
    enforceBillingMoney('withholding');
    $withholding_id = intval($_POST['withholding_id'] ?? 0);
    $entry = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT w.*, i.invoice_client_id FROM colombia_sales_withholdings w
        JOIN invoices i ON i.invoice_id = w.invoice_id WHERE w.withholding_id = $withholding_id LIMIT 1"));
    if (!$entry) { flashAlert('No se encontró el certificado.', 'error'); redirect(); }
    $invoice_id = intval($entry['invoice_id']);
    $client_id = intval($entry['invoice_client_id']);
    enforceClientAccess();
    if ($entry['status'] !== 'reported') {
        flashAlert('Solo se pueden revisar certificados pendientes.', 'error');
        redirect("invoice.php?invoice_id=$invoice_id");
    }
    $action = isset($_POST['review_colombia_sales_withholding']) ? 'verified' : 'rejected';
    $note = trim((string) ($_POST['review_note'] ?? ''));
    if (mb_strlen($note) > 1000 || ($action === 'rejected' && $note === '')) {
        flashAlert('Escribe un motivo de rechazo de hasta 1.000 caracteres.', 'error');
        redirect("invoice.php?invoice_id=$invoice_id");
    }

    mysqli_begin_transaction($mysqli);
    try {
        // Keep a consistent lock order (invoice, then certificate) with certificate creation.
        $invoice = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT invoice_amount, invoice_currency_code, invoice_jcflow_document_id,
            invoice_jcflow_state_code FROM invoices WHERE invoice_id = $invoice_id FOR UPDATE"));
        $locked = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT status FROM colombia_sales_withholdings WHERE withholding_id = $withholding_id AND invoice_id = $invoice_id FOR UPDATE"));
        if (!$locked || $locked['status'] !== 'reported') throw new RuntimeException('El certificado ya fue procesado por otra persona.');
        if ($action === 'verified') {
            if (!$invoice || $invoice['invoice_currency_code'] !== 'COP' || intval($invoice['invoice_jcflow_document_id']) < 1
                || intval($invoice['invoice_jcflow_state_code']) !== 2) throw new RuntimeException('La factura ya no está aceptada por JCFlow/DIAN.');
            $cash = floatval(mysqli_fetch_row(mysqli_query($mysqli, "SELECT COALESCE(SUM(payment_amount),0) FROM payments WHERE payment_invoice_id = $invoice_id"))[0]);
            $other = floatval(mysqli_fetch_row(mysqli_query($mysqli, "SELECT COALESCE(SUM(withheld_amount),0) FROM colombia_sales_withholdings
                WHERE invoice_id = $invoice_id AND status = 'verified'"))[0]);
            if ($cash + $other + floatval($entry['withheld_amount']) > floatval($invoice['invoice_amount']) + 0.005) {
                throw new RuntimeException('Los pagos y retenciones verificadas ya cubren ese valor de la factura.');
            }
        }
        $stmt = mysqli_prepare($mysqli, "UPDATE colombia_sales_withholdings SET status=?, reviewed_by=?, reviewed_at=NOW(), review_note=NULLIF(?, '')
            WHERE withholding_id=? AND status='reported'");
        if (!$stmt) throw new RuntimeException('No se pudo preparar la revisión del certificado.');
        mysqli_stmt_bind_param($stmt, 'sisi', $action, $session_user_id, $note, $withholding_id);
        if (!mysqli_stmt_execute($stmt) || mysqli_affected_rows($mysqli) !== 1) throw new RuntimeException('No se pudo guardar la revisión.');
        $new_status = updateInvoiceStatusFromPayments($invoice_id);
        mysqli_query($mysqli, "INSERT INTO history SET history_status = 'Withholding $action', history_description = 'Customer withholding certificate reviewed', history_invoice_id = $invoice_id");
        logAudit('Invoice', 'Withholding', "Customer withholding certificate $action", $client_id, $invoice_id);
        mysqli_commit($mysqli);
        if ($action === 'verified' && $new_status === 'Paid') triggerCustomAction('invoice_pay', $invoice_id);
        flashAlert($action === 'verified' ? 'Certificado verificado y aplicado al saldo; no se registró como efectivo.' : 'Certificado rechazado; el saldo no cambió.');
    } catch (Throwable $e) {
        mysqli_rollback($mysqli);
        flashAlert(escapeHtml($e->getMessage()), 'error');
    }
    redirect("invoice.php?invoice_id=$invoice_id");
}
