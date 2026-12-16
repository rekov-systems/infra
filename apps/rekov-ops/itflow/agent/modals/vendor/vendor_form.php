<?php
/*
 * Vendor form fields - shared by vendor_add.php and vendor_edit.php, which set
 * $vendor_form_mode ('add' | 'edit'), $client_id (the vendor's client, 0 for
 * one of ours), $vendor_pick_client (pick the client here - the all-clients
 * list), $vendor_id and the $vendor_* values (escaped, empty for a new vendor)
 * plus $vendor_tag_ids, before including this. Posts what vendorFormSet()
 * (functions/vendor.php) reads.
 *
 * Tabs: Details (name, star, what they are, tags, template), Support (the
 * number to ring, hours, SLA, support email and site, the status page and
 * the portal cases are opened in), Account (the account
 * number and PIN they ask for, the account manager) and Notes. A new vendor
 * can start from a template, which fills every field in.
 *
 * Should not be accessed directly.
 */

isset($mysqli) || die("Direct file access is not allowed");

$client_options = [];
if (!empty($vendor_pick_client)) {
    $sql = mysqli_query($mysqli, "SELECT client_id, client_name, client_abbreviation FROM clients WHERE client_archived_at IS NULL" . clientNotLeadSql() . clientScopeSql('clients.client_id') . " ORDER BY client_name ASC");
    while ($row = mysqli_fetch_assoc($sql)) {
        $client_options[] = $row;
    }
}

// Templates, and for a new vendor what each one fills in
$template_options = [];
$template_fields = [];
$sql = mysqli_query($mysqli, "SELECT * FROM vendor_templates WHERE vendor_template_archived_at IS NULL OR vendor_template_id = " . intval($vendor_template_id) . " ORDER BY vendor_template_name ASC");
while ($row = mysqli_fetch_assoc($sql)) {
    $template_options[] = $row;
    if ($vendor_form_mode === 'add') {
        $template_fields[intval($row['vendor_template_id'])] = vendorTemplateFormFields($row);
    }
}

$form_id = 'vendorForm' . ($vendor_form_mode === 'edit' ? $vendor_id : 'New');
$vendor_localization = settingsLocalizationArrays();

?>

<ul class="nav nav-pills nav-fill flex-nowrap overflow-auto mb-3 itflow-asset-form-tabs" role="tablist">
    <li class="nav-item">
        <a class="nav-link active" data-bs-toggle="pill" href="#<?= $form_id ?>Details"><i class="fas fa-fw fa-building me-2 d-none d-lg-inline"></i><?= escapeHtml(rekovT('Details')) ?></a>
    </li>
    <li class="nav-item">
        <a class="nav-link" data-bs-toggle="pill" href="#<?= $form_id ?>Support"><i class="fas fa-fw fa-headset me-2 d-none d-lg-inline"></i><?= escapeHtml(rekovT('Support')) ?></a>
    </li>
    <li class="nav-item">
        <a class="nav-link" data-bs-toggle="pill" href="#<?= $form_id ?>Account"><i class="fas fa-fw fa-id-card me-2 d-none d-lg-inline"></i><?= escapeHtml(rekovT('Account')) ?></a>
    </li>
    <li class="nav-item">
        <a class="nav-link" data-bs-toggle="pill" href="#<?= $form_id ?>Fiscal"><i class="fas fa-fw fa-file-invoice me-2 d-none d-lg-inline"></i><?= escapeHtml(rekovT('Fiscal profile')) ?></a>
    </li>
    <li class="nav-item">
        <a class="nav-link" data-bs-toggle="pill" href="#<?= $form_id ?>Notes"><i class="fas fa-fw fa-sticky-note me-2 d-none d-lg-inline"></i><?= escapeHtml(rekovT('Notes')) ?></a>
    </li>
</ul>

<div class="tab-content" id="<?= $form_id ?>">

