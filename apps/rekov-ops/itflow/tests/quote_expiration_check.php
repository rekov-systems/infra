<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$page = file_get_contents($root . '/agent/quote.php');
$modal = file_get_contents($root . '/agent/modals/quote/quote_extend.php');
$handler = file_get_contents($root . '/agent/post/quote.php');
$i18n = file_get_contents($root . '/functions/rekov_i18n.php');
$docs = file_get_contents(dirname($root) . '/docs/COLOMBIA-READY.md');
$checks = [
    'only expired sent and viewed offers show the separate extension workflow' => str_contains($page, "in_array(\$status, ['Sent', 'Viewed'], true)") && str_contains($page, 'modals/quote/quote_extend.php'),
    'extension modal captures only a future response deadline' => str_contains($modal, 'name="quote_expire"') && str_contains($modal, "date('Y-m-d', strtotime('+1 day'))") && !str_contains($modal, 'quote_currency_code') && !str_contains($modal, 'quote_discount'),
    'extension states that accepted pricing and terms stay unchanged' => str_contains($modal, 'The prices and terms already sent remain unchanged.'),
    'extension does not send mail automatically' => str_contains($modal, 'The client is not notified automatically.') && !str_contains($modal, 'sendQuoteEmail('),
    'server checks quote status, expiry, future date and that the deadline moves forward' => str_contains($handler, "in_array(\$row['quote_status'], ['Sent', 'Viewed'], true)") && str_contains($handler, 'quoteExpired($row)') && str_contains($handler, '$new_expiry_raw <= date(\'Y-m-d\')') && str_contains($handler, '$new_expiry_raw <= $row[\'quote_expire\']'),
    'server update is conditional and records an audit trail' => str_contains($handler, "quote_status IN ('Sent','Viewed')") && str_contains($handler, "logAudit('Quote', 'Extend'") && str_contains($handler, 'billingLog(\'quote\''),
    'customer can be told explicitly that no automatic notice was sent' => str_contains($i18n, 'El cliente no recibe un aviso automático.'),
    'documentation records locking, isolated expiry extension and quote revision lineage' => str_contains($docs, 'Una cotización vencida permite extender solo su fecha de vigencia') && str_contains($docs, 'Las copias para el mismo cliente conservan una relación de revisión navegable'),
];
$failed = array_keys(array_filter($checks, static fn(bool $passed): bool => !$passed));
if ($failed) {
    fwrite(STDERR, "Failed: " . implode(', ', $failed) . "\n");
    exit(1);
}
echo count($checks) . " quote expiration checks passed.\n";
