<?php
$root = dirname(__DIR__);
$endpoint = file_get_contents($root . '/api/v1/external_fiscal_documents/read.php');
$rbac = file_get_contents($root . '/api/v1/enforce_api_rbac.php');
$assert = static function ($ok, $message) {
    if (!$ok) {
        fwrite(STDERR, "FAIL: $message\n");
        exit(1);
    }
};
$assert(is_string($endpoint) && str_contains($endpoint, "lookupUserPermission('module_sales')"), 'external fiscal reads require Sales read permission');
$assert(is_string($rbac) && preg_match("/'external_fiscal_documents'\s*=>\s*'module_sales'/", $rbac) === 1, 'API resource is mapped to Sales RBAC');
$assert(is_string($endpoint) && str_contains($endpoint, "apiClientScopeSql('d.client_id')"), 'external fiscal reads use ITFlow user client scope');
$assert(is_string($endpoint) && str_contains($endpoint, 'd.invoice_id'), 'external fiscal records can be scoped to an internal commercial record');
$assert(is_string($endpoint) && !preg_match('/SELECT\s+\*/i', $endpoint), 'external fiscal endpoint uses an explicit data allowlist');
$assert(is_string($endpoint) && !preg_match('/pdf_file_id|xml_file_id|validation_file_id|d\.notes|external_fiscal_document_history/i', $endpoint), 'endpoint does not expose private files, notes, or unverified legacy history');
echo "5 external fiscal API read checks passed.\n";
