<?php

/* Rekov Ops: Colombian commercial proposal details for quotes. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "ALTER TABLE `quotes`
    ADD COLUMN IF NOT EXISTS `quote_object` text DEFAULT NULL AFTER `quote_scope`,
    ADD COLUMN IF NOT EXISTS `quote_requirements` text DEFAULT NULL AFTER `quote_object`,
    ADD COLUMN IF NOT EXISTS `quote_deliverables` text DEFAULT NULL AFTER `quote_requirements`,
    ADD COLUMN IF NOT EXISTS `quote_exclusions` text DEFAULT NULL AFTER `quote_deliverables`,
    ADD COLUMN IF NOT EXISTS `quote_timeline` text DEFAULT NULL AFTER `quote_exclusions`,
    ADD COLUMN IF NOT EXISTS `quote_payment_terms` text DEFAULT NULL AFTER `quote_timeline`,
    ADD COLUMN IF NOT EXISTS `quote_warranty` text DEFAULT NULL AFTER `quote_payment_terms`,
    ADD COLUMN IF NOT EXISTS `quote_acceptance` text DEFAULT NULL AFTER `quote_warranty`");
