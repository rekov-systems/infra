<?php

/* Rekov Ops: preserve privacy-notice evidence without making consent a filing prerequisite. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

$old = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='consumer_requests' AND COLUMN_NAME='consumer_request_privacy_accepted_at' LIMIT 1");
$new = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='consumer_requests' AND COLUMN_NAME='consumer_request_privacy_notice_acknowledged_at' LIMIT 1");
if ($old && mysqli_num_rows($old) === 1 && $new && mysqli_num_rows($new) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `consumer_requests` CHANGE COLUMN `consumer_request_privacy_accepted_at` `consumer_request_privacy_notice_acknowledged_at` datetime DEFAULT NULL");
}

$ack = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='consumer_requests' AND COLUMN_NAME='consumer_request_privacy_notice_acknowledged' LIMIT 1");
if ($ack && mysqli_num_rows($ack) === 0) {
    // Existing records required and captured the checkbox; preserve that evidence.
    mysqli_query($mysqli, "ALTER TABLE `consumer_requests` ADD COLUMN `consumer_request_privacy_notice_acknowledged` tinyint(1) NOT NULL DEFAULT 1 AFTER `consumer_request_privacy_version`");
}
