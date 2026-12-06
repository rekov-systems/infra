<?php

/* Rekov Ops: project milestones become traceable billing obligations. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `project_milestones` (
    `milestone_id` int(11) NOT NULL AUTO_INCREMENT,
    `milestone_project_id` int(11) NOT NULL,
    `milestone_name` varchar(255) NOT NULL,
    `milestone_description` text DEFAULT NULL,
    `milestone_due_date` date DEFAULT NULL,
    `milestone_product_id` int(11) NOT NULL DEFAULT 0,
    `milestone_product_name` varchar(200) NOT NULL,
    `milestone_quantity` decimal(15,2) NOT NULL DEFAULT 1.00,
    `milestone_unit_price` decimal(15,2) NOT NULL DEFAULT 0.00,
    `milestone_tax_id` int(11) NOT NULL DEFAULT 0,
    `milestone_currency_code` varchar(10) NOT NULL DEFAULT 'COP',
    `milestone_status` enum('planned','in_progress','ready','approved_to_bill','invoice_draft_created','cancelled') NOT NULL DEFAULT 'planned',
    `milestone_approval_note` varchar(1000) DEFAULT NULL,
    `milestone_approved_by` int(11) DEFAULT NULL,
    `milestone_approved_at` datetime DEFAULT NULL,
    `milestone_created_by` int(11) NOT NULL DEFAULT 0,
    `milestone_created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `milestone_updated_at` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`milestone_id`),
    KEY `milestone_project_status` (`milestone_project_id`,`milestone_status`,`milestone_due_date`),
    KEY `milestone_product_id` (`milestone_product_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci");

mysqli_query($mysqli, "ALTER TABLE `invoices` ADD COLUMN IF NOT EXISTS `invoice_project_milestone_id` int(11) DEFAULT NULL");
$milestone_invoice_index = mysqli_query($mysqli, "SHOW INDEX FROM `invoices` WHERE `Key_name` = 'invoice_project_milestone_id'");
if ($milestone_invoice_index && mysqli_num_rows($milestone_invoice_index) === 0) {
    mysqli_query($mysqli, "ALTER TABLE `invoices` ADD UNIQUE KEY `invoice_project_milestone_id` (`invoice_project_milestone_id`)");
}
