<?php

/* Rekov Ops: immutable customer acceptance rounds for project milestones. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "ALTER TABLE `project_milestones` ADD COLUMN IF NOT EXISTS `milestone_requires_acceptance` tinyint(1) NOT NULL DEFAULT 0 AFTER `milestone_currency_code`");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `project_milestone_acceptances` (
    `acceptance_id` int(11) NOT NULL AUTO_INCREMENT,
    `acceptance_milestone_id` int(11) NOT NULL,
    `acceptance_url_key` varchar(48) NOT NULL DEFAULT '',
    `acceptance_snapshot` mediumtext NOT NULL,
    `acceptance_snapshot_hash` char(64) NOT NULL,
    `acceptance_sent_to_name` varchar(200) NOT NULL,
    `acceptance_sent_to_email` varchar(255) NOT NULL,
    `acceptance_sent_by` int(11) NOT NULL DEFAULT 0,
    `acceptance_sent_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `acceptance_viewed_at` datetime DEFAULT NULL,
    `acceptance_viewed_ip` varchar(45) DEFAULT NULL,
    `acceptance_viewed_user_agent` varchar(250) DEFAULT NULL,
    `acceptance_response` enum('pending','accepted','changes_requested') NOT NULL DEFAULT 'pending',
    `acceptance_client_name` varchar(200) DEFAULT NULL,
    `acceptance_client_title` varchar(200) DEFAULT NULL,
    `acceptance_client_image` mediumtext DEFAULT NULL,
    `acceptance_client_note` varchar(2000) DEFAULT NULL,
    `acceptance_client_signed_at` datetime DEFAULT NULL,
    `acceptance_client_via` varchar(24) DEFAULT NULL,
    `acceptance_client_ip` varchar(45) DEFAULT NULL,
    `acceptance_client_user_agent` varchar(250) DEFAULT NULL,
    `acceptance_withdrawn_at` datetime DEFAULT NULL,
    `acceptance_withdrawn_reason` varchar(255) DEFAULT NULL,
    PRIMARY KEY (`acceptance_id`),
    UNIQUE KEY `acceptance_url_key` (`acceptance_url_key`),
    KEY `milestone_acceptance_rounds` (`acceptance_milestone_id`,`acceptance_id`),
    KEY `acceptance_pending` (`acceptance_response`,`acceptance_sent_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci");
