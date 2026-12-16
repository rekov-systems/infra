<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$schema = file_get_contents($root . '/db.sql');
$migration = file_get_contents($root . '/admin/database_updates/4.4.21.php');
$clientForm = file_get_contents($root . '/agent/modals/client/client_add.php');
$clientEdit = file_get_contents($root . '/agent/modals/client/client_edit.php');
$handler = file_get_contents($root . '/agent/post/client.php');
$clientHelper = file_get_contents($root . '/functions/client.php');
$checks = [
    'fresh installs store NIT check digit separately' => str_contains($schema, '`client_tax_id_check_digit` char(1) DEFAULT NULL'),
    'upgrade adds the field idempotently without rewriting existing identifiers' => str_contains($migration, 'information_schema.COLUMNS') && str_contains($migration, 'ALTER TABLE `clients` ADD COLUMN `client_tax_id_check_digit`'),
    'new client form accepts a one-digit check digit' => str_contains($clientForm, 'name="tax_id_check_digit"') && str_contains($clientForm, 'Dígito de verificación (NIT)'),
    'edit form loads and saves the existing check digit' => str_contains($clientEdit, 'client_tax_id_check_digit') && str_contains($clientEdit, 'name="tax_id_check_digit"'),
    'server accepts only one numeric digit for a Colombian NIT' => str_contains($clientHelper, "preg_match('/^[0-9]$/', (string) (\$post['tax_id_check_digit'] ?? ''))") && str_contains($handler, 'clientTaxIdentity($_POST)'),
    'both create and edit persist it independently' => substr_count($handler, "client_tax_id_check_digit = NULLIF('") === 2,
];
$failed = array_keys(array_filter($checks, static fn($passed) => !$passed));
if ($failed) {
    fwrite(STDERR, "Failed: " . implode(', ', $failed) . "\n");
    exit(1);
}
echo count($checks) . " Colombia NIT field checks passed.\n";
