<?php

/* Rekov Ops: one-to-one origin links from an accepted quote to its contract and project. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

foreach ([
    'quote_contract_id' => "ALTER TABLE `quotes` ADD COLUMN `quote_contract_id` int(11) DEFAULT NULL AFTER `quote_acceptance`",
    'quote_project_id' => "ALTER TABLE `quotes` ADD COLUMN `quote_project_id` int(11) DEFAULT NULL AFTER `quote_contract_id`",
] as $column => $alter) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quotes' AND COLUMN_NAME = '$column' LIMIT 1");
    if (!$exists || mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, $alter);
    }
}

// NULL keeps existing quotes unlinked while UNIQUE prevents one project or contract
// from being claimed by two different accepted quotes.
mysqli_query($mysqli, "UPDATE `quotes` SET quote_contract_id = NULL WHERE quote_contract_id = 0");
mysqli_query($mysqli, "UPDATE `quotes` SET quote_project_id = NULL WHERE quote_project_id = 0");
mysqli_query($mysqli, "ALTER TABLE `quotes` MODIFY `quote_contract_id` int(11) DEFAULT NULL, MODIFY `quote_project_id` int(11) DEFAULT NULL");
foreach (['quote_contract_id', 'quote_project_id'] as $index) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quotes' AND INDEX_NAME = '$index' LIMIT 1");
    if (!$exists || mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, "ALTER TABLE `quotes` ADD UNIQUE KEY `$index` (`$index`)");
    }
}

mysqli_query($mysqli, "UPDATE quotes q LEFT JOIN contracts c ON c.contract_id = q.quote_contract_id
    SET q.quote_contract_id = NULL WHERE q.quote_contract_id IS NOT NULL AND c.contract_id IS NULL");
mysqli_query($mysqli, "UPDATE quotes q LEFT JOIN projects p ON p.project_id = q.quote_project_id
    SET q.quote_project_id = NULL WHERE q.quote_project_id IS NOT NULL AND p.project_id IS NULL");
foreach ([
    'quotes_contract_origin_fk' => "ALTER TABLE `quotes` ADD CONSTRAINT `quotes_contract_origin_fk` FOREIGN KEY (`quote_contract_id`) REFERENCES `contracts` (`contract_id`) ON DELETE SET NULL",
    'quotes_project_origin_fk' => "ALTER TABLE `quotes` ADD CONSTRAINT `quotes_project_origin_fk` FOREIGN KEY (`quote_project_id`) REFERENCES `projects` (`project_id`) ON DELETE SET NULL",
] as $constraint => $alter) {
    $exists = mysqli_query($mysqli, "SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'quotes' AND CONSTRAINT_NAME = '$constraint' LIMIT 1");
    if (!$exists || mysqli_num_rows($exists) === 0) {
        mysqli_query($mysqli, $alter);
    }
}