<!-- Who they are -->
<div class="tab-pane fade show active" id="<?= $form_id ?>Details">
    <div class="row g-3">
        <?php if ($vendor_form_mode === 'add' && $template_options) { ?>
            <div class="col-12">
                <label class="form-label"><?= escapeHtml(rekovT('Start from a template')) ?></label>
                <div class="input-group">
                    <span class="input-group-text"><i class="fas fa-fw fa-puzzle-piece"></i></span>
                    <select class="form-select select2" name="vendor_template_id" data-vendor-template <?= !empty($vendor_template_focus) ? 'autofocus' : '' ?>>
                        <option value="0"><?= escapeHtml(rekovT('- Blank vendor -')) ?></option>
                        <?php foreach ($template_options as $template_option) {
                            $template_option_id = intval($template_option['vendor_template_id']); ?>
                            <option value="<?= $template_option_id ?>" <?= intval($vendor_template_id) === $template_option_id ? 'selected' : '' ?><?= selectOptionVendor($template_option['vendor_template_name'], $template_option['vendor_template_description']) ?>><?= escapeHtml($template_option['vendor_template_name']) ?></option>
                        <?php } ?>
                    </select>
                </div>
                <div class="form-text">Fills in their support line, hours and site - then add this client's account number and PIN.</div>
            </div>
        <?php } ?>
        <?php if (!empty($vendor_pick_client)) { ?>
            <div class="col-12">
                <label class="form-label"><?= escapeHtml(rekovT('Client')) ?> <strong class="text-danger">*</strong></label>
                <div class="input-group">
                    <span class="input-group-text"><i class="fas fa-fw fa-user"></i></span>
                    <select class="form-select select2" name="client_id" required>
                        <option value=""><?= escapeHtml(rekovT('- Select a client -')) ?></option>
                        <?php foreach ($client_options as $client_option) { ?>
                            <option value="<?= intval($client_option['client_id']) ?>"<?= selectOptionClient($client_option['client_id'], $client_option['client_name'], $client_option['client_abbreviation'] ?? '') ?>><?= escapeHtml($client_option['client_name']) ?></option>
                        <?php } ?>
                    </select>
                </div>
            </div>
        <?php } ?>
        <div class="col-md-8">
            <label class="form-label"><?= escapeHtml(rekovT('Name')) ?> <strong class="text-danger">*</strong></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-building"></i></span>
                <input type="text" class="form-control" name="name" placeholder="Comcast Business, Dell, Meridian Dental" maxlength="200" value="<?= $vendor_name ?>" required <?= $vendor_form_mode === 'edit' || !empty($vendor_template_focus) ? '' : 'autofocus' ?>>
            </div>
        </div>
        <div class="col-md-4">
            <label class="form-label d-none d-md-block">&nbsp;</label>
            <div class="form-check form-switch mt-md-2">
                <input class="form-check-input" type="checkbox" role="switch" name="favorite" value="1" id="<?= $form_id ?>Favorite" <?= $vendor_favorite ? 'checked' : '' ?>>
                <label class="form-check-label" for="<?= $form_id ?>Favorite"><i class="fas fa-star text-warning me-1"></i><?= escapeHtml(rekovT('Starred')) ?></label>
            </div>
        </div>
        <div class="col-md-6">
            <label class="form-label">Razón social / nombre legal</label>
            <input type="text" class="form-control" name="legal_name" maxlength="255" value="<?= $vendor_legal_name ?>" autocomplete="organization">
        </div>
        <div class="col-md-6">
            <label class="form-label">Nombre comercial</label>
            <input type="text" class="form-control" name="trade_name" maxlength="255" value="<?= $vendor_trade_name ?>" autocomplete="organization">
        </div>
        <div class="col-12">
            <label class="form-label">Dirección registrada</label>
            <input type="text" class="form-control" name="address" maxlength="500" value="<?= $vendor_address ?>" autocomplete="street-address">
        </div>
        <div class="col-md-4">
            <label class="form-label">Ciudad</label>
            <input type="text" class="form-control" name="city" maxlength="200" value="<?= $vendor_city ?>" autocomplete="address-level2">
        </div>
        <div class="col-md-4">
            <label class="form-label">Departamento / estado / provincia</label>
            <input type="text" class="form-control" name="state" maxlength="200" value="<?= $vendor_state ?>" autocomplete="address-level1">
        </div>
        <div class="col-md-4">
            <label class="form-label">Código postal</label>
            <input type="text" class="form-control" name="zip" maxlength="40" value="<?= $vendor_zip ?>" autocomplete="postal-code">
        </div>
        <div class="col-md-6">
            <label class="form-label"><?= escapeHtml(rekovT('Country')) ?></label>
            <select class="form-select select2" name="country" autocomplete="country-name">
                <option value=""><?= escapeHtml(rekovT('- Select a country -')) ?></option>
                <?php foreach ($vendor_localization['countries'] as $country_name) { ?>
                    <option value="<?= escapeHtml($country_name) ?>" data-iso2="<?= escapeHtml($vendor_localization['country_iso2'][$country_name] ?? '') ?>" <?= $vendor_country === $country_name ? 'selected' : '' ?>><?= escapeHtml($country_name) ?></option>
                <?php } ?>
                <?php if ($vendor_country !== '' && !in_array($vendor_country, $vendor_localization['countries'], true)) { ?>
                    <option value="<?= $vendor_country ?>" selected><?= $vendor_country ?> · legado</option>
                <?php } ?>
            </select>
        </div>
        <div class="col-12">
            <label class="form-label"><?= escapeHtml(rekovT('Description')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-align-left"></i></span>
                <input type="text" class="form-control" name="description" placeholder="Primary internet circuit, practice management software" maxlength="200" value="<?= $vendor_description ?>">
            </div>
        </div>
        <div class="col-12">
            <label class="form-label"><?= escapeHtml(rekovT('Tags')) ?></label>
            <input type="hidden" name="tags_form" value="1">
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-tags"></i></span>
                <select class="form-select select2" name="tags[]" data-placeholder="ISP, Telecom, Software, Hardware" multiple<?= !empty($session_is_admin) ? ' data-tags="true"' : '' ?>>
                    <?= tagOptionsHtml('vendor', $vendor_tag_ids) ?>
                </select>
            </div>
        </div>
        <?php if ($vendor_form_mode === 'edit' && $template_options) { ?>
            <div class="col-12">
                <label class="form-label"><?= escapeHtml(rekovT('Based on template')) ?></label>
                <div class="input-group">
                    <span class="input-group-text"><i class="fas fa-fw fa-puzzle-piece"></i></span>
                    <select class="form-select select2" name="vendor_template_id">
                        <option value="0"><?= escapeHtml(rekovT('- None -')) ?></option>
                        <?php foreach ($template_options as $template_option) {
                            $template_option_id = intval($template_option['vendor_template_id']); ?>
                            <option value="<?= $template_option_id ?>" <?= intval($vendor_template_id) === $template_option_id ? 'selected' : '' ?><?= selectOptionVendor($template_option['vendor_template_name'], $template_option['vendor_template_description']) ?>><?= escapeHtml($template_option['vendor_template_name']) ?></option>
                        <?php } ?>
                    </select>
                </div>
            </div>
        <?php } elseif ($vendor_form_mode === 'edit') { ?>
            <input type="hidden" name="vendor_template_id" value="<?= intval($vendor_template_id) ?>">
        <?php } ?>
    </div>
    <?php if ($vendor_form_mode === 'edit') { ?>
        <p class="text-body-secondary small text-end mt-3 mb-0">Vendor ID <span class="font-monospace"><?= $vendor_id ?></span></p>
    <?php } ?>
</div>

<!-- How to reach support -->
<div class="tab-pane fade" id="<?= $form_id ?>Support">
    <div class="row g-3">
        <div class="col-md-8">
            <label class="form-label"><?= escapeHtml(rekovT('Support phone')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-phone"></i></span>
                <input type="hidden" name="phone_country_code" value="<?= $vendor_phone_country_code ?>">
                <input type="tel" class="form-control" name="phone" value="<?= $vendor_phone ?>" placeholder="Phone number" maxlength="200" data-itflow-phone="phone_country_code">
            </div>
        </div>
        <div class="col-md-4">
            <label class="form-label"><?= escapeHtml(rekovT('Extension / option')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-hashtag"></i></span>
                <input type="text" class="form-control" name="extension" value="<?= $vendor_extension ?>" placeholder="ext." maxlength="200" inputmode="numeric">
            </div>
        </div>
        <div class="col-md-6">
            <label class="form-label"><?= escapeHtml(rekovT('Support hours')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-clock"></i></span>
                <input type="text" class="form-control" name="hours" placeholder="24/7, Mon-Fri 8-6 ET" maxlength="200" value="<?= $vendor_hours ?>">
            </div>
        </div>
        <div class="col-md-6">
            <label class="form-label"><?= escapeHtml(rekovT('SLA')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-handshake"></i></span>
                <input type="text" class="form-control" name="sla" placeholder="4 hour response, next business day" maxlength="200" value="<?= $vendor_sla ?>">
            </div>
        </div>
        <div class="col-12">
            <label class="form-label"><?= escapeHtml(rekovT('Support email')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-envelope"></i></span>
                <input type="email" class="form-control" name="email" placeholder="support@vendor.com" maxlength="200" value="<?= $vendor_email ?>">
            </div>
        </div>
        <div class="col-12">
            <label class="form-label"><?= escapeHtml(rekovT('Support site')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-globe"></i></span>
                <input type="text" inputmode="url" class="form-control" name="website" placeholder="support.vendor.com" maxlength="200" value="<?= $vendor_website ?>">
            </div>
        </div>
        <div class="col-md-6">
            <label class="form-label"><?= escapeHtml(rekovT('Status page')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-heartbeat"></i></span>
                <input type="text" class="form-control" name="status_page" placeholder="status.vendor.com" maxlength="200" value="<?= $vendor_status_page ?>">
            </div>
        </div>
        <div class="col-md-6">
            <label class="form-label"><?= escapeHtml(rekovT('Support portal')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-door-open"></i></span>
                <input type="text" class="form-control" name="portal" placeholder="Where cases are opened" maxlength="200" value="<?= $vendor_portal ?>">
            </div>
        </div>
        <div class="col-12">
            <div class="form-text mt-0">Where they post outages, and where you sign in to open a case.</div>
        </div>
    </div>
</div>

<!-- What they ask for, and who looks after us -->
<div class="tab-pane fade" id="<?= $form_id ?>Account">
    <div class="row g-3">
        <div class="col-md-7">
            <label class="form-label"><?= escapeHtml(rekovT('Account number')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-fingerprint"></i></span>
                <input type="text" class="form-control" name="account_number" placeholder="Account or customer number" maxlength="200" value="<?= $vendor_account_number ?>">
            </div>
        </div>
        <div class="col-md-5">
            <label class="form-label"><?= escapeHtml(rekovT('PIN / passcode')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-key"></i></span>
                <input type="text" class="form-control" name="code" placeholder="Verbal PIN or code" maxlength="200" value="<?= $vendor_code ?>" autocomplete="off">
            </div>
        </div>
        <div class="col-12">
            <div class="form-text mt-0">What support asks for to check it's you.</div>
        </div>
        <div class="col-12">
            <label class="form-label"><?= escapeHtml(rekovT('Account manager')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-user-tie"></i></span>
                <input type="text" class="form-control" name="contact_name" placeholder="Name" maxlength="200" value="<?= $vendor_contact_name ?>">
            </div>
        </div>
        <div class="col-md-6">
            <label class="form-label"><?= escapeHtml(rekovT('Their direct line')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-phone"></i></span>
                <input type="hidden" name="contact_phone_country_code" value="<?= $vendor_contact_phone_country_code ?>">
                <input type="tel" class="form-control" name="contact_phone" value="<?= $vendor_contact_phone ?>" placeholder="Phone number" maxlength="200" data-itflow-phone="contact_phone_country_code">
            </div>
        </div>
        <div class="col-md-6">
            <label class="form-label"><?= escapeHtml(rekovT('Their email')) ?></label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-envelope"></i></span>
                <input type="email" class="form-control" name="contact_email" placeholder="name@vendor.com" maxlength="200" value="<?= $vendor_contact_email ?>">
            </div>
        </div>
    </div>
</div>

<!-- Supplier identity for Colombia and other jurisdictions -->
<div class="tab-pane fade" id="<?= $form_id ?>Fiscal">
    <div class="alert alert-info small">
        <strong>Datos de identificación del proveedor</strong>
        Registra la identificación fiscal tal como fue informada y revisada. Los datos de otros países son administrativos; no verifican registros tributarios ni generan documentos fiscales.
    </div>
    <div class="row g-3">
        <div class="col-md-4">
            <label class="form-label">País/jurisdicción de identificación fiscal</label>
            <select class="form-select select2" name="tax_id_jurisdiction" data-tax-jurisdiction>
                <option value=""><?= escapeHtml(rekovT('- Select a country -')) ?></option>
                <?php foreach ($vendor_localization['countries'] as $country_name) { $iso2 = strtoupper((string) ($vendor_localization['country_iso2'][$country_name] ?? '')); if (preg_match('/^[A-Z]{2}$/', $iso2)) { ?>
                    <option value="<?= escapeHtml($iso2) ?>" <?= $vendor_tax_id_jurisdiction === $iso2 ? 'selected' : '' ?>><?= escapeHtml($country_name) ?> (<?= escapeHtml($iso2) ?>)</option>
                <?php } } ?>
                <?php if ($vendor_tax_id_jurisdiction !== '' && !preg_match('/^[A-Z]{2}$/', $vendor_tax_id_jurisdiction)) { ?>
                    <option value="<?= $vendor_tax_id_jurisdiction ?>" selected><?= $vendor_tax_id_jurisdiction ?> · revisar</option>
                <?php } ?>
            </select>
        </div>
        <div class="col-md-4">
            <label class="form-label">Tipo de identificación fiscal</label>
            <input type="text" class="form-control" name="tax_id_type" maxlength="100" value="<?= $vendor_tax_id_type ?>" placeholder="VAT, EIN, GST, NIT">
        </div>
        <div class="col-md-4">
            <label class="form-label"><?= escapeHtml(rekovT('Tax identification')) ?></label>
            <input type="text" class="form-control" name="tax_id_number" maxlength="50" value="<?= $vendor_tax_id_number ?>" autocomplete="off">
        </div>
        <div class="col-md-6" data-colombia-tax-fields>
            <label class="form-label"><?= escapeHtml(rekovT('Colombian identity document type')) ?></label>
            <select class="form-select" name="dian_document_type">
                <option value=""><?= escapeHtml(rekovT('- Select -')) ?></option>
                <?php foreach (colombiaDianIdentityTypes() as $code => $label) { ?>
                    <option value="<?= escapeHtml($code) ?>" <?= $vendor_dian_document_type === $code ? 'selected' : '' ?>><?= escapeHtml(rekovT($label)) ?></option>
                <?php } ?>
            </select>
        </div>
        <div class="col-12">
            <label class="form-label"><?= escapeHtml(rekovT('Tax address')) ?></label>
            <input type="text" class="form-control" name="tax_address" maxlength="255" value="<?= $vendor_tax_address ?>">
        </div>
        <div class="col-md-6" data-colombia-tax-fields>
            <label class="form-label"><?= escapeHtml(rekovT('DANE municipality code')) ?></label>
            <select class="form-select select2" name="dian_municipality_code" data-placeholder="<?= escapeHtml(rekovT('Select municipality')) ?>">
                <option value=""><?= escapeHtml(rekovT('Select municipality')) ?></option>
                <?php if ($vendor_dian_municipality_code !== '' && !isColombiaDivipolaMunicipalityCode($vendor_dian_municipality_code)) { ?><option value="<?= $vendor_dian_municipality_code ?>" selected><?= escapeHtml($vendor_dian_municipality_code . ' — ' . rekovT('Existing code is outside the current DANE catalog.')) ?></option><?php } ?>
                <?php foreach (colombiaDivipolaMunicipalities() as $code => $municipality) { ?><option value="<?= escapeHtml($code) ?>" <?= $vendor_dian_municipality_code === $code ? 'selected' : '' ?>><?= escapeHtml($code . ' — ' . $municipality['name'] . ' — ' . $municipality['department_name']) ?></option><?php } ?>
            </select>
            <div class="form-text"><?= escapeHtml(rekovT('Search by code, municipality, or department.')) ?></div>
        </div>
        <div class="col-md-6" data-colombia-tax-fields>
            <label class="form-label">Código de responsabilidad tributaria informado</label>
            <input type="text" inputmode="numeric" pattern="[0-9]{2}" class="form-control" name="dian_regime_code" maxlength="2" value="<?= $vendor_dian_regime_code ?>" placeholder="49">
        </div>
        <div class="col-md-6" data-colombia-tax-fields>
            <label class="form-label">Actividad económica CIIU</label>
            <input type="text" inputmode="numeric" pattern="[0-9]{4,6}-?[0-9]?" class="form-control" name="economic_activity_ciiu" maxlength="10" value="<?= $vendor_economic_activity_ciiu ?>" placeholder="6201">
            <div class="form-text">Dato del RUT, verificado por contabilidad; no se deduce del nombre ni del servicio.</div>
        </div>
        <div class="col-md-6">
            <label class="form-label"><?= escapeHtml(rekovT('Supplier invoice obligation')) ?></label>
            <select class="form-select" name="invoice_obligation">
                <option value="unknown" <?= $vendor_invoice_obligation === 'unknown' ? 'selected' : '' ?>><?= escapeHtml(rekovT('Not verified')) ?></option>
                <option value="obligated" <?= $vendor_invoice_obligation === 'obligated' ? 'selected' : '' ?>><?= escapeHtml(rekovT('Obliged to issue an invoice')) ?></option>
                <option value="not_obligated" <?= $vendor_invoice_obligation === 'not_obligated' ? 'selected' : '' ?>><?= escapeHtml(rekovT('Verified as not obliged')) ?></option>
                <option value="not_applicable" <?= $vendor_invoice_obligation === 'not_applicable' ? 'selected' : '' ?>>No aplica: proveedor extranjero u otro motivo</option>
            </select>
        </div>
        <div class="col-12">
            <label class="form-label"><?= escapeHtml(rekovT('Review basis')) ?></label>
            <textarea class="form-control" name="invoice_obligation_basis" rows="3" maxlength="2000"><?= $vendor_invoice_obligation_basis ?></textarea>
            <div class="form-text"><?= escapeHtml(rekovT('Required when you mark the supplier as obligated or not obliged. Record the source reviewed; do not use the supplier name as proof.')) ?></div>
        </div>
        <?php if ($vendor_fiscal_reviewed_at) { ?>
            <div class="col-12 small text-body-secondary">
                <?= escapeHtml(rekovT('Last fiscal review')) ?>: <?= escapeHtml(formatDateTime($vendor_fiscal_reviewed_at)) ?>
            </div>
        <?php } ?>
    </div>
</div>

<!-- Everything else -->
<div class="tab-pane fade" id="<?= $form_id ?>Notes">
    <label class="form-label"><?= escapeHtml(rekovT('Notes')) ?></label>
    <textarea class="form-control" rows="10" name="notes" placeholder="Escalation path, who is authorized to call them, circuit IDs, contract renewal, anything the next tech should know before they call"><?= $vendor_notes ?></textarea>
    <div class="form-text">Shown on the vendor's page and its quick look.</div>
</div>

</div>

<script>
    itflowReady(function () {
        var form = document.getElementById(<?= json_encode($form_id) ?>).closest('form');

        // A required field on a tab that isn't showing: show that tab and point at it
        var reported = false;
        form.addEventListener('invalid', function (e) {
            var pane = e.target.closest('.tab-pane');
            var tab = pane && form.querySelector('[data-bs-toggle="pill"][href="#' + pane.id + '"]');
            if (!tab || pane.classList.contains('active') || reported) {
                return;
            }
            reported = true;
            tab.addEventListener('shown.bs.tab', function () {
                reported = false;
                e.target.reportValidity();
            }, { once: true });
            bootstrap.Tab.getOrCreateInstance(tab).show();
        }, true);

        // Starting from a template fills in everything it has
        var jurisdiction = form.querySelector('[data-tax-jurisdiction]');
        function toggleColombianTaxFields() {
            var isColombia = jurisdiction && jurisdiction.value === 'CO';
            form.querySelectorAll('[data-colombia-tax-fields]').forEach(function (field) {
                field.hidden = !isColombia;
            });
        }
        if (jurisdiction) {
            jurisdiction.addEventListener('change', toggleColombianTaxFields);
            toggleColombianTaxFields();
        }

        var templates = <?= json_encode((object) $template_fields, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;
        var picker = form.querySelector('[data-vendor-template]');
        if (!picker) {
            return;
        }
        function setField(name, value) {
            var field = form.querySelector('[name="' + name + '"]');
            if (field) {
                field.value = value || '';
            }
        }
        function setPhone(name, code, number) {
            var input = form.querySelector('input[name="' + name + '"]');
            var hidden = input ? form.querySelector('input[name="' + input.dataset.itflowPhone + '"]') : null;
            if (!input) {
                return;
            }
            var iti = window.intlTelInput && window.intlTelInput.getInstance ? window.intlTelInput.getInstance(input) : null;
            var iso = code && typeof isoForDialCode === 'function' ? isoForDialCode(String(code), '') : '';
            if (iti && iso) {
                iti.setSelectedCountry(iso.toLowerCase());
            }
            if (hidden && code) {
                hidden.value = String(code).replace(/[^0-9]/g, '');
            }
            input.value = number || '';
        }
        picker.addEventListener('change', function () {
            var fields = templates[picker.value];
            if (!fields) {
                return;
            }
            ['name', 'description', 'account_number', 'code', 'contact_name', 'contact_email', 'email', 'website', 'status_page', 'portal', 'hours', 'sla', 'notes', 'extension'].forEach(function (name) {
                setField(name, fields[name]);
            });
            setPhone('phone', fields.phone_country_code, fields.phone);
            setPhone('contact_phone', fields.contact_phone_country_code, fields.contact_phone);
        });
    });
</script>
