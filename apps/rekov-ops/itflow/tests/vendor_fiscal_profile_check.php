<?php
declare(strict_types=1);

require_once __DIR__ . '/../functions/vendor.php';

$root = dirname(__DIR__);
$migration = file_get_contents($root . '/admin/database_updates/4.4.7.php');
$form = file_get_contents($root . '/agent/modals/vendor/vendor_form.php');
$handler = file_get_contents($root . '/agent/post/vendor.php');

$valid = [
    'invoice_obligation' => 'not_obligated',
    'tax_id_number' => '1018293847',
    'dian_document_type' => '13',
    'tax_address' => 'Carrera 1 # 2-3',
    'dian_municipality_code' => '05001',
    'dian_regime_code' => '49',
    'invoice_obligation_basis' => 'RUT revisado por contabilidad el 2026-12-04',
];
$cases = [
    'blank profile remains unclassified' => [[], null],
    'a legal status without supporting basis is rejected' => [[...$valid, 'invoice_obligation_basis' => ''], 'basis'],
    'a DIAN document type without tax identification is rejected' => [[...$valid, 'tax_id_number' => ''], 'both'],
    'unsupported document types are rejected' => [[...$valid, 'dian_document_type' => '99'], 'document type'],
    'municipality requires five digits' => [[...$valid, 'dian_municipality_code' => '501'], 'five digits'],
    'a documented reviewed profile is accepted' => [$valid, null],
];
$failed = [];
foreach ($cases as $label => [$input, $expected]) {
    $error = vendorFiscalProfileError($input);
    if ($expected === null ? $error !== null : !str_contains(strtolower((string) $error), strtolower($expected))) {
        $failed[] = $label;
    }
}
$before = ['vendor_tax_id_number' => '1018293847', 'vendor_dian_document_type' => '13', 'vendor_tax_address' => '',
    'vendor_dian_municipality_code' => '05001', 'vendor_dian_regime_code' => '49', 'vendor_invoice_obligation' => 'not_obligated',
    'vendor_invoice_obligation_basis' => 'RUT revisado por contabilidad el 2026-12-04'];
if (!vendorFiscalProfileChanged($before, $valid)) $failed[] = 'unchanged profile is stable';
if (!vendorFiscalProfileChanged($before, [...$valid, 'tax_id_number' => '900000000'])) $failed[] = 'tax ID edits trigger a re-review';
if (!str_contains($migration, "vendor_invoice_obligation` varchar(20) NOT NULL DEFAULT 'unknown'")) $failed[] = 'new suppliers remain unclassified by default';
if (!str_contains($form, 'vendor_invoice_obligation === \'not_obligated\'')) $failed[] = 'only an explicit reviewed selection can mark a supplier not obliged';
if (!str_contains($handler, "enforceUserPermission('module_financial', 2)")) $failed[] = 'fiscal classification changes require financial permission';

if ($failed) {
    fwrite(STDERR, implode("\n", $failed) . "\n");
    exit(1);
}
echo count($cases) + 5 . " supplier fiscal profile assertions passed.\n";
