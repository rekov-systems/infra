<?php

/* Serve a stored JCFlow fiscal artifact only to finance staff with expense access. */
require_once '../config.php';
require_once '../functions.php';
require_once '../includes/check_login.php';

enforceUserPermission('module_financial');
$expense_id = intval($_GET['expense_id'] ?? 0);
$kind = (string) ($_GET['kind'] ?? '');
$row = expenseRow($expense_id);
if (!$row || intval($row['expense_client_id']) !== 0 || !$row['expense_jcflow_document_id']
    || !in_array($kind, ['pdf', 'xml'], true)) {
    http_response_code(404);
    exit(rekovT('Fiscal artifact not found'));
}

$path = expenseJcflowArtifactPath($expense_id, $row['expense_jcflow_document_id'], $kind);
if ($path === '') {
    http_response_code(404);
    exit(rekovT('Fiscal artifact is not stored yet'));
}

$label = trim((string) ($row['expense_jcflow_prefix'] ?? '') . (string) ($row['expense_jcflow_number'] ?? ''));
$filename = 'JCFlow-documento-soporte-' . ($label !== '' ? preg_replace('/[^A-Za-z0-9._-]+/', '-', $label) : intval($row['expense_jcflow_document_id'])) . '.' . $kind;
header('Content-Type: ' . ($kind === 'pdf' ? 'application/pdf' : 'application/xml; charset=UTF-8'));
header('Content-Disposition: ' . ($kind === 'pdf' ? 'inline' : 'attachment') . '; filename="' . $filename . '"');
header('Content-Length: ' . filesize($path));
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
while (ob_get_level()) {
    ob_end_clean();
}
readfile($path);
exit;
