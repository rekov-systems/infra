<?php
$root = dirname(__DIR__);
$seed = file_get_contents($root . '/setup/seed_data.php');
$schema = file_get_contents($root . '/db.sql');
$assert = static function ($ok, $message) {
    if (!$ok) {
        fwrite(STDERR, "FAIL: $message\n");
        exit(1);
    }
};
$assert(str_contains($seed, "\$schema_snapshot_version = '4.4.14'")
    && !str_contains($seed, 'LATEST_DATABASE_VERSION'), 'fresh setup leaves Rekov migrations newer than db.sql pending');
$assert(str_contains($schema, '`product_public`') && str_contains($schema, '`invoice_jcflow_prefix`'), '4.4.14 is present in the vendored schema snapshot');
$assert(is_file($root . '/admin/database_updates/4.4.15.php') && is_file($root . '/admin/database_updates/4.4.18.php'), 'newer database changes will be applied by first-boot update_cli');
echo "Fresh setup applies migrations newer than the vendored database snapshot.\n";
