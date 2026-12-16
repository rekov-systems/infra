<?php

/* Rekov Ops: explicit withholding direction, concept and supplier CIIU. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

$rule_columns = [
    'withholding_scope' => "ALTER TABLE `colombia_withholding_rules` ADD COLUMN `withholding_scope` varchar(32) NOT NULL DEFAULT 'unclassified' AFTER `rule_type`",
    'beneficiary_ciiu' => "ALTER TABLE `colombia_withholding_rules` ADD COLUMN `beneficiary_ciiu` varchar(10) DEFAULT NULL AFTER `withholding_scope`",
    'transaction_concept_code' => "ALTER TABLE `colombia_withholding_rules` ADD COLUMN `transaction_concept_code` varchar(80) DEFAULT NULL AFTER `beneficiary_ciiu`",
    'legal_income_classification' => "ALTER TABLE `colombia_withholding_rules` ADD COLUMN `legal_income_classification` varchar(32) NOT NULL DEFAULT 'unclassified' AFTER `transaction_concept_code`",
];
foreach ($rule_columns as $column => $alter) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'colombia_withholding_rules' AND COLUMN_NAME = '$column' LIMIT 1");
    if ($exists && mysqli_num_rows($exists) === 0) mysqli_query($mysqli, $alter);
}

$exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'vendors' AND COLUMN_NAME = 'vendor_economic_activity_ciiu' LIMIT 1");
if ($exists && mysqli_num_rows($exists) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `vendors` ADD COLUMN `vendor_economic_activity_ciiu` varchar(10) DEFAULT NULL AFTER `vendor_dian_regime_code`");
}
