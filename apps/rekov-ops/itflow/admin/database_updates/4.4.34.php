<?php

/* Rekov Ops: track a manually reviewed consumer refund process without issuing a payment. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

foreach ([
    'consumer_request_refund_status' => "varchar(24) NOT NULL DEFAULT 'pending_review' AFTER `consumer_request_resolved_at`",
    'consumer_request_refund_amount' => 'decimal(15,2) DEFAULT NULL AFTER `consumer_request_refund_status`',
    'consumer_request_refund_currency' => 'char(3) DEFAULT NULL AFTER `consumer_request_refund_amount`',
    'consumer_request_refund_due_on' => 'date DEFAULT NULL AFTER `consumer_request_refund_currency`',
    'consumer_request_refund_fulfilled_on' => 'date DEFAULT NULL AFTER `consumer_request_refund_due_on`',
    'consumer_request_refund_method' => 'varchar(64) DEFAULT NULL AFTER `consumer_request_refund_fulfilled_on`',
    'consumer_request_refund_reference' => 'varchar(120) DEFAULT NULL AFTER `consumer_request_refund_method`',
    'consumer_request_refund_review_reason' => 'varchar(2000) DEFAULT NULL AFTER `consumer_request_refund_reference`',
    'consumer_request_refund_updated_by' => 'int(11) NOT NULL DEFAULT 0 AFTER `consumer_request_refund_review_reason`',
    'consumer_request_refund_updated_at' => 'datetime DEFAULT NULL AFTER `consumer_request_refund_updated_by`',
] as $column_name => $definition) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='consumer_requests' AND COLUMN_NAME='" . escapeSql($column_name) . "' LIMIT 1");
    if ($exists && mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, "ALTER TABLE `consumer_requests` ADD COLUMN `$column_name` $definition");
    }
}
