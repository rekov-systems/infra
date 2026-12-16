<?php

/* Rekov Ops: legal identity, postal address, and tax-ID jurisdiction for international suppliers. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

foreach ([
    'vendor_legal_name' => 'varchar(255) DEFAULT NULL AFTER `vendor_name`',
    'vendor_trade_name' => 'varchar(255) DEFAULT NULL AFTER `vendor_legal_name`',
    'vendor_address' => 'varchar(500) DEFAULT NULL AFTER `vendor_trade_name`',
    'vendor_city' => 'varchar(200) DEFAULT NULL AFTER `vendor_address`',
    'vendor_state' => 'varchar(200) DEFAULT NULL AFTER `vendor_city`',
    'vendor_zip' => 'varchar(40) DEFAULT NULL AFTER `vendor_state`',
    'vendor_country' => 'varchar(200) DEFAULT NULL AFTER `vendor_zip`',
    'vendor_tax_id_type' => 'varchar(100) DEFAULT NULL AFTER `vendor_tax_id_number`',
    'vendor_tax_id_jurisdiction' => 'varchar(200) DEFAULT NULL AFTER `vendor_tax_id_number`',
] as $column_name => $definition) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='vendors' AND COLUMN_NAME='" . escapeSql($column_name) . "' LIMIT 1");
    if (!$exists || mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, "ALTER TABLE `vendors` ADD COLUMN `$column_name` $definition");
    }
}

// Older reviewed supplier profiles could only use Colombian document codes.
// Preserve that known jurisdiction while leaving ambiguous legacy tax IDs blank.
mysqli_query($mysqli, "UPDATE vendors SET vendor_tax_id_jurisdiction = 'CO'
    WHERE (vendor_dian_document_type IS NOT NULL AND vendor_dian_document_type <> '')
       OR (vendor_invoice_obligation <> 'unknown' AND vendor_invoice_obligation <> '')");
