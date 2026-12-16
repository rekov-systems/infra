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

/** Official DANE DIVIPOLA municipality catalog shipped with ITFlow. */
function colombiaDivipolaMunicipalities(): array {
    static $municipalities = null;
    if ($municipalities !== null) {
        return $municipalities;
    }

    $municipalities = [];
    $path = __DIR__ . '/data/colombia_divipola_municipalities.csv';
    $handle = fopen($path, 'rb');
    if ($handle === false) {
        return $municipalities;
    }
    try {
        $header = fgetcsv($handle);
        if (!is_array($header)) {
            return $municipalities;
        }
        while (($row = fgetcsv($handle)) !== false) {
            if (count($row) < 5 || !preg_match('/^[0-9]{5}$/', (string) $row[0])) {
                continue;
            }
            $municipalities[(string) $row[0]] = [
                'name' => (string) $row[1],
                'department_code' => (string) $row[2],
                'department_name' => (string) $row[3],
                'type' => (string) $row[4],
            ];
        }
    } finally {
        fclose($handle);
    }

    return $municipalities;
}

function isColombiaDivipolaMunicipalityCode(string $code): bool {
    return isset(colombiaDivipolaMunicipalities()[$code]);
}
