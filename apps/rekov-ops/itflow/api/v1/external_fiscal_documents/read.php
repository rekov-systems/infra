<?php

/*
 * Read-only customer-scoped view of fiscal documents entered manually after
 * they were issued outside ITFlow. No uploaded files, internal notes, or
 * historical unverified integration data are returned by this endpoint.
 */
require_once '../validate_api_key.php';
require_once '../require_get_method.php';

if (intval(lookupUserPermission('module_sales')) < 1) {
    apiDeny(apiPermissionText('module_sales', 1));
}

$where = '1 = 1';
if (isset($_GET['external_fiscal_document_id'])) {
    $where .= ' AND d.external_fiscal_document_id = ' . intval($_GET['external_fiscal_document_id']);
}
if (isset($_GET['invoice_id'])) {
    $where .= ' AND d.invoice_id = ' . intval($_GET['invoice_id']);
}

$sql = mysqli_query($mysqli, "SELECT d.external_fiscal_document_id, d.client_id, d.invoice_id,
        d.related_external_document_id, d.document_kind, d.provider_name, d.fiscal_prefix,
        d.fiscal_number, d.cufe, d.issue_date, d.due_date, d.currency_code,
        d.subtotal, d.discount_amount, d.tax_amount, d.withholding_amount,
        d.total_amount, d.outstanding_amount, d.external_status
    FROM external_fiscal_documents d
    WHERE $where " . apiClientScopeSql('d.client_id') . "
    ORDER BY d.issue_date DESC, d.external_fiscal_document_id DESC
    LIMIT $limit OFFSET $offset");

if (!$sql) {
    error_log('External fiscal document API read failed: ' . $mysqli->error);
    header('HTTP/1.1 500 Internal Server Error');
    echo json_encode(['success' => 'False', 'message' => 'Could not read the external fiscal document register.']);
    exit();
}

$rows = [];
while ($row = mysqli_fetch_assoc($sql)) {
    $rows[] = $row;
}
echo json_encode(['success' => 'True', 'message' => 'Success', 'count' => count($rows), 'data' => $rows]);
