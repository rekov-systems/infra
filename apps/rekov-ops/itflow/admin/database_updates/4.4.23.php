<?php

/* Rekov Ops: separate legal and trading names for business customers. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

foreach (['client_legal_name' => 'varchar(255) DEFAULT NULL', 'client_trade_name' => 'varchar(255) DEFAULT NULL'] as $column_name => $definition) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='clients' AND COLUMN_NAME='" . escapeSql($column_name) . "' LIMIT 1");
    if (!$exists || mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, "ALTER TABLE `clients` ADD COLUMN `$column_name` $definition");
    }
}
