<?php

/* Rekov Ops: keep each JCFlow credit/debit note as a separate fiscal record. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `invoice_jcflow_notes` (
    `invoice_jcflow_note_id` bigint(20) NOT NULL AUTO_INCREMENT,
    `invoice_id` int(11) NOT NULL,
    `invoice_client_id` int(11) NOT NULL,
    `environment` varchar(20) NOT NULL,
    `document_type` tinyint(4) NOT NULL,
    `operation_reference` varchar(48) NOT NULL,
    `source_document_id` bigint(20) NOT NULL,
    `reason_code` varchar(8) NOT NULL,
    `reason` varchar(500) NOT NULL,
    `jcflow_document_id` bigint(20) DEFAULT NULL,
    `prefix` varchar(32) DEFAULT NULL,
    `number` varchar(32) DEFAULT NULL,
    `fiscal_id` varchar(160) DEFAULT NULL,
    `fiscal_scheme` varchar(16) DEFAULT NULL,
    `status_code` tinyint(4) DEFAULT NULL,
    `fiscal_status` varchar(100) DEFAULT NULL,
    `qr_url` varchar(512) DEFAULT NULL,
    `dian_track_id` varchar(128) DEFAULT NULL,
    `issued_at` datetime DEFAULT NULL,
    `pdf_file_id` int(11) DEFAULT NULL,
    `xml_file_id` int(11) DEFAULT NULL,
    `fiscal_response` mediumtext DEFAULT NULL,
    `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`invoice_jcflow_note_id`),
    UNIQUE KEY `uniq_invoice_jcflow_note_operation` (`invoice_id`,`environment`,`document_type`,`operation_reference`),
    UNIQUE KEY `uniq_jcflow_note_document` (`environment`,`jcflow_document_id`),
    KEY `idx_invoice_jcflow_notes_client` (`invoice_client_id`,`invoice_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
