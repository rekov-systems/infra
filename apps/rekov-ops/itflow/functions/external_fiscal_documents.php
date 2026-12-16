<?php

/** Normalize a non-negative commercial/fiscal amount without binary floating-point rounding. */
function externalFiscalNormalizeAmount($value) {
    $value = str_replace(',', '.', trim((string) $value));
    if (!preg_match('/^\d{1,13}(?:\.\d{1,2})?$/D', $value)) {
        return null;
    }
    [$whole, $fraction] = array_pad(explode('.', $value, 2), 2, '');
    $whole = ltrim($whole, '0');
    return ($whole === '' ? '0' : $whole) . '.' . str_pad($fraction, 2, '0');
}

/** Compare normalized decimal amounts exactly; both inputs must fit DECIMAL(15,2). */
function externalFiscalAmountGreaterThan($left, $right) {
    $left = externalFiscalNormalizeAmount($left);
    $right = externalFiscalNormalizeAmount($right);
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
