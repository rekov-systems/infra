<?php

/* Rekov Ops: add an auditable, manually classified response-deadline workflow for customer requests. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

foreach ([
    'consumer_request_legal_route' => "varchar(32) NOT NULL DEFAULT 'unclassified' AFTER `consumer_request_status`",
    'consumer_request_response_due_on' => 'date DEFAULT NULL AFTER `consumer_request_legal_route`',
    'consumer_request_extension_due_on' => 'date DEFAULT NULL AFTER `consumer_request_response_due_on`',
    'consumer_request_extension_reason' => 'varchar(2000) DEFAULT NULL AFTER `consumer_request_extension_due_on`',
    'consumer_request_extension_notified_at' => 'datetime DEFAULT NULL AFTER `consumer_request_extension_reason`',
    'consumer_request_resolved_at' => 'datetime DEFAULT NULL AFTER `consumer_request_extension_notified_at`',
] as $column_name => $definition) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='consumer_requests' AND COLUMN_NAME='" . escapeSql($column_name) . "' LIMIT 1");
    if ($exists && mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, "ALTER TABLE `consumer_requests` ADD COLUMN `$column_name` $definition");
    }
}

$index = mysqli_query($mysqli, "SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='consumer_requests' AND INDEX_NAME='consumer_request_due_status' LIMIT 1");
if ($index && mysqli_num_rows($index) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `consumer_requests` ADD KEY `consumer_request_due_status` (`consumer_request_status`,`consumer_request_response_due_on`)");
}
