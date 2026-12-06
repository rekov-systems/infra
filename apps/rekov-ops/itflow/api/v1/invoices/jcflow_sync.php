<?php
/*
 * Rekov Ops - persist the fiscal result returned by JCFlow.
 * POST /api/v1/invoices/jcflow_sync.php
 * The JCFlow/DIAN status and official number are authoritative. This endpoint
 * only marks an invoice sent after DIAN acceptance (state 2).
 */
require_once '../validate_api_key.php';
require_once '../require_post_method.php';

$invoice_id = intval($_POST['invoice_id'] ?? 0);
$invoice = $invoice_id > 0 ? mysqli_fetch_assoc(mysqli_query($mysqli,
    "SELECT * FROM invoices WHERE invoice_id = $invoice_id AND 1=1 " . apiClientScopeSql('invoice_client_id') . " LIMIT 1")) : null;
if (!$invoice) {
    http_response_code(404);
    echo json_encode(['success' => 'False', 'message' => 'Invoice not found or not visible to this API key.']);
    exit();
}

$env = (string) ($_POST['environment'] ?? '');
$document_id = intval($_POST['jcflow_document_id'] ?? 0);
$state_code = intval($_POST['state_code'] ?? 0);
if (!in_array($env, ['test', 'production'], true) || $document_id < 1 || !in_array($state_code, [1, 2, 3, 4, 5, 6], true)) {
    http_response_code(400);
    echo json_encode(['success' => 'False', 'message' => 'Invalid JCFlow environment, document ID or fiscal state.']);
    exit();
}

$field = static function ($name, $limit) {
    return escapeSql(mb_substr(trim((string) ($_POST[$name] ?? '')), 0, $limit));
};
$prefix = $field('prefix', 32);
$number = $field('number', 32);
$fiscal_id = $field('fiscal_id', 128);
$scheme = $field('fiscal_scheme', 32);
$qr_url = $field('qr_url', 512);
$status = $field('fiscal_status', 64);
$track_id = $field('dian_track_id', 128);
$issued_at_raw = trim((string) ($_POST['issued_at'] ?? ''));
$issued_timestamp = $issued_at_raw !== '' ? strtotime($issued_at_raw) : false;
$issued_at = $issued_timestamp !== false ? "'" . escapeSql(date('Y-m-d H:i:s', $issued_timestamp)) . "'" : 'NULL';
$pdf_id = intval($_POST['pdf_file_id'] ?? 0) ?: 0;
$xml_id = intval($_POST['xml_file_id'] ?? 0) ?: 0;
$response = trim((string) ($_POST['fiscal_response'] ?? ''));
if (strlen($response) > 10000) {
    http_response_code(413);
    echo json_encode(['success' => 'False', 'message' => 'Fiscal status detail is too large.']);
    exit();
}
$response_sql = $response !== '' ? "'" . escapeSql($response) . "'" : 'NULL';
$update_status = $state_code === 2 ? "invoice_status = 'Sent'," : '';
$sql = "UPDATE invoices SET $update_status
    invoice_jcflow_environment = '" . escapeSql($env) . "',
    invoice_jcflow_document_id = $document_id,
    invoice_jcflow_prefix = '" . $prefix . "', invoice_jcflow_number = '" . $number . "',
    invoice_jcflow_fiscal_id = '" . $fiscal_id . "', invoice_jcflow_fiscal_scheme = '" . $scheme . "',
    invoice_jcflow_qr_url = '" . $qr_url . "', invoice_jcflow_status = '" . $status . "', invoice_jcflow_state_code = $state_code,
    invoice_jcflow_dian_track_id = '" . $track_id . "', invoice_jcflow_issued_at = $issued_at,
    invoice_jcflow_pdf_file_id = " . ($pdf_id ?: 'NULL') . ", invoice_jcflow_xml_file_id = " . ($xml_id ?: 'NULL') . ",
    invoice_jcflow_last_response = $response_sql
    WHERE invoice_id = $invoice_id AND invoice_client_id = " . intval($invoice['invoice_client_id']) . " LIMIT 1";

if (mysqli_query($mysqli, $sql)) {
    $label = trim($prefix . ' ' . $number);
    $fiscal_ref = trim($scheme . ' ' . $fiscal_id);
    $note = 'JCFlow ' . ($env === 'production' ? 'producción' : 'pruebas') . ': estado ' . $status .
        ($label !== '' ? ', consecutivo ' . $label : '') . ($fiscal_ref !== '' ? ', ' . $fiscal_ref : '');
    logHistory('JCFlow', $note, $invoice_id);
    logAudit('Invoice', 'Edit', $note, intval($invoice['invoice_client_id']), $invoice_id);
    echo json_encode(['success' => 'True', 'message' => 'JCFlow fiscal result saved.', 'data' => ['invoice_id' => $invoice_id, 'accepted' => $state_code === 2]]);
    exit();
}
http_response_code(500);
echo json_encode(['success' => 'False', 'message' => 'Could not save the JCFlow fiscal result.']);
