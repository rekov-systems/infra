<?php
putenv('REKOV_OPS_LOCALE=es_CO');
function billingNumber($kind, $row) { return strtoupper($kind) . '-123'; }
function invoicePaid($id) { return 0; }
function invoiceState($invoice, $paid) { return ['balance' => (float) $invoice['invoice_amount'], 'days' => 2]; }
function billingCompany() { return ['company_name' => 'Rekov Systems', 'phone_display' => '6040000000']; }
function billingGuestUrl($kind, $row) { return 'https://management.rekov.co/' . $kind; }
function billingOnlinePayments() { return false; }
function billingMoney($amount, $currency) { return '$' . number_format((float) $amount, 0, ',', '.') . ' ' . $currency; }
function quoteGroups($quote) { return []; }
function quoteHasRecurring($groups) { return false; }
function formatDate($date) { return '4 de diciembre de 2026'; }
function autopayOffer($invoice) { return null; }
require_once __DIR__ . '/../functions/billing_email.php';

$invoice = [
    'invoice_id' => 123, 'invoice_currency_code' => 'COP', 'invoice_status' => 'Draft',
    'invoice_amount' => 119000, 'invoice_date' => '2026-12-04', 'invoice_due' => '2026-12-20',
    'invoice_scope' => 'Soporte de plataforma', 'client_name' => 'Cliente Andino',
];
[$subject, $email] = billingInvoiceEmail($invoice);
if (!str_contains($subject, 'Factura INVOICE-123') || !str_contains($email['intro'][0], 'Adjuntamos la factura')) {
    fwrite(STDERR, "Standard invoice email should be Spanish and keep its document reference.\n");
    exit(1);
}
[$reminderSubject, $reminder] = billingInvoiceEmail($invoice, ['kind' => 'reminder']);
if (!str_contains($reminderSubject, 'Recordatorio') || !str_contains($reminder['intro'][0], 'Saldo pendiente')) {
    fwrite(STDERR, "Invoice reminder should be Spanish and preserve the balance.\n");
    exit(1);
}
$quote = [
    'quote_id' => 123, 'quote_currency_code' => 'COP', 'quote_scope' => 'Implementación',
    'quote_date' => '2026-12-04', 'quote_expire' => '2026-12-20', 'quote_amount' => 119000,
    'client_name' => 'Cliente Andino',
];
[$quoteSubject, $quoteEmail] = billingQuoteEmail($quote);
if (!str_contains($quoteSubject, 'Cotización QUOTE-123') || !str_contains($quoteEmail['button']['label'], 'aceptar cotización')) {
    fwrite(STDERR, "Commercial quote email should be Spanish and preserve its action.\n");
    exit(1);
}
$paymentInvoice = $invoice + ['invoice_id' => 123];
[$paymentSubject, $paymentEmail] = billingPaymentEmail([
    ['invoice' => $paymentInvoice, 'amount' => 119000],
], ['currency' => 'COP', 'date' => '2026-12-04', 'method' => 'Transferencia']);
if (!str_contains($paymentSubject, 'Pago recibido') || !str_contains($paymentEmail['title'], 'Gracias por tu pago')) {
    fwrite(STDERR, "Payment receipt email should be Spanish.\n");
    exit(1);
}
$statement = [
    'currency' => 'COP', 'from' => '2026-12-01', 'to' => '2026-12-04',
    'total' => 119000, 'overdue' => 119000, 'invoices' => [],
    'client' => ['client_id' => 9, 'client_name' => 'Cliente Andino'],
];
[$statementSubject, $statementEmail] = billingStatementEmail($statement);
[$overdueSubject, $overdueEmail] = billingOverdueEmail($statement);
if (!str_contains($statementSubject, 'Estado de cuenta') || !str_contains($statementEmail['intro'][0], 'Este es el estado de cuenta')
    || !str_contains($statementEmail['intro'][0], 'del 4 de diciembre de 2026 al 4 de diciembre de 2026')
    || !str_contains($overdueSubject, 'facturas vencidas') || !str_contains($overdueEmail['intro'][0], 'están vencidas')) {
    fwrite(STDERR, "Statement and overdue emails should be Spanish.\n");
    exit(1);
}

putenv('REKOV_OPS_LOCALE=en_US');
[$englishSubject, $englishInvoice] = billingInvoiceEmail($invoice);
if (!str_contains($englishSubject, 'Invoice INVOICE-123') || !str_contains($englishInvoice['intro'][0], 'Here is your invoice')) {
    fwrite(STDERR, "English locale fallback for billing emails was not preserved.\n");
    exit(1);
}
echo "Spanish invoice, reminder and quote email copy plus English fallback passed.\n";
