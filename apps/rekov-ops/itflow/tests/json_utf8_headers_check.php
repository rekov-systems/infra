<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$failures = [];
$files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS));
foreach ($files as $file) {
    if (!$file->isFile() || $file->getExtension() !== 'php') continue;
    $relative = substr($file->getPathname(), strlen($root) + 1);
    if (preg_match('~^(?:libs|vendor|tests)/~', $relative)) continue;
    $source = file_get_contents($file->getPathname());
    if (!is_string($source)) continue;
    if (preg_match_all('/header\s*\(\s*([\'"])Content-Type:\s*application\/json\1\s*\)/i', $source, $matches, PREG_OFFSET_CAPTURE)) {
        foreach ($matches[0] as $match) {
            $line = substr_count(substr($source, 0, $match[1]), "\n") + 1;
            $failures[] = "$relative:$line sends JSON without an explicit UTF-8 charset";
        }
    }
}

$modal_header = file_get_contents($root . '/includes/modal_header.php');
$quote_form = file_get_contents($root . '/agent/modals/billing/billing_form.php');
if (!is_string($modal_header) || !str_contains($modal_header, 'Content-Type: application/json; charset=utf-8')) {
    $failures[] = 'dynamically loaded modal JSON declares UTF-8';
}
if (!is_string($quote_form) || !str_contains($quote_form, 'No constituye factura electrónica de venta ni documento equivalente fiscal') || preg_match('/JCFlow/i', $quote_form)) {
    $failures[] = 'commercial quote form has the current fiscal disclaimer and no retired-provider copy';
}

$api_key_validator = file_get_contents($root . '/api/v1/validate_api_key.php');
if (!is_string($api_key_validator)
    || !str_contains($api_key_validator, "__DIR__ . '/../../functions.php'")
    || !str_contains($api_key_validator, "__DIR__ . '/../../config.php'")) {
    $failures[] = 'API key validator loads application config and functions from api/v1';
}

if ($failures) {
    fwrite(STDERR, implode("\n", $failures) . "\n");
    exit(1);
}
echo "All JSON response headers declare UTF-8; quote modal copy is current.\n";
