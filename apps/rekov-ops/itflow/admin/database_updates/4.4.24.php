<?php

/* Rekov Ops: store the Colombian company's NIT verification digit separately. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

$column = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='companies' AND COLUMN_NAME='company_tax_id_check_digit' LIMIT 1");
if (!$column || mysqli_num_rows($column) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `companies` ADD COLUMN `company_tax_id_check_digit` char(1) DEFAULT NULL AFTER `company_tax_id`");
}
