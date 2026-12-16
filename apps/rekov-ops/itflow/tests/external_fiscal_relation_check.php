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
$minor_units = externalFiscalCurrencyMinorUnits();
$assert(externalFiscalNormalizeAmount('0', 'COP') === '0.00', 'zero amount normalizes at COP precision');
$assert(externalFiscalNormalizeAmount('000123.4', 'USD') === '123.40', 'leading zeroes and one decimal normalize without rounding');
$assert(externalFiscalNormalizeAmount('999999999999999.99', 'USD') === '999999999999999.99', 'maximum 15-digit whole amount is preserved exactly');
$assert(externalFiscalNormalizeAmount('1000000000000000.00', 'USD') === null, 'amounts above DECIMAL(19,4) range are rejected');
$assert(externalFiscalNormalizeAmount('1.234', 'USD') === null && externalFiscalNormalizeAmount('1e3', 'USD') === null, 'excess precision and exponent notation are rejected');
$assert(externalFiscalNormalizeAmount('123.00', 'JPY') === '123' && externalFiscalNormalizeAmount('123.50', 'JPY') === null, 'zero-decimal currencies reject non-zero fractions and ignore trailing zeroes');
$assert(externalFiscalNormalizeAmount('1.234', 'KWD') === '1.234' && externalFiscalNormalizeAmount('1.2345', 'KWD') === null, 'three-decimal currencies retain exactly three places');
$assert(externalFiscalNormalizeAmount('1.2345', 'CLF') === '1.2345', 'four-decimal currencies retain exactly four places');
$assert(externalFiscalNormalizeAmount('1.234', 'ZZZ') === null, 'unknown currency codes are rejected for new records');
$assert(externalFiscalNormalizeAmount('123.4500', 'JPY') === null && externalFiscalNormalizeStoredAmount('123.4500') === '123.4500', 'legacy values outside the current currency scale remain available for exact preservation');
$assert(externalFiscalAmountGreaterThan('999999999999999.99', '999999999999999.98'), 'large decimal amounts compare correctly');
$assert(!externalFiscalAmountGreaterThan('10.00', '10'), 'equal amounts compare as equal');
$assert(externalFiscalFormatAmount('123.4500', 'USD') === '123,45' && externalFiscalFormatAmount('123.0000', 'JPY') === '123', 'external amounts display at their currency precision');
$assert(count($minor_units) >= 150 && ($minor_units['JPY'] ?? null) === 0 && ($minor_units['KWD'] ?? null) === 3 && ($minor_units['CLF'] ?? null) === 4, 'vendored current ISO list has currencies with zero, three and four minor-unit digits');
$assert(is_string($handler) && str_contains($handler, 'externalFiscalNormalizeAmount($raw, $currency, $legacy_currency_scale)') && !str_contains($handler, 'number_format((float) $raw'), 'manual external document amounts are not rounded through float');
$assert(is_string($handler) && str_contains($handler, 'externalFiscalAmountGreaterThan($amounts[\'outstanding_amount\'], $amounts[\'total_amount\'])'), 'outstanding amount comparison uses exact stored decimal precision');
$assert(is_string($handler) && str_contains($modal, 'name="currency_code"') && str_contains($modal, 'data-minor-units'), 'currency form presents decimal precision supplied by the currency reference');
$assert(is_string($modal) && str_contains($modal, 'externalFiscalFormatAmount($document[$field], $selected_currency') && str_contains($modal, 'has_legacy_amount_precision'), 'historical amounts outside the current currency scale remain visible and are explicitly flagged');
$assert(is_string($handler) && str_contains(file_get_contents(dirname(__DIR__) . '/admin/database_updates/4.4.35.php'), 'decimal(19,4)') && str_contains(file_get_contents(dirname(__DIR__) . '/db.sql'), '`total_amount` decimal(19,4)'), 'upgrade and fresh schema preserve up to four decimal places');

echo "25 external fiscal relationship, decimal and ISO currency checks passed.\n";
