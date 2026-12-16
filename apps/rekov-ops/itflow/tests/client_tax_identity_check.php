<?php
declare(strict_types=1);

require_once __DIR__ . '/../functions/client.php';
$root = dirname(__DIR__);
$migration = file_get_contents($root . '/admin/database_updates/4.4.29.php');
$add = file_get_contents($root . '/agent/modals/client/client_add.php');
$edit = file_get_contents($root . '/agent/modals/client/client_edit.php');
$handler = file_get_contents($root . '/agent/post/client.php');
$schema = file_get_contents($root . '/db.sql');
$billing = file_get_contents($root . '/functions/billing.php');
$cases = [
    'US EIN remains generic and does not carry DIAN fields' => [
        ['tax_id_jurisdiction' => 'us', 'tax_id_type' => 'EIN', 'tax_id_number' => '12-3456789', 'dian_document_type' => '31', 'tax_id_check_digit' => '4'],
        ['tax_id_jurisdiction' => 'US', 'tax_id_type' => 'EIN', 'dian_document_type' => '', 'tax_id_check_digit' => '', 'dian_organization_type' => '', 'dian_municipality_code' => ''],
    ],
    'Colombian NIT retains its DIAN type and check digit' => [
        ['tax_id_jurisdiction' => 'CO', 'tax_id_type' => 'NIT', 'dian_document_type' => '31', 'tax_id_check_digit' => '7', 'dian_organization_type' => '1', 'dian_municipality_code' => '05001'],
        ['tax_id_jurisdiction' => 'CO', 'tax_id_type' => 'NIT', 'dian_document_type' => '31', 'tax_id_check_digit' => '7', 'dian_organization_type' => '1', 'dian_municipality_code' => '05001'],
    ],
    'Colombian PEP and PPT identity types are preserved' => [
        ['tax_id_jurisdiction' => 'CO', 'tax_id_type' => 'Documento de identificación', 'dian_document_type' => '48'],
        ['tax_id_jurisdiction' => 'CO', 'tax_id_type' => 'Documento de identificación', 'dian_document_type' => '48', 'tax_id_check_digit' => '', 'dian_organization_type' => '', 'dian_municipality_code' => ''],
    ],
    'invalid jurisdiction is not saved' => [
        ['tax_id_jurisdiction' => 'Colombia', 'dian_document_type' => '31'],
        ['tax_id_jurisdiction' => '', 'dian_document_type' => ''],
    ],
];
$failed = [];
foreach ($cases as $label => [$input, $expected]) {
    $actual = clientTaxIdentity($input);
    foreach ($expected as $key => $value) if (($actual[$key] ?? null) !== $value) $failed[] = $label;
}
if (!isColombiaDivipolaMunicipalityCode('05001') || isColombiaDivipolaMunicipalityCode('99999')) $failed[] = 'municipality validation uses the official code catalog';
if ((clientTaxIdentityError(['tax_id_jurisdiction' => 'CO', 'dian_municipality_code' => '99999']) ?? '') === '') $failed[] = 'invalid Colombian municipality is rejected on create and edit';
if (clientTaxIdentity(['tax_id_jurisdiction' => 'CO', 'dian_municipality_code' => ' 05001 '])['dian_municipality_code'] !== '05001') $failed[] = 'whitespace around a valid municipality code is trimmed consistently';
if (clientTaxIdentityError(['tax_id_jurisdiction' => 'CO', 'dian_municipality_code' => '00000'], '00000') !== null || clientTaxIdentity(['tax_id_jurisdiction' => 'CO', 'dian_municipality_code' => '00000'], '00000')['dian_municipality_code'] !== '00000') $failed[] = 'editing an old record preserves its pre-existing catalog code until changed';
if (clientTaxIdentityError(['tax_id_jurisdiction' => 'US', 'dian_municipality_code' => '99999']) !== null) $failed[] = 'municipality lookup is not applied to foreign clients';
if (count(colombiaDivipolaMunicipalities()) !== 1122) $failed[] = 'catalog matches the October 2026 DANE municipality workbook';
if (!str_contains($schema, '`client_tax_id_type` varchar(100)') || !str_contains($schema, '`client_tax_id_jurisdiction` char(2)')) $failed[] = 'fresh schema stores generic client tax identity';
if (!str_contains($migration, 'client_dian_document_type IN') || !str_contains($migration, 'information_schema.COLUMNS')) $failed[] = 'upgrade backfills only records known to be Colombian';
if (!str_contains($add, 'data-client-tax-jurisdiction') || !str_contains($edit, 'data-client-tax-jurisdiction')) $failed[] = 'client create and edit capture tax-ID jurisdiction';
if (!str_contains($add, 'Search by code, municipality, or department.') || !str_contains($edit, "colombiaDivipolaMunicipalities()")) $failed[] = 'client forms provide a searchable DANE municipality catalog';
if (substr_count($handler, 'client_tax_id_type =') < 2 || substr_count($handler, 'client_tax_id_jurisdiction =') < 2) $failed[] = 'create and update persist both tax-ID fields';
if (!str_contains($billing, "\$row['client_tax_id_type']")) $failed[] = 'commercial document identifies a generic foreign tax ID';
foreach (['11', '12', '13', '21', '22', '31', '41', '47', '48'] as $code) {
    if (!isColombiaDianIdentityType($code) || clientTaxIdentity(['tax_id_jurisdiction' => 'CO', 'dian_document_type' => $code])['dian_document_type'] !== $code) {
        $failed[] = "Colombian identity type $code is accepted and retained";
    }
}
if (isColombiaDianIdentityType('42') || isColombiaDianIdentityType('43') || isColombiaDianIdentityType('99')) $failed[] = 'foreign/no-identity reporting codes are not presented as Colombian-issued IDs';
if ($failed) { fwrite(STDERR, implode("\n", array_unique($failed)) . "\n"); exit(1); }
echo "" . (count($cases) + 12) . " client tax identity assertions passed.\n";
