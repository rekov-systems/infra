<?php

/* Rekov Ops: contract changes are separate, versioned agreements. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `contract_amendments` (
    `contract_amendment_id` int(11) NOT NULL AUTO_INCREMENT,
    `contract_amendment_contract_id` int(11) NOT NULL,
    `contract_amendment_number` int(11) NOT NULL,
    `contract_amendment_title` varchar(255) NOT NULL,
    `contract_amendment_status` varchar(24) NOT NULL DEFAULT 'sent',
    `contract_amendment_effective_date` date NOT NULL,
    `contract_amendment_currency_code` char(3) NOT NULL,
    `contract_amendment_price_frequency` varchar(80) NOT NULL,
    `contract_amendment_previous_price` decimal(15,2) NOT NULL DEFAULT 0.00,
    `contract_amendment_new_price` decimal(15,2) NOT NULL DEFAULT 0.00,
    `contract_amendment_previous_scope` mediumtext NOT NULL,
    `contract_amendment_new_scope` mediumtext NOT NULL,
    `contract_amendment_reason` text DEFAULT NULL,
    `contract_amendment_snapshot` mediumtext NOT NULL,
    `contract_amendment_snapshot_hash` char(64) NOT NULL,
    `contract_amendment_sent_at` datetime NOT NULL,
    `contract_amendment_sent_by` int(11) NOT NULL,
    `contract_amendment_client_signed_at` datetime DEFAULT NULL,
    `contract_amendment_agent_signed_at` datetime DEFAULT NULL,
    `contract_amendment_created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`contract_amendment_id`),
    UNIQUE KEY `contract_amendment_number` (`contract_amendment_contract_id`,`contract_amendment_number`),
    KEY `contract_amendment_status` (`contract_amendment_contract_id`,`contract_amendment_status`),
    CONSTRAINT `contract_amendments_contract_fk` FOREIGN KEY (`contract_amendment_contract_id`) REFERENCES `contracts` (`contract_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci");

$column = mysqli_query($mysqli, "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='contract_signatures' AND COLUMN_NAME='contract_signature_amendment_id' LIMIT 1");
if (!$column || mysqli_num_rows($column) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `contract_signatures` ADD COLUMN `contract_signature_amendment_id` int(11) DEFAULT NULL AFTER `contract_signature_contract_id`, ADD KEY `contract_signature_amendment_id` (`contract_signature_amendment_id`)");
}
