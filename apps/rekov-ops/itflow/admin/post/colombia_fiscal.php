<?php

if (!defined('FROM_POST_HANDLER')) {
    http_response_code(404);
    exit;
}
if (!isset($_POST['add_colombia_uvt_value'])) {
    return;
}
validateCSRFToken();

if (empty($session_is_admin)) {
    http_response_code(403);
    exit('Administrator access required.');
}

$tax_year = filter_var($_POST['tax_year'] ?? null, FILTER_VALIDATE_INT);
$uvt_value = trim((string) ($_POST['uvt_value'] ?? ''));
$legal_source = trim((string) ($_POST['legal_source'] ?? ''));
$source_url = trim((string) ($_POST['source_url'] ?? ''));
$local_year = intval((new DateTimeImmutable('now', new DateTimeZone('America/Bogota')))->format('Y'));
$source_host = strtolower((string) parse_url($source_url, PHP_URL_HOST));
$official_dian_host = $source_host === 'dian.gov.co' || str_ends_with($source_host, '.dian.gov.co');
$valid_value = preg_match('/^[1-9]\d{0,8}$/', $uvt_value);

if ($tax_year === false || $tax_year < $local_year || $tax_year > $local_year + 5
    || !$valid_value || $legal_source === '' || mb_strlen($legal_source) > 255
    || !filter_var($source_url, FILTER_VALIDATE_URL) || parse_url($source_url, PHP_URL_SCHEME) !== 'https'
    || !$official_dian_host || mb_strlen($source_url) > 512
    || !preg_match('/resoluci[oó]n/i', $legal_source) || ($_POST['confirm_final_resolution'] ?? '') !== '1') {
    flashAlert('Registra solo una resolución final de DIAN: verifica año futuro, valor entero en COP, nombre de la resolución y URL HTTPS oficial.', 'error');
    redirect('colombia_fiscal.php');
}

$valid_from = sprintf('%04d-01-01', $tax_year);
$valid_to = sprintf('%04d-12-31', $tax_year);
$stmt = mysqli_prepare($mysqli, "INSERT INTO colombia_uvt_values
    (tax_year, uvt_value, valid_from, valid_to, legal_status, legal_source, source_url)
    VALUES (?, ?, ?, ?, 'enacted', ?, ?)");
if (!$stmt) {
    flashAlert('No se pudo preparar el registro de UVT.', 'error');
    redirect('colombia_fiscal.php');
}
mysqli_stmt_bind_param($stmt, 'idssss', $tax_year, $uvt_value, $valid_from, $valid_to, $legal_source, $source_url);
if (!mysqli_stmt_execute($stmt)) {
    mysqli_stmt_close($stmt);
    flashAlert(mysqli_errno($mysqli) === 1062
        ? 'Ya existe un valor UVT registrado para ese año. Los registros existentes son inmutables.'
        : 'No se pudo registrar el valor UVT.', 'error');
    redirect('colombia_fiscal.php');
}
$stmt_id = mysqli_insert_id($mysqli);
mysqli_stmt_close($stmt);

logAudit('UVT Colombia', 'Registrar', "$session_name registró UVT de $tax_year por COP " . number_format((float) $uvt_value, 0, ',', '.') . ' según ' . $legal_source, 0, $stmt_id);
flashAlert("UVT de $tax_year registrada con vigencia anual y fuente DIAN. El registro no se puede editar desde la interfaz.");
redirect('colombia_fiscal.php');
