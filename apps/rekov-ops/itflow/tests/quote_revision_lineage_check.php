<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$schema = file_get_contents($root . '/db.sql');
$migration = file_get_contents($root . '/admin/database_updates/4.4.30.php');
$copy = file_get_contents($root . '/agent/post/quote.php');
$view = file_get_contents($root . '/agent/quote.php');
$translations = file_get_contents($root . '/functions/rekov_i18n.php');
$checks = [
    'fresh schema stores a nullable, indexed parent link and safely clears it on deletion' => str_contains($schema, '`quote_revised_from_id` int(11) DEFAULT NULL') && str_contains($schema, 'KEY `quote_revised_from_id`') && str_contains($schema, 'quotes_revision_origin_fk') && str_contains($schema, 'REFERENCES `quotes` (`quote_id`) ON DELETE SET NULL'),
    'upgrade adds the relationship idempotently' => str_contains($migration, 'information_schema.COLUMNS') && str_contains($migration, 'information_schema.STATISTICS') && str_contains($migration, 'information_schema.REFERENTIAL_CONSTRAINTS'),
    'copy links a revision only when source and destination clients match' => str_contains($copy, '$client_id === $source_client_id') && str_contains($copy, 'quote_revised_from_id = $revision_source_sql'),
    'quote page lists parent and later same-client revisions' => str_contains($view, 'quote_revised_from_id') && str_contains($view, 'Revised from') && str_contains($view, 'quote_client_id = $client_id'),
    'offer lineage labels are translated for Colombian Spanish' => str_contains($translations, "'Offer history' => 'Historial de ofertas'") && str_contains($translations, "'Revised from' => 'Revisada desde'"),
];
$failed = array_keys(array_filter($checks, static fn($passed) => !$passed));
if ($failed) {
    fwrite(STDERR, "Failed: " . implode(', ', $failed) . "\n");
    exit(1);
}
echo count($checks) . " quote revision lineage checks passed.\n";
