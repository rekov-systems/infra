<?php
declare(strict_types=1);

require_once __DIR__ . '/../functions/rekov_i18n.php';
$root = dirname(__DIR__);
$mail = file_get_contents($root . '/admin/settings_mail.php');
$translations = file_get_contents($root . '/functions/rekov_i18n.php');
$secret = file_get_contents($root . '/functions/mail_secret.php');
$checks = [
    'Stalwart preset uses the live mail host' => str_contains($mail, "set('config_smtp_host', 'mail.rekov.co')"),
    'Stalwart preset uses implicit TLS submission' => str_contains($mail, "set('config_smtp_port', '465')") && str_contains($mail, "set('config_smtp_encryption', 'ssl')"),
    'SMTP authenticates as the existing support mailbox' => str_contains($mail, "set('config_smtp_username', 'contact@rekov.co')"),
    'outgoing From addresses can be aligned to the support mailbox' => str_contains($mail, 'set(`config_${key}_from_email`, \'contact@rekov.co\')'),
    'the same support mailbox is not configured as ITFlow inbound ticket mail' => str_contains($mail, 'do not read the same support mailbox in ITFlow or tickets could be duplicated'),
    'password remains an interactive UI field' => str_contains($mail, 'config_smtp_password'),
    'native mail secret encryption remains in use' => str_contains($secret, 'mailSecretSeal') && str_contains($secret, 'secretSeal($plain, \'mail\')'),
    'Stalwart mail setup copy is Spanish' => str_contains($translations, 'Usa Stalwart de Rekov para enviar notificaciones'),
    'Stalwart preset renders in Spanish' => str_contains(rekovTranslateHtmlResponse('<button>Use Stalwart mail.rekov.co</button>'), 'Usar Stalwart mail.rekov.co'),
];
$failed = array_keys(array_filter($checks, static fn($ok) => !$ok));
if ($failed) {
    fwrite(STDERR, implode("\n", $failed) . "\n");
    exit(1);
}
echo count($checks) . " Stalwart mail setup assertions passed.\n";
