<?php

$handler = file_get_contents(dirname(__DIR__) . '/agent/post/external_fiscal_document.php');
$modal = file_get_contents(dirname(__DIR__) . '/agent/modals/invoice/external_fiscal_document.php');
$lookup = file_get_contents(dirname(__DIR__) . '/functions/external_fiscal_documents.php');
$invoice_view = file_get_contents(dirname(__DIR__) . '/agent/invoice.php');
$assert = static function (bool $ok, string $message): void {
    if (!$ok) {
        fwrite(STDERR, "FAIL: $message\n");
        exit(1);
    }
};

$assert(
    is_string($handler) && str_contains($handler, '$related_id > 0 && $document_id > 0 && $related_id === $document_id'),
    'editing a fiscal document rejects a self-reference before writing'
);
$assert(
    is_string($handler) && str_contains($handler, '$kind === \'invoice\' && $related_id > 0'),
    'external invoices cannot be assigned a parent invoice'
);
$assert(
    is_string($handler) && str_contains($handler, "document_kind'] !== 'invoice'"),
    'credit and debit notes can only reference an external invoice'
);
$assert(
    is_string($handler) && str_contains($handler, 'AND invoice_id = $invoice_id AND client_id = $client_id LIMIT 1'),
    'related external invoices must belong to the same commercial operation and client'
);
$assert(
    is_string($lookup) && str_contains($lookup, "document_kind = 'invoice'")
        && is_string($modal) && str_contains($modal, 'externalFiscalDocumentsForInvoice($invoice_id)')
        && str_contains($modal, 'if ($related_id === $document_id) continue;'),
    'the note selector offers only invoices from this operation and omits the current document'
);
$assert(
    is_string($handler) && str_contains($handler, '$existing && $kind !== (string) $existing[\'document_kind\']')
        && str_contains($handler, 'El tipo del documento no se puede cambiar después de registrarlo')
        && is_string($modal) && str_contains($modal, "<?= \$document ? 'disabled' : '' ?>"),
    'an existing external document keeps its original kind in both the form and server handler'
);

require_once dirname(__DIR__) . '/functions/external_fiscal_documents.php';
$assert(externalFiscalNormalizeAmount('0') === '0.00', 'zero amount normalizes exactly');
$assert(externalFiscalNormalizeAmount('000123.4') === '123.40', 'leading zeroes and one decimal normalize without rounding');
$assert(externalFiscalNormalizeAmount('9999999999999.99') === '9999999999999.99', 'maximum DECIMAL(15,2) is preserved exactly');
$assert(externalFiscalNormalizeAmount('10000000000000.00') === null, 'amounts above DECIMAL(15,2) range are rejected');
$assert(externalFiscalNormalizeAmount('1.234') === null && externalFiscalNormalizeAmount('1e3') === null, 'excess precision and exponent notation are rejected');
$assert(externalFiscalAmountGreaterThan('9999999999999.99', '9999999999999.98'), 'large decimal amounts compare correctly');
$assert(!externalFiscalAmountGreaterThan('10.00', '10'), 'equal amounts compare as equal');
$assert(is_string($handler) && str_contains($handler, 'externalFiscalNormalizeAmount($raw)') && !str_contains($handler, 'number_format((float) $raw'), 'manual external document amounts are not rounded through float');

echo "13 external fiscal relationship and decimal checks passed.\n";
