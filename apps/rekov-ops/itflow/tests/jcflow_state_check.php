<?php

// Regression guard for separately persisted and localized DIAN lifecycle state.
$root = dirname(__DIR__);
$migration = file_get_contents($root . '/admin/database_updates/4.4.13.php');
$schema = file_get_contents($root . '/db.sql');
$sync = file_get_contents($root . '/api/v1/invoices/jcflow_sync.php');
$billing = file_get_contents($root . '/functions/billing.php');
$view = file_get_contents($root . '/agent/invoice.php');
$i18n = file_get_contents($root . '/functions/rekov_i18n.php');
$checks = [
    'migration adds a retry-safe structured JCFlow state code' => str_contains($migration, 'ADD COLUMN IF NOT EXISTS `invoice_jcflow_state_code`'),
    'fresh installs include the independent fiscal state code' => str_contains($schema, '`invoice_jcflow_state_code` tinyint'),
    'JCFlow status reconciliation stores its numeric state separately' => str_contains($sync, 'invoice_jcflow_state_code = $state_code'),
    'internal view displays fiscal lifecycle independent of commercial invoice state' => str_contains($view, 'billingJcflowStateLabel') && str_contains($billing, 'function billingJcflowStateLabel'),
    'DIAN lifecycle labels are localized to Spanish' => str_contains($i18n, 'Accepted by DIAN') && str_contains($i18n, 'Rejected by DIAN') && str_contains($i18n, 'Waiting for DIAN'),
];
foreach ($checks as $name => $passed) {
    if (!$passed) {
        fwrite(STDERR, "FAIL: $name\n");
        exit(1);
    }
}
echo 'JCFlow structured DIAN state: ' . count($checks) . " assertions passed\n";
