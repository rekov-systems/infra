<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$migration = file_get_contents($root . '/admin/database_updates/4.4.6.php');
$withholding_migration = file_get_contents($root . '/admin/database_updates/4.4.10.php');
$page = file_get_contents($root . '/admin/colombia_fiscal.php');
$post = file_get_contents($root . '/admin/post/colombia_fiscal.php');
$i18n = file_get_contents($root . '/functions/rekov_i18n.php');
$checks = [
    'versioned annual UVT table' => str_contains($migration, 'CREATE TABLE IF NOT EXISTS `colombia_uvt_values`'),
    '2026 enacted UVT and source are seeded' => str_contains($migration, "VALUES (2026, 52374.00") && str_contains($migration, 'resolucion_dian_0238_2025.htm'),
    'no proposed 2027 UVT is treated as law' => !preg_match('/VALUES\s*\(2027\s*,/i', $migration),
    'admin reference screen explains missing approved year' => str_contains($page, 'No enacted UVT value is recorded for'),
    'admin UI can register only a final DIAN UVT with explicit confirmation' => str_contains($page, 'add_colombia_uvt_value') && str_contains($page, 'confirm_final_resolution'),
    'UVT registration controls have Spanish labels' => str_contains($i18n, "'Register an enacted annual UVT' => 'Registrar UVT anual promulgada'") && str_contains($i18n, "'Register enacted UVT' => 'Registrar UVT promulgada'") && str_contains($i18n, "'I verified this is the final published resolution, not a draft for comments.' => 'Confirmo que verifiqué que es la resolución final publicada y no un proyecto para comentarios.'"),
    'UVT POST handler requires admin and CSRF validation' => str_contains($post, 'validateCSRFToken()') && str_contains($post, '$session_is_admin'),
    'UVT registration enforces official DIAN HTTPS source and immutable annual insert' => str_contains($post, '$official_dian_host') && str_contains($post, 'parse_url(' . '$source_url' . ", PHP_URL_SCHEME) !== 'https'") && str_contains($post, 'INSERT INTO colombia_uvt_values') && !str_contains($post, 'UPDATE colombia_uvt_values'),
    'UVT registration records audit event and prevents annual duplicates' => str_contains($post, 'logAudit(\'UVT Colombia\'') && str_contains($post, 'mysqli_errno($mysqli) === 1062'),
    'admin screen cites current technical annex' => str_contains($page, 'documentacion-tecnica/'),
    'admin screen points to the current DIAN tax resolution compilation' => str_contains($page, 'resolucion_dian_0227_2025.htm'),
    '2027 UVT project is explicitly not treated as enacted after consultation closed' => str_contains($page, 'consulta pública cerró el 4 de diciembre de 2026') && str_contains($page, 'no se usa para cálculos'),
    'withholding regime history is stored with dates and provenance' => str_contains($withholding_migration, 'CREATE TABLE IF NOT EXISTS `colombia_withholding_regimes`') && str_contains($withholding_migration, 'source_url'),
    '2026 temporary suspension and July reactivation have separate effective windows' => str_contains($withholding_migration, "'2026-05-08', '2026-06-30'") && str_contains($withholding_migration, "'2026-07-01', null"),
    'admin fiscal references show the effective regime timeline and avoid claiming rate calculation' => str_contains($page, 'La regla aplicable depende de la fecha del pago o abono en cuenta') && str_contains($page, 'no calcula tarifas'),
];
$failed = array_keys(array_filter($checks, static fn($ok) => !$ok));
if ($failed) {
    fwrite(STDERR, implode("\n", $failed) . "\n");
    exit(1);
}
echo count($checks) . " Colombian fiscal reference assertions passed.\n";
