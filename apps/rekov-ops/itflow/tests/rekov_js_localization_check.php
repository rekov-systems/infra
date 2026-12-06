<?php

$root = __DIR__ . '/../js/';
$translations = file_get_contents($root . 'rekov_i18n.js');
$app = file_get_contents($root . 'app.js');
$confirm = file_get_contents($root . 'confirm_modal.js');
$pulse = file_get_contents($root . 'ticket_pulse.js');

$requiredTranslations = [
    'dynamic save error' => 'No se guardó. Inténtalo de nuevo.',
    'desktop notifications enabled' => 'Las notificaciones de escritorio están activadas en este navegador.',
    'desktop notification permission error' => 'Este navegador bloquea las notificaciones de Rekov Ops. Permítelas en la configuración del sitio e inténtalo de nuevo.',
    'AI draft success' => 'Borrador preparado. Revísalo antes de enviarlo; Deshacer restaura el texto anterior.',
    'dynamic confirmation' => '¿Confirmas esta acción?',
];
foreach ($requiredTranslations as $label => $text) {
    if (!str_contains($translations, $text)) {
        fwrite(STDERR, "Missing Spanish JavaScript translation: $label\n");
        exit(1);
    }
}

foreach ([
    'global exact-string translator' => [$translations, 'window.rekovTranslateJsText = function (text)'],
    'runtime DOM observer uses the same dynamic translator' => [$translations, 'var translated = window.rekovTranslateJsText(key)'],
    'toast messages pass through translator' => [$app, "message = window.rekovTranslateJsText(message)"],
    'document format messages pass through translator' => [file_get_contents($root . 'document_markdown.js'), 'text = window.rekovTranslateJsText(text)'],
    'native discard confirmation passes through translator' => [$app, 'window.confirm(discardQuestion)'],
    'confirmation dialog copy passes through translator' => [$confirm, 'title: uiText(options.title ||'],
    'browser notification text passes through translator' => [$pulse, 'new Notification(uiText(title), { body: uiText(body)'],
    'desktop switch status passes through translator' => [$pulse, 'state.textContent = uiText(on ?'],
] as $label => [$source, $needle]) {
    if (!str_contains($source, $needle)) {
        fwrite(STDERR, "Missing dynamic UI localization wiring: $label\n");
        exit(1);
    }
}

echo "Dynamic JavaScript UI messages are localized through the Spanish helper.\n";
