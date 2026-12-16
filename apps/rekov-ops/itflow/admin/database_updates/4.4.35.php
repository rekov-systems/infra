<?php

/* Rekov Ops: widen manually entered external fiscal amounts to preserve ISO 4217 0–4 digit minor units. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

$amount_columns = ['subtotal', 'discount_amount', 'tax_amount', 'withholding_amount', 'total_amount', 'outstanding_amount'];
foreach ($amount_columns as $column_name) {
    $column = mysqli_query($mysqli, "SELECT NUMERIC_PRECISION, NUMERIC_SCALE FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='external_fiscal_documents' AND COLUMN_NAME='" . escapeSql($column_name) . "' LIMIT 1");
    $definition = $column ? mysqli_fetch_assoc($column) : null;
    if ($definition && (intval($definition['NUMERIC_PRECISION']) !== 19 || intval($definition['NUMERIC_SCALE']) !== 4)) {
        mysqli_query($mysqli, "ALTER TABLE `external_fiscal_documents` MODIFY COLUMN `$column_name` decimal(19,4) NOT NULL DEFAULT 0.0000");
    }
}
