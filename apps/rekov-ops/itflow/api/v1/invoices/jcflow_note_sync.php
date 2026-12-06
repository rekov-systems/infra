<?php
/* Persist one JCFlow credit/debit note without replacing its source invoice data. */
require_once '../validate_api_key.php';
require_once '../require_post_method.php';

$invoice_id = intval($_POST['invoice_id'] ?? 0);
$environment = (string) ($_POST['environment'] ?? '');
$document_type = intval($_POST['document_type'] ?? 0);
$operation_reference = trim((string) ($_POST['operation_reference'] ?? ''));
$document_id = intval($_POST['jcflow_document_id'] ?? 0);
if ($invoice_id < 1 || !in_array($environment, ['test', 'production'], true)
    || !in_array($document_type, [4, 5], true)
    || !preg_match('/^[A-Za-z0-9._-]{1,48}$/', $operation_reference)
    || $document_id < 1) {
    http_response_code(400);
    echo json_encode(['success' => 'False', 'message' => 'Invalid invoice adjustment reference.']);
    exit();
}

$invoice = mysqli_fetch_assoc(mysqli_query($mysqli,
    "SELECT invoice_id, invoice_client_id, invoice_jcflow_document_id FROM invoices
     WHERE invoice_id = $invoice_id AND 1=1 " . apiClientScopeSql('invoice_client_id') . " LIMIT 1"));
if (!$invoice || intval($invoice['invoice_jcflow_document_id']) < 1) {
    http_response_code(404);
    echo json_encode(['success' => 'False', 'message' => 'Accepted source invoice not found.']);
    exit();
}
$source_id = intval($_POST['source_document_id'] ?? 0);
if ($source_id !== intval($invoice['invoice_jcflow_document_id'])) {
    http_response_code(409);
    echo json_encode(['success' => 'False', 'message' => 'JCFlow note does not reference this source invoice.']);
    exit();
}

$field = static function ($name, $limit) {
    return escapeSql(mb_substr(trim((string) ($_POST[$name] ?? '')), 0, $limit));
};
$prefix = $field('prefix', 32);
$number = $field('number', 32);
$source_document_id = intval($_POST['source_document_id'] ?? 0);
$reason_code = $field('reason_code', 8);
$reason = $field('reason', 500);
$reason_code_raw = trim((string) ($_POST['reason_code'] ?? ''));
$reason_raw = trim((string) ($_POST['reason'] ?? ''));
if ($source_document_id !== intval($invoice['invoice_jcflow_document_id'])
    || !in_array($reason_code_raw, $document_type === 4 ? ['1', '2', '3', '4', '5'] : ['3'], true)
    || mb_strlen($reason_raw) < 15 || mb_strlen($reason_raw) > 500) {
    http_response_code(400);
    echo json_encode(['success' => 'False', 'message' => 'Invalid source document or adjustment concept/reason.']);
    exit();
}
$fiscal_id = $field('fiscal_id', 160);
$scheme = $field('fiscal_scheme', 16);
$status = $field('fiscal_status', 100);
$qr_url = $field('qr_url', 512);
$track_id = $field('dian_track_id', 128);
$status_code_raw = trim((string) ($_POST['status_code'] ?? ''));
$status_code = ctype_digit($status_code_raw) && intval($status_code_raw) >= 0 && intval($status_code_raw) <= 255
    ? intval($status_code_raw) : null;
$issued_raw = trim((string) ($_POST['issued_at'] ?? ''));
$issued_ts = $issued_raw !== '' ? strtotime($issued_raw) : false;
$issued_at = $issued_ts !== false ? "'" . escapeSql(date('Y-m-d H:i:s', $issued_ts)) . "'" : 'NULL';
$pdf_file_id = intval($_POST['pdf_file_id'] ?? 0) ?: 'NULL';
$xml_file_id = intval($_POST['xml_file_id'] ?? 0) ?: 'NULL';
$response = trim((string) ($_POST['fiscal_response'] ?? ''));
if (strlen($response) > 30000) {
    http_response_code(413);
    echo json_encode(['success' => 'False', 'message' => 'Fiscal note detail is too large.']);
    exit();
}
$response_sql = $response !== '' ? "'" . escapeSql($response) . "'" : 'NULL';
$client_id = intval($invoice['invoice_client_id']);
$operation_sql = escapeSql($operation_reference);
$duplicate_document = mysqli_fetch_assoc(mysqli_query($mysqli,
    "SELECT invoice_id, operation_reference FROM invoice_jcflow_notes
     WHERE environment='" . escapeSql($environment) . "' AND jcflow_document_id=$document_id
     AND NOT (invoice_id=$invoice_id AND document_type=$document_type AND operation_reference='$operation_sql') LIMIT 1"));
if ($duplicate_document) {
    http_response_code(409);
    echo json_encode(['success' => 'False', 'message' => 'This JCFlow document ID is already linked to another fiscal note.']);
    exit();
}
$sql = "INSERT INTO invoice_jcflow_notes
    (invoice_id, invoice_client_id, environment, document_type, operation_reference, source_document_id, reason_code, reason,
     jcflow_document_id, prefix, number, fiscal_id, fiscal_scheme, status_code,
     fiscal_status, qr_url, dian_track_id, issued_at, pdf_file_id, xml_file_id, fiscal_response)
    VALUES ($invoice_id, $client_id, '" . escapeSql($environment) . "', $document_type, '$operation_sql', $source_document_id, '$reason_code', '$reason',
     $document_id, '$prefix', '$number', '$fiscal_id', '$scheme', " . ($status_code === null ? 'NULL' : $status_code) . ",
     '$status', '$qr_url', '$track_id', $issued_at, $pdf_file_id, $xml_file_id, $response_sql)
    ON DUPLICATE KEY UPDATE
     jcflow_document_id=VALUES(jcflow_document_id), prefix=VALUES(prefix), number=VALUES(number),
     source_document_id=VALUES(source_document_id), reason_code=VALUES(reason_code), reason=VALUES(reason),
     fiscal_id=VALUES(fiscal_id), fiscal_scheme=VALUES(fiscal_scheme), status_code=VALUES(status_code),
     fiscal_status=VALUES(fiscal_status), qr_url=VALUES(qr_url), dian_track_id=VALUES(dian_track_id),
     issued_at=VALUES(issued_at), pdf_file_id=VALUES(pdf_file_id), xml_file_id=VALUES(xml_file_id),
     fiscal_response=VALUES(fiscal_response)";
if (!mysqli_query($mysqli, $sql)) {
    http_response_code(500);
    echo json_encode(['success' => 'False', 'message' => 'Could not persist JCFlow note.']);
    exit();
}
$record_changed = mysqli_affected_rows($mysqli);

$note_id = intval(mysqli_insert_id($mysqli));
if ($note_id < 1) {
    $lookup = mysqli_fetch_assoc(mysqli_query($mysqli,
        "SELECT invoice_jcflow_note_id FROM invoice_jcflow_notes WHERE invoice_id=$invoice_id
         AND environment='" . escapeSql($environment) . "' AND document_type=$document_type
         AND operation_reference='$operation_sql' LIMIT 1"));
    $note_id = intval($lookup['invoice_jcflow_note_id'] ?? 0);
}
$label = ($document_type === 4 ? 'Nota crédito' : 'Nota débito') . ' JCFlow'
    . (($prefix !== '' || $number !== '') ? ' ' . trim($prefix . ' ' . $number) : ' en proceso')
    . ($fiscal_id !== '' ? ' · ' . $scheme . ' ' . $fiscal_id : '');
if ($record_changed !== 0) {
    logHistory('JCFlow', $label, $invoice_id);
    logAudit('Invoice', 'Edit', $label, $client_id, $invoice_id);
}
echo json_encode(['success' => 'True', 'message' => 'JCFlow note saved separately from its source invoice.',
    'data' => ['note_id' => $note_id, 'invoice_id' => $invoice_id]]);
