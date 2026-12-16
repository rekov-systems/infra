<?php

require_once '../../../includes/modal_header.php';

$vendor_id = intval($_GET['id'] ?? 0);
$vendor = vendorRow($vendor_id);
if (!$vendor) {
    echo json_encode(['error' => 'That vendor no longer exists.']);
    exit;
}
$client_id = intval($vendor['vendor_client_id']);
vendorEnforce($client_id, 2);

$vendor_form_mode = 'edit';
$vendor_pick_client = false;
$vendor_name = escapeHtml($vendor['vendor_name']);
$vendor_legal_name = escapeHtml($vendor['vendor_legal_name'] ?? '');
$vendor_trade_name = escapeHtml($vendor['vendor_trade_name'] ?? '');
$vendor_address = escapeHtml($vendor['vendor_address'] ?? '');
$vendor_city = escapeHtml($vendor['vendor_city'] ?? '');
$vendor_state = escapeHtml($vendor['vendor_state'] ?? '');
$vendor_zip = escapeHtml($vendor['vendor_zip'] ?? '');
$vendor_country = escapeHtml($vendor['vendor_country'] ?? '');
$vendor_description = escapeHtml($vendor['vendor_description']);
$vendor_account_number = escapeHtml($vendor['vendor_account_number']);
$vendor_code = escapeHtml($vendor['vendor_code']);
$vendor_contact_name = escapeHtml($vendor['vendor_contact_name']);
$vendor_contact_phone_country_code = escapeHtml($vendor['vendor_contact_phone_country_code']);
$vendor_contact_phone = escapeHtml(formatPhoneNumber($vendor['vendor_contact_phone'], $vendor['vendor_contact_phone_country_code'], false));
$vendor_contact_email = escapeHtml($vendor['vendor_contact_email']);
$vendor_phone_country_code = escapeHtml($vendor['vendor_phone_country_code']);
$vendor_phone = escapeHtml(formatPhoneNumber($vendor['vendor_phone'], $vendor['vendor_phone_country_code'], false));
$vendor_extension = escapeHtml($vendor['vendor_extension']);
$vendor_email = escapeHtml($vendor['vendor_email']);
$vendor_website = escapeHtml($vendor['vendor_website']);
$vendor_status_page = escapeHtml($vendor['vendor_status_page']);
$vendor_portal = escapeHtml($vendor['vendor_portal']);
$vendor_hours = escapeHtml($vendor['vendor_hours']);
$vendor_sla = escapeHtml($vendor['vendor_sla']);
$vendor_notes = escapeHtml($vendor['vendor_notes']);
$vendor_favorite = intval($vendor['vendor_favorite']);
$vendor_template_id = intval($vendor['vendor_template_id']);
$vendor_tax_id_number = escapeHtml($vendor['vendor_tax_id_number'] ?? '');
$vendor_tax_id_type = escapeHtml($vendor['vendor_tax_id_type'] ?? '');
$vendor_tax_id_jurisdiction = escapeHtml($vendor['vendor_tax_id_jurisdiction'] ?? '');
$vendor_dian_document_type = escapeHtml($vendor['vendor_dian_document_type'] ?? '');
$vendor_tax_address = escapeHtml($vendor['vendor_tax_address'] ?? '');
$vendor_dian_municipality_code = escapeHtml($vendor['vendor_dian_municipality_code'] ?? '');
$vendor_dian_regime_code = escapeHtml($vendor['vendor_dian_regime_code'] ?? '');
$vendor_economic_activity_ciiu = escapeHtml($vendor['vendor_economic_activity_ciiu'] ?? '');
$vendor_invoice_obligation = (string) ($vendor['vendor_invoice_obligation'] ?? 'unknown');
$vendor_invoice_obligation_basis = escapeHtml($vendor['vendor_invoice_obligation_basis'] ?? '');
$vendor_fiscal_reviewed_at = $vendor['vendor_fiscal_reviewed_at'] ?? null;
$vendor_tag_ids = array_map(function ($tag) {
    return intval($tag['tag_id']);
}, tagsForRecord('vendor', $vendor_id));

ob_start();

?>
<div class="modal-header bg-dark">
    <h5 class="modal-title text-truncate"><i class="fas fa-fw fa-building me-2"></i><?= escapeHtml(rekovT('Edit Vendor')) ?> <span class="fw-normal text-white-50 ms-1"><?= $vendor_name ?></span></h5>
    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="<?= escapeHtml(rekovT('Close')) ?>"></button>
</div>
<form action="post.php" method="post" autocomplete="off">
    <input type="hidden" name="csrf_token" value="<?= $_SESSION['csrf_token'] ?>">
    <input type="hidden" name="vendor_id" value="<?= $vendor_id ?>">

    <div class="modal-body">
        <?php require 'vendor_form.php'; ?>
    </div>
    <div class="modal-footer">
        <button type="submit" name="edit_vendor" class="btn btn-primary fw-bold"><i class="fas fa-check me-2"></i><?= escapeHtml(rekovT('Save')) ?></button>
        <button type="button" class="btn btn-light" data-bs-dismiss="modal"><i class="fas fa-times me-2"></i><?= escapeHtml(rekovT('Cancel')) ?></button>
    </div>
</form>

<?php
require_once '../../../includes/modal_footer.php';
