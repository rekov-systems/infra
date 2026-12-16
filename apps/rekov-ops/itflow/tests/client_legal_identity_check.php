<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$schema = file_get_contents($root . '/db.sql');
$migration = file_get_contents($root . '/admin/database_updates/4.4.23.php');
$add = file_get_contents($root . '/agent/modals/client/client_add.php');
$edit = file_get_contents($root . '/agent/modals/client/client_edit.php');
$post = file_get_contents($root . '/agent/post/client.php');
$billing = file_get_contents($root . '/functions/billing.php');
$client_helper = file_get_contents($root . '/functions/client.php');
$paper = file_get_contents($root . '/includes/billing_paper.php');
$pdf = file_get_contents($root . '/functions/billing_pdf.php');
$i18n = file_get_contents($root . '/functions/rekov_i18n.php');
$contracts = file_get_contents($root . '/functions/contract_signature.php');
$amendments = file_get_contents($root . '/functions/contract_amendment.php');
$company_form = file_get_contents($root . '/admin/settings_company.php');
$company_post = file_get_contents($root . '/admin/post/settings_company.php');
$company_migration = file_get_contents($root . '/admin/database_updates/4.4.24.php');
$company_identity_migration = file_get_contents($root . '/admin/database_updates/4.4.25.php');
$schema = file_get_contents($root . '/db.sql');
$checks = [
    'fresh installs contain legal and trade names' => str_contains($schema, 'client_legal_name') && str_contains($schema, 'client_trade_name'),
    'upgrade adds both names idempotently' => substr_count($migration, 'information_schema.COLUMNS') === 1 && str_contains($migration, 'client_legal_name') && str_contains($migration, 'client_trade_name'),
    'client create and edit forms expose both names' => substr_count($add, 'name="legal_name"') === 1 && substr_count($add, 'name="trade_name"') === 1 && str_contains($edit, 'client_legal_name') && str_contains($edit, 'client_trade_name'),
    'create and update persist sanitized business names' => substr_count($post, "client_legal_name = NULLIF('") === 2 && substr_count($post, "client_trade_name = NULLIF('") === 2,
    'billing output uses the legal name and preserves trade name' => str_contains($billing, 'legal_name_display') && str_contains($paper, 'trade_name_display') && str_contains($paper, 'legal_name_display'),
    'downloadable quotes, invoices and statements use legal name, trade name and formatted tax ID' => substr_count($pdf, "'Trade name'") >= 2 && substr_count($pdf, "\$bill_to['tax_id_display']") >= 2 && substr_count($pdf, "\$bill_to['legal_name_display']") >= 2,
    'quotes and internal billing use distinct non-fiscal notices in HTML and PDF' => str_contains($paper, "\$paper_type === 'quote'") && str_contains($pdf, "\$type === 'quote'") && str_contains($i18n, 'This quote is a commercial offer, not an electronic sales invoice or fiscal equivalent.') && str_contains($i18n, 'Internal administrative billing record, not an electronic sales invoice or fiscal equivalent.'),
    'contract and amendment party blocks use legal identity and tax ID' => str_contains($contracts, "'client' => (string) (\$bill_to['legal_name_display']") && str_contains($contracts, "'client tax id' => (string) (\$bill_to['tax_id_display']") && str_contains($amendments, "\$bill_to['tax_id_display']"),
    'company settings keep a separate Colombia NIT check digit and print it on billing documents' => str_contains($company_form, 'company_tax_id_check_digit') && str_contains($company_post, "company_tax_id_check_digit']") && str_contains($company_migration, 'company_tax_id_check_digit') && str_contains($billing, 'company_tax_id_display') && str_contains($pdf, 'company_tax_id_display'),
    'company legal and trade names plus judicial-notice address are editable and upgrade safely' => str_contains($schema, '`company_legal_name`') && str_contains($schema, '`company_trade_name`') && str_contains($schema, '`company_judicial_address`') && str_contains($company_identity_migration, 'information_schema.COLUMNS') && str_contains($company_form, 'company_legal_name') && str_contains($company_form, 'company_trade_name') && str_contains($company_form, 'company_judicial_address') && str_contains($company_post, "'company_judicial_address'") && str_contains($billing, 'company_legal_name_display'),
    'public commercial documents print registered name, optional trade name and separate judicial-notice address' => str_contains($paper, 'company_legal_name_display') && str_contains($paper, 'company_judicial_address') && str_contains($pdf, 'company_legal_name_display') && str_contains($pdf, 'company_judicial_address') && str_contains($contracts, "'company judicial address'") && str_contains($amendments, 'company_legal_name_display'),
    'client-facing quotes always identify the registered company for electronic offers' => str_contains($paper, "\$paper_type === 'quote'") && str_contains($pdf, "\$type === 'quote'"),
    'Colombian quotes expose the SIC consumer-protection link online and in PDF' => str_contains($paper, "\$paper_company['company_country'] ?? '') === 'Colombia'") && str_contains($pdf, 'www.sic.gov.co/denuncias-y-demandas-en-materia-de-proteccion-al-consumidor') && str_contains($i18n, 'Colombian consumer protection authority (SIC)'),
    'billing identity prints NIT with separately stored check digit' => str_contains($billing, 'client_tax_id_check_digit') && str_contains($billing, "'NIT: ' . \$tax_id . (\$dv !== '' ? '-' . \$dv : '')"),
    'generic client tax IDs retain their country/type and hide DIAN data for other jurisdictions' => str_contains($schema, '`client_tax_id_jurisdiction` char(2)') && str_contains($post, 'client_tax_id_jurisdiction = NULLIF') && str_contains($client_helper, "\$jurisdiction === 'CO'") && str_contains($billing, "\$row['client_tax_id_type']"),
    'client tax jurisdiction upgrade backfills only identified Colombian records' => str_contains(file_get_contents($root . '/admin/database_updates/4.4.29.php'), "client_dian_document_type IN ('13', '22', '31', '41')"),
    'client create/edit forms use the supported Colombian identity catalog' => str_contains($add, 'colombiaDianIdentityTypes()') && str_contains($edit, 'colombiaDianIdentityTypes()'),
];
$failed = array_keys(array_filter($checks, static fn($passed) => !$passed));
if ($failed) {
    fwrite(STDERR, "Failed: " . implode(', ', $failed) . "\n");
    exit(1);
}
echo count($checks) . " client legal identity checks passed.\n";
