<?php

/* Rekov Ops: versioned, explicitly reviewed Colombian withholding rules. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `colombia_withholding_rules` (
    `rule_id` int(11) NOT NULL AUTO_INCREMENT,
    `rule_key` varchar(64) NOT NULL,
    `rule_version` int(11) NOT NULL,
    `rule_name` varchar(160) NOT NULL,
    `rule_type` enum('retefuente','reteiva','reteica','autorretefuente') NOT NULL,
    `jcflow_support_code` varchar(2) DEFAULT NULL,
    `rate_percent` decimal(9,6) NOT NULL,
    `minimum_base_uvt` decimal(12,4) NOT NULL DEFAULT 0,
    `municipality_code` char(5) DEFAULT NULL,
    `application_summary` varchar(1000) NOT NULL,
    `valid_from` date NOT NULL,
    `valid_to` date DEFAULT NULL,
    `legal_basis` varchar(500) NOT NULL,
    `source_url` varchar(512) NOT NULL,
    `status` enum('draft','approved','suspended','superseded') NOT NULL DEFAULT 'draft',
    `reviewed_by` int(11) DEFAULT NULL,
    `reviewed_at` datetime DEFAULT NULL,
    `created_by` int(11) DEFAULT NULL,
    `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`rule_id`),
    UNIQUE KEY `rule_version` (`rule_key`,`rule_version`),
    KEY `rule_effective_lookup` (`status`,`rule_type`,`valid_from`,`valid_to`),
    KEY `rule_municipality_lookup` (`municipality_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

