<?php

require_once '../../../includes/modal_header.php';
enforceUserPermission('module_sales', 2);

$invoice_id = intval($_GET['invoice_id'] ?? 0);
$invoice = billingRow('invoice', $invoice_id);
if (!$invoice) exit(json_encode(['error' => 'No se encontró el registro comercial.']));
$client_id = intval($invoice['client_id']);
enforceClientAccess();
$document_id = intval($_GET['document_id'] ?? 0);
$document = null;
if ($document_id) {
    $document_result = mysqli_query($mysqli, "SELECT * FROM external_fiscal_documents WHERE external_fiscal_document_id = $document_id AND invoice_id = $invoice_id AND client_id = $client_id LIMIT 1");
    $document = $document_result ? mysqli_fetch_assoc($document_result) : null;
    if (!$document) exit(json_encode(['error' => 'No se encontró el documento externo.']));
}
$files = externalFiscalFilesForClient($client_id);
$related_documents = externalFiscalDocumentsForInvoice($invoice_id);
$currency_minor_units = externalFiscalCurrencyMinorUnits();
$selected_currency = strtoupper((string) ($document['currency_code'] ?? $invoice['invoice_currency_code']));
$selected_currency_is_legacy = !array_key_exists($selected_currency, $currency_minor_units);
if ($selected_currency_is_legacy) $currency_minor_units[$selected_currency] = 2;
ksort($currency_minor_units);
$external_amount_fields = ['subtotal', 'discount_amount', 'tax_amount', 'withholding_amount', 'total_amount', 'outstanding_amount'];
$has_legacy_amount_precision = false;
if ($document && !$selected_currency_is_legacy) {
    foreach ($external_amount_fields as $field) {
        if (externalFiscalNormalizeAmount($document[$field], $selected_currency) === null) $has_legacy_amount_precision = true;
    }
}

ob_start();
?>
<div class="modal-header bg-dark">
    <h5 class="modal-title"><i class="fas fa-file-invoice me-2"></i><?= $document ? 'Editar documento fiscal externo' : 'Registrar documento fiscal externo' ?></h5>
    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Cerrar"></button>
