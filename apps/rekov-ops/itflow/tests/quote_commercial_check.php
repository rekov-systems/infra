<?php

putenv('REKOV_OPS_LOCALE=es_CO');
require_once __DIR__ . '/../functions/rekov_i18n.php';
require_once __DIR__ . '/../functions/billing.php';

function quoteCheckAssert(bool $condition, string $case): void {
    if (!$condition) {
        fwrite(STDERR, "FAIL: $case\n");
        exit(1);
    }
}

$line = static function (string $frequency = '', float $quantity = 1, float $price = 100, float $tax = 19): array {
    return [
        'item_name' => 'Servicio', 'item_frequency' => $frequency,
        'item_quantity' => $quantity, 'item_price' => $price,
        'item_subtotal' => round($quantity * $price, 2), 'item_tax' => $tax,
        'item_total' => round($quantity * $price + $tax, 2),
    ];
};
$error = '';

quoteCheckAssert(!billingQuoteCommercialAmountsCheck([], 0, $error), 'empty quote is rejected');
quoteCheckAssert(str_contains($error, 'al menos un concepto'), 'empty quote explains required line');
quoteCheckAssert(billingQuoteDraftAmountsCheck([], 0, $error), 'empty quote draft is allowed while being assembled');
quoteCheckAssert(!billingQuoteDraftAmountsCheck([], 1, $error), 'empty quote draft cannot carry a discount');
quoteCheckAssert(billingQuoteCommercialAmountsCheck([$line()], 25, $error), 'valid taxable line and discount pass');
quoteCheckAssert(!billingQuoteCommercialAmountsCheck([$line()], 101, $error), 'discount above applicable one-time base is rejected');
quoteCheckAssert(str_contains($error, 'supera la base'), 'excess discount identifies the taxable base');
quoteCheckAssert(!billingQuoteCommercialAmountsCheck([array_replace($line('', 1, 100, 19), ['item_total' => -1])], 0, $error), 'negative line total is rejected');
quoteCheckAssert(!billingQuoteCommercialAmountsCheck([array_replace($line('', 2, 100, 38), ['item_subtotal' => 150, 'item_total' => 188])], 0, $error), 'inconsistent stored subtotal is rejected');
quoteCheckAssert(!billingQuoteCommercialAmountsCheck([$line()], -1, $error), 'negative discount is rejected');
quoteCheckAssert(billingQuoteCommercialAmountsCheck([$line('month', 1, 100, 19)], 50, $error), 'recurring-only quote discounts its first recurring period');
quoteCheckAssert(!billingQuoteCommercialAmountsCheck([$line('month', 1, 100, 19), $line('year', 1, 200, 38)], 101, $error), 'recurring discount cannot exceed the first recurring base');
quoteCheckAssert(billingQuoteCommercialAmountsCheck([$line('', 1, 100, 19), $line('month', 1, 200, 38)], 100, $error), 'one-time discount is not incorrectly applied to recurring lines');
quoteCheckAssert(!billingQuoteCommercialAmountsCheck([$line('', 1, 0, 0), $line('month', 1, 200, 38)], 1, $error), 'discount is not moved off an existing zero-value one-time group');
quoteCheckAssert(billingInvoiceCommercialAmountsCheck([], 0, $error), 'empty invoice draft with no discount is allowed during assembly');
quoteCheckAssert(!billingInvoiceCommercialAmountsCheck([], 1, $error), 'invoice discount cannot create a negative empty draft');
quoteCheckAssert(billingInvoiceCommercialAmountsCheck([$line()], 25, $error), 'invoice discount within line base is allowed');
quoteCheckAssert(!billingInvoiceCommercialAmountsCheck([$line()], 101, $error), 'invoice discount above line base is rejected');
quoteCheckAssert(!billingInvoiceCommercialAmountsCheck([$line()], -1, $error), 'negative invoice discount is rejected');
quoteCheckAssert(!billingInvoiceCommercialAmountsCheck([array_replace($line(), ['item_total' => -1])], 0, $error), 'negative invoice line total is rejected');

$frequency_groups = quoteLineGroups([$line('month', 1, 100, 0), $line('quarter', 1, 100, 0), $line('year', 1, 100, 0)], 0);
quoteCheckAssert(array_column($frequency_groups, 'label') === ['Cada mes', 'Cada trimestre', 'Cada año'], 'quote frequency headings are Spanish in the Colombia locale');
$GLOBALS['config_rekov_interface_language'] = 'en_US';
$frequency_groups_english = quoteLineGroups([$line('month', 1, 100, 0)], 0);
quoteCheckAssert(($frequency_groups_english['month']['label'] ?? '') === 'Every month', 'quote frequency headings follow the English interface selection');
$GLOBALS['currency_format'] = new NumberFormatter('es_CO', NumberFormatter::CURRENCY);
$quote_totals_english = quoteAmountText($frequency_groups, 'COP');
quoteCheckAssert(str_contains($quote_totals_english, 'per month') && str_contains($quote_totals_english, 'and'), 'quote acceptance amount follows English interface language');
$GLOBALS['config_rekov_interface_language'] = 'es_CO';
$quote_totals_spanish = quoteAmountText($frequency_groups, 'COP');
quoteCheckAssert(str_contains($quote_totals_spanish, 'al mes') && str_contains($quote_totals_spanish, ' y '), 'quote acceptance amount uses Colombian Spanish');

echo "Quote and invoice commercial validation: 24 assertions passed\n";
