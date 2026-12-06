<?php
/* Lock an internal invoice as soon as the MCP is about to submit it to JCFlow.
 * POST /api/v1/invoices/jcflow_lock.php
 */
require_once '../validate_api_key.php';
require_once '../require_post_method.php';

$invoice_id = intval($_POST['invoice_id'] ?? 0);
$environment = (string) ($_POST['environment'] ?? '');
if ($invoice_id < 1 || !in_array($environment, ['test', 'production'], true)) {
    http_response_code(400);
    echo json_encode(['success' => 'False', 'message' => 'Invalid invoice or JCFlow environment.']);
    exit();
}
$invoice = mysqli_fetch_assoc(mysqli_query($mysqli,
    "SELECT invoice_id, invoice_client_id, invoice_jcflow_status, invoice_jcflow_environment, invoice_jcflow_document_id
     FROM invoices WHERE invoice_id = $invoice_id AND 1=1 " . apiClientScopeSql('invoice_client_id') . " LIMIT 1"));
if (!$invoice) {
    http_response_code(404);
    echo json_encode(['success' => 'False', 'message' => 'Invoice not found or not visible to this API key.']);
    exit();
}
if (!empty($invoice['invoice_jcflow_document_id'])) {
    http_response_code(409);
    echo json_encode(['success' => 'False', 'message' => 'The invoice already has a JCFlow document.']);
    exit();
}
if (!empty($invoice['invoice_jcflow_status']) && $invoice['invoice_jcflow_environment'] !== $environment) {
    http_response_code(409);
    echo json_encode(['success' => 'False', 'message' => 'A JCFlow submission is already locked in another environment.']);
    exit();
}
$status = escapeSql('Emisión en curso; verificar estado antes de editar');
$sql = "UPDATE invoices SET invoice_jcflow_environment = '" . escapeSql($environment) . "',
        invoice_jcflow_status = IFNULL(NULLIF(invoice_jcflow_status, ''), '$status')
        WHERE invoice_id = $invoice_id AND invoice_client_id = " . intval($invoice['invoice_client_id']) . " LIMIT 1";
if (!mysqli_query($mysqli, $sql)) {
    http_response_code(500);
    echo json_encode(['success' => 'False', 'message' => 'Could not lock invoice for JCFlow issuance.']);
    exit();
}
echo json_encode(['success' => 'True', 'message' => 'Invoice locked for this JCFlow environment.']);
