<?php
putenv('REKOV_OPS_LOCALE=es_CO');
require_once __DIR__ . '/../functions/rekov_i18n.php';
require_once __DIR__ . '/../functions/email_template.php';

function billingCompany() { return ['company_name' => 'Rekov Systems']; }
function formatAddress(...$parts) { return ''; }
$config_base_url = 'management.rekov.co';
require_once __DIR__ . '/../functions/email.php';

$emailEditor = file_get_contents(__DIR__ . '/../admin/modals/email_template/email_template_edit.php');
if (str_contains($emailEditor, "Use ITFlow's Wording")
    || !str_contains($emailEditor, "rekovT('Opening text')")
    || !str_contains($emailEditor, "rekovT('Closing text')")
    || !str_contains($emailEditor, "rekovT('Restore default wording')")
    || !str_contains($emailEditor, 'rekovT($what)')) {
    fwrite(STDERR, "Email template editor must use Spanish-ready Rekov Ops labels, translated placeholder descriptions, and Rekov branding.\n");
    exit(1);
}

$spanish = emailTemplateDefault('ticket_created', 'intro');
if (!str_contains($spanish, 'Creamos el ticket [Ticket]') || !str_contains($spanish, 'responde a este correo')) {
    fwrite(STDERR, "Default ticket notification must be Spanish and retain its placeholder.\n");
    exit(1);
}
if (emailTemplateDefault('ticket_approval', 'subject') !== 'Se requiere tu aprobación para una tarea del ticket: [Subject]') {
    fwrite(STDERR, "Ticket approval subject is missing its Spanish default.\n");
    exit(1);
}

$applied = emailTemplateApply('ticket_created', [
    'title' => 'We have opened a ticket for you',
    'intro' => ['We have opened ticket TCK-123 for you.'],
], ['ticket' => 'TCK-123']);
if (($applied['title'] ?? '') !== 'Creamos tu ticket de soporte'
    || !str_contains(implode(' ', $applied['intro'] ?? []), 'Creamos el ticket TCK-123 para ti')) {
    fwrite(STDERR, "Spanish defaults must be used in sent ticket emails when no custom wording is saved.\n");
    exit(1);
}
$custom = emailTemplateEffectiveDefault('ticket_created', 'title', 'My saved title');
if ($custom !== 'My saved title') {
    fwrite(STDERR, "Administrator-customized template text must remain unchanged.\n");
    exit(1);
}

$html = emailHtml([
    'kind' => 'Ticket update', 'title' => 'Ticket TCK-123', 'name' => 'Paco',
    'intro' => [str_replace('[Ticket]', 'TCK-123', $spanish)],
    'summary' => ['Ticket' => 'TCK-123', 'Status' => 'Open'],
    'button' => ['label' => 'View ticket', 'url' => 'https://management.rekov.co/ticket.php?id=123'],
    'note' => 'Customer-authored text: Open the attached log.',
]);
foreach ([
    'Spanish greeting' => 'Hola Paco,',
    'Spanish email heading' => 'Novedad del ticket',
    'Spanish ticket summary' => 'Ticket',
    'Spanish status summary' => 'Estado',
    'Spanish ticket action' => 'Ver ticket',
    'customer-authored email note remains unchanged' => 'Customer-authored text: Open the attached log.',
] as $label => $needle) {
    if (!str_contains($html, $needle)) {
        fwrite(STDERR, "Missing $label: $needle\n");
        exit(1);
    }
}

putenv('REKOV_OPS_LOCALE=en_US');
if (!str_contains(emailTemplateDefault('ticket_created', 'intro'), 'We have opened ticket [Ticket]')) {
    fwrite(STDERR, "Non-Spanish locale must retain ITFlow's English default.\n");
    exit(1);
}
echo "Spanish ticket email defaults, structural labels, placeholder safety and English fallback passed.\n";
