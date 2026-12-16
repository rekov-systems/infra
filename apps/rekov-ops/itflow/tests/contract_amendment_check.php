<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$migration = file_get_contents($root . '/admin/database_updates/4.4.22.php');
$billing_migration = file_get_contents($root . '/admin/database_updates/4.4.26.php');
$schema = file_get_contents($root . '/db.sql');
$functions = file_get_contents($root . '/functions/contract_amendment.php');
$signing = file_get_contents($root . '/functions/contract_signature.php');
$post = file_get_contents($root . '/agent/post/contract.php');
$billing = file_get_contents($root . '/functions/billing.php');
$page = file_get_contents($root . '/agent/contract.php');
$guest = file_get_contents($root . '/guest/guest_view_contract.php');
$checks = [
    'migration stores each amendment as an independent contract child' => str_contains($migration, 'CREATE TABLE IF NOT EXISTS `contract_amendments`') && str_contains($migration, 'FOREIGN KEY (`contract_amendment_contract_id`)'),
    'migration links signature rounds to amendments without changing historical rounds' => str_contains($migration, 'contract_signature_amendment_id') && str_contains($migration, 'DEFAULT NULL'),
    'fresh schema includes amendment and signature relationship tables' => str_contains($schema, 'CREATE TABLE `contract_amendments`') && str_contains($schema, '`contract_signature_amendment_id` int(11) DEFAULT NULL'),
    'amendment snapshot shows prior and new price, scope and effective date' => str_contains($functions, 'Precio anterior') && str_contains($functions, 'Precio acordado') && str_contains($functions, 'Alcance anterior') && str_contains($functions, 'Alcance acordado') && str_contains($functions, 'Vigencia del cambio'),
    'base contract signature history excludes amendment rounds' => str_contains($signing, 'AND contract_signature_amendment_id$amendment_filter'),
    'client and countersignature update amendment lifecycle' => str_contains($signing, "contract_amendment_status = 'client_signed'") && str_contains($signing, "contract_amendment_status = 'executed'"),
    'handler sends the immutable snapshot through the existing signature and email trail' => str_contains($post, 'contractAmendmentDocument($row') && str_contains($post, '$snapshot, $amendment_id'),
    'agent screen shows amendment status and preserves the original contract' => str_contains($page, 'contract-amendments') && str_contains($page, 'contractAmendmentsForContract'),
    'public signature page displays the stored amendment' => str_contains($guest, 'contract_amendment_title') && str_contains($guest, 'contract_signature_document'),
    'signed price changes map to a selected recurring line without rewriting invoices' => str_contains($billing_migration, 'contract_amendment_recurring_item_id') && str_contains($billing_migration, 'contract_amendment_recurring_item_name') && str_contains($schema, '`contract_amendment_billing_applied_at`') && str_contains($functions, 'contractAmendmentApplyRecurringPrice') && str_contains($billing, 'contractAmendmentApplyRecurringPrice($recurring_invoice_id, $due)') && str_contains($page, 'contractAmendmentBillingState') && str_contains($page, 'contract_amendment_recurring_item_name') && str_contains($post, 'contract_amendment_recurring_item_id'),
    'recurring amendment prices are checked against cadence and old unit price' => str_contains($post, 'contractAmendmentFrequencyMatchesRecurring') && str_contains($post, '$price') && str_contains($functions, 'The recurring line price changed after the amendment was sent'),
];
$failed = array_keys(array_filter($checks, static fn($passed) => !$passed));
if ($failed) {
    fwrite(STDERR, "Failed: " . implode(', ', $failed) . "\n");
    exit(1);
}
echo count($checks) . " contract amendment checks passed.\n";

require_once $root . '/functions/rekov_i18n.php';
require_once $root . '/functions/contract_amendment.php';
foreach ([
    ['Mensual', 'month', true], ['Cada mes', 'month', true], ['Quarterly', 'quarter', true], ['Trimestral', 'quarter', true], ['Anual', 'year', true],
    ['Mensual', 'quarter', false], ['Por hora', 'month', false], ['Anual', 'week', false],
] as [$price_frequency, $schedule, $expected]) {
    if (contractAmendmentFrequencyMatchesRecurring($price_frequency, $schedule) !== $expected) {
        fwrite(STDERR, "FAIL: recurring amendment cadence validation for $price_frequency / $schedule\n");
        exit(1);
    }
}
echo "Recurring price cadence validation passed.\n";
