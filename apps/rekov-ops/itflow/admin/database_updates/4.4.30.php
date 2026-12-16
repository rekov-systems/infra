<?php

/* Rekov Ops: preserve revision lineage between quotes for the same client. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

$column = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='quotes' AND COLUMN_NAME='quote_revised_from_id' LIMIT 1");
if (!$column || mysqli_num_rows($column) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `quotes` ADD COLUMN `quote_revised_from_id` int(11) DEFAULT NULL AFTER `quote_acceptance`");
}

$index = mysqli_query($mysqli, "SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='quotes' AND INDEX_NAME='quote_revised_from_id' LIMIT 1");
if (!$index || mysqli_num_rows($index) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `quotes` ADD KEY `quote_revised_from_id` (`quote_revised_from_id`)");
}

$constraint = mysqli_query($mysqli, "SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='quotes' AND CONSTRAINT_NAME='quotes_revision_origin_fk' LIMIT 1");
if (!$constraint || mysqli_num_rows($constraint) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `quotes` ADD CONSTRAINT `quotes_revision_origin_fk` FOREIGN KEY (`quote_revised_from_id`) REFERENCES `quotes` (`quote_id`) ON DELETE SET NULL");
}
