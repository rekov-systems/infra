<?php

/* Rekov Ops: retain enacted annual Colombian UVT values with provenance. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `colombia_uvt_values` (
    `tax_year` smallint unsigned NOT NULL,
    `uvt_value` decimal(12,2) NOT NULL,
    `valid_from` date NOT NULL,
    `valid_to` date NOT NULL,
    `legal_status` varchar(16) NOT NULL,
    `legal_source` varchar(255) NOT NULL,
    `source_url` varchar(512) NOT NULL,
    `recorded_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`tax_year`),
    KEY `legal_status` (`legal_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

// Resolution DIAN 000238 of 15 December 2025 sets 2026 UVT at COP 52,374.
// Do not seed 2027 from the draft resolution: only enacted values belong here.
mysqli_query($mysqli, "INSERT IGNORE INTO `colombia_uvt_values`
    (`tax_year`, `uvt_value`, `valid_from`, `valid_to`, `legal_status`, `legal_source`, `source_url`)
    VALUES (2026, 52374.00, '2026-01-01', '2026-12-31', 'enacted',
        'Resolución DIAN 000238 de 2025, artículo 1',
        'https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0238_2025.htm')");
