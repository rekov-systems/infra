<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$migration = file_get_contents($root . '/admin/database_updates/4.4.31.php');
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
    'public form allows filing without a portal account and links its consent to the privacy notice' => str_contains($public_form, 'No necesitas crear una cuenta') && str_contains($public_form, 'Autorizo el uso de estos datos para recibir, gestionar y responder') && str_contains($public_form, '/guest/privacy.php'),
    'privacy notice describes controller, collected data, purposes, retention, rights and private tracking access' => str_contains($privacy, 'Responsable y contacto') && str_contains($privacy, 'Datos y finalidades') && str_contains($privacy, 'Acceso, conservación y seguridad') && str_contains($privacy, 'Tus derechos'),
    'public intake and privacy notice show the configured legal provider identity and notification address' => str_contains($public_form, 'company_legal_name_display') && str_contains($public_form, 'company_tax_id_display') && str_contains($public_form, 'company_judicial_address') && str_contains($privacy, 'company_judicial_address'),
    'public consumer form links to the SIC protection channel' => str_contains($public_form, 'sic.gov.co/denuncias-y-demandas-en-materia-de-proteccion-al-consumidor'),
    'public receipt shows a reference, filing timestamp and private follow-up link' => str_contains($public_form, 'consumer_request_reference') && str_contains($public_form, 'consumer_request_received_at') && str_contains($public_form, 'consumer_request_tracking_hash'),
    'submission validates CSRF, contact data, consent, honeypot, and throttles repeated submissions' => str_contains($post, 'validateCSRFToken()') && str_contains($post, 'FILTER_VALIDATE_EMAIL') && str_contains($post, 'privacy_consent') && str_contains($post, 'website') && str_contains($post, 'time() - $last_submission < 60'),
    'follow-up credentials are random and only their hash is persisted' => str_contains($post, 'random_bytes(32)') && str_contains($post, "hash('sha256', \$tracking_key)"),
    'staff response is protected by support permission and CSRF' => str_contains($agent_post, "enforceUserPermission('module_support', 2)") && str_contains($agent_post, 'validateCSRFToken()'),
    'agent inbox displays localized request kinds, status, history, and public response entry' => str_contains($agent, "'privacy' => 'Protección de datos personales'") && str_contains($agent, 'Historial visible al solicitante') && str_contains($agent, 'name="response"') && str_contains($agent_post, "consumer_request_event_kind = 'response'"),
    'radicados can be linked to a CRM client with client-scoped reads and writes' => str_contains($agent, 'clientScopeSql(\'consumer_request_client_id\')') && str_contains($agent, 'name="client_id"') && str_contains($agent_post, "lookupUserPermission('module_client') < 2") && str_contains($agent_post, 'hasClientAccess($client_id)'),
    'public follow-up only exposes responses for the matching bearer key' => str_contains($public_form, "hash_equals((string) \$request['consumer_request_tracking_hash'], hash('sha256', \$tracking_key))") && str_contains($public_form, "consumer_request_event_kind = 'response'"),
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
