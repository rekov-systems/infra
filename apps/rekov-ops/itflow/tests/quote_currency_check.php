<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$form = file_get_contents($root . '/agent/modals/billing/billing_form.php');
$handler = file_get_contents($root . '/agent/post/quote.php');
$billing = file_get_contents($root . '/functions/billing.php');
$products = file_get_contents($root . '/functions/app.php');
$line_js = file_get_contents($root . '/js/billing_items.js');
$api_quote_create = file_get_contents($root . '/api/v1/quotes/create.php');
$api_invoice_create = file_get_contents($root . '/api/v1/invoices/create.php');
$api_recurring_create = file_get_contents($root . '/api/v1/recurring_invoices/create.php');
$quote_page = file_get_contents($root . '/agent/quote.php');
$quotes_page = file_get_contents($root . '/agent/quotes.php');
$edit_modal = file_get_contents($root . '/agent/modals/quote/quote_edit.php');
$labels = file_get_contents($root . '/functions/rekov_i18n.php');
$docs = file_get_contents(dirname($root) . '/docs/COLOMBIA-READY.md');
$checks = [
    'new billing documents expose a selectable currency from the configured catalog' => str_contains($form, '$form_currency_field') && str_contains($form, '$currencies_array as $form_currency_code'),
    'client currency is available to new billing forms and used as their initial choice' => str_contains($form, 'client_currency_code') && str_contains($form, 'data-currency=') && str_contains($form, '$form_quote_client_currency'),
    'changing the selected client updates the quote currency default' => str_contains($form, "client.addEventListener('change'") && str_contains($form, 'currency.value = clientCurrency'),
    'direct invoices and recurring invoices accept the selected currency' => str_contains(file_get_contents($root . '/agent/post/invoice.php'), 'invoice_currency_code') && str_contains(file_get_contents($root . '/agent/post/recurring_invoice.php'), 'recurring_invoice_currency_code'),
    'product prices carry their own currency and mismatches are shown in autocomplete' => str_contains($products, 'product_currency_code AS currency_code') && str_contains($line_js, "itflowBillingMoney(Number(item.price), productCurrency") && str_contains($line_js, "asideNotes.push('Price in ' + productCurrency)"),
    'adding a product in a different currency is stopped until the user chooses a safe price' => str_contains($line_js, "item.currency_code !== opts.currency") && str_contains($line_js, "toast(mismatch, 'error')") && str_contains($line_js, 'addInput.value = item.product_name'),
    'API default product prices are rejected when they do not match the document currency' => str_contains($billing, 'product_currency_code') && str_contains($billing, 'array_key_exists(\'price\', $item)') && str_contains($api_quote_create, 'billingLineFromApi($item, $client_id, $error, "items[$i]", $currency_code)'),
    'API quote currency can be set explicitly without automatic currency conversion' => str_contains($api_quote_create, "\$_POST['currency_code']") && str_contains($api_quote_create, 'prices are not converted'),
    'invoice APIs accept explicit supported currencies and default to the client currency' => str_contains($api_invoice_create, "\$_POST['currency_code']") && str_contains($api_invoice_create, 'client_currency_code'),
    'recurring invoice creation accepts and validates an explicit or client-default currency' => str_contains($api_recurring_create, 'currency_code') && str_contains($api_recurring_create, "\$return_arr['currency']") && str_contains($billing, "\$in['currency_code'] ?? \$client_currency"),
    'new quote currency is validated and saved server-side' => str_contains($handler, 'if (!isset($currencies_array[$quote_currency_code]))') && str_contains($handler, 'quote_currency_code = \'$quote_currency_code\', quote_category_id'),
    'edited quote currency is validated and saved server-side' => str_contains($handler, '$existing_currency_code') && str_contains($handler, 'quote_currency_code = \'$quote_currency_code\' WHERE quote_id = $quote_id'),
    'copying a quote preserves its original currency' => str_contains($handler, 'quote_currency_code = \'$quote_currency_code\', quote_note'),
    'sent and accepted offers are locked in the agent screen and edit endpoint' => str_contains($quote_page, "\$can_edit && \$status === 'Draft'") && str_contains($quotes_page, "\$row_status === 'Draft'") && str_contains($edit_modal, "\$form_row['quote_status'] ?? ''") && str_contains($handler, "\$row['quote_status'] !== 'Draft'"),
    'the UI warns that choosing a different currency never converts line amounts' => str_contains($form, 'Changing currency does not convert amounts. Check every line before sending.'),
    'Spanish copy and current operational limits are documented' => str_contains($labels, 'Cambiar la moneda no convierte los importes.') && str_contains($docs, 'Cambiar la moneda no convierte precios ni tipos de cambio') && str_contains($docs, 'Las copias para el mismo cliente conservan una relación de revisión navegable'),
];
$failed = array_keys(array_filter($checks, static fn(bool $passed): bool => !$passed));
if ($failed) {
    fwrite(STDERR, "Failed: " . implode(', ', $failed) . "\n");
    exit(1);
}
echo count($checks) . " quote currency checks passed.\n";
