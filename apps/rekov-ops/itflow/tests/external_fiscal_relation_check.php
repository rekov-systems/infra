<?php

$handler = file_get_contents(dirname(__DIR__) . '/agent/post/external_fiscal_document.php');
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
    is_string($handler) && str_contains($handler, "document_kind'] !== 'invoice'"),
    'credit and debit notes can only reference an external invoice'
);
$assert(
    is_string($handler) && str_contains($handler, 'AND client_id = $client_id LIMIT 1'),
    'related external invoices must belong to the same client'
);

echo "3 external fiscal relationship checks passed.\n";
