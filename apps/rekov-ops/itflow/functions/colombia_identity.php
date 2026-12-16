<?php

/** Colombia-issued identity and tax-document types captured from customer/supplier records. */
function colombiaDianIdentityTypes(): array {
    return [
        '11' => 'Birth registration',
        '12' => 'Identity card for minors',
        '13' => 'Citizenship card',
        '21' => 'Foreigner registration card',
        '22' => 'Foreigner identity card',
        '31' => 'Tax identification number (NIT)',
        '41' => 'Passport',
        '47' => 'Special Stay Permit (PEP)',
        '48' => 'Temporary Protection Permit (PPT)',
    ];
}

function isColombiaDianIdentityType(string $type): bool {
    return array_key_exists($type, colombiaDianIdentityTypes());
}
