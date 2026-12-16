<?php

/*
 * A tax's fields - for tax_add.php and tax_edit.php, which set $tax (a
 * taxRow(), or null when new). One rate, or parts each charged on the line
 * or on top of the parts above it (js/tax_form.js). Posts to admin/post.php
 * (admin/post/tax.php).
 */

isset($mysqli) || die("Direct file access is not allowed");

$t = $tax ?? null;
$t_parts = $t && $t['grouped'] ? $t['components'] : [];

// One part's row - $key keeps a part's name, percent and "on top" together when rows are added and removed
$tax_part_row = function ($key, array $part = []) {
    ob_start(); ?>
    <div class="row g-2 align-items-center mb-2" data-tax-part>
        <div class="col-sm-4">
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-tag"></i></span>
                <input type="text" class="form-control" name="part_name[<?= $key ?>]" maxlength="200" placeholder="Nombre del componente tributario" value="<?= escapeHtml($part['name'] ?? '') ?>" data-tax-part-name>
            </div>
        </div>
        <div class="col-sm-3">
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-id-card"></i></span>
                <input type="text" class="form-control" name="part_registration[<?= $key ?>]" maxlength="100" placeholder="Número de registro (opcional)" title="Número de registro de este componente" value="<?= escapeHtml($part['registration'] ?? '') ?>">
            </div>
        </div>
        <div class="col-7 col-sm-2">
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-percent"></i></span>
                <input type="text" class="form-control" inputmode="decimal" pattern="[0-9]*\.?[0-9]{0,4}" name="part_percent[<?= $key ?>]" placeholder="0" value="<?= isset($part['percent']) ? taxPercentText($part['percent']) : '' ?>" data-tax-part-percent>
            </div>
        </div>
        <div class="col-3 col-sm-2">
            <div class="form-check mb-0" title="<?= escapeHtml(rekovT('Charged on the line plus the parts above it, not just the line')) ?>">
                <input type="checkbox" class="form-check-input" name="part_compound[<?= $key ?>]" value="1" id="taxPartCompound<?= $key ?>"<?= !empty($part['compound']) ? ' checked' : '' ?> data-tax-part-compound>
                <label class="form-check-label small" for="taxPartCompound<?= $key ?>">Se calcula sobre los anteriores</label>
            </div>
        </div>
        <div class="col-2 col-sm-1 text-end">
            <button type="button" class="btn btn-sm btn-outline-secondary" title="<?= escapeHtml(rekovT('Remove this part')) ?>" data-tax-remove-part><i class="fas fa-times"></i></button>
        </div>
    </div>
    <?php return ob_get_clean();
};
?>

