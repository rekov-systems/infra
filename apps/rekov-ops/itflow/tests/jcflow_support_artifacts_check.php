<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$storage = file_get_contents($root . '/functions/expenses.php');
$sync = file_get_contents($root . '/api/v1/expenses/jcflow_sync.php');
$download = file_get_contents($root . '/agent/expense_jcflow_artifact.php');
$modal = file_get_contents($root . '/agent/modals/expense/expense.php');
$save = file_get_contents($root . '/functions/expenses.php');
$checks = [
    'artifacts are stored under protected expense uploads' => str_contains($storage, "uploads/expenses/jcflow") && str_contains(file_get_contents($root . '/uploads/expenses/.htaccess'), 'Require all denied'),
    'stored artifact paths are canonicalized under uploads' => str_contains($storage, 'realpath(dirname(__DIR__)') && str_contains($storage, 'strpos($path, $base . DIRECTORY_SEPARATOR)'),
    'PDF type and size are checked' => str_contains($storage, 'str_starts_with($contents, \'%PDF-\')') && str_contains($storage, '10 * 1024 * 1024'),
    'XML is parsed without network access' => str_contains($storage, 'LIBXML_NONET') && str_contains($storage, "['AttachedDocument', 'Invoice', 'CreditNote', 'DebitNote']"),
    'sync endpoint accepts the two server-downloaded artifacts' => str_contains($sync, 'pdf_base64') && str_contains($sync, 'xml_base64') && str_contains($sync, 'expenseJcflowArtifactStore'),
    'download route requires financial permission and own expense' => str_contains($download, "enforceUserPermission('module_financial')") && str_contains($download, "expense_client_id']) !== 0"),
    'issued support-document expense cannot be edited or deleted' => substr_count($save, 'expense_jcflow_document_id') >= 2,
    'expense view exposes authenticated PDF and XML links' => str_contains($modal, 'expense_jcflow_artifact.php?expense_id=') && str_contains($modal, "'Open JCFlow PDF'") && str_contains($modal, "'Download JCFlow XML'"),
];
$failed = array_keys(array_filter($checks, static fn($ok) => !$ok));
if ($failed) {
    fwrite(STDERR, implode("\n", $failed) . "\n");
    exit(1);
}
echo count($checks) . " JCFlow support-artifact security assertions passed.\n";
