<?php
declare(strict_types=1);

$script = file_get_contents(__DIR__ . '/../scripts/rekov_provision_mcp_key.php');
if (!is_string($script)) {
    fwrite(STDERR, "Could not read MCP API-key provisioning script.\n");
    exit(1);
}
$lock = strpos($script, 'GET_LOCK(');
$shutdown = strpos($script, 'register_shutdown_function');
$lookup = strpos($script, 'SELECT api_key_id, api_key_decrypt_hash FROM api_keys');
$insert = strpos($script, 'INSERT INTO api_keys');
$release = strpos($script, 'RELEASE_LOCK(');
if ($lock === false || $shutdown === false || $lookup === false || $insert === false || $release === false
    || !($lock < $shutdown && $shutdown < $lookup && $lookup < $insert)) {
    fwrite(STDERR, "MCP API-key provisioning must serialize its existence check and insert with a released DB lock.\n");
    exit(1);
}
echo "Concurrent MCP API-key provisioning is serialized.\n";