<div data-tax-form>
    <div class="mb-3">
        <label class="form-label">Nombre <strong class="text-danger">*</strong></label>
        <div class="input-group">
            <span class="input-group-text"><i class="fas fa-fw fa-balance-scale"></i></span>
            <input type="text" class="form-control" name="name" maxlength="200" placeholder="Ej.: IVA 19 %, ICA" value="<?= escapeHtml($t['tax_name'] ?? '') ?>" required autofocus>
        </div>
    </div>

    <div class="row">
        <div class="col-md-7 mb-3">
            <label class="form-label">Descripción</label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-align-left"></i></span>
                <input type="text" class="form-control" name="description" maxlength="255" placeholder="Qué impuesto aplica y en qué casos" value="<?= escapeHtml($t['tax_description'] ?? '') ?>">
            </div>
        </div>
        <div class="col-md-5 mb-3">
            <label class="form-label">Número de registro</label>
            <div class="input-group">
                <span class="input-group-text"><i class="fas fa-fw fa-id-card"></i></span>
                <input type="text" class="form-control" name="registration" maxlength="100" placeholder="Opcional" value="<?= escapeHtml($t['tax_registration_number'] ?? '') ?>">
            </div>
            <div class="form-text">Dato informativo que aparece junto al impuesto.</div>
        </div>
    </div>

    <div class="mb-3">
        <label class="form-label">Tratamiento tributario</label>
        <select class="form-select" name="dian_treatment" required>
            <?php $treatment = (string) ($t['tax_dian_treatment'] ?? 'unclassified'); ?>
            <option value="unclassified" <?= $treatment === 'unclassified' ? 'selected' : '' ?>>Sin clasificar</option>
            <option value="taxable" <?= $treatment === 'taxable' ? 'selected' : '' ?>>Gravado</option>
            <option value="exempt" <?= $treatment === 'exempt' ? 'selected' : '' ?>>Exento</option>
            <option value="excluded" <?= $treatment === 'excluded' ? 'selected' : '' ?>>Excluido</option>
            <option value="not_subject" <?= $treatment === 'not_subject' ? 'selected' : '' ?>>No sujeto</option>
        </select>
        <div class="form-text">No son categorías intercambiables. Selecciona la respaldada por la revisión tributaria del servicio.</div>
    </div>

    <div class="mb-3">
        <label class="form-label">Referencia tributaria (uso administrativo)</label>
        <select class="form-select" name="dian_code">
            <option value="">Sin código</option>
            <option value="01" <?= ($t['tax_dian_code'] ?? '') === '01' ? 'selected' : '' ?>>01 · IVA</option>
            <option value="03" <?= ($t['tax_dian_code'] ?? '') === '03' ? 'selected' : '' ?>>03 · ICA</option>
            <option value="04" <?= ($t['tax_dian_code'] ?? '') === '04' ? 'selected' : '' ?>>04 · INC</option>
        </select>
        <div class="form-text">Solo para impuestos gravados. Este código no representa por sí solo si una operación es exenta, excluida o no sujeta.</div>
    </div>

    <div class="row g-2 mb-2">
        <div class="col-md-6">
            <label class="form-label">Fundamento normativo revisado</label>
            <input class="form-control" name="legal_basis" maxlength="255" value="<?= escapeHtml($t['tax_legal_basis'] ?? '') ?>" placeholder="Norma, artículo o concepto aplicable">
        </div>
        <div class="col-md-3">
            <label class="form-label">Vigente desde</label>
            <input class="form-control" type="date" name="valid_from" value="<?= escapeHtml($t['tax_valid_from'] ?? '') ?>">
        </div>
        <div class="col-md-3">
            <label class="form-label">Vigente hasta</label>
            <input class="form-control" type="date" name="valid_to" value="<?= escapeHtml($t['tax_valid_to'] ?? '') ?>">
        </div>
    </div>
    <div class="form-check mb-3">
        <input class="form-check-input" type="checkbox" name="legal_reviewed" value="1" id="taxLegalReviewed" <?= !empty($t['tax_legal_reviewed']) ? 'checked' : '' ?>>
        <label class="form-check-label" for="taxLegalReviewed">Revisión tributaria completada</label>
        <div class="form-text">Este perfil sirve para cálculos comerciales internos; no genera ni valida documentos fiscales.</div>
    </div>

    <div class="mb-1<?= $t_parts ? ' d-none' : '' ?>" data-tax-single>
        <label class="form-label">Tarifa (%) <strong class="text-danger">*</strong></label>
        <div class="row g-2 align-items-center">
            <div class="col-sm-4">
                <div class="input-group">
                    <span class="input-group-text"><i class="fas fa-fw fa-percent"></i></span>
                    <input type="text" class="form-control" inputmode="decimal" pattern="[0-9]*\.?[0-9]{0,4}" name="percent" placeholder="0" value="<?= $t && !$t_parts ? taxPercentText($t['tax_percent']) : '' ?>"<?= $t_parts ? ' disabled' : ' required' ?> data-tax-percent>
                </div>
            </div>
            <div class="col-sm-8">
                <button type="button" class="btn btn-link btn-sm px-0 text-decoration-none" data-tax-split><i class="fas fa-layer-group me-1"></i>Separar en componentes</button>
            </div>
        </div>
    </div>

    <div class="mb-1<?= $t_parts ? '' : ' d-none' ?>" data-tax-parts>
        <label class="form-label">Componentes tributarios <strong class="text-danger">*</strong></label>
        <div data-tax-part-rows>
            <?php foreach ($t_parts as $i => $part) {
                echo $tax_part_row($i, $part);
            } ?>
        </div>
        <template data-tax-part-template><?= $tax_part_row('__KEY__') ?></template>
        <div class="d-flex flex-wrap align-items-center gap-2">
            <button type="button" class="btn btn-outline-secondary btn-sm" data-tax-add-part><i class="fas fa-plus me-1"></i>Añadir componente</button>
            <span class="ms-auto">Total: <strong data-tax-total><?= $t ? taxPercentText($t['tax_percent']) : '0' ?>%</strong></span>
        </div>
        <small class="text-secondary d-block mt-1">Cada componente aparece por separado en las facturas. La opción de cálculo acumulado aplica el porcentaje sobre el valor de la línea y los componentes anteriores.</small>
    </div>
</div>

<script src="<?= staticFileUrl('/js/tax_form.js') ?>"></script>
