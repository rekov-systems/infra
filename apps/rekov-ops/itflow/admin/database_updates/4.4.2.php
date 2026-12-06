<?php

/* Rekov Ops: DIAN profile and JCFlow reconciliation fields. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "ALTER TABLE `taxes` ADD COLUMN IF NOT EXISTS `tax_dian_code` varchar(2) DEFAULT NULL AFTER `tax_registration_number`");

mysqli_query($mysqli, "ALTER TABLE `clients`
    ADD COLUMN IF NOT EXISTS `client_dian_document_type` varchar(2) DEFAULT NULL AFTER `client_tax_id_number`,
    ADD COLUMN IF NOT EXISTS `client_dian_organization_type` varchar(1) DEFAULT NULL AFTER `client_dian_document_type`,
    ADD COLUMN IF NOT EXISTS `client_dian_municipality_code` varchar(5) DEFAULT NULL AFTER `client_dian_organization_type`");

mysqli_query($mysqli, "ALTER TABLE `invoices`
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_environment` varchar(16) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_document_id` bigint(20) unsigned DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_prefix` varchar(32) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_number` varchar(32) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_fiscal_id` varchar(128) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_fiscal_scheme` varchar(32) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_qr_url` varchar(512) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_status` varchar(64) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_dian_track_id` varchar(128) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_issued_at` datetime DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_pdf_file_id` int(11) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_xml_file_id` int(11) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS `invoice_jcflow_last_response` text DEFAULT NULL");
