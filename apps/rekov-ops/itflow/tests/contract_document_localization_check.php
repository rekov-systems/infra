<?php
putenv('REKOV_OPS_LOCALE=es_CO');
require_once __DIR__ . '/../functions/rekov_i18n.php';
require_once __DIR__ . '/../functions/contract_signature.php';

$canonical = '<div class="itflow-contract-doc"><h1 class="itflow-contract-doc-title">Contract</h1>'
    . '<div class="itflow-contract-doc-label">Provider</div><h2 class="itflow-contract-doc-heading">The agreement</h2>'
    . '<table class="itflow-contract-doc-table itflow-contract-doc-summary"><tr><th>Term</th><td>from Dec 3, 2026</td></tr></table>'
    . '<div class="itflow-contract-doc-terms"><p>Provider, Dec 3, 2026</p><table><tr><th>Term</th></tr></table></div></div>';
$signature_hash = hash('sha256', $canonical);
$display = contractDocumentLocalizedForDisplay($canonical);

foreach ([
    'generated provider label is translated' => '<div class="itflow-contract-doc-label">Proveedor</div>',
    'generated heading is translated' => '<h2 class="itflow-contract-doc-heading">El acuerdo</h2>',
    'generated summary field is translated' => '<th>Plazo</th>',
    'generated contract date is localized' => '<td>desde el 3 de diciembre de 2026</td>',
    'contract name is left untouched' => '<h1 class="itflow-contract-doc-title">Contract</h1>',
    'customer-authored clause is left untouched' => '<div class="itflow-contract-doc-terms"><p>Provider, Dec 3, 2026</p><table><tr><th>Term</th></tr></table></div>',
] as $label => $expected) {
    if (!str_contains($display, $expected)) {
        fwrite(STDERR, "Missing $label\n");
        exit(1);
    }
}
if (hash('sha256', $canonical) !== $signature_hash) {
    fwrite(STDERR, "Display localization must not mutate the signed document source.\n");
    exit(1);
}
echo "Contract display localization preserves signed source and customer-authored terms.\n";
