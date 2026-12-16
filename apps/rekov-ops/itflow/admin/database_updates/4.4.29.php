<?php

/* Rekov Ops: record generic client tax-ID type and jurisdiction. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

foreach ([
    'client_tax_id_type' => 'varchar(100) DEFAULT NULL AFTER `client_tax_id_number`',
    'client_tax_id_jurisdiction' => 'char(2) DEFAULT NULL AFTER `client_tax_id_type`',
] as $column_name => $definition) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='clients' AND COLUMN_NAME='" . escapeSql($column_name) . "' LIMIT 1");
    if (!$exists || mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, "ALTER TABLE `clients` ADD COLUMN `$column_name` $definition");
    }
}

// Classify only records whose old identification type explicitly came from the Colombian DIAN catalog.
mysqli_query($mysqli, "UPDATE clients SET client_tax_id_jurisdiction = 'CO'
    WHERE client_tax_id_jurisdiction IS NULL
      AND client_dian_document_type IN ('13', '22', '31', '41')");
