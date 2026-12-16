<?php

/* Archive old provider metadata, then remove the retired integration schema. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

$created = mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `external_fiscal_document_history` (
    `history_id` bigint(20) NOT NULL AUTO_INCREMENT,
    `source_table` varchar(64) NOT NULL,
    `source_id` varchar(80) NOT NULL,
    `payload` longtext NOT NULL,
    `preservation_note` varchar(255) NOT NULL DEFAULT 'Historical metadata; not validated against an external authority.',
    `archived_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`history_id`),
    UNIQUE KEY `external_fiscal_history_source` (`source_table`,`source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
if ($created === false) {
    throw new RuntimeException('Could not create historical fiscal metadata archive: ' . mysqli_error($mysqli));
}

$run_archive_query = static function (string $sql, string $step) use ($mysqli) {
    $result = mysqli_query($mysqli, $sql);
    if ($result === false) {
        throw new RuntimeException($step . ': ' . mysqli_error($mysqli));
    }
    return $result;
};

$legacy_sources = [
    'invoices' => ['invoice_id', [
        'invoice_jcflow_environment', 'invoice_jcflow_document_id', 'invoice_jcflow_prefix',
        'invoice_jcflow_number', 'invoice_jcflow_fiscal_id', 'invoice_jcflow_fiscal_scheme',
        'invoice_jcflow_qr_url', 'invoice_jcflow_status', 'invoice_jcflow_dian_track_id',
        'invoice_jcflow_issued_at', 'invoice_jcflow_pdf_file_id', 'invoice_jcflow_xml_file_id',
        'invoice_jcflow_last_response', 'invoice_jcflow_state_code',
    ]],
    'expenses' => ['expense_id', [
        'expense_jcflow_environment', 'expense_jcflow_document_id', 'expense_jcflow_prefix',
        'expense_jcflow_number', 'expense_jcflow_fiscal_id', 'expense_jcflow_status',
        'expense_jcflow_qr_url', 'expense_jcflow_pdf_url', 'expense_jcflow_xml_url',
    ]],
    'recurring_invoices' => ['recurring_invoice_id', [
        'recurring_invoice_jcflow_auto', 'recurring_invoice_jcflow_environment',
    ]],
    'invoice_jcflow_notes' => ['invoice_jcflow_note_id', [
        'invoice_id', 'invoice_client_id', 'environment', 'document_type', 'operation_reference',
        'source_document_id', 'reason_code', 'reason', 'jcflow_document_id', 'prefix', 'number',
        'fiscal_id', 'fiscal_scheme', 'status_code', 'fiscal_status', 'qr_url', 'dian_track_id',
        'issued_at', 'pdf_file_id', 'xml_file_id', 'fiscal_response', 'updated_at',
    ]],
    'colombia_withholding_rules' => ['rule_id', ['jcflow_support_code']],
];

foreach ($legacy_sources as $table => [$primary_key, $candidate_columns]) {
    $table_result = mysqli_query($mysqli, "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='" . mysqli_real_escape_string($mysqli, $table) . "' LIMIT 1");
    if (!$table_result) {
        throw new RuntimeException("Could not inspect legacy table $table: " . mysqli_error($mysqli));
    }
    if (mysqli_num_rows($table_result) === 0) continue;

    $columns_result = mysqli_query($mysqli, "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='" . mysqli_real_escape_string($mysqli, $table) . "'");
    $existing = [];
    if (!$columns_result) {
        throw new RuntimeException("Could not inspect legacy columns in $table: " . mysqli_error($mysqli));
    }
    while ($row = mysqli_fetch_assoc($columns_result)) $existing[$row['COLUMN_NAME']] = true;
    $columns = array_values(array_filter($candidate_columns, static fn($column) => isset($existing[$column])));
    if (!$columns) continue;

    $json_fields = [];
    foreach ($columns as $column) {
        $json_fields[] = "'" . addslashes($column) . "', `" . $column . "`";
    }
    $json = 'JSON_OBJECT(' . implode(', ', $json_fields) . ')';
    $sql = "INSERT INTO external_fiscal_document_history (source_table, source_id, payload)
        SELECT '" . addslashes($table) . "', CAST(`" . $primary_key . "` AS CHAR), CAST($json AS CHAR)
        FROM `" . $table . "`
        ON DUPLICATE KEY UPDATE source_id=VALUES(source_id)";
    $run_archive_query($sql, "Could not archive $table fiscal metadata");

    $source_count_result = $run_archive_query(
        "SELECT COUNT(*) AS row_count FROM `" . $table . "`",
        "Could not verify source rows in $table"
    );
    $source_count = intval(mysqli_fetch_assoc($source_count_result)['row_count'] ?? -1);
    $history_count_result = $run_archive_query(
        "SELECT COUNT(*) AS row_count FROM external_fiscal_document_history WHERE source_table='" . addslashes($table) . "'",
        "Could not verify archived rows for $table"
    );
    $history_count = intval(mysqli_fetch_assoc($history_count_result)['row_count'] ?? -1);
    if ($source_count < 0 || $history_count !== $source_count) {
        throw new RuntimeException("Historical archive verification failed for $table; source=$source_count archived=$history_count. Legacy columns were retained.");
    }
    $missing_result = $run_archive_query(
        "SELECT COUNT(*) AS missing_count FROM `" . $table . "` s
         LEFT JOIN external_fiscal_document_history h
           ON h.source_table='" . addslashes($table) . "'
          AND h.source_id=CAST(s.`" . $primary_key . "` AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci
         WHERE h.history_id IS NULL",
        "Could not verify archived IDs for $table"
    );
    $missing_count = intval(mysqli_fetch_assoc($missing_result)['missing_count'] ?? -1);
    if ($missing_count !== 0) {
        throw new RuntimeException("Historical archive is missing $missing_count rows from $table. Legacy columns were retained.");
    }

    foreach ($columns as $column) {
        $safe_table = mysqli_real_escape_string($mysqli, $table);
        $safe_column = mysqli_real_escape_string($mysqli, $column);
        $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='$safe_table' AND COLUMN_NAME='$safe_column' LIMIT 1");
        if (!$exists) {
            throw new RuntimeException("Could not inspect $table.$column before cleanup: " . mysqli_error($mysqli));
        }
        if (mysqli_num_rows($exists) === 1) {
            $run_archive_query("ALTER TABLE `" . $table . "` DROP COLUMN `" . $column . "`", "Could not remove archived field $table.$column");
        }
    }
}

$notes_table = mysqli_query($mysqli, "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='invoice_jcflow_notes' LIMIT 1");
if (!$notes_table) {
    throw new RuntimeException('Could not verify retired fiscal notes table before cleanup: ' . mysqli_error($mysqli));
}
if (mysqli_num_rows($notes_table) === 1) {
    $notes_count = $run_archive_query("SELECT COUNT(*) AS row_count FROM invoice_jcflow_notes", 'Could not count retired fiscal notes');
    $notes_count = intval(mysqli_fetch_assoc($notes_count)['row_count'] ?? -1);
    $archived_notes = $run_archive_query("SELECT COUNT(*) AS row_count FROM external_fiscal_document_history WHERE source_table='invoice_jcflow_notes'", 'Could not count archived fiscal notes');
    $archived_notes = intval(mysqli_fetch_assoc($archived_notes)['row_count'] ?? -1);
    if ($notes_count < 0 || $archived_notes !== $notes_count) {
        throw new RuntimeException("Historical archive verification failed for invoice_jcflow_notes; source=$notes_count archived=$archived_notes. The notes table was retained.");
    }
    $run_archive_query('DROP TABLE `invoice_jcflow_notes`', 'Could not remove archived retired fiscal notes table');
}
