<?php
require_once __DIR__ . '/../functions/format.php';
$session_company_locale = 'es_CO';
if (formatDate('2026-12-03') !== '3 de diciembre de 2026') {
    fwrite(STDERR, 'Spanish Colombia date formatting failed: ' . formatDate('2026-12-03') . "\n");
    exit(1);
}
if (!str_contains(formatDateTime('2026-12-03 18:49:35'), 'diciembre de 2026')) {
    fwrite(STDERR, "Spanish Colombia date-time formatting failed.\n");
    exit(1);
}
$session_company_locale = 'en_US';
if (formatDate('2026-12-03') !== 'Dec 3, 2026') {
    fwrite(STDERR, 'English date formatting fallback changed: ' . formatDate('2026-12-03') . "\n");
    exit(1);
}
echo "Colombian Spanish dates and English fallback formatting passed.\n";
