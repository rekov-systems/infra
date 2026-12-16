<?php

// Regression guard for quote-origin actions. Full persistence behavior is exercised
// by the deployment/staging flow against the supported MariaDB version.
$root = dirname(__DIR__);
$post = file_get_contents($root . '/agent/post/quote.php');
$view = file_get_contents($root . '/agent/quote.php');
$migration = file_get_contents($root . '/admin/database_updates/4.4.5.php');
$schema = file_get_contents($root . '/db.sql');
$contract = file_get_contents($root . '/agent/contract.php');
$project = file_get_contents($root . '/agent/project.php');
$invoice = file_get_contents($root . '/agent/invoice.php');
$checks = [
    'both conversion handlers require an accepted quote' => substr_count($post, '$quote[\'quote_status\'] !== \'Accepted\'') >= 2,
    'quote row is locked to prevent duplicate origin records' => substr_count($post, 'FOR UPDATE') >= 2,
    'contract is created as a draft' => str_contains($post, '$source_note, \'Draft\''),
    'accepted quote terms are copied into the client-facing contract body' => str_contains($post, 'contractDetailsWithAcceptedQuote') && str_contains(file_get_contents($root . '/functions/contract.php'), 'Propuesta comercial aceptada'),
    'accepted quote item groups and their periodic prices are snapshotted into the contract' => str_contains($post, 'quoteGroups($quote)') && str_contains(file_get_contents($root . '/functions/contract.php'), 'Precio acordado y periodicidad'),
    'project creation explicitly avoids automatic invoicing' => str_contains($view, 'No invoice is issued.'),
    'quote-project and quote-contract associations are migrated' => str_contains($migration, 'quote_contract_id') && str_contains($migration, 'quote_project_id'),
    'fresh installs include both associations' => str_contains($schema, '`quote_contract_id`') && str_contains($schema, '`quote_project_id`'),
    'origin links are unique and clear safely if a linked record is deleted' => str_contains($schema, 'UNIQUE KEY `quote_contract_id`') && str_contains($schema, 'ON DELETE SET NULL'),
    'actions only appear for accepted quotes' => substr_count($view, '$status === \'Accepted\'') >= 2,
    'contract and project pages link back to their source quote' => str_contains($contract, 'WHERE quote_contract_id = $contract_id') && str_contains($project, 'WHERE quote_project_id = $project_id'),
    'reverse links are constrained to the same client' => str_contains($contract, 'quote_client_id = $client_id') && str_contains($project, 'quote_client_id = $project_client_id'),
    'invoice view traces quote-originated invoices to delivery records' => str_contains($invoice, 'invoice_quote_id') && str_contains($invoice, 'quote_project_id') && str_contains($invoice, 'quote_contract_id'),
    'recurring invoices retain source-quote traceability' => str_contains($invoice, 'recurring_invoice_quote_id'),
    'invoice delivery links enforce the same-client boundary' => str_contains($invoice, 'project_client_id\']) !== $client_id') && str_contains($invoice, 'contract_client_id\']) !== $client_id'),
];
foreach ($checks as $name => $passed) {
    if (!$passed) {
        fwrite(STDERR, "FAIL: $name\n");
        exit(1);
    }
}
echo 'Quote origin flow: ' . count($checks) . " assertions passed\n";
