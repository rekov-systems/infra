<?php

/* Rekov Ops: apply signed contract price changes to the selected future recurring line, never to issued invoices. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

foreach ([
    'contract_amendment_recurring_item_id' => 'int(11) DEFAULT NULL',
    'contract_amendment_recurring_item_name' => 'varchar(200) DEFAULT NULL',
    'contract_amendment_billing_applied_at' => 'datetime DEFAULT NULL',
    'contract_amendment_billing_issue' => 'varchar(500) DEFAULT NULL',
] as $column_name => $definition) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='contract_amendments' AND COLUMN_NAME='" . escapeSql($column_name) . "' LIMIT 1");
    if (!$exists || mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, "ALTER TABLE `contract_amendments` ADD COLUMN `$column_name` $definition");
    }
}
