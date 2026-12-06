<?php

// Exercise the quote-to-contract mapping without a database. Production uses
// ITFlow's normal HTMLPurifier after escaping every quote-authored field.
function escapeHtml($value) {
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}
function documentHtmlPurify($html) {
    return (string) $html;
}
function billingMoney($amount, $currency) {
    return number_format((float) $amount, 2, ',', '.') . ' ' . $currency;
}
require_once dirname(__DIR__) . '/functions/contract.php';

$html = contractDetailsWithAcceptedQuote('<p>Plantilla</p>', [
    'quote_prefix' => 'COT-', 'quote_number' => 12,
    'quote_object' => 'Desarrollo <script>alert(1)</script>',
    'quote_scope' => 'Fallback que no debe reemplazar el objeto',
    'quote_requirements' => 'Acceso HTTPS & credenciales entregadas por el cliente',
    'quote_deliverables' => "Aplicación web\nManual de operación",
    'quote_exclusions' => 'Migración de datos fuera de alcance',
    'quote_timeline' => 'Seis semanas desde el acta de inicio',
    'quote_payment_terms' => '50% al inicio y 50% contra entrega',
    'quote_warranty' => 'Noventa días sobre defectos de implementación',
    'quote_acceptance' => 'Aprobación escrita del representante del cliente',
    'quote_amount' => '2350000', 'quote_currency_code' => 'COP',
]);

$checks = [
    'keeps template terms' => str_contains($html, '<p>Plantilla</p>'),
    'labels the accepted quote' => str_contains($html, 'Propuesta comercial aceptada COT-12'),
    'copies quote object without executable HTML' => str_contains($html, 'Desarrollo &lt;script&gt;alert(1)&lt;/script&gt;') && !str_contains($html, '<script>'),
    'copies requirements, deliverables and exclusions' => str_contains($html, 'Acceso HTTPS &amp; credenciales') && str_contains($html, 'Aplicación web') && str_contains($html, 'Manual de operación') && str_contains($html, 'Migración de datos fuera de alcance'),
    'copies schedule, payment terms, warranty and acceptance' => str_contains($html, 'Seis semanas') && str_contains($html, '50% al inicio') && str_contains($html, 'Noventa días') && str_contains($html, 'Aprobación escrita'),
    'records the accepted quote amount and currency' => str_contains($html, '2.350.000,00 COP'),
    'uses scope when quote object is empty' => str_contains(contractDetailsWithAcceptedQuote('', ['quote_scope' => 'Soporte de software']), 'Soporte de software'),
    'does not emit empty proposal fields' => !str_contains(contractDetailsWithAcceptedQuote('', ['quote_scope' => '']), '<h3>'),
];
foreach ($checks as $name => $passed) {
    if (!$passed) {
        fwrite(STDERR, "FAIL: $name\n");
        exit(1);
    }
}
echo 'Quote contract details: ' . count($checks) . " assertions passed\n";
