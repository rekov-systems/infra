<?php

require_once '../../../includes/modal_header.php';
enforceUserPermission('module_sales', 2);
$contract = contractRow(intval($_GET['id'] ?? 0));
if ($contract) {
    $client_id = intval($contract['contract_client_id']);
    enforceClientAccess();
}
$contacts = [];
$recurring = null;
$recurring_items = [];
if ($contract) {
    $recurring = contractRecurringRow($contract);
    if ($recurring) $recurring_items = billingItems('recurring', intval($recurring['recurring_invoice_id']));
    $result = mysqli_query($mysqli, "SELECT contact_id, contact_name, contact_title, contact_email, contact_primary, contact_billing
        FROM contacts WHERE contact_client_id = " . intval($contract['contract_client_id']) . " AND contact_archived_at IS NULL
        ORDER BY contact_primary DESC, contact_billing DESC, contact_name");
    while ($result && ($contact = mysqli_fetch_assoc($result))) $contacts[] = $contact;
}
ob_start();
?>
<div class="modal-header bg-dark">
    <h5 class="modal-title"><i class="fas fa-file-signature me-2"></i>Crear otrosí al contrato</h5>
    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Cerrar"></button>
</div>
<?php if (!$contract || $contract['contract_status'] !== 'Active') { ?>
    <div class="modal-body"><div class="alert alert-warning mb-0">El contrato debe estar activo para crear un otrosí. Los borradores se envían a firma desde el flujo normal del contrato.</div></div>
<?php } else { ?>
<form action="post.php" method="post" autocomplete="off">
    <input type="hidden" name="csrf_token" value="<?= $_SESSION['csrf_token'] ?>">
    <input type="hidden" name="contract_id" value="<?= intval($contract['contract_id']) ?>">
    <div class="modal-body">
        <div class="alert alert-info">El contrato firmado se conserva intacto. El cliente y Rekov firmarán este documento separado; el cambio entra en vigor en la fecha indicada después de ambas firmas.</div>
        <div class="row g-3">
            <div class="col-md-8"><label class="form-label">Título del cambio</label><input class="form-control" name="amendment_title" maxlength="255" required placeholder="Ej. Ampliación de soporte y actualización de tarifa"></div>
            <div class="col-md-4"><label class="form-label">Fecha de vigencia</label><input class="form-control" type="date" name="effective_date" value="<?= date('Y-m-d') ?>" required></div>
            <?php if ($recurring && $recurring_items) { ?>
                <div class="col-12"><label class="form-label">Concepto recurrente que cambiará</label><select class="form-select" name="recurring_item_id"><option value="0">No actualizar una línea recurrente</option><?php foreach ($recurring_items as $line) { ?><option value="<?= intval($line['item_id']) ?>"><?= escapeHtml($line['item_name']) ?> · <?= escapeHtml(billingMoney($line['item_price'], $recurring['recurring_invoice_currency_code'] ?? '')) ?> por unidad</option><?php } ?></select><div class="form-text">Si seleccionas una línea, su precio unitario se actualizará para la primera factura recurrente con fecha de cobro igual o posterior a la vigencia y después de ambas firmas. Las facturas ya generadas no cambian.</div></div>
            <?php } else { ?><input type="hidden" name="recurring_item_id" value="0"><?php } ?>
            <div class="col-md-6"><label class="form-label">Precio anterior (por unidad si vinculas una línea)</label><input class="form-control" type="number" name="previous_price" min="0" step="0.01" required></div>
            <div class="col-md-6"><label class="form-label">Precio acordado (por unidad si vinculas una línea)</label><input class="form-control" type="number" name="new_price" min="0" step="0.01" required></div>
            <div class="col-12"><label class="form-label">Periodicidad o unidad del precio</label><input class="form-control" name="price_frequency" maxlength="80" required placeholder="Mensual, por hora, por proyecto, pago único…"></div>
            <div class="col-md-6"><label class="form-label">Alcance anterior</label><textarea class="form-control" name="previous_scope" rows="4" maxlength="12000" required><?= escapeHtml($contract['contract_details'] ?? '') ?></textarea></div>
            <div class="col-md-6"><label class="form-label">Nuevo alcance acordado</label><textarea class="form-control" name="new_scope" rows="4" maxlength="12000" required></textarea></div>
            <div class="col-12"><label class="form-label">Motivo y condiciones adicionales</label><textarea class="form-control" name="reason" rows="3" maxlength="12000"></textarea></div>
            <div class="col-md-6"><label class="form-label">Contacto que recibirá el otrosí</label><select class="form-select" name="contact_id"><option value="0">Ingresar nombre y correo abajo</option><?php foreach ($contacts as $contact) { ?><option value="<?= intval($contact['contact_id']) ?>" <?= empty($contact['contact_email']) ? 'disabled' : '' ?>><?= escapeHtml($contact['contact_name'] . ($contact['contact_title'] ? ' · ' . $contact['contact_title'] : '') . ($contact['contact_email'] ? ' · ' . $contact['contact_email'] : ' · Sin correo')) ?></option><?php } ?></select></div>
            <div class="col-md-3"><label class="form-label">Nombre del firmante</label><input class="form-control" name="to_name" maxlength="200"></div>
            <div class="col-md-3"><label class="form-label">Correo del firmante</label><input class="form-control" type="email" name="to_email" maxlength="255"></div>
        </div>
        <p class="small text-body-secondary mt-3 mb-0">La moneda será la registrada para el cliente. Verifica precio, impuestos aplicables, identidad y facultades del firmante antes de enviar.</p>
    </div>
    <div class="modal-footer"><button type="submit" name="send_contract_amendment" class="btn btn-primary"><i class="fas fa-paper-plane me-2"></i>Revisar y enviar a firma</button><button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancelar</button></div>
</form>
<?php } ?>
<?php require_once '../../../includes/modal_footer.php'; ?>
