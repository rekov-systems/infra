<?php

/* Rekov Ops: explicit, reviewed Colombian tax treatment and rule validity. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "ALTER TABLE `taxes`
    ADD COLUMN IF NOT EXISTS `tax_dian_treatment` varchar(24) NOT NULL DEFAULT 'unclassified' AFTER `tax_dian_code`,
    ADD COLUMN IF NOT EXISTS `tax_legal_basis` varchar(255) DEFAULT NULL AFTER `tax_dian_treatment`,
    ADD COLUMN IF NOT EXISTS `tax_valid_from` date DEFAULT NULL AFTER `tax_legal_basis`,
    ADD COLUMN IF NOT EXISTS `tax_valid_to` date DEFAULT NULL AFTER `tax_valid_from`,
    ADD COLUMN IF NOT EXISTS `tax_legal_reviewed` tinyint(1) NOT NULL DEFAULT 0 AFTER `tax_valid_to`,
    ADD COLUMN IF NOT EXISTS `tax_legal_reviewed_at` datetime DEFAULT NULL AFTER `tax_legal_reviewed`");
