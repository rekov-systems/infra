<?php

require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../functions.php';
require_once __DIR__ . '/../includes/load_global_settings.php';
require_once __DIR__ . '/../includes/session_init.php';
require_once __DIR__ . '/../includes/inc_set_timezone.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    exit;
}
validateCSRFToken();

// Ignore automated submissions without revealing whether a request was stored.
if (trim((string) ($_POST['website'] ?? '')) !== '') {
    http_response_code(202);
    exit('Solicitud recibida.');
}
$last_submission = intval($_SESSION['consumer_request_last_submission'] ?? 0);
if ($last_submission && time() - $last_submission < 60) {
    flashAlert('Espera un minuto antes de enviar otra solicitud.', 'error');
    redirect('/guest/consumer_request.php');
}

$allowed_kinds = ['petition', 'complaint', 'claim', 'warranty', 'withdrawal', 'privacy', 'other'];
$kind = (string) ($_POST['kind'] ?? '');
$name = trim((string) ($_POST['name'] ?? ''));
$email = trim((string) ($_POST['email'] ?? ''));
$phone = trim((string) ($_POST['phone'] ?? ''));
$related = trim((string) ($_POST['related_reference'] ?? ''));
$subject = trim((string) ($_POST['subject'] ?? ''));
$message = trim((string) ($_POST['message'] ?? ''));
if (!in_array($kind, $allowed_kinds, true) || $name === '' || mb_strlen($name) > 200
    || !filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 254 || mb_strlen($phone) > 40
    || mb_strlen($related) > 120 || $subject === '' || mb_strlen($subject) > 200
    || $message === '' || mb_strlen($message) > 10000) {
    flashAlert('Revisa el tipo de solicitud, tus datos de contacto, el asunto y la descripción.', 'error');
    redirect('/guest/consumer_request.php');
}

$tracking_key = bin2hex(random_bytes(32));
$tracking_hash = hash('sha256', $tracking_key);
$version = 'PQR-privacy-2026-12.2';
$notice_acknowledged = !empty($_POST['privacy_notice_acknowledged']) ? 1 : 0;
$name_sql = escapeSql($name);
$email_sql = escapeSql(mb_strtolower($email));
$phone_sql = $phone !== '' ? "'" . escapeSql($phone) . "'" : 'NULL';
$related_sql = $related !== '' ? "'" . escapeSql($related) . "'" : 'NULL';
$subject_sql = escapeSql($subject);
$message_sql = escapeSql($message);
$kind_sql = escapeSql($kind);
$hash_sql = escapeSql($tracking_hash);
$version_sql = escapeSql($version);

mysqli_begin_transaction($mysqli);
$acknowledged_at_sql = $notice_acknowledged ? 'NOW()' : 'NULL';
$inserted = mysqli_query($mysqli, "INSERT INTO consumer_requests SET consumer_request_reference = 'PENDING',
    consumer_request_kind = '$kind_sql', consumer_request_name = '$name_sql', consumer_request_email = '$email_sql',
    consumer_request_phone = $phone_sql, consumer_request_related_reference = $related_sql, consumer_request_subject = '$subject_sql',
    consumer_request_message = '$message_sql', consumer_request_tracking_hash = '$hash_sql',
    consumer_request_privacy_version = '$version_sql', consumer_request_privacy_notice_acknowledged = $notice_acknowledged,
    consumer_request_privacy_notice_acknowledged_at = $acknowledged_at_sql");
$request_id = $inserted ? intval(mysqli_insert_id($mysqli)) : 0;
$reference = $request_id ? sprintf('PQR-%s-%07d', date('Y'), $request_id) : '';
$reference_sql = escapeSql($reference);
$updated = $request_id ? mysqli_query($mysqli, "UPDATE consumer_requests SET consumer_request_reference = '$reference_sql' WHERE consumer_request_id = $request_id AND consumer_request_reference = 'PENDING'") : false;
if (!$inserted || !$request_id || !$updated || mysqli_affected_rows($mysqli) !== 1) {
    mysqli_rollback($mysqli);
    flashAlert('No pudimos registrar la solicitud. Intenta de nuevo más tarde.', 'error');
    redirect('/guest/consumer_request.php');
}
mysqli_commit($mysqli);
$_SESSION['consumer_request_last_submission'] = time();
$session_ip = escapeSql(getIP());
$session_user_agent = escapeSql(mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250));
appNotify('Consumer request', "Se recibió $reference: " . escapeSql($subject), '/agent/consumer_requests.php?id=' . $request_id, 0, $request_id);
logAudit('Solicitud de cliente', 'Radicar', "Se registró $reference desde el formulario público", 0, $request_id);

header('Location: /guest/consumer_request.php?reference=' . rawurlencode($reference) . '&key=' . rawurlencode($tracking_key), true, 303);
exit;
