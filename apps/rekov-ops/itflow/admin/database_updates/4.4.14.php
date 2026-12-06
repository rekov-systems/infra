<?php

/* Rekov Ops: explicitly publish selected services to the public ChatterMate catalog. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "ALTER TABLE `products` ADD COLUMN IF NOT EXISTS `product_public` tinyint(1) NOT NULL DEFAULT 0 AFTER `product_description`");
