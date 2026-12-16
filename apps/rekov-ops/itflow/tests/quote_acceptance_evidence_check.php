<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$guest_view = file_get_contents($root . '/guest/guest_view_quote.php');
$guest_post = file_get_contents($root . '/guest/guest_post.php');
$billing = file_get_contents($root . '/functions/billing.php');
$logging = file_get_contents($root . '/functions/logging.php');
$checks = [
    'public quote acceptance asks for a named respondent' => str_contains($guest_view, 'name="respondent_name"') && str_contains($guest_view, 'required'),
    'public quote acceptance asks the respondent to confirm authority' => str_contains($guest_view, 'name="authorised"') && str_contains($guest_view, 'autorizado para responder'),
    'declining remains possible without acceptance fields' => str_contains($guest_view, 'formnovalidate'),
    'server rejects acceptance without name or authority confirmation' => str_contains($guest_post, '$accept && ($respondent_name === \'\' || empty($_POST[\'authorised\']))'),
    'public acceptance records the consent statement and channel' => str_contains($guest_post, 'La persona confirmó que está autorizada') && str_contains($guest_post, "'source' => 'enlace público'"),
    'shared answer history stores name, source and response note' => str_contains($billing, 'via $source') && str_contains($billing, 'Note: $note'),
    'audit records request IP and user agent' => str_contains($logging, '$session_ip') && str_contains($logging, '$session_user_agent') && str_contains($guest_post, '$session_ip = escapeSql(getIP())'),
];
$failed = array_keys(array_filter($checks, static fn($passed) => !$passed));
if ($failed) {
    fwrite(STDERR, "Failed: " . implode(', ', $failed) . "\n");
    exit(1);
}
echo count($checks) . " quote acceptance evidence checks passed.\n";
