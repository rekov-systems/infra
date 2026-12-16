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

echo "5 external fiscal relationship checks passed.\n";
