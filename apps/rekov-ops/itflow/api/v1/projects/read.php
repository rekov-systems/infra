<?php
/*
 * API - Projects - Read
 * GET /api/v1/projects/read.php
 *
 * Projects - open, completed and archived - each with its reference (PRJ-12).
 * A project with no client (0) is internal work. One project, by project_id,
 * also has its tickets (of the clients the key's user can see) and its numbers
 * (projectStats()): tickets, open, done, overdue, tasks, tasks_done, and the
 * seconds logged on its tickets - all, billable, and billable but not yet invoiced.
 *
 *   project_id     optional - Just this project, with its tickets and numbers
 *   client_id      optional - Just this client's; 0 for internal projects
 *   limit, offset  optional - Paging
 */

require_once '../validate_api_key.php';
require_once '../require_get_method.php';

$columns = "projects.*, CONCAT(project_prefix, project_number) AS project_reference";

if (isset($_GET['project_id'])) {
    $id = intval($_GET['project_id']);
    $sql = mysqli_query($mysqli, "SELECT $columns FROM projects WHERE project_id = $id " . apiClientScopeSql('project_client_id'));
    if ($sql && ($row = mysqli_fetch_assoc($sql))) {
        $row['tickets'] = [];
        $tickets = mysqli_query($mysqli, "SELECT ticket_id, ticket_prefix, ticket_number, ticket_subject, ticket_status, ticket_status_name, ticket_priority,
                ticket_assigned_to, ticket_due_at, ticket_resolved_at, ticket_closed_at, ticket_client_id
            FROM tickets LEFT JOIN ticket_statuses ON ticket_status_id = ticket_status
            WHERE ticket_project_id = $id AND ticket_archived_at IS NULL " . clientScopeSql('ticket_client_id') . "
            ORDER BY ticket_id");
        while ($ticket = mysqli_fetch_assoc($tickets)) {
            $row['tickets'][] = $ticket;
        }
        // Customer-facing MCP sanitizes these fields after the verified-client scope is applied.
        // Keep the REST response useful to internal integrations too, but never include approval notes or staff identities.
        if (defined('CURRENT_DATABASE_VERSION') && version_compare((string) CURRENT_DATABASE_VERSION, '4.4.18', '>=')) {
            $row['milestones'] = [];
            $milestones = mysqli_query($mysqli, "SELECT m.milestone_id, m.milestone_name, m.milestone_description,
                    m.milestone_due_date, m.milestone_product_name, m.milestone_quantity, m.milestone_unit_price,
                    m.milestone_currency_code, m.milestone_status, i.invoice_prefix, i.invoice_number,
                    i.invoice_status, i.invoice_jcflow_status, i.invoice_jcflow_prefix, i.invoice_jcflow_number,
                    i.invoice_jcflow_document_id, i.invoice_jcflow_fiscal_id, i.invoice_jcflow_state_code,
                    (SELECT CASE WHEN a.acceptance_withdrawn_at IS NULL THEN a.acceptance_response ELSE NULL END FROM project_milestone_acceptances a WHERE a.acceptance_milestone_id = m.milestone_id ORDER BY a.acceptance_id DESC LIMIT 1) AS milestone_acceptance_status
                FROM project_milestones m
                LEFT JOIN invoices i ON i.invoice_project_milestone_id = m.milestone_id
                WHERE m.milestone_project_id = $id
                ORDER BY COALESCE(m.milestone_due_date, '9999-12-31'), m.milestone_id");
            while ($milestones && ($milestone = mysqli_fetch_assoc($milestones))) $row['milestones'][] = $milestone;
        }
        $row['stats'] = projectStats([$id])[$id];
        echo json_encode(['success' => 'True', 'count' => 1, 'data' => [$row]]);
        exit();
    }
} else {
    $sql = mysqli_query($mysqli, "SELECT $columns FROM projects WHERE 1=1 " . apiClientScopeSql('project_client_id') . " ORDER BY project_id LIMIT $limit OFFSET $offset");
}

// Output
require_once "../read_output.php";