</div>
<form action="post.php" method="post" autocomplete="off">
    <input type="hidden" name="csrf_token" value="<?= $_SESSION['csrf_token'] ?>">
    <input type="hidden" name="invoice_id" value="<?= $invoice_id ?>">
    <input type="hidden" name="external_fiscal_document_id" value="<?= $document_id ?>">
    <div class="modal-body">
        <div class="alert alert-info py-2">Registro manual de un documento emitido fuera de ITFlow. Adjuntar un archivo no verifica su validez ni su estado ante la DIAN.</div>
        <?php if ($has_legacy_amount_precision) { ?><div class="alert alert-warning py-2">Este registro histórico tiene importes con más decimales que la precisión actual de <?= escapeHtml($selected_currency) ?>. Se conservarán sin cambios; si modificas esos valores, deberán cumplir la precisión vigente.</div><?php } ?>
        <div class="row g-3">
            <div class="col-md-6"><label class="form-label">Tipo de documento</label><select class="form-select" name="document_kind" required <?= $document ? 'disabled' : '' ?>>
                <?php foreach (['invoice' => 'Factura electrónica externa', 'credit_note' => 'Nota crédito externa', 'debit_note' => 'Nota débito externa'] as $value => $label) { ?><option value="<?= $value ?>" <?= ($document['document_kind'] ?? 'invoice') === $value ? 'selected' : '' ?>><?= $label ?></option><?php } ?>
            </select><?php if ($document) { ?><input type="hidden" name="document_kind" value="<?= escapeHtml($document['document_kind']) ?>"><div class="form-text">El tipo queda fijo al registrar el documento para conservar sus relaciones.</div><?php } ?></div>
            <div class="col-md-6"><label class="form-label">Proveedor externo</label><input class="form-control" name="provider_name" maxlength="160" value="<?= escapeHtml($document['provider_name'] ?? '') ?>" required></div>
            <div class="col-md-4"><label class="form-label">Prefijo</label><input class="form-control" name="fiscal_prefix" maxlength="40" value="<?= escapeHtml($document['fiscal_prefix'] ?? '') ?>"></div>
            <div class="col-md-8"><label class="form-label">Número fiscal</label><input class="form-control" name="fiscal_number" maxlength="80" value="<?= escapeHtml($document['fiscal_number'] ?? '') ?>" required></div>
            <div class="col-12"><label class="form-label">CUFE / identificador fiscal</label><input class="form-control font-monospace" name="cufe" maxlength="160" value="<?= escapeHtml($document['cufe'] ?? '') ?>"></div>
            <div class="col-md-6"><label class="form-label">Factura externa relacionada (solo para notas crédito o débito)</label><select class="form-select" name="related_external_document_id"><option value="">Sin seleccionar</option><?php foreach ($related_documents as $related) { $related_id = intval($related['external_fiscal_document_id']); if ($related_id === $document_id) continue; ?><option value="<?= $related_id ?>" <?= intval($document['related_external_document_id'] ?? 0) === $related_id ? 'selected' : '' ?>><?= escapeHtml(trim(($related['fiscal_prefix'] ?? '') . ' ' . $related['fiscal_number'])) ?> · <?= escapeHtml($related['issue_date']) ?></option><?php } ?></select><div class="form-text">Las facturas externas se registran sin documento relacionado.</div></div>
            <div class="col-md-3"><label class="form-label">Fecha de emisión</label><input class="form-control" type="date" name="issue_date" value="<?= escapeHtml($document['issue_date'] ?? date('Y-m-d')) ?>" required></div>
            <div class="col-md-3"><label class="form-label">Vencimiento</label><input class="form-control" type="date" name="due_date" value="<?= escapeHtml($document['due_date'] ?? '') ?>"></div>
            <div class="col-md-3"><label class="form-label" for="external_currency_code">Moneda</label><select class="form-select" id="external_currency_code" name="currency_code" required><?php foreach ($currency_minor_units as $code => $scale) { $currency_name = $currencies_array[$code] ?? $code; $legacy = !array_key_exists($code, externalFiscalCurrencyMinorUnits()); ?><option value="<?= escapeHtml($code) ?>" data-minor-units="<?= intval($scale) ?>" <?= $selected_currency === $code ? 'selected' : '' ?>><?= escapeHtml($code . ' · ' . $currency_name . ($legacy ? ' · código previo' : ' · ' . $scale . ' decimales')) ?></option><?php } ?></select><div class="form-text" id="external-currency-precision">La lista y la cantidad de decimales siguen la lista ISO 4217 vigente de SIX.</div></div>
            <?php foreach (['subtotal' => 'Subtotal', 'discount_amount' => 'Descuentos', 'tax_amount' => 'Impuestos', 'withholding_amount' => 'Retenciones', 'total_amount' => 'Total', 'outstanding_amount' => 'Pendiente de pago'] as $field => $label) { ?>
                <div class="col-md-4"><label class="form-label"><?= $label ?></label><input class="form-control text-end" type="number" min="0" step="any" name="<?= $field ?>" value="<?= escapeHtml($document ? externalFiscalFormatAmount($document[$field], $selected_currency, $selected_currency_is_legacy ? 2 : null) : '0') ?>" required></div>
            <?php } ?>
            <div class="col-md-6"><label class="form-label">Estado indicado en el sistema externo</label><select class="form-select" name="external_status"><?php foreach (['unknown' => 'Sin confirmar', 'issued' => 'Emitida', 'accepted' => 'Aceptada', 'rejected' => 'Rechazada', 'cancelled' => 'Anulada'] as $value => $label) { ?><option value="<?= $value ?>" <?= ($document['external_status'] ?? 'unknown') === $value ? 'selected' : '' ?>><?= $label ?></option><?php } ?></select></div>
            <?php foreach (['pdf_file_id' => ['PDF', ['pdf']], 'xml_file_id' => ['XML', ['xml']], 'validation_file_id' => ['Soporte de validación', ['pdf','xml','json']]] as $field => [$label, $extensions]) { ?>
                <div class="col-md-6"><label class="form-label"><?= $label ?> <span class="text-body-secondary">(sube primero el archivo en Documentos del cliente)</span></label><select class="form-select" name="<?= $field ?>"><option value="">Sin adjunto</option><?php foreach ($files as $file) { if (!in_array(strtolower($file['file_ext']), $extensions, true)) continue; ?><option value="<?= intval($file['file_id']) ?>" <?= intval($document[$field] ?? 0) === intval($file['file_id']) ? 'selected' : '' ?>><?= escapeHtml($file['file_name']) ?> · <?= strtoupper(escapeHtml($file['file_ext'])) ?></option><?php } ?></select></div>
            <?php } ?>
            <div class="col-12"><label class="form-label">Observaciones</label><textarea class="form-control" name="notes" rows="3" maxlength="10000"><?= escapeHtml($document['notes'] ?? '') ?></textarea></div>
        </div>
    </div>
    <div class="modal-footer"><button type="submit" name="save_external_fiscal_document" class="btn btn-primary fw-bold"><i class="fas fa-save me-2"></i>Guardar registro</button><button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancelar</button></div>
</form>
<?php require_once '../../../includes/modal_footer.php'; ?>
