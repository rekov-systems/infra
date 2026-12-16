<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$migration = file_get_contents($root . '/admin/database_updates/4.4.31.php');
$deadline_migration = file_get_contents($root . '/admin/database_updates/4.4.32.php');
$privacy_migration = file_get_contents($root . '/admin/database_updates/4.4.33.php');
$refund_migration = file_get_contents($root . '/admin/database_updates/4.4.34.php');
$schema = file_get_contents($root . '/db.sql');
$public_form = file_get_contents($root . '/guest/consumer_request.php');
$privacy = file_get_contents($root . '/guest/privacy.php');
$post = file_get_contents($root . '/guest/consumer_request_post.php');
$agent = file_get_contents($root . '/agent/consumer_requests.php');
$agent_post = file_get_contents($root . '/agent/post/consumer_requests.php');
$quote = file_get_contents($root . '/guest/guest_view_quote.php');
$side_nav = file_get_contents($root . '/agent/includes/side_nav.php');
$notifications = file_get_contents($root . '/functions/notifications.php');
$checks = [
    'upgrade migration creates requests and append-only response events' => str_contains($migration, 'CREATE TABLE IF NOT EXISTS `consumer_requests`') && str_contains($migration, 'CREATE TABLE IF NOT EXISTS `consumer_request_events`'),
    'fresh schema contains the same request and event records' => str_contains($schema, 'CREATE TABLE `consumer_requests`') && str_contains($schema, 'CREATE TABLE `consumer_request_events`'),
    'upgrade and fresh schema include response classification, due date, extension and resolution fields' => str_contains($deadline_migration, 'consumer_request_response_due_on') && str_contains($deadline_migration, 'consumer_request_extension_notified_at') && str_contains($schema, 'consumer_request_legal_route') && str_contains($schema, 'consumer_request_resolved_at'),
    'upgrade and fresh schema include separate, manual refund status, amount, currency and dates' => str_contains($refund_migration, 'consumer_request_refund_status') && str_contains($refund_migration, 'consumer_request_refund_fulfilled_on') && str_contains($schema, 'consumer_request_refund_amount') && str_contains($schema, 'consumer_request_refund_currency'),
    'public form allows filing without a portal account and makes privacy-notice acknowledgement optional' => str_contains($public_form, 'No necesitas crear una cuenta') && str_contains($public_form, 'He leído el') && str_contains($public_form, '(opcional)') && str_contains($public_form, 'Esta constancia no es requisito para radicar') && !str_contains($post, 'empty($_POST[\'privacy_consent\'])'),
    'privacy notice describes controller, collected data, purposes, retention, rights and private tracking access' => str_contains($privacy, 'Responsable y contacto') && str_contains($privacy, 'Datos y finalidades') && str_contains($privacy, 'Acceso, conservación y seguridad') && str_contains($privacy, 'Tus derechos'),
    'public intake and privacy notice show the configured legal provider identity and notification address' => str_contains($public_form, 'company_legal_name_display') && str_contains($public_form, 'company_tax_id_display') && str_contains($public_form, 'company_judicial_address') && str_contains($privacy, 'company_judicial_address'),
    'public consumer form links to the SIC protection channel' => str_contains($public_form, 'sic.gov.co/denuncias-y-demandas-en-materia-de-proteccion-al-consumidor'),
    'public receipt shows a reference, filing timestamp and private follow-up link' => str_contains($public_form, 'consumer_request_reference') && str_contains($public_form, 'consumer_request_received_at') && str_contains($public_form, 'consumer_request_tracking_hash'),
    'submission validates CSRF and contact data, records optional privacy-notice acknowledgement, honeypot, and throttle' => str_contains($post, 'validateCSRFToken()') && str_contains($post, 'FILTER_VALIDATE_EMAIL') && str_contains($post, 'privacy_notice_acknowledged') && str_contains($post, 'consumer_request_privacy_notice_acknowledged_at') && str_contains($post, 'website') && str_contains($post, 'time() - $last_submission < 60'),
    'privacy migration renames historical consent timestamp without deleting it and records acknowledgement separately' => str_contains($privacy_migration, 'CHANGE COLUMN `consumer_request_privacy_accepted_at`') && str_contains($privacy_migration, 'consumer_request_privacy_notice_acknowledged') && str_contains($schema, 'consumer_request_privacy_notice_acknowledged_at'),
    'follow-up credentials are random and only their hash is persisted' => str_contains($post, 'random_bytes(32)') && str_contains($post, "hash('sha256', \$tracking_key)"),
    'staff response is protected by support permission and CSRF' => str_contains($agent_post, "enforceUserPermission('module_support', 2)") && str_contains($agent_post, 'validateCSRFToken()'),
    'agent inbox displays localized request kinds, status, history, and public response entry' => str_contains($agent, "'privacy' => 'Protección de datos personales'") && str_contains($agent, 'Historial visible al solicitante') && str_contains($agent, 'name="response"') && str_contains($agent_post, "'response';"),
    'radicados can be linked to a CRM client with client-scoped reads and writes' => str_contains($agent, 'clientScopeSql(\'consumer_request_client_id\')') && str_contains($agent, 'name="client_id"') && str_contains($agent_post, "lookupUserPermission('module_client') < 2") && str_contains($agent_post, 'hasClientAccess($client_id)'),
    'public follow-up only exposes response and extension notices for the matching bearer key' => str_contains($public_form, "hash_equals((string) \$request['consumer_request_tracking_hash'], hash('sha256', \$tracking_key))") && str_contains($public_form, "consumer_request_event_kind IN ('response','extension_notice')") && str_contains($public_form, 'consumer_request_response_due_on'),
    'agent workflow records a manually confirmed legal route, due date, audit trail and a single timely data-rights extension' => str_contains($agent, 'consumer_claim_1480') && str_contains($agent, 'data_query_1581') && str_contains($agent, 'response_due_on') && str_contains($agent_post, 'consumer_request_legal_route =') && str_contains($agent_post, 'date(\'Y-m-d\') > $response_due_on') && str_contains($agent_post, "consumer_request_event_kind = '\$event_kind_sql'") && str_contains($agent_post, 'consumer_request_resolved_at = CASE') && str_contains($agent_post, "in_array(\$status, ['answered', 'closed'], true)"),
    'withdrawal refund tracking is separated from response deadlines, validates payment evidence, and never initiates a payment' => str_contains($agent, 'Seguimiento de devolución') && str_contains($agent, 'Ley 2439 de 2024') && str_contains($agent_post, "consumer_request_kind'] !== 'withdrawal'") && str_contains($agent_post, 'consumer_request_refund_status =') && str_contains($agent_post, 'consumer_request_refund_fulfilled_on') && !str_contains($agent_post, 'processPayment(') && str_contains($public_form, 'Estado de devolución') && !str_contains($public_form, 'consumer_request_refund_reference'),
    'consumer request action is available in the agent support navigation' => str_contains($side_nav, '/agent/consumer_requests.php'),
    'customer can find the filing channel from an online quote' => str_contains($quote, '/guest/consumer_request.php'),
    'request notifications are restricted to support roles and have a clear icon' => str_contains($notifications, "'Consumer request'") && str_contains($notifications, "[['consumer request'], 'comment-dots', 'info']"),
    'the intake flow uses in-app notifications and does not send email' => str_contains($post, "appNotify('Consumer request'") && !str_contains($post, 'sendEmail(') && !str_contains($post, 'mailQueue'),
];
$failed = array_keys(array_filter($checks, static fn($ok) => !$ok));
if ($failed) {
    fwrite(STDERR, "Failed: " . implode(', ', $failed) . "\n");
    exit(1);
}
echo count($checks) . " consumer request flow checks passed.\n";
