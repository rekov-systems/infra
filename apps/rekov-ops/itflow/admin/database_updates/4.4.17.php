<?php

/* Rekov Ops: separate customer-certified sales withholdings from cash receipts. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `colombia_sales_withholdings` (
    `withholding_id` int(11) NOT NULL AUTO_INCREMENT,
    `invoice_id` int(11) NOT NULL,
    `client_id` int(11) NOT NULL,
    `withholding_type` varchar(24) NOT NULL,
    `certificate_number` varchar(120) NOT NULL,
    `withholding_date` date NOT NULL,
    `taxable_base` decimal(15,2) NOT NULL,
    `rate_percent` decimal(9,6) NOT NULL,
    `withheld_amount` decimal(15,2) NOT NULL,
    `file_id` int(11) NOT NULL,
    `status` enum('reported','verified','rejected') NOT NULL DEFAULT 'reported',
    `notes` varchar(1000) DEFAULT NULL,
    `created_by` int(11) NOT NULL DEFAULT 0,
    `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `reviewed_by` int(11) DEFAULT NULL,
    `reviewed_at` datetime DEFAULT NULL,
    `review_note` varchar(1000) DEFAULT NULL,
    PRIMARY KEY (`withholding_id`),
    UNIQUE KEY `invoice_type_certificate` (`invoice_id`,`withholding_type`,`certificate_number`),
    KEY `client_status_date` (`client_id`,`status`,`withholding_date`),
    KEY `invoice_status` (`invoice_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci");
