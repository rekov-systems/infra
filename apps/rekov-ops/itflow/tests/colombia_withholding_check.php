<?php
require_once __DIR__ . '/../functions/colombia_withholding.php';

function checkWithholding(bool $condition, string $message): void
{
    if (!$condition) throw new RuntimeException($message);
}
function expectWithholdingFailure(callable $call, string $message): void
{
    try { $call(); } catch (InvalidArgumentException) { return; }
    throw new RuntimeException($message);
}

$rule = [
    'rule_id' => 3, 'rule_key' => 'reteica-medellin', 'rule_version' => 2,
    'rule_type' => 'reteica', 'withholding_scope' => 'supplier_payment', 'beneficiary_ciiu' => '6201',
    'transaction_concept_code' => 'SERVICIOS_PROFESIONALES', 'supplier_ciiu' => '6201',
    'legal_income_classification' => 'not_applicable',
    'rate_percent' => '0.966000', 'minimum_base_uvt' => '1.0000',
    'municipality_code' => '05001', 'valid_from' => '2026-01-01', 'valid_to' => '2026-12-31',
    'status' => 'approved', 'reviewed_by' => 7, 'reviewed_at' => '2026-01-02 10:00:00',
    'legal_basis' => 'Regla de prueba revisada', 'source_url' => 'https://example.org/legal',
];
$result = colombiaWithholdingCalculate($rule, '2026-12-05', 1_000_000, 52_374, '05001');
checkWithholding($result['applies'] && $result['amount_cop'] === 9660.0, 'Approved in-force rate should calculate rounded COP amount');
checkWithholding($result['rule_version'] === 2 && $result['source_url'] === 'https://example.org/legal', 'Calculation must retain rule version and legal provenance');
checkWithholding($result['withholding_scope'] === 'supplier_payment' && $result['beneficiary_ciiu'] === '6201' && $result['transaction_concept_code'] === 'SERVICIOS_PROFESIONALES', 'Calculation snapshot must identify withholding direction, beneficiary CIIU and concept');
checkWithholding($result['legal_income_classification'] === 'not_applicable', 'ReteICA snapshot must record that income-nature classification does not apply');
$below = colombiaWithholdingCalculate($rule, '2026-12-05', 52_373.99, 52_374, '05001');
checkWithholding(!$below['applies'] && $below['amount_cop'] === 0.0, 'Base below UVT threshold should not withhold');
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($rule, '2027-01-01', 1_000_000, 52_374, '05001'), 'Expired rules must be rejected');
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($rule, '2026-12-05', 1_000_000, 52_374, '11001'), 'Municipality mismatch must be rejected');
$draft = $rule;
$draft['status'] = 'draft';
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($draft, '2026-12-05', 1_000_000, 52_374, '05001'), 'Draft rules must be rejected');
$wrongDirection = $rule;
$wrongDirection['withholding_scope'] = 'customer_payment';
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($wrongDirection, '2026-12-05', 1_000_000, 52_374, '05001'), 'Customer withholding rules must not be used for Rekov supplier payments');
$wrongCiiu = $rule;
$wrongCiiu['supplier_ciiu'] = '6202';
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($wrongCiiu, '2026-12-05', 1_000_000, 52_374, '05001'), 'A supplier CIIU mismatch must block withholding');
$unclassifiedIncome = $rule;
$unclassifiedIncome['rule_type'] = 'retefuente';
$unclassifiedIncome['legal_income_classification'] = 'unclassified';
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($unclassifiedIncome, '2026-12-05', 1_000_000, 52_374, '05001'), 'Rules without a reviewed economic classification must not be applied');
$honorarios = $rule;
$honorarios['rule_type'] = 'retefuente';
$honorarios['legal_income_classification'] = 'honorarios';
$honorariosResult = colombiaWithholdingCalculate($honorarios, '2026-12-05', 1_000_000, 52_374, '05001');
checkWithholding($honorariosResult['legal_income_classification'] === 'honorarios' && $honorariosResult['rate_percent'] === 0.966, 'Reviewed honorarios classification must be carried as metadata without overriding the adviser-approved rate');
$misclassifiedIca = $rule;
$misclassifiedIca['legal_income_classification'] = 'general_service';
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($misclassifiedIca, '2026-12-05', 1_000_000, 52_374, '05001'), 'Income-nature categories must not be attached to a ReteICA-only rule');
$unclassified = $rule;
$unclassified['withholding_scope'] = 'unclassified';
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($unclassified, '2026-12-05', 1_000_000, 52_374, '05001'), 'Legacy/unclassified rules must not be applied');
$rulePage = file_get_contents(__DIR__ . '/../admin/colombia_withholding_rules.php');
$postHandler = file_get_contents(__DIR__ . '/../admin/post/colombia_withholding_rule.php');
checkWithholding(is_string($rulePage) && str_contains($rulePage, 'Guardar borrador') && str_contains($rulePage, 'Revisada') && str_contains($rulePage, 'Vigente desde') && str_contains($rulePage, 'withholding_scope') && str_contains($rulePage, 'transaction_concept_code') && str_contains($rulePage, 'legal_income_classification'), 'Admin UI must capture tax direction/concept and reviewed economic classification in versioned rules');
checkWithholding(is_string($postHandler) && str_contains($postHandler, 'Regla tributaria Colombia') && str_contains($postHandler, "status='approved'"), 'Rule approval and suspension must be audited');
checkWithholding(is_string($postHandler) && str_contains($postHandler, "gov\\.co") && str_contains($postHandler, 'overlap'), 'Rule sources must be official and approved versions cannot overlap');
$migration = file_get_contents(__DIR__ . '/../admin/database_updates/4.4.19.php');
checkWithholding(is_string($migration) && str_contains($migration, 'legal_income_classification') && str_contains($migration, 'information_schema.COLUMNS'), 'The reviewed economic classification must be added by the idempotent first-boot migration');
checkWithholding(is_string($postHandler) && str_contains($postHandler, '$income_classification_required') && str_contains($postHandler, "'not_applicable'"), 'Admin save must require income nature only for income-tax withholding and prevent mismatched rule types');
echo "Colombian withholding calculator checks passed\n";
