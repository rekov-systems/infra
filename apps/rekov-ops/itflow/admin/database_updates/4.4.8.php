<?php

/* Rekov Ops: structured JCFlow reference for a supplier support document. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

$columns = [
    'expense_jcflow_environment' => "ALTER TABLE `expenses` ADD COLUMN `expense_jcflow_environment` varchar(20) DEFAULT NULL AFTER `expense_tax_amount`",
    'expense_jcflow_document_id' => "ALTER TABLE `expenses` ADD COLUMN `expense_jcflow_document_id` bigint(20) DEFAULT NULL AFTER `expense_jcflow_environment`",
    'expense_jcflow_prefix' => "ALTER TABLE `expenses` ADD COLUMN `expense_jcflow_prefix` varchar(32) DEFAULT NULL AFTER `expense_jcflow_document_id`",
    'expense_jcflow_number' => "ALTER TABLE `expenses` ADD COLUMN `expense_jcflow_number` varchar(32) DEFAULT NULL AFTER `expense_jcflow_prefix`",
    'expense_jcflow_fiscal_id' => "ALTER TABLE `expenses` ADD COLUMN `expense_jcflow_fiscal_id` varchar(160) DEFAULT NULL AFTER `expense_jcflow_number`",
    'expense_jcflow_status' => "ALTER TABLE `expenses` ADD COLUMN `expense_jcflow_status` varchar(64) DEFAULT NULL AFTER `expense_jcflow_fiscal_id`",
    'expense_jcflow_qr_url' => "ALTER TABLE `expenses` ADD COLUMN `expense_jcflow_qr_url` varchar(512) DEFAULT NULL AFTER `expense_jcflow_status`",
    'expense_jcflow_pdf_url' => "ALTER TABLE `expenses` ADD COLUMN `expense_jcflow_pdf_url` varchar(512) DEFAULT NULL AFTER `expense_jcflow_qr_url`",
    'expense_jcflow_xml_url' => "ALTER TABLE `expenses` ADD COLUMN `expense_jcflow_xml_url` varchar(512) DEFAULT NULL AFTER `expense_jcflow_pdf_url`",
];

foreach ($columns as $column => $alter) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expenses' AND COLUMN_NAME = '$column' LIMIT 1");
    if ($exists && mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, $alter);
    }
}
