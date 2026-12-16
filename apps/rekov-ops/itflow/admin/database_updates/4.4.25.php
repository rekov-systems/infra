<?php

/* Rekov Ops: keep the supplier's legal identity and judicial-notice address separate from its display name and business address. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

foreach ([
    'company_legal_name' => 'varchar(255) DEFAULT NULL',
    'company_trade_name' => 'varchar(255) DEFAULT NULL',
    'company_judicial_address' => 'varchar(500) DEFAULT NULL',
] as $column_name => $definition) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='companies' AND COLUMN_NAME='" . escapeSql($column_name) . "' LIMIT 1");
    if (!$exists || mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, "ALTER TABLE `companies` ADD COLUMN `$column_name` $definition");
    }
}
