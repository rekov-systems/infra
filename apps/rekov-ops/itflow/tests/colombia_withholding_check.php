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
    'rule_type' => 'reteica', 'rate_percent' => '0.966000', 'minimum_base_uvt' => '1.0000',
    'municipality_code' => '05001', 'valid_from' => '2026-01-01', 'valid_to' => '2026-12-31',
    'status' => 'approved', 'reviewed_by' => 7, 'reviewed_at' => '2026-01-02 10:00:00',
    'legal_basis' => 'Regla de prueba revisada', 'source_url' => 'https://example.org/legal',
];
$result = colombiaWithholdingCalculate($rule, '2026-12-05', 1_000_000, 52_374, '05001');
checkWithholding($result['applies'] && $result['amount_cop'] === 9660.0, 'Approved in-force rate should calculate rounded COP amount');
checkWithholding($result['rule_version'] === 2 && $result['source_url'] === 'https://example.org/legal', 'Calculation must retain rule version and legal provenance');
$below = colombiaWithholdingCalculate($rule, '2026-12-05', 52_373.99, 52_374, '05001');
checkWithholding(!$below['applies'] && $below['amount_cop'] === 0.0, 'Base below UVT threshold should not withhold');
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($rule, '2027-01-01', 1_000_000, 52_374, '05001'), 'Expired rules must be rejected');
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($rule, '2026-12-05', 1_000_000, 52_374, '11001'), 'Municipality mismatch must be rejected');
$draft = $rule;
$draft['status'] = 'draft';
expectWithholdingFailure(fn() => colombiaWithholdingCalculate($draft, '2026-12-05', 1_000_000, 52_374, '05001'), 'Draft rules must be rejected');
$adminPage = file_get_contents(__DIR__ . '/../admin/jcflow.php');
$rulePage = file_get_contents(__DIR__ . '/../admin/colombia_withholding_rules.php');
$postHandler = file_get_contents(__DIR__ . '/../admin/post/colombia_withholding_rule.php');
checkWithholding(is_string($adminPage) && str_contains($adminPage, 'colombiaWithholdingCalculate') && str_contains($adminPage, "'07' => 'retefuente'") && str_contains($adminPage, "'05' => 'reteica'"), 'JCFlow support issuance must use approved rules mapped to documented codes only');
checkWithholding(is_string($adminPage) && !str_contains($adminPage, 'retention_percent_07') && !str_contains($adminPage, 'retention_percent_05'), 'JCFlow support form must not ask an operator to type rates');
checkWithholding(is_string($rulePage) && str_contains($rulePage, 'Guardar borrador') && str_contains($rulePage, 'Revisada') && str_contains($rulePage, 'Vigente desde'), 'Admin UI must support versioned reviewed rules and effective dates');
checkWithholding(is_string($postHandler) && str_contains($postHandler, 'Regla tributaria Colombia') && str_contains($postHandler, "status='approved'"), 'Rule approval and suspension must be audited');
checkWithholding(is_string($postHandler) && str_contains($postHandler, "gov\\.co") && str_contains($postHandler, 'overlap'), 'Rule sources must be official and approved versions cannot overlap');
echo "Colombian withholding calculator checks passed\n";
