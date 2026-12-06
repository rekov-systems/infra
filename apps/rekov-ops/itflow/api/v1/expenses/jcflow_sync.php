<?php
/* Persist only the fiscal identifiers returned by JCFlow for a company expense. */
require_once '../validate_api_key.php';
require_once '../require_post_method.php';

$expense_id = intval($_POST['expense_id'] ?? 0);
$env = (string) ($_POST['environment'] ?? '');
$document_id = intval($_POST['jcflow_document_id'] ?? 0);
$expense = $expense_id > 0 ? mysqli_fetch_assoc(mysqli_query($mysqli,
    "SELECT * FROM expenses WHERE expense_id = $expense_id AND expense_client_id = 0 AND expense_vendor_id > 0 AND 1=1 " . apiClientScopeSql('expense_client_id') . " LIMIT 1")) : null;
if (!$expense) {
    http_response_code(404);
    echo json_encode(['success' => 'False', 'message' => 'Company expense not found or not visible to this API key.']);
    exit();
}
if (!in_array($env, ['test', 'production'], true) || $document_id < 1) {
    http_response_code(400);
    echo json_encode(['success' => 'False', 'message' => 'Invalid JCFlow environment or support-document ID.']);
    exit();
}

$field = static function (string $name, int $limit): string {
    return escapeSql(mb_substr(trim((string) ($_POST[$name] ?? '')), 0, $limit));
};
$prefix = $field('prefix', 32);
$number = $field('number', 32);
$fiscal_id = $field('fiscal_id', 160);
$status = $field('fiscal_status', 64);
$qr_url = $field('qr_url', 512);
$pdf_url = $field('pdf_url', 512);
$xml_url = $field('xml_url', 512);

// Copy documents returned by JCFlow into the private expenses upload tree, so
// finance staff can open them without exposing JCFlow API keys.
$artifact_errors = [];
foreach (['pdf' => 'pdf_base64', 'xml' => 'xml_base64'] as $kind => $input) {
    $encoded = (string) ($_POST[$input] ?? '');
    if ($encoded === '') {
        continue;
    }
    if (strlen($encoded) > 14 * 1024 * 1024) {
        $artifact_errors[$kind] = 'Encoded artifact exceeds the upload limit';
        continue;
    }
    $contents = base64_decode($encoded, true);
    if ($contents === false) {
        $artifact_errors[$kind] = 'Invalid base64';
        continue;
    }
    $error = '';
    if (!expenseJcflowArtifactStore($expense_id, $document_id, $kind, $contents, $error)) {
        $artifact_errors[$kind] = $error;
    }
}

$sql = "UPDATE expenses SET expense_jcflow_environment = '" . escapeSql($env) . "',
    expense_jcflow_document_id = $document_id, expense_jcflow_prefix = '$prefix',
    expense_jcflow_number = '$number', expense_jcflow_fiscal_id = '$fiscal_id',
    expense_jcflow_status = '$status', expense_jcflow_qr_url = '$qr_url',
    expense_jcflow_pdf_url = '$pdf_url', expense_jcflow_xml_url = '$xml_url'
    WHERE expense_id = $expense_id AND expense_client_id = 0 LIMIT 1";
if (mysqli_query($mysqli, $sql)) {
    $display = trim($prefix . ' ' . $number);
    logHistory('JCFlow', 'Documento soporte ' . ($display !== '' ? $display : 'ID ' . $document_id) . ' vinculado al gasto de proveedor', $expense_id);
    logAudit('Expense', 'Edit', 'JCFlow support document ' . ($display !== '' ? $display : 'ID ' . $document_id) . ' linked to company expense', 0, $expense_id);
    echo json_encode(['success' => 'True', 'message' => 'JCFlow support-document result saved.', 'data' => ['expense_id' => $expense_id, 'artifact_errors' => $artifact_errors]]);
    exit();
}
http_response_code(500);
echo json_encode(['success' => 'False', 'message' => 'Could not save the JCFlow support-document result.']);
