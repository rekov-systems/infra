<?php
/* Regression checks: a submitted JCFlow invoice stays immutable while DIAN processes it. */
function lookupUserPermission($permission) { return 2; }
require_once __DIR__ . '/../functions/billing.php';

$assertions = 0;
$assert = static function ($condition, $message) use (&$assertions) {
    $assertions++;
    if (!$condition) {
        fwrite(STDERR, "FAIL: $message\n");
        exit(1);
    }
};

$draft = ['invoice_status' => 'Draft', 'invoice_jcflow_document_id' => null, 'invoice_jcflow_status' => null];
$pending = ['invoice_status' => 'Draft', 'invoice_jcflow_document_id' => null, 'invoice_jcflow_status' => 'Emisión en curso'];
$accepted = ['invoice_status' => 'Sent', 'invoice_jcflow_document_id' => 77, 'invoice_jcflow_status' => 'Aceptada por DIAN'];
$quote = ['quote_status' => 'Draft'];

$assert(!billingFiscalLocked('invoice', $draft), 'ordinary internal draft remains unlocked');
$assert(billingCanEditItems('invoice', $draft), 'ordinary draft lines remain editable');
$assert(billingFiscalLocked('invoice', $pending), 'pending JCFlow submission is locked before it returns a document ID');
$assert(!billingCanEditItems('invoice', $pending), 'pending JCFlow invoice lines cannot change');
$assert(billingFiscalLocked('invoice', $accepted), 'accepted JCFlow document remains locked');
$assert(!billingCanEditItems('invoice', $accepted), 'accepted fiscal invoice lines cannot change');
$assert(!billingFiscalLocked('quote', $quote), 'JCFlow invoice lock does not affect quotes');
$assert(billingCanEditItems('quote', $quote), 'draft quote remains editable');

echo "$assertions JCFlow invoice lock assertions passed.\n";
