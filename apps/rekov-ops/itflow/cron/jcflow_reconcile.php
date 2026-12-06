<?php

/*
 * Poll already-submitted JCFlow/DIAN documents. This job never creates or retries
 * fiscal submissions; it only refreshes their status and stores accepted files.
 */

$settings = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT config_enable_cron FROM settings WHERE company_id = 1"));
if (intval($settings['config_enable_cron'] ?? 0) === 0) {
    cronJobStop('Cron is disabled');
}

$base = rtrim((string) (getenv('REKOV_OPS_MCP_INTERNAL_URL') ?: 'http://mcp:8700/internal/jcflow'), '/');
$token = trim((string) getenv('INTERNAL_JCFLOW_API_KEY'));
if ($token === '') {
    cronJobStop('JCFlow reconciliation is waiting for the internal API credential', 1);
}
if (!function_exists('curl_init')) {
    cronJobStop('PHP cURL is required for JCFlow status reconciliation', 1);
}

$handle = curl_init($base . '/reconcile-pending');
curl_setopt_array($handle, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => json_encode(['limit' => 3]),
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . $token,
        'Content-Type: application/json',
        'Accept: application/json',
    ],
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_TIMEOUT => 100,
    CURLOPT_FOLLOWLOCATION => false,
]);
$response = curl_exec($handle);
$curl_error = curl_error($handle);
$http_status = intval(curl_getinfo($handle, CURLINFO_HTTP_CODE));
curl_close($handle);

if ($response === false || $http_status < 200 || $http_status >= 300) {
    $detail = $response === false ? $curl_error : 'HTTP ' . $http_status . ': ' . substr((string) $response, 0, 500);
    logApp('JCFlow', 'error', 'Automatic DIAN status reconciliation failed: ' . $detail);
    cronJobStop('JCFlow status reconciliation failed: ' . substr($detail, 0, 300), 1);
}

$result = json_decode((string) $response, true);
if (!is_array($result) || !isset($result['checked'], $result['failed'])) {
    cronJobStop('JCFlow status reconciliation returned an invalid response', 1);
}

if (intval($result['failed']) > 0) {
    $detail = json_encode($result['results'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    logApp('JCFlow', 'warning', 'Automatic DIAN status reconciliation had failures: ' . substr((string) $detail, 0, 1000));
    cronJobStop('JCFlow checked ' . intval($result['checked']) . ' document(s); ' . intval($result['failed']) . ' need another status check', 1);
}

if (intval($result['checked']) > 0) {
    echo 'JCFlow reconciled ' . intval($result['checked']) . ' submitted document(s)';
}
