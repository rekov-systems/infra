<?php

/* Rekov Ops: persist JCFlow's DIAN document state as a first-class field. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "ALTER TABLE `invoices` ADD COLUMN IF NOT EXISTS `invoice_jcflow_state_code` tinyint unsigned DEFAULT NULL AFTER `invoice_jcflow_status`");
