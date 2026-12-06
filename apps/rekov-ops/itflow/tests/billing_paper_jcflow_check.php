<?php
putenv('REKOV_OPS_LOCALE=es_CO');
require_once __DIR__ . '/../functions/rekov_i18n.php';

// billing_pdf.php defines the PDF subclass at load time; this test exercises
// its pure localized labels without constructing a TCPDF document or database.
class TCPDF {}
require_once __DIR__ . '/../functions/billing_pdf.php';

function rekovPaperAssert(bool $condition, string $message): void
{
    if (!$condition) {
        fwrite(STDERR, "FAIL: $message\n");
        exit(1);
    }
}

function billingType($type): array
{
    return $type === 'quote'
        ? ['col' => 'quote', 'param' => 'quote_id', 'table' => 'quotes']
        : ['col' => 'invoice', 'param' => 'invoice_id', 'table' => 'invoices'];
}
function billingCompany(): array
{
    return ['company_name' => 'Rekov Systems S.A.S.', 'company_tax_id' => '900000000', 'company_locale' => 'es_CO'];
}
function billingBillTo($clientId): array
{
    return ['client_name' => 'Cliente de prueba', 'client_tax_id_number' => '901000000'];
}
function billingTaxRegistrationLines($totals): array { return []; }
function escapeHtml($value): string { return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function formatAddress(...$parts): string { return ''; }
function formatDate($date): string { return '04/12/2026'; }
function recurringSeatLines($id, $clientId): array { return []; }
function recurringSeatSources(): array { return []; }
function quoteImagesShown(): bool { return false; }
function billingNumber($type, $row): string
{
    return $type === 'quote'
        ? ($row['quote_prefix'] ?? '') . ($row['quote_number'] ?? '')
        : ($row['invoice_prefix'] ?? '') . ($row['invoice_number'] ?? '');
}
function billingMoney($amount, $currency): string { return 'COP ' . number_format((float) $amount, 0, ',', '.'); }
function billingQuantity($quantity): string { return (string) $quantity; }

function renderBillingPaper(array $row, string $type = 'invoice'): string
{
    $paper = [
        'type' => $type, 'row' => $row, 'items' => [],
        'totals' => ['subtotal' => 100000, 'discount' => 0, 'taxes' => [], 'credit' => 0, 'total' => 100000, 'tax' => 0],
        'balance' => 100000,
    ];
    $GLOBALS['config_invoice_show_tax_id'] = true;
    $GLOBALS['config_invoice_footer'] = '';
    ob_start();
    include __DIR__ . '/../includes/billing_paper.php';
    return (string) ob_get_clean();
}

$draft = renderBillingPaper([
    'invoice_id' => 7, 'invoice_prefix' => 'INV-', 'invoice_number' => 123,
    'invoice_status' => 'Draft', 'invoice_currency_code' => 'COP', 'invoice_client_id' => 4,
    'client_id' => 4, 'client_name' => 'Cliente de prueba', 'invoice_date' => '2026-12-04', 'invoice_due' => '2026-12-30',
]);
rekovPaperAssert(str_contains($draft, 'Documento interno de cobro'), 'unissued document is labeled internal');
rekovPaperAssert(str_contains($draft, 'Referencia interna') && str_contains($draft, 'INV-123'), 'internal sequence is labeled as a reference');
rekovPaperAssert(str_contains($draft, 'Este documento interno no es la factura electrónica.'), 'unissued document explains it is not a fiscal invoice');

$issued = renderBillingPaper([
    'invoice_id' => 7, 'invoice_prefix' => 'INV-', 'invoice_number' => 123,
    'invoice_status' => 'Sent', 'invoice_currency_code' => 'COP', 'invoice_client_id' => 4,
    'client_id' => 4, 'client_name' => 'Cliente de prueba', 'invoice_date' => '2026-12-04', 'invoice_due' => '2026-12-30',
    'invoice_jcflow_document_id' => 17790, 'invoice_jcflow_prefix' => 'SETP', 'invoice_jcflow_number' => '990000059',
    'invoice_jcflow_status' => 'Enviado/Aceptado', 'invoice_jcflow_fiscal_scheme' => 'CUFE',
    'invoice_jcflow_fiscal_id' => 'abc123', 'invoice_jcflow_qr_url' => 'https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=abc123',
]);
rekovPaperAssert(str_contains($issued, 'Registro del documento electrónico en JCFlow'), 'JCFlow document gets a distinct title');
rekovPaperAssert(str_contains($issued, 'Consecutivo fiscal de JCFlow') && str_contains($issued, 'SETP 990000059'), 'customer document displays JCFlow fiscal sequence');
rekovPaperAssert(!str_contains($issued, 'INV-123</div>'), 'internal sequence is not presented as the fiscal number');
rekovPaperAssert(str_contains($issued, 'abc123') && str_contains($issued, 'Consultar en la DIAN'), 'fiscal identifier and validated DIAN URL are shown');

$quote = renderBillingPaper([
    'quote_id' => 9, 'quote_prefix' => 'COT-', 'quote_number' => 42,
    'quote_status' => 'Draft', 'quote_currency_code' => 'COP', 'quote_client_id' => 4,
    'quote_date' => '2026-12-04', 'quote_expire' => '2027-01-04', 'quote_scope' => 'Modernización de infraestructura',
    'quote_object' => 'Diseño e implementación', 'quote_requirements' => 'Accesos entregados por el cliente',
    'quote_deliverables' => "Plataforma desplegada\nManual de operación", 'quote_exclusions' => 'Migración histórica de datos',
    'quote_timeline' => 'Seis semanas desde el acta de inicio', 'quote_payment_terms' => '50% de anticipo; 50% contra entrega',
    'quote_warranty' => 'Garantía de 90 días', 'quote_acceptance' => 'Aprobación escrita del cliente',
    'client_id' => 4, 'client_name' => 'Cliente de prueba',
], 'quote');
rekovPaperAssert(str_contains($quote, 'Propuesta comercial') && str_contains($quote, 'COT-42'), 'quote uses its separate commercial proposal numbering');
rekovPaperAssert(str_contains($quote, 'Objeto de la propuesta') && str_contains($quote, 'Requisitos y responsabilidades del cliente'), 'quote prints scope and customer responsibilities');
rekovPaperAssert(str_contains($quote, 'Entregables') && str_contains($quote, 'Exclusiones y supuestos') && str_contains($quote, 'Cronograma y vigencia de hitos'), 'quote prints delivery scope and schedule');
rekovPaperAssert(str_contains($quote, 'Forma y condiciones de pago') && str_contains($quote, 'Garantía y soporte posterior') && str_contains($quote, 'Aceptación y aprobación'), 'quote prints payment, warranty and acceptance terms');
rekovPaperAssert(!str_contains($quote, 'Documento interno de cobro') && !str_contains($quote, 'Consecutivo fiscal de JCFlow'), 'commercial quote is not confused with a fiscal invoice');

rekovPaperAssert(billingPdfPageLabel(2, 4) === 'Página 2 de 4', 'billing PDF page count uses Colombian Spanish');
rekovPaperAssert(billingPdfStampLabel('invoice', 'Paid') === 'PAGADA', 'paid fiscal-facing invoice stamp is localized');
rekovPaperAssert(billingPdfStampLabel('invoice', 'Cancelled') === 'CANCELADA', 'cancelled internal invoice stamp does not imply fiscal annulment');
rekovPaperAssert(billingPdfStampLabel('quote', 'Accepted') === 'ACEPTADA', 'accepted quote stamp is localized');
rekovPaperAssert(billingPdfStampLabel('quote', 'Invoiced') === 'FACTURADA', 'invoiced quote is distinguished from accepted quote');
rekovPaperAssert(billingPdfStampLabel('quote', 'Declined') === 'RECHAZADA', 'declined quote stamp is localized');
$GLOBALS['config_rekov_interface_language'] = 'en_US';
rekovPaperAssert(billingPdfPageLabel(2, 4) === 'Page 2 of 4', 'billing PDF page count follows the selected English interface');
$GLOBALS['config_rekov_interface_language'] = 'es_CO';
$pdf_source = file_get_contents(__DIR__ . '/../functions/billing_pdf.php');
rekovPaperAssert(str_contains($pdf_source, "'Billed' => rekovT(recurringInvoiceFrequencies()")
    && str_contains($pdf_source, "\$e(mb_strtoupper(\$title, 'UTF-8'))"), 'PDF recurring periods and title use localized labels');

echo "Billing paper fiscal/internal numbering and Colombian proposal: 20 assertions passed\n";
