<?php

/* Rekov Ops: manually registered fiscal documents issued outside ITFlow. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `external_fiscal_documents` (
    `external_fiscal_document_id` bigint(20) NOT NULL AUTO_INCREMENT,
    `client_id` int(11) NOT NULL,
    `invoice_id` int(11) DEFAULT NULL,
    `related_external_document_id` bigint(20) DEFAULT NULL,
    `document_kind` enum('invoice','credit_note','debit_note') NOT NULL DEFAULT 'invoice',
    `provider_name` varchar(160) NOT NULL,
    `fiscal_prefix` varchar(40) DEFAULT NULL,
    `fiscal_number` varchar(80) NOT NULL,
    `cufe` varchar(160) DEFAULT NULL,
    `issue_date` date NOT NULL,
    `due_date` date DEFAULT NULL,
    `currency_code` char(3) NOT NULL,
    `subtotal` decimal(15,2) NOT NULL DEFAULT 0.00,
    `discount_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
    `tax_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
    `withholding_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
    `total_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
    `outstanding_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
    `external_status` varchar(32) NOT NULL DEFAULT 'unknown',
    `pdf_file_id` int(11) DEFAULT NULL,
    `xml_file_id` int(11) DEFAULT NULL,
    `validation_file_id` int(11) DEFAULT NULL,
    `notes` text DEFAULT NULL,
    `created_by` int(11) NOT NULL DEFAULT 0,
    `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`external_fiscal_document_id`),
    KEY `external_fiscal_client_date` (`client_id`,`issue_date`),
    KEY `external_fiscal_invoice` (`invoice_id`),
    KEY `external_fiscal_related_document` (`related_external_document_id`),
    KEY `external_fiscal_number` (`fiscal_prefix`,`fiscal_number`),
    CONSTRAINT `external_fiscal_invoice_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`invoice_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci");

/* Preserve existing issuance metadata as historical, manually reviewable records. */
$invoice_columns = mysqli_query($mysqli, "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='invoices'");
$invoice_column_names = [];
if ($invoice_columns) while ($column = mysqli_fetch_assoc($invoice_columns)) $invoice_column_names[$column['COLUMN_NAME']] = true;
if (isset($invoice_column_names['invoice_jcflow_document_id'])) {
    mysqli_query($mysqli, "INSERT INTO external_fiscal_documents
        (client_id, invoice_id, document_kind, provider_name, fiscal_prefix, fiscal_number, cufe, issue_date, due_date,
         currency_code, total_amount, outstanding_amount, external_status, pdf_file_id, xml_file_id, notes, created_by)
        SELECT i.invoice_client_id, i.invoice_id, 'invoice', 'Registro histórico de integración anterior',
            NULLIF(i.invoice_jcflow_prefix, ''), COALESCE(NULLIF(i.invoice_jcflow_number, ''), CONCAT('HIST-', i.invoice_id)),
            NULLIF(i.invoice_jcflow_fiscal_id, ''), COALESCE(i.invoice_jcflow_issued_at, CONCAT(i.invoice_date, ' 00:00:00')),
            NULL, i.invoice_currency_code, i.invoice_amount, i.invoice_amount,
            'unknown', i.invoice_jcflow_pdf_file_id, i.invoice_jcflow_xml_file_id,
            CONCAT('Importado para conservación histórica. Estado previo registrado como: ', COALESCE(i.invoice_jcflow_status, 'sin dato'), '. No se revalidó.'), 0
        FROM invoices i
        WHERE COALESCE(i.invoice_jcflow_document_id, 0) > 0
          AND NOT EXISTS (SELECT 1 FROM external_fiscal_documents x WHERE x.invoice_id = i.invoice_id AND x.document_kind = 'invoice')");
}

$notes_table = mysqli_query($mysqli, "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='invoice_jcflow_notes' LIMIT 1");
if ($notes_table && mysqli_num_rows($notes_table) === 1) {
    mysqli_query($mysqli, "INSERT INTO external_fiscal_documents
        (client_id, invoice_id, related_external_document_id, document_kind, provider_name, fiscal_prefix, fiscal_number,
         cufe, issue_date, currency_code, external_status, pdf_file_id, xml_file_id, notes, created_by)
        SELECT n.invoice_client_id, n.invoice_id,
            (SELECT x.external_fiscal_document_id FROM external_fiscal_documents x WHERE x.invoice_id=n.invoice_id AND x.document_kind='invoice' ORDER BY x.external_fiscal_document_id LIMIT 1),
            IF(n.document_type = 4, 'credit_note', 'debit_note'), 'Registro histórico de integración anterior',
            NULLIF(n.prefix,''), COALESCE(NULLIF(n.number,''), CONCAT('HIST-NOTE-', n.invoice_jcflow_note_id)),
            NULLIF(n.fiscal_id,''), COALESCE(n.issued_at, CURDATE()), 'COP', 'unknown', n.pdf_file_id, n.xml_file_id,
            CONCAT('Importado para conservación histórica. Motivo previo: ', COALESCE(n.reason,''), '. Estado previo: ', COALESCE(n.fiscal_status,'sin dato'), '. No se revalidó.'), 0
        FROM invoice_jcflow_notes n
        WHERE NOT EXISTS (SELECT 1 FROM external_fiscal_documents x
            WHERE x.provider_name='Registro histórico de integración anterior'
              AND CONVERT(x.fiscal_number USING utf8mb4) COLLATE utf8mb4_general_ci =
                  CONVERT(COALESCE(NULLIF(n.number,''), CONCAT('HIST-NOTE-', n.invoice_jcflow_note_id)) USING utf8mb4) COLLATE utf8mb4_general_ci
              AND x.invoice_id=n.invoice_id)");
}
