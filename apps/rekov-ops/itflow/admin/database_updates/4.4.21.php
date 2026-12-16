<?php

/* Rekov Ops: retain the Colombian NIT check digit separately when entered. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

$column = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='clients' AND COLUMN_NAME='client_tax_id_check_digit' LIMIT 1");
if (!$column || mysqli_num_rows($column) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `clients` ADD COLUMN `client_tax_id_check_digit` char(1) DEFAULT NULL AFTER `client_tax_id_number`");
}
