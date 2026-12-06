<?php

/* Rekov Ops: explicit JCFlow delivery policy for recurring services. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "ALTER TABLE `recurring_invoices`
    ADD COLUMN IF NOT EXISTS `recurring_invoice_jcflow_auto` tinyint(1) NOT NULL DEFAULT 0 AFTER `recurring_invoice_auto_send`,
    ADD COLUMN IF NOT EXISTS `recurring_invoice_jcflow_environment` varchar(20) NOT NULL DEFAULT 'test' AFTER `recurring_invoice_jcflow_auto`");
