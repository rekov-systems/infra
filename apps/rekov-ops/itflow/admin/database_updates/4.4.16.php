<?php

/* Rekov Ops: let an administrator select the interface language independently of regional formats. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "ALTER TABLE `settings`
    ADD COLUMN IF NOT EXISTS `config_rekov_interface_language` varchar(10) NOT NULL DEFAULT 'es_CO' AFTER `config_timezone`");
