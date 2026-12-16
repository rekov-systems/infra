<?php
declare(strict_types=1);

require_once __DIR__ . '/../functions/vendor.php';

$root = dirname(__DIR__);
$migration = file_get_contents($root . '/admin/database_updates/4.4.7.php');
$form = file_get_contents($root . '/agent/modals/vendor/vendor_form.php');
$handler = file_get_contents($root . '/agent/post/vendor.php');
$imports = file_get_contents($root . '/functions/import_kinds.php');
$exports = file_get_contents($root . '/functions/export.php');
$client_export = file_get_contents($root . '/functions/client_export.php');

$valid = [
    'invoice_obligation' => 'not_obligated',
    'tax_id_jurisdiction' => 'CO',
    'tax_id_number' => '1018293847',
    'dian_document_type' => '13',
    'tax_address' => 'Carrera 1 # 2-3',
    'dian_municipality_code' => '05001',
    'dian_regime_code' => '49',
    'economic_activity_ciiu' => '6201',
    'invoice_obligation_basis' => 'RUT revisado por contabilidad el 2026-12-04',
];
$foreign = [
    'invoice_obligation' => 'not_applicable',
    'invoice_obligation_basis' => 'Proveedor extranjero; clasificación colombiana no aplicable.',
    'tax_id_jurisdiction' => 'US',
    'tax_id_type' => 'EIN',
    'tax_id_number' => '12-3456789',
];
$cases = [
    'blank profile remains unclassified' => [[], null],
    'a legal status without supporting basis is rejected' => [[...$valid, 'invoice_obligation_basis' => ''], 'basis'],
    'a DIAN document type without tax identification is rejected' => [[...$valid, 'tax_id_number' => ''], 'requires a Colombian tax ID'],
    'unsupported document types are rejected' => [[...$valid, 'dian_document_type' => '99'], 'document type'],
    'municipality requires five digits' => [[...$valid, 'dian_municipality_code' => '501'], 'five digits'],
    'municipality code is not repaired by stripping other characters' => [[...$valid, 'dian_municipality_code' => 'abc05001'], 'five digits'],
    'unknown municipality code is rejected' => [[...$valid, 'dian_municipality_code' => '99999'], 'official DIVIPOLA catalog'],
    'DANE municipality code is checked against the current catalog' => [[...$valid, 'dian_municipality_code' => '05001'], null],
    'a documented reviewed profile is accepted' => [$valid, null],
    'Colombian temporary protection ID can be recorded' => [[...$valid, 'dian_document_type' => '48'], null],
    'an international vendor can use its local tax ID' => [$foreign, null],
    'foreign tax ID cannot be assigned a Colombian DIAN document type' => [[...$foreign, 'dian_document_type' => '31'], 'requires a Colombian tax ID'],
    'foreign invoice status cannot be marked as a reviewed Colombian obligation' => [[...$foreign, 'invoice_obligation' => 'obligated'], 'Colombian invoice-obligation review'],
    'a Colombian tax ID requires the country code and document type' => [[...$valid, 'tax_id_jurisdiction' => ''], 'country or tax jurisdiction'],
];
$failed = [];
foreach ($cases as $label => [$input, $expected]) {
    $error = vendorFiscalProfileError($input);
    if ($expected === null ? $error !== null : !str_contains(strtolower((string) $error), strtolower($expected))) {
        $failed[] = $label;
    }
}
foreach (['11', '12', '13', '21', '22', '31', '41', '47', '48'] as $code) {
    $input = [...$valid, 'dian_document_type' => $code];
    if (vendorFiscalProfileError($input) !== null) $failed[] = "Colombian supplier identity type $code is accepted";
}
$before = ['vendor_tax_id_number' => '1018293847', 'vendor_tax_id_type' => '', 'vendor_tax_id_jurisdiction' => 'CO', 'vendor_dian_document_type' => '13', 'vendor_tax_address' => '',
    'vendor_dian_municipality_code' => '05001', 'vendor_dian_regime_code' => '49', 'vendor_invoice_obligation' => 'not_obligated',
    'vendor_invoice_obligation_basis' => 'RUT revisado por contabilidad el 2026-12-04'];
if (!vendorFiscalProfileChanged($before, $valid)) $failed[] = 'unchanged profile is stable';
if (!vendorFiscalProfileChanged($before, [...$valid, 'tax_id_number' => '900000000'])) $failed[] = 'tax ID edits trigger a re-review';
if (!str_contains($migration, "vendor_invoice_obligation` varchar(20) NOT NULL DEFAULT 'unknown'")) $failed[] = 'new suppliers remain unclassified by default';
if (!preg_match('/vendor_economic_activity_ciiu/', file_get_contents($root . '/admin/database_updates/4.4.19.php'))) $failed[] = 'supplier CIIU is stored by an idempotent migration';
if (!preg_match('/vendor_tax_id_jurisdiction/', file_get_contents($root . '/admin/database_updates/4.4.28.php'))) $failed[] = 'supplier tax jurisdiction is added by an idempotent migration';
if (!str_contains($form, 'name="legal_name"') || !str_contains($form, 'name="tax_id_jurisdiction"')) $failed[] = 'supplier legal identity and international tax jurisdiction can be entered';
if (!str_contains($form, 'colombiaDianIdentityTypes()')) $failed[] = 'supplier form uses the complete supported Colombian identity catalog';
if (!str_contains($imports, "'legal_name' => \$f('Legal Name'") || !str_contains($imports, "'country' => \$f('Country', ['País'])")) $failed[] = 'vendor legal identity and international address can be imported';
if (!str_contains($exports, "'vendor_tax_id_jurisdiction' => ['label' => 'Tax ID Jurisdiction'")) $failed[] = 'vendor identity fields can be selected for export';
if (!str_contains($client_export, "'legal_name' => \$row['vendor_legal_name']") || !str_contains($client_export, "'country' => \$row['vendor_country']")) $failed[] = 'client archive includes supplier legal identity and address';
if (!str_contains($form, 'vendor_invoice_obligation === \'not_obligated\'')) $failed[] = 'only an explicit reviewed selection can mark a supplier not obliged';
if (!str_contains($handler, "enforceUserPermission('module_financial', 2)")) $failed[] = 'fiscal classification changes require financial permission';

if (!isColombiaDivipolaMunicipalityCode('05001') || isColombiaDivipolaMunicipalityCode('99999')) $failed[] = 'vendor municipality uses the official DANE code catalog';
if (vendorFiscalProfileError([...$valid, 'dian_municipality_code' => '00000'], '00000') !== null) $failed[] = 'unchanged historical supplier code can still be edited without loss';
if (!str_contains($form, 'Search by code, municipality, or department.') || !str_contains($form, 'colombiaDivipolaMunicipalities()')) $failed[] = 'supplier form provides a searchable DANE municipality catalog';
if ($failed) {
    fwrite(STDERR, implode("\n", $failed) . "\n");
    exit(1);
}
echo count($cases) + 9 . " supplier fiscal profile assertions passed.\n";
