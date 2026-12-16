<?php

/* Rekov Ops: Colombian client and tax identification metadata. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "ALTER TABLE `taxes` ADD COLUMN IF NOT EXISTS `tax_dian_code` varchar(2) DEFAULT NULL AFTER `tax_registration_number`");

mysqli_query($mysqli, "ALTER TABLE `clients`
    ADD COLUMN IF NOT EXISTS `client_dian_document_type` varchar(2) DEFAULT NULL AFTER `client_tax_id_number`,
    ADD COLUMN IF NOT EXISTS `client_dian_organization_type` varchar(1) DEFAULT NULL AFTER `client_dian_document_type`,
    ADD COLUMN IF NOT EXISTS `client_dian_municipality_code` varchar(5) DEFAULT NULL AFTER `client_dian_organization_type`");
