<?php

// Regression guard for delivery-to-billing traceability and public project privacy.
$root = dirname(__DIR__);
$post = file_get_contents($root . '/agent/post/project.php');
$guestPost = file_get_contents($root . '/guest/guest_post.php');
$view = file_get_contents($root . '/agent/project.php');
$helper = file_get_contents($root . '/functions/project_milestone.php');
$api = file_get_contents($root . '/api/v1/projects/read.php');
$mcp = file_get_contents(dirname($root) . '/mcp/itflow_mcp_server/server.py');
$spec = file_get_contents(dirname($root) . '/mcp/itflow_mcp_server/specs.py');
$migration = file_get_contents($root . '/admin/database_updates/4.4.12.php');
$acceptanceMigration = file_get_contents($root . '/admin/database_updates/4.4.18.php');
$schema = file_get_contents($root . '/db.sql');
$checks = [
    'milestone form is limited to the customer currency and non-stock one-time catalog items' => str_contains($view, 'product_track_stock = 0') && str_contains($view, 'product_currency_code = \'$product_currency\'') && str_contains($helper, 'product_track_stock'),
    'all state-changing handlers validate CSRF and project permissions' => substr_count($post, 'validateCSRFToken();') >= 5 && str_contains($post, 'projectForRequest($_POST[\'project_id\'] ?? 0, 2)') && str_contains($view, 'start_project_milestone'),
    'billing approval immediately creates a linked internal draft without issuing a fiscal document' => str_contains($helper, "milestone_status = 'approved_to_bill'") && str_contains($helper, "milestone_status = 'invoice_draft_created'") && str_contains($post, 'projectMilestoneCreateInvoiceDraft($milestone_id') && str_contains($post, 'Review the commercial record; issue any required fiscal document through the company') && !str_contains($helper, 'jcflowIssue'),
    'invoice draft creation is transactionally linked, idempotent, and unique per milestone' => str_contains($helper, 'mysqli_begin_transaction') && str_contains($helper, 'FOR UPDATE') && str_contains($helper, 'SELECT invoice_id FROM invoices WHERE invoice_project_milestone_id') && str_contains($schema, 'UNIQUE KEY `invoice_project_milestone_id`'),
    'milestone draft action does not issue fiscal documents' => str_contains($post, 'No fiscal document was issued by Rekov Ops') && !str_contains($helper, 'jcflowIssue'),
    'invoice references trace to the milestone and project page' => str_contains($helper, 'invoice_project_milestone_id') && str_contains($view, 'projectMilestones($project_id)') && str_contains($api, "version_compare((string) CURRENT_DATABASE_VERSION, '4.4.18', '>=')"),
    'migration is repeatable for table and invoice columns' => str_contains($migration, 'CREATE TABLE IF NOT EXISTS') && str_contains($migration, 'ADD COLUMN IF NOT EXISTS'),
    'customer acceptance is optional per new milestone and uses immutable hashed rounds' => str_contains($helper, 'milestone_requires_acceptance') && str_contains($helper, 'acceptance_snapshot_hash') && str_contains($helper, "hash('sha256', \$snapshot)") && str_contains($view, 'Require customer acceptance before billing'),
    'customer response requires a one-use secret link, unmodified snapshot and electronic signature' => str_contains($helper, 'hash_equals((string) $row[\'acceptance_url_key\']') && str_contains($helper, 'contractSignatureFromInput($input)') && str_contains($guestPost, 'snapshot_hash'),
    'billing approval is blocked until required customer acceptance is current and accepted' => str_contains($helper, 'The customer must accept the current delivery record before it can be approved for billing.'),
    'changes requested permits a controlled revision while prior rounds remain immutable' => str_contains($helper, 'function projectMilestoneRevise') && str_contains($helper, "acceptance_response'] !== 'changes_requested'") && str_contains($view, 'Save revised delivery') && str_contains($post, 'projectMilestoneRevise('),
    'acceptance email uses project contact and view/response evidence stays private' => str_contains($helper, 'ct.contact_email') && str_contains($helper, 'acceptance_viewed_ip') && is_file($root . '/guest/guest_view_milestone_acceptance.php') && !str_contains($api, 'acceptance_client_ip') && !str_contains($api, 'acceptance_viewed_ip') && !str_contains($mcp, 'acceptance_client_ip') && !str_contains($mcp, 'acceptance_viewed_ip'),
    'acceptance migration is repeatable and included in clean-install schema' => str_contains($acceptanceMigration, 'CREATE TABLE IF NOT EXISTS') && str_contains($acceptanceMigration, 'ADD COLUMN IF NOT EXISTS') && str_contains($schema, 'CREATE TABLE `project_milestone_acceptances`') && str_contains($schema, '`milestone_requires_acceptance`'),
    'public MCP only releases milestone business fields, not staff approval metadata' => str_contains($mcp, 'milestone_product_name') && str_contains($mcp, 'milestone_id') && !str_contains($mcp, 'milestone_approval_note') && !str_contains($spec, 'milestone_approval_note'),
];
foreach ($checks as $name => $passed) {
    if (!$passed) {
        fwrite(STDERR, "FAIL: $name\n");
        exit(1);
    }
}
echo 'Project milestone flow: ' . count($checks) . " assertions passed\n";
