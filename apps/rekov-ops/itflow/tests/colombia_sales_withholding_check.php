<?php
putenv('REKOV_OPS_LOCALE=es_CO');
require_once __DIR__ . '/../functions/rekov_i18n.php';
require_once __DIR__ . '/../functions/colombia_sales_withholding.php';

$assert = static function (bool $condition, string $message): void {
    if (!$condition) throw new RuntimeException($message);
};
$rejects = static function (array $input): bool {
    try { colombiaSalesWithholdingInput($input); } catch (InvalidArgumentException) { return true; }
    return false;
};
$valid = [
    'withholding_type' => 'retefuente', 'certificate_number' => 'CERT-2026-01',
    'withholding_date' => '2026-12-06', 'taxable_base' => '1000000',
    'rate_percent' => '3.5', 'withheld_amount' => '35000', 'file_id' => '18', 'notes' => 'Certificado recibido',
];
$parsed = colombiaSalesWithholdingInput($valid);
$assert($parsed['amount'] === 35000.0 && $parsed['base'] === 1000000.0, 'Record the certificate values as supplied without recomputing or classifying tax');
$assert($rejects(array_merge($valid, ['withholding_type' => 'iva'])), 'Unsupported withholding types must fail closed');
$assert($rejects(array_merge($valid, ['withheld_amount' => '-1'])), 'Negative certificate amounts must fail');
$assert($rejects(array_merge($valid, ['withholding_date' => '2026-02-30'])), 'Impossible certificate dates must fail');
$assert($rejects(array_merge($valid, ['file_id' => '0'])), 'A certificate must reference an uploaded file');
$assert(rekovT('Customer withholdings') === 'Retenciones practicadas por el cliente', 'Withholding UI must be localized in Colombian Spanish');
$assert(colombiaSalesWithholdingStatusLabel('reported') === 'Reportada · pendiente de revisión', 'Withholding workflow status must be localized');

$root = dirname(__DIR__);
$migration = file_get_contents($root . '/admin/database_updates/4.4.17.php');
$handler = file_get_contents($root . '/agent/post/colombia_sales_withholding.php');
$invoice = file_get_contents($root . '/agent/invoice.php');
$billing = file_get_contents($root . '/functions/billing.php');
$assert(is_string($migration) && str_contains($migration, "enum('reported','verified','rejected')"), 'Certificates need pending, verified and rejected states');
$assert(is_string($handler) && str_contains($handler, "AND file_client_id = \$client_id") && str_contains($handler, "AND status = 'verified'"), 'Only the client\'s uploaded evidence can be linked, and only verified values affect balances');
$assert(is_string($handler) && !str_contains($handler, 'INTERNAL_JCFLOW_API_KEY') && !str_contains($handler, 'REKOV_OPS_MCP_INTERNAL_URL'), 'Certificate capture must not call JCFlow fiscal issuance');
$assert(is_string($billing) && str_contains($billing, 'invoiceWithheldSql') && str_contains($billing, "csw.status = 'verified'"), 'Invoice balances must count verified certificates separately from payments');
$assert(is_string($invoice) && str_contains($invoice, 'Customer withholdings') && str_contains($invoice, 'Certificate file'), 'Invoice UI must show certificate evidence and review controls');
echo "Customer-certified Colombian withholding checks passed\n";
