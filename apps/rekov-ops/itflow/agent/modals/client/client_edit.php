<?php

require_once '../../../includes/modal_header.php';

enforceUserPermission('module_client', 2);

$client_id = intval($_GET['id']);

enforceClientAccess();

$sql = mysqli_query($mysqli, "SELECT client_abbreviation, client_archived_at, client_created_at, client_lead, client_name,
    client_notes, client_reminders, client_referral, client_tax_id_number, client_tax_id_type, client_tax_id_jurisdiction, client_tax_id_check_digit, client_legal_name, client_trade_name,
    client_dian_document_type, client_dian_organization_type, client_dian_municipality_code,
    client_default_tax_id, client_tax_exempt, client_tax_exempt_number, client_tax_exempt_expires, client_card_fee_exempt,
    client_type, client_website FROM clients WHERE client_id = $client_id LIMIT 1");

$row = mysqli_fetch_assoc($sql);
$client_localization = settingsLocalizationArrays();
$client_tax_row = $row;
$client_name = escapeHtml($row['client_name']);
$client_is_lead = intval($row['client_lead']);
$client_type = escapeHtml($row['client_type']);
$client_website = escapeHtml($row['client_website']);
$client_referral = escapeHtml($row['client_referral']);
$row_referral = (string) $row['client_referral'];
$client_reminders = intval($row['client_reminders'] ?? 1);
$client_card_fee_exempt = intval($row['client_card_fee_exempt'] ?? 0) === 1;
$client_tax_id_number = escapeHtml($row['client_tax_id_number']);
$client_abbreviation = escapeHtml($row['client_abbreviation']);
$client_notes = escapeHtml($row['client_notes']);
$client_created_at = escapeHtml($row['client_created_at']);
$client_archived_at = escapeHtml($row['client_archived_at']);

// Client Tags
$client_tag_id_array = array();
$sql_client_tags = mysqli_query($mysqli, "SELECT tag_id FROM client_tags WHERE client_id = $client_id");
while ($row = mysqli_fetch_assoc($sql_client_tags)) {
    $client_tag_id = intval($row['tag_id']);
    $client_tag_id_array[] = $client_tag_id;
}

ob_start();

?>

<div class="modal-header bg-dark">
    <h5 class="modal-title"><i class='fas fa-fw fa-user-edit me-2'></i><?= escapeHtml(rekovT('Edit Client')) ?> <span class="fw-normal text-white-50 ms-1"><?= $client_name ?></span></h5>
    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="<?= escapeHtml(rekovT('Close')) ?>"></button>
</div>

<form action="post.php" method="post" autocomplete="off">
    <input type="hidden" name="csrf_token" value="<?= $_SESSION['csrf_token'] ?>">
    <input type="hidden" name="client_id" value="<?= $client_id ?>">

    <ul class="modal-header nav nav-pills nav-justified mb-3">
        <li class="nav-item">
            <a class="nav-link active" data-bs-toggle="pill" href="#pills-client-details<?= $client_id ?>">Details</a>
        </li>
        <?php if ($config_module_enable_accounting) { ?>
            <li class="nav-item">
                <a class="nav-link" data-bs-toggle="pill" href="#pills-client-billing<?= $client_id ?>">Billing</a>
            </li>
        <?php } ?>
        <li class="nav-item">
            <a class="nav-link" data-bs-toggle="pill" href="#pills-client-notes<?= $client_id ?>">Notes</a>
        </li>
    </ul>

    <div class="modal-body">

        <div class="tab-content">

            <div class="tab-pane fade show active" id="pills-client-details<?= $client_id ?>">

                <div class="mb-3">
                    <label class="form-label"><?= escapeHtml(rekovT('Name')) ?> <strong class="text-danger">*</strong> / <span class="text-secondary"><?= escapeHtml(rekovT('Is Lead')) ?></span></label>
                    <div class="input-group">
                            <span class="input-group-text"><i class="fas fa-fw fa-id-badge"></i></span>
                        <input type="text" class="form-control" name="name" placeholder="Name or Company" maxlength="200"
                               value="<?= $client_name ?>" required>
                            <div class="input-group-text">
                                <input class="form-check-input" type="checkbox" name="lead" value="1" <?php if($client_is_lead == 1){ echo "checked"; } ?>>
                            </div>
                    </div>
                    <?php if ($client_is_lead == 1 && $client_archived_at === "" && clientOnboardingCan()) { ?>
                        <div class="form-text" data-onboard-lead>
                            Taking them on? <a href="<?= clientOnboardingUrl($client_id) ?>">Onboard them</a> instead - a step at a time, with their locations, people, agreement and the rest.
                        </div>
                    <?php } ?>
                </div>

                <div class="mb-3">
                    <label class="form-label"><?= escapeHtml(rekovT('Shortened name')) ?></label>
                    <div class="input-group">
                            <span class="input-group-text"><i class="fas fa-fw fa-id-badge"></i></span>
                        <input type="text" class="form-control" name="abbreviation" placeholder="Up to 6 characters, such as RDG" value="<?= $client_abbreviation ?>" maxlength="6" oninput="this.value = this.value.toUpperCase()">
                    </div>
                </div>

                <div class="mb-3">
                    <label class="form-label"><?= escapeHtml(rekovT('Industry')) ?></label>
                    <div class="input-group">
                            <span class="input-group-text"><i class="fas fa-fw fa-briefcase"></i></span>
                        <input type="text" class="form-control" name="type" placeholder="Healthcare, Legal, Construction" maxlength="200"
                               value="<?= $client_type ?>">
                    </div>
                </div>

                <div class="mb-3">
                    <label class="form-label"><?= escapeHtml(rekovT('Referral')) ?></label>
                    <div class="input-group">
                            <span class="input-group-text"><i class="fas fa-fw fa-link"></i></span>
                        <select class="form-select select2" data-tags="true" name="referral">
                            <option value=""><?= escapeHtml(rekovT('- Select a referral -')) ?></option>
                            <?= categoryOptionsHtml('Referral', $row_referral) ?>
                        </select>
                        <?= categoryAddButtonHtml('Referral') ?>
                    </div>
                </div>

                <div class="mb-3">
                    <label class="form-label"><?= escapeHtml(rekovT('Website')) ?></label>
                    <div class="input-group">
                            <span class="input-group-text"><i class="fas fa-fw fa-globe"></i></span>
                        <input type="text" inputmode="url" class="form-control" name="website" placeholder="example.com" maxlength="200"
                               value="<?= $client_website ?>">
                    </div>
                </div>

                <div class="mb-3">
                    <label class="form-label"><?= escapeHtml(rekovT('Tags')) ?></label>
                    <div class="input-group">
                            <span class="input-group-text"><i class="fas fa-fw fa-tags"></i></span>
                        <select class="form-select select2" name="tags[]" data-placeholder="- Select tags -" multiple<?= !empty($session_is_admin) ? ' data-tags="true"' : '' ?>>
                            <?= tagOptionsHtml('client', $client_tag_id_array) ?>
                        </select>
                    </div>
                </div>

            </div>

            <?php if ($config_module_enable_accounting) { ?>

                <div class="tab-pane fade" id="pills-client-billing<?= $client_id ?>">

                    <?php $terms_note_client_id = $client_id; require __DIR__ . '/client_terms_note.php'; ?>

                    <?php $contract_pick_edit = true; require __DIR__ . '/client_contract_pick.php'; ?>

                    <div class="mb-3">
                        <label class="form-label"><?= escapeHtml(rekovT('Tax ID')) ?></label>
                        <div class="input-group">
                                <span class="input-group-text"><i class="fas fa-fw fa-balance-scale"></i></span>
                            <input type="text" class="form-control" name="tax_id_number" maxlength="255"
                                   placeholder="Tax ID Number" value="<?= $client_tax_id_number ?>">
                        </div>
                    </div>

                    <div class="row g-2 mb-3">
                        <div class="col-md-6">
                            <label class="form-label">País/jurisdicción de identificación fiscal</label>
                            <select class="form-select" name="tax_id_jurisdiction" data-client-tax-jurisdiction>
                                <option value="">Seleccionar país</option>
                                <?php foreach ($client_localization['countries'] as $country_name) { $iso2 = strtoupper((string) ($client_localization['country_iso2'][$country_name] ?? '')); if (preg_match('/^[A-Z]{2}$/', $iso2)) { ?>
                                    <option value="<?= escapeHtml($iso2) ?>" <?= ($row['client_tax_id_jurisdiction'] ?? '') === $iso2 ? 'selected' : '' ?>><?= escapeHtml($country_name) ?> (<?= escapeHtml($iso2) ?>)</option>
                                <?php } } ?>
                            </select>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label">Tipo de identificación fiscal</label>
                            <input type="text" class="form-control" name="tax_id_type" maxlength="100" placeholder="VAT, EIN, GST, NIT" value="<?= escapeHtml($row['client_tax_id_type'] ?? '') ?>">
                        </div>
                    </div>

                    <div class="row g-2">
                        <div class="col-md-6 mb-3"><label class="form-label">Razón social o nombre legal</label><input type="text" class="form-control" name="legal_name" maxlength="255" value="<?= escapeHtml($row['client_legal_name'] ?? '') ?>"></div>
                        <div class="col-md-6 mb-3"><label class="form-label">Nombre comercial</label><input type="text" class="form-control" name="trade_name" maxlength="255" value="<?= escapeHtml($row['client_trade_name'] ?? '') ?>"></div>
                    </div>

                    <div class="row g-2">
                        <div class="col-md-4 mb-3" data-colombia-tax-fields>
                            <label class="form-label"><?= escapeHtml(rekovT('Identification type (Colombia)')) ?></label>
                            <select class="form-select" name="dian_document_type">
                                <option value="">Seleccionar</option>
                                <?php foreach (colombiaDianIdentityTypes() as $code => $label) { ?>
                                    <option value="<?= escapeHtml($code) ?>" <?= ($row['client_dian_document_type'] ?? '') === $code ? 'selected' : '' ?>><?= escapeHtml(rekovT($label)) ?></option>
                                <?php } ?>
                            </select>
                        </div>
                        <div class="col-md-3 mb-3" data-colombia-tax-fields>
                            <label class="form-label">Tipo de persona</label>
                            <select class="form-select" name="dian_organization_type">
                                <option value="">Seleccionar</option>
                                <option value="1" <?= ($row['client_dian_organization_type'] ?? '') === '1' ? 'selected' : '' ?>>Jurídica</option>
                                <option value="2" <?= ($row['client_dian_organization_type'] ?? '') === '2' ? 'selected' : '' ?>>Natural</option>
                            </select>
                        </div>
                        <div class="col-md-2 mb-3" data-colombia-tax-fields>
                            <label class="form-label">Dígito de verificación (NIT)</label>
                            <input class="form-control" name="tax_id_check_digit" inputmode="numeric" pattern="[0-9]" maxlength="1" value="<?= escapeHtml($row['client_tax_id_check_digit'] ?? '') ?>">
                        </div>
                        <div class="col-md-3 mb-3" data-colombia-tax-fields>
                            <?php $clientMunicipalityCode = trim((string) ($row['client_dian_municipality_code'] ?? '')); ?>
                            <label class="form-label"><?= escapeHtml(rekovT('Código municipio DANE')) ?></label>
                            <select class="form-select select2" name="dian_municipality_code" data-placeholder="<?= escapeHtml(rekovT('Select municipality')) ?>">
                                <option value=""><?= escapeHtml(rekovT('Select municipality')) ?></option>
                                <?php if ($clientMunicipalityCode !== '' && !isColombiaDivipolaMunicipalityCode($clientMunicipalityCode)) { ?><option value="<?= escapeHtml($clientMunicipalityCode) ?>" selected><?= escapeHtml($clientMunicipalityCode . ' — ' . rekovT('Existing code is outside the current DANE catalog.')) ?></option><?php } ?>
                                <?php foreach (colombiaDivipolaMunicipalities() as $code => $municipality) { ?><option value="<?= escapeHtml($code) ?>" <?= $clientMunicipalityCode === $code ? 'selected' : '' ?>><?= escapeHtml($code . ' — ' . $municipality['name'] . ' — ' . $municipality['department_name']) ?></option><?php } ?>
                            </select>
                            <div class="form-text"><?= escapeHtml(rekovT('Search by code, municipality, or department.')) ?></div>
                        </div>
                    </div>
                    <div class="form-text mb-3">Registra los datos tal como aparecen en los documentos del cliente. El dígito de verificación del NIT se transcribe del RUT; ITFlow no lo calcula ni consulta la DIAN.</div>

                    <?php
                    $client_tax = $client_tax_row;
                    $client_tax_key = $client_id;
                    require __DIR__ . '/client_tax_fields.php';
                    ?>

                    <div class="mb-3">
                        <input type="hidden" name="reminders_field" value="1">
                        <div class="form-check form-switch">
                            <input type="checkbox" class="form-check-input" name="reminders" value="1" id="clientReminders<?= $client_id ?>" <?= $client_reminders ? 'checked' : '' ?>>
                            <label class="form-check-label" for="clientReminders<?= $client_id ?>">Payment reminders and statements</label>
                        </div>
                        <div class="form-text"><?= escapeHtml(rekovT('Emailed as set in Invoice Settings. Off, this client gets neither - invoices can still be sent by hand.')) ?></div>
                    </div>

                    <?php
                    $client_card_fee_key = $client_id;
                    require __DIR__ . '/client_card_fee_field.php';
                    ?>


                </div>

            <?php } ?>

            <div class="tab-pane fade" id="pills-client-notes<?= $client_id ?>">

                <div class="mb-3">
                    <textarea class="form-control" rows="10" placeholder="Anything worth knowing about them" name="notes"><?= $client_notes ?></textarea>
                </div>

            </div>

        </div>
    </div>
    <div class="modal-footer">
        <button type="submit" name="edit_client" class="btn btn-primary fw-bold"><i class="fas fa-check me-2"></i><?= escapeHtml(rekovT('Save')) ?></button>
        <button type="button" class="btn btn-light" data-bs-dismiss="modal"><i class="fas fa-times me-2"></i><?= escapeHtml(rekovT('Cancel')) ?></button>
    </div>
</form>

<script>
    itflowReady(function () {
        var submit = document.querySelector('[name="edit_client"]');
        var form = submit ? submit.closest('form') : null;
        if (!form) return;
        var jurisdiction = form.querySelector('[data-client-tax-jurisdiction]');
        var toggle = function () {
            var colombian = jurisdiction && jurisdiction.value === 'CO';
            form.querySelectorAll('[data-colombia-tax-fields]').forEach(function (field) { field.hidden = !colombian; });
        };
        if (jurisdiction) { jurisdiction.addEventListener('change', toggle); toggle(); }
        var dianType = form.querySelector('[name="dian_document_type"]');
        if (dianType && jurisdiction) dianType.addEventListener('change', function () { if (dianType.value) jurisdiction.value = 'CO'; toggle(); });
    });
</script>

<?php
require_once '../../../includes/modal_footer.php';
