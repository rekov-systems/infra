<?php

$root = dirname(__DIR__);
$assertions = [];
$assert = static function (bool $condition, string $message) use (&$assertions): void {
    $assertions[] = [$condition, $message];
};

$migration_files = ['4.4.2.php', '4.4.8.php', '4.4.9.php', '4.4.13.php', '4.4.15.php'];
foreach ($migration_files as $file) {
    $contents = file_get_contents($root . '/admin/database_updates/' . $file);
    $assert(is_string($contents) && !preg_match('/(?:ADD COLUMN|CREATE TABLE)[^;]*(?:jcflow|JCFlow)/s', $contents), "$file does not provision retired provider schema");
}

$migration = file_get_contents($root . '/admin/database_updates/4.4.27.php');
$assert(is_string($migration) && str_contains($migration, 'external_fiscal_document_history') && str_contains($migration, 'JSON_OBJECT'), 'migration archives remaining provider-specific values before cleanup');
$assert(is_string($migration) && str_contains($migration, 'DROP COLUMN') && str_contains($migration, 'DROP TABLE `invoice_jcflow_notes`'), 'migration removes obsolete source schema after archiving');
$assert(is_string($migration) && str_contains($migration, 'not validated against an external authority'), 'historical values cannot be mistaken for verified fiscal documents');
$assert(is_string($migration) && str_contains($migration, 'CAST(s.`" . $primary_key . "` AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci'), 'history verification explicitly aligns source IDs with the archive collation');

$historic_import = file_get_contents($root . '/admin/database_updates/4.4.20.php');
$assert(is_string($historic_import) && str_contains($historic_import, 'CONVERT(x.fiscal_number USING utf8mb4) COLLATE utf8mb4_general_ci'), 'existing-install note deduplication handles mixed MariaDB collations');

$schema = file_get_contents($root . '/db.sql');
$assert(is_string($schema) && !str_contains($schema, '_jcflow_'), 'fresh schema has no retired integration columns');

$repository_root = getenv('REKOV_REPO_ROOT') ?: dirname($root, 3);
$backup_script = file_get_contents($repository_root . '/scripts/backup-rekov-ops.sh');
$assert(is_string($backup_script) && str_contains($backup_script, 'secret_files=(itflow_admin_password') && str_contains($backup_script, '"${secret_files[@]}"'), 'backups include only the runtime secrets used by the deployed stack');

$failures = array_filter($assertions, static fn($assertion) => !$assertion[0]);
foreach ($failures as [, $message]) fwrite(STDERR, "FAIL: $message\n");
if ($failures) exit(1);
echo count($assertions) . " retired fiscal provider schema checks passed\n";
