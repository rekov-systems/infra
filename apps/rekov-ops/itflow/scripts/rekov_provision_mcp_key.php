<?php
/* First-boot provisioning for the internal Rekov Ops MCP API key. */
require_once dirname(__DIR__) . '/config.php';
require_once dirname(__DIR__) . '/functions/security.php';

$secret = trim((string) getenv('ITFLOW_API_KEY'));
$decryptPassword = (string) getenv('ITFLOW_API_KEY_PASSWORD');
if (!preg_match('/^[A-Za-z0-9_-]{32}$/', $secret) || $decryptPassword === '') {
    fwrite(STDERR, "ITFLOW_API_KEY and ITFLOW_API_KEY_PASSWORD must be set for MCP provisioning.\n");
    exit(1);
}
$lockName = 'rekov_ops_mcp_key_provision';
$lockResult = mysqli_query($mysqli, "SELECT GET_LOCK('$lockName', 30) AS acquired");
$lock = $lockResult ? mysqli_fetch_assoc($lockResult) : null;
if (!$lock || (int) ($lock['acquired'] ?? 0) !== 1) {
    fwrite(STDERR, "Could not acquire the MCP API-key provisioning lock.\n");
    exit(1);
}
register_shutdown_function(static function () use ($mysqli, $lockName) {
    mysqli_query($mysqli, "SELECT RELEASE_LOCK('$lockName')");
});
$stmt = mysqli_prepare($mysqli, 'SELECT api_key_id, api_key_decrypt_hash FROM api_keys WHERE api_key_secret = ? LIMIT 1');
mysqli_stmt_bind_param($stmt, 's', $secret);
mysqli_stmt_execute($stmt);
$existing = mysqli_fetch_assoc(mysqli_stmt_get_result($stmt));
if ($existing) {
    if (!apiDecryptPasswordOpens((string) $existing['api_key_decrypt_hash'], $decryptPassword)) {
        fwrite(STDERR, "The configured ITFlow API key does not match its credential decryption password.\n");
        exit(1);
    }
    exit(0);
}
$result = mysqli_query($mysqli, "SELECT user_id, user_specific_encryption_ciphertext FROM users WHERE user_type = 1 AND user_status = 1 AND user_archived_at IS NULL ORDER BY user_id LIMIT 1");
$user = $result ? mysqli_fetch_assoc($result) : null;
if (!$user) {
    fwrite(STDERR, "The initial ITFlow administrator is missing; cannot provision MCP.\n");
    exit(1);
}
$masterKey = decryptUserSpecificKey((string) $user['user_specific_encryption_ciphertext'], (string) getenv('ITFLOW_ADMIN_PASSWORD'));
if (!is_string($masterKey) || $masterKey === '') {
    fwrite(STDERR, "The ITFlow admin password could not unlock the new installation's credential vault.\n");
    exit(1);
}
$wrappedMasterKey = setupFirstUserSpecificKey($decryptPassword, $masterKey);
$userId = (int) $user['user_id'];
$stmt = mysqli_prepare($mysqli, "INSERT INTO api_keys (api_key_name, api_key_secret, api_key_decrypt_hash, api_key_expire, api_key_user_id) VALUES ('Rekov Ops MCP', ?, ?, '2999-12-31', ?)");
mysqli_stmt_bind_param($stmt, 'ssi', $secret, $wrappedMasterKey, $userId);
if (!mysqli_stmt_execute($stmt)) {
    fwrite(STDERR, "Could not provision the MCP API key in ITFlow.\n");
    exit(1);
}
