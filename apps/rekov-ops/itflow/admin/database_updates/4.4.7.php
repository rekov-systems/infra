<?php

/* Rekov Ops: supplier fiscal profile for JCFlow support documents. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

$columns = [
    'vendor_tax_id_number' => "ALTER TABLE `vendors` ADD COLUMN `vendor_tax_id_number` varchar(50) DEFAULT NULL AFTER `vendor_name`",
    'vendor_dian_document_type' => "ALTER TABLE `vendors` ADD COLUMN `vendor_dian_document_type` varchar(2) DEFAULT NULL AFTER `vendor_tax_id_number`",
    'vendor_tax_address' => "ALTER TABLE `vendors` ADD COLUMN `vendor_tax_address` varchar(255) DEFAULT NULL AFTER `vendor_dian_document_type`",
    'vendor_dian_municipality_code' => "ALTER TABLE `vendors` ADD COLUMN `vendor_dian_municipality_code` varchar(5) DEFAULT NULL AFTER `vendor_tax_address`",
    'vendor_dian_regime_code' => "ALTER TABLE `vendors` ADD COLUMN `vendor_dian_regime_code` varchar(2) DEFAULT NULL AFTER `vendor_dian_municipality_code`",
    'vendor_invoice_obligation' => "ALTER TABLE `vendors` ADD COLUMN `vendor_invoice_obligation` varchar(20) NOT NULL DEFAULT 'unknown' AFTER `vendor_dian_regime_code`",
    'vendor_invoice_obligation_basis' => "ALTER TABLE `vendors` ADD COLUMN `vendor_invoice_obligation_basis` text DEFAULT NULL AFTER `vendor_invoice_obligation`",
    'vendor_fiscal_reviewed_at' => "ALTER TABLE `vendors` ADD COLUMN `vendor_fiscal_reviewed_at` datetime DEFAULT NULL AFTER `vendor_invoice_obligation_basis`",
    'vendor_fiscal_reviewed_by' => "ALTER TABLE `vendors` ADD COLUMN `vendor_fiscal_reviewed_by` int(11) DEFAULT NULL AFTER `vendor_fiscal_reviewed_at`",
];

foreach ($columns as $column => $alter) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'vendors' AND COLUMN_NAME = '$column' LIMIT 1");
    if ($exists && mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, $alter);
    }
}
