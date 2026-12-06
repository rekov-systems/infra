<?php

/* Rekov Ops: legal effective-date history for Colombian withholding rules. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `colombia_withholding_regimes` (
    `regime_key` varchar(64) NOT NULL,
    `valid_from` date NOT NULL,
    `valid_to` date DEFAULT NULL,
    `status_key` varchar(32) NOT NULL,
    `summary` varchar(500) NOT NULL,
    `legal_source` varchar(255) NOT NULL,
    `source_url` varchar(512) NOT NULL,
    `recorded_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`regime_key`,`valid_from`),
    KEY `validity` (`valid_from`,`valid_to`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

/*
 * DIAN's 2026 doctrine records the operative sequence:
 * Decree 572 applies from 2025-06-01; its articles 2-8 were suspended from
 * 2026-05-08; the Council of State revoked that interim measure with effects
 * from 2026-07-01. This is an effective-date register, not a rate calculator.
 */
$rows = [
    ['decreto_572_2025', '2025-06-01', '2026-05-07', 'applicable',
        'Decreto 572 de 2025: bases y tarifas modificadas para los conceptos regulados; aplicación desde el 1 de junio de 2025.',
        'Decreto 572 de 2025, artículo 9',
        'https://normograma.dian.gov.co/dian/compilacion/docs/decreto_0572_2025.htm'],
    ['regimen_anterior_decreto_572', '2026-05-08', '2026-06-30', 'transitorio',
        'Durante la suspensión provisional, se aplicaron las bases y tarifas vigentes antes de los artículos 2 a 8 del Decreto 572 de 2025.',
        'DIAN, Comunicado 070 de 2026; Auto 30229 de 7 de mayo de 2026',
        'https://www.dian.gov.co/Prensa/Paginas/NG-Comunicado-de-Prensa-070-2026.aspx'],
    ['decreto_572_2025_reactivado', '2026-07-01', null, 'vigente',
        'El Decreto 572 de 2025 volvió a producir efectos operativos desde el 1 de julio de 2026. La demanda de nulidad no equivale a una sentencia definitiva.',
        'DIAN, Concepto 017683 de 2026; Auto 30229 de 2 de junio de 2026',
        'https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_17683_2026.htm'],
];
$stmt = mysqli_prepare($mysqli, "INSERT IGNORE INTO `colombia_withholding_regimes`
    (`regime_key`,`valid_from`,`valid_to`,`status_key`,`summary`,`legal_source`,`source_url`)
    VALUES (?,?,?,?,?,?,?)");
if ($stmt) {
    foreach ($rows as $row) {
        mysqli_stmt_bind_param($stmt, 'sssssss', $row[0], $row[1], $row[2], $row[3], $row[4], $row[5], $row[6]);
        mysqli_stmt_execute($stmt);
    }
    mysqli_stmt_close($stmt);
}
