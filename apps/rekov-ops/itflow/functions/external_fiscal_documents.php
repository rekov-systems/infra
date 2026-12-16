<?php

/** Current ISO 4217 minor units published by SIX; loaded from the vendored, versioned snapshot. */
function externalFiscalCurrencyMinorUnits() {
    static $minor_units = null;
    if ($minor_units !== null) {
        return $minor_units;
    }
    $data = json_decode((string) file_get_contents(__DIR__ . '/data/iso4217_minor_units.json'), true);
    $minor_units = is_array($data['codes'] ?? null) ? $data['codes'] : [];
    return $minor_units;
}

/** Normalize a non-negative external-document amount to its ISO currency precision without floating point. */
function externalFiscalNormalizeAmount($value, $currency_code, $legacy_scale = null) {
    $currency_code = strtoupper(trim((string) $currency_code));
    $minor_units = externalFiscalCurrencyMinorUnits();
    $scale = $minor_units[$currency_code] ?? $legacy_scale;
    if (!is_int($scale) || $scale < 0 || $scale > 4) {
        return null;
    }
    $value = str_replace(',', '.', trim((string) $value));
    if (!preg_match('/^\d{1,15}(?:\.\d{1,4})?$/D', $value)) {
        return null;
    }
    [$whole, $fraction] = array_pad(explode('.', $value, 2), 2, '');
    $whole = ltrim($whole, '0');
    $fraction = rtrim($fraction, '0');
    if (strlen($fraction) > $scale) {
        return null;
    }
    return ($whole === '' ? '0' : $whole) . ($scale ? '.' . str_pad($fraction, $scale, '0') : '');
}

/** Canonicalize an already stored DECIMAL value for exact comparison and legacy-preserving edits. */
function externalFiscalNormalizeStoredAmount($value) {
    $value = str_replace(',', '.', trim((string) $value));
    if (!preg_match('/^\d{1,15}(?:\.\d{1,4})?$/D', $value)) {
        return null;
    }
    [$whole, $fraction] = array_pad(explode('.', $value, 2), 2, '');
    $whole = ltrim($whole, '0');
    return ($whole === '' ? '0' : $whole) . '.' . str_pad($fraction, 4, '0');
}

/** Compare already validated external-document amounts exactly at their stored decimal scale. */
function externalFiscalAmountGreaterThan($left, $right) {
    $left = externalFiscalNormalizeStoredAmount($left);
    $right = externalFiscalNormalizeStoredAmount($right);
    if ($left === null || $right === null) {
        return false;
    }
    [$left_whole, $left_fraction] = explode('.', $left, 2);
    [$right_whole, $right_fraction] = explode('.', $right, 2);
    $whole_comparison = strlen($left_whole) <=> strlen($right_whole);
    if ($whole_comparison === 0) {
        $whole_comparison = strcmp($left_whole, $right_whole) <=> 0;
    }
    return $whole_comparison > 0 || ($whole_comparison === 0 && strcmp($left_fraction, $right_fraction) > 0);
}

/** Format an exact stored decimal for display using the ISO currency precision. */
function externalFiscalFormatAmount($value, $currency_code, $legacy_scale = null) {
    $amount = externalFiscalNormalizeAmount($value, $currency_code, $legacy_scale);
    if ($amount === null) {
        return (string) $value;
    }
    [$whole, $fraction] = array_pad(explode('.', $amount, 2), 2, '');
    return number_format((int) $whole, 0, ',', '.') . ($fraction === '' ? '' : ',' . $fraction);
}

/** Fiscal documents entered manually after issue in an external provider. */
function externalFiscalDocumentsForInvoice($invoice_id) {
    global $mysqli;
    $invoice_id = intval($invoice_id);
    $table = mysqli_query($mysqli, "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='external_fiscal_documents' LIMIT 1");
    if ($invoice_id < 1 || !$table || mysqli_num_rows($table) !== 1) {
        return [];
    }
    $result = mysqli_query($mysqli, "SELECT * FROM external_fiscal_documents WHERE invoice_id = $invoice_id ORDER BY issue_date DESC, external_fiscal_document_id DESC");
    $rows = [];
    if ($result) while ($row = mysqli_fetch_assoc($result)) $rows[] = $row;
    return $rows;
}

function externalFiscalDocumentsForClient($client_id) {
    global $mysqli;
    $client_id = intval($client_id);
    $rows = [];
    if ($client_id < 1) return $rows;
    $result = mysqli_query($mysqli, "SELECT external_fiscal_document_id, document_kind, fiscal_prefix, fiscal_number, issue_date FROM external_fiscal_documents WHERE client_id = $client_id AND document_kind = 'invoice' ORDER BY issue_date DESC, external_fiscal_document_id DESC LIMIT 500");
    if ($result) while ($row = mysqli_fetch_assoc($result)) $rows[] = $row;
    return $rows;
}

/** Existing client files that can be referenced as fiscal attachments. */
function externalFiscalFilesForClient($client_id) {
    global $mysqli;
    $client_id = intval($client_id);
    $rows = [];
    if ($client_id < 1) return $rows;
    $result = mysqli_query($mysqli, "SELECT file_id, file_name, file_ext, file_size FROM files WHERE file_client_id = $client_id AND file_archived_at IS NULL AND file_ext IN ('pdf','xml','json') ORDER BY file_created_at DESC LIMIT 500");
    if ($result) while ($row = mysqli_fetch_assoc($result)) $rows[] = $row;
    return $rows;
}

/** Reference a file only when it belongs to this client and has the expected type. */
function externalFiscalFileOwnedByClient($file_id, $client_id, array $extensions) {
    global $mysqli;
    $file_id = intval($file_id);
    $client_id = intval($client_id);
    if (!$file_id) return true;
    $result = mysqli_query($mysqli, "SELECT file_id FROM files WHERE file_id = $file_id AND file_client_id = $client_id AND file_archived_at IS NULL AND file_ext IN ('" . implode("','", array_map('escapeSql', $extensions)) . "') LIMIT 1");
    return $result && mysqli_num_rows($result) === 1;
}
