<?php

/*
 * Colombia withholding arithmetic for rules reviewed by Rekov's tax adviser.
 * This file does not infer the legal concept or the parties' obligations.
 */

function colombiaWithholdingCalculate(
    array $rule,
    string $withholding_date,
    float $base_cop,
    float $uvt_cop,
    ?string $municipality_code = null
): array {
    $rule_id = intval($rule['rule_id'] ?? 0);
    $rule_type = (string) ($rule['rule_type'] ?? '');
    $scope = (string) ($rule['withholding_scope'] ?? 'unclassified');
    $beneficiary_ciiu = strtoupper(trim((string) ($rule['beneficiary_ciiu'] ?? '')));
    $transaction_concept = trim((string) ($rule['transaction_concept_code'] ?? ''));
    $legal_income_classification = (string) ($rule['legal_income_classification'] ?? 'unclassified');
    $supplier_ciiu = strtoupper(trim((string) ($rule['supplier_ciiu'] ?? '')));
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $withholding_date);
    $valid_to = trim((string) ($rule['valid_to'] ?? ''));
    $valid_from = trim((string) ($rule['valid_from'] ?? ''));
    $rule_municipality = trim((string) ($rule['municipality_code'] ?? ''));
    $reviewed = ($rule['status'] ?? '') === 'approved'
        && !empty($rule['reviewed_by']) && !empty($rule['reviewed_at']);

    if (!$reviewed || $rule_id < 1) {
        throw new InvalidArgumentException('Solo se pueden aplicar reglas tributarias aprobadas y auditadas.');
    }
    if ($scope !== 'supplier_payment') {
        throw new InvalidArgumentException('Esta regla no aplica a pagos de Rekov a proveedores; verifica la dirección de la retención.');
    }
    if ($beneficiary_ciiu === '' || !preg_match('/^\d{4,6}-?\d?$/', $beneficiary_ciiu)
        || $supplier_ciiu === '' || $beneficiary_ciiu !== $supplier_ciiu || $transaction_concept === '') {
        throw new InvalidArgumentException('La regla requiere un concepto y el CIIU verificado del proveedor debe coincidir.');
    }
    $income_classification_required = in_array($rule_type, ['retefuente', 'autorretefuente'], true);
    $valid_income_classifications = $income_classification_required
        ? ['general_service', 'honorarios', 'purchase', 'other']
        : ['not_applicable'];
    if (!in_array($legal_income_classification, $valid_income_classifications, true)) {
        throw new InvalidArgumentException('La clasificación económica debe corresponder al tipo de retención y estar revisada; no se infiere automáticamente.');
    }
    if (!$date || $date->format('Y-m-d') !== $withholding_date) {
        throw new InvalidArgumentException('Selecciona la fecha válida del pago o abono en cuenta.');
    }
    if ($valid_from === '' || $withholding_date < $valid_from || ($valid_to !== '' && $withholding_date > $valid_to)) {
        throw new InvalidArgumentException('La regla seleccionada no está vigente en la fecha del pago o abono en cuenta.');
    }
    if ($rule_municipality !== '' && $rule_municipality !== (string) $municipality_code) {
        throw new InvalidArgumentException('La regla de ReteICA no corresponde al municipio registrado para esta operación.');
    }
    if (!in_array($rule_type, ['retefuente', 'reteiva', 'reteica', 'autorretefuente'], true)) {
        throw new InvalidArgumentException('La regla tiene un tipo de retención desconocido.');
    }
    if (!is_finite($base_cop) || $base_cop <= 0 || !is_finite($uvt_cop) || $uvt_cop <= 0) {
        throw new InvalidArgumentException('La base y el valor UVT deben ser mayores que cero.');
    }

    $rate = (float) ($rule['rate_percent'] ?? 0);
    $minimum_uvt = (float) ($rule['minimum_base_uvt'] ?? 0);
    if (!is_finite($rate) || $rate <= 0 || $rate > 100 || !is_finite($minimum_uvt) || $minimum_uvt < 0) {
        throw new InvalidArgumentException('La tarifa o la base mínima de la regla no son válidas.');
    }

    $minimum_base_cop = round($minimum_uvt * $uvt_cop, 2, PHP_ROUND_HALF_UP);
    $applies_by_base = $base_cop >= $minimum_base_cop;
    $amount = $applies_by_base ? round($base_cop * $rate / 100, 2, PHP_ROUND_HALF_UP) : 0.0;

    return [
        'rule_id' => $rule_id,
        'rule_key' => (string) ($rule['rule_key'] ?? ''),
        'rule_version' => intval($rule['rule_version'] ?? 0),
        'rule_type' => $rule_type,
        'withholding_scope' => $scope,
        'beneficiary_ciiu' => $beneficiary_ciiu,
        'transaction_concept_code' => $transaction_concept,
        'legal_income_classification' => $legal_income_classification,
        'withholding_date' => $withholding_date,
        'base_cop' => round($base_cop, 2, PHP_ROUND_HALF_UP),
        'rate_percent' => round($rate, 6),
        'minimum_base_uvt' => round($minimum_uvt, 4),
        'minimum_base_cop' => $minimum_base_cop,
        'applies' => $applies_by_base,
        'amount_cop' => $amount,
        'legal_basis' => (string) ($rule['legal_basis'] ?? ''),
        'source_url' => (string) ($rule['source_url'] ?? ''),
    ];
}

