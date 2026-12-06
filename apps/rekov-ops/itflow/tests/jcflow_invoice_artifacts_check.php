<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$invoice = file_get_contents($root . '/agent/invoice.php');
$files = file_get_contents($root . '/functions/files.php');
$download = file_get_contents($root . '/agent/file.php');
$checks = [
    'XML is an allowed protected client-file type' => str_contains($files, "'key', 'bat', 'stk', 'swb', 'xml'"),
    'fiscal PDF link uses the stored file ID and normal permission-checked route' => str_contains($invoice, "invoice_jcflow_pdf_file_id") && str_contains($invoice, 'file.php?file_id=<?= intval($invoice[\'invoice_jcflow_pdf_file_id\'])') && str_contains($download, "enforceUserPermission('module_client')") && str_contains($download, 'enforceClientAccess()'),
    'fiscal XML download uses the stored file ID and normal permission-checked route' => str_contains($invoice, "invoice_jcflow_xml_file_id") && str_contains($invoice, 'file.php?file_id=<?= intval($invoice[\'invoice_jcflow_xml_file_id\'])'),
    'fiscal artifact link labels use Spanish localization keys' => str_contains($invoice, "rekovT('Open JCFlow PDF')") && str_contains($invoice, "rekovT('Download JCFlow XML')"),
];
$failed = array_keys(array_filter($checks, static fn($ok) => !$ok));
if ($failed) {
    fwrite(STDERR, implode("\n", $failed) . "\n");
    exit(1);
}
echo count($checks) . " JCFlow invoice-artifact assertions passed.\n";
