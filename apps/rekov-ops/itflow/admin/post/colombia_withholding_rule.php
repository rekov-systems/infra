<?php

if (!defined('FROM_POST_HANDLER')) {
    http_response_code(404);
    exit;
}
if (!isset($_POST['save_colombia_withholding_rule']) && !isset($_POST['approve_colombia_withholding_rule'])
    && !isset($_POST['suspend_colombia_withholding_rule'])) {
    return;
}
validateCSRFToken();

if (empty($session_is_admin)) {
    http_response_code(403);
    exit('Administrator access required.');
}

$rule_id = intval($_POST['rule_id'] ?? 0);
if (isset($_POST['approve_colombia_withholding_rule']) || isset($_POST['suspend_colombia_withholding_rule'])) {
    $row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT * FROM colombia_withholding_rules WHERE rule_id=$rule_id LIMIT 1"));
    if (!$row) {
        flashAlert('No se encontró la regla tributaria.', 'error');
        redirect('colombia_withholding_rules.php');
    }
    if (isset($_POST['approve_colombia_withholding_rule'])) {
        if ($row['status'] !== 'draft' || empty($_POST['confirm_legal_review'])) {
            flashAlert('Solo puedes aprobar un borrador después de confirmar la revisión normativa.', 'error');
            redirect('colombia_withholding_rules.php');
        }
        $rule_key_sql = escapeSql($row['rule_key']);
        $overlap = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT rule_id FROM colombia_withholding_rules
            WHERE rule_key='$rule_key_sql' AND status='approved' AND rule_id<>$rule_id
            AND COALESCE(valid_to,'9999-12-31') >= '" . escapeSql($row['valid_from']) . "'
            AND '" . escapeSql($row['valid_to'] ?: '9999-12-31') . "' >= valid_from LIMIT 1"));
        if ($overlap) {
            flashAlert('No se puede aprobar: esta regla tiene vigencia superpuesta con otra versión aprobada.', 'error');
            redirect('colombia_withholding_rules.php');
        }
        $reviewed_by = intval($session_user_id);
        mysqli_query($mysqli, "UPDATE colombia_withholding_rules SET status='approved', reviewed_by=$reviewed_by, reviewed_at=NOW() WHERE rule_id=$rule_id AND status='draft'");
        logAudit('Regla tributaria Colombia', 'Aprobar', "$session_name aprobó la regla " . escapeSql($row['rule_key']) . ' v' . intval($row['rule_version']), 0, $rule_id);
        flashAlert('Regla aprobada. Se usará solo dentro de su vigencia y cuando un administrador la seleccione.');
    } else {
        if ($row['status'] !== 'approved') {
            flashAlert('Solo puedes suspender una regla aprobada.', 'error');
            redirect('colombia_withholding_rules.php');
        }
        mysqli_query($mysqli, "UPDATE colombia_withholding_rules SET status='suspended' WHERE rule_id=$rule_id AND status='approved'");
        logAudit('Regla tributaria Colombia', 'Suspender', "$session_name suspendió la regla " . escapeSql($row['rule_key']) . ' v' . intval($row['rule_version']), 0, $rule_id);
        flashAlert('Regla suspendida. La versión aprobada se conserva para auditoría.');
    }
    redirect('colombia_withholding_rules.php');
}

$rule_key = trim((string) ($_POST['rule_key'] ?? ''));
$name = trim((string) ($_POST['rule_name'] ?? ''));
$type = trim((string) ($_POST['rule_type'] ?? ''));
$scope = trim((string) ($_POST['withholding_scope'] ?? ''));
$beneficiary_ciiu = strtoupper(trim((string) ($_POST['beneficiary_ciiu'] ?? '')));
$transaction_concept = trim((string) ($_POST['transaction_concept_code'] ?? ''));
$legal_income_classification = trim((string) ($_POST['legal_income_classification'] ?? ''));
$rate = trim((string) ($_POST['rate_percent'] ?? ''));
$minimum_uvt = trim((string) ($_POST['minimum_base_uvt'] ?? '0'));
$municipality = trim((string) ($_POST['municipality_code'] ?? ''));
$summary = trim((string) ($_POST['application_summary'] ?? ''));
$valid_from = trim((string) ($_POST['valid_from'] ?? ''));
$valid_to = trim((string) ($_POST['valid_to'] ?? ''));
$basis = trim((string) ($_POST['legal_basis'] ?? ''));
$source = trim((string) ($_POST['source_url'] ?? ''));

$valid_types = ['retefuente', 'reteiva', 'reteica', 'autorretefuente'];
$valid_scopes = ['supplier_payment', 'customer_payment', 'self_withholding'];
$valid_income_classifications = ['general_service', 'honorarios', 'purchase', 'other', 'not_applicable'];
$income_classification_required = in_array($type, ['retefuente', 'autorretefuente'], true);
$number = static function ($value): bool {
    return $value !== '' && is_numeric($value) && is_finite((float) $value);
};
$date_from = DateTimeImmutable::createFromFormat('!Y-m-d', $valid_from);
$date_to = $valid_to === '' ? null : DateTimeImmutable::createFromFormat('!Y-m-d', $valid_to);
$source_host = strtolower((string) parse_url($source, PHP_URL_HOST));
$official_source = preg_match('/^(?:[a-z0-9-]+\.)*gov\.co$/', $source_host)
    || preg_match('/^(?:[a-z0-9-]+\.)+gov$/', $source_host);
if (!preg_match('/^[a-z0-9][a-z0-9_.-]{1,63}$/', $rule_key)
    || $name === '' || !in_array($type, $valid_types, true)
    || !in_array($scope, $valid_scopes, true)
    || !preg_match('/^\d{4,6}-?\d?$/', $beneficiary_ciiu)
    || $transaction_concept === '' || mb_strlen($transaction_concept) > 80
    || !in_array($legal_income_classification, $valid_income_classifications, true)
    || ($income_classification_required && $legal_income_classification === 'not_applicable')
    || (!$income_classification_required && $legal_income_classification !== 'not_applicable')
    || !$number($rate) || (float) $rate <= 0 || (float) $rate > 100
    || !$number($minimum_uvt) || (float) $minimum_uvt < 0
    || ($type === 'reteica' && !preg_match('/^\d{5}$/', $municipality))
    || ($municipality !== '' && !preg_match('/^\d{5}$/', $municipality))
    || $summary === '' || !$date_from || $date_from->format('Y-m-d') !== $valid_from
    || ($valid_to !== '' && (!$date_to || $date_to->format('Y-m-d') !== $valid_to || $valid_to < $valid_from))
    || $basis === '' || !filter_var($source, FILTER_VALIDATE_URL) || parse_url($source, PHP_URL_SCHEME) !== 'https' || !$official_source) {
    flashAlert('Completa los campos válidos. Clasifica la naturaleza económica según la sustancia del pago y la revisión del asesor; ReteICA requiere municipio DANE, y toda regla requiere fundamento y fuente oficial HTTPS gubernamental.', 'error');
    redirect('colombia_withholding_rules.php');
}

$rule_id = intval($_POST['rule_id'] ?? 0);
if ($rule_id > 0) {
    $existing = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT rule_key, rule_version, status FROM colombia_withholding_rules WHERE rule_id=$rule_id LIMIT 1"));
    if (!$existing || $existing['status'] !== 'draft' || $existing['rule_key'] !== $rule_key) {
        flashAlert('Las versiones aprobadas son inmutables. Crea una nueva versión para cambiar una regla.', 'error');
        redirect('colombia_withholding_rules.php');
    }
    $version = intval($existing['rule_version']);
    $stmt = mysqli_prepare($mysqli, "UPDATE colombia_withholding_rules SET rule_name=?,rule_type=?,withholding_scope=?,beneficiary_ciiu=?,transaction_concept_code=?,legal_income_classification=?,rate_percent=?,minimum_base_uvt=?,municipality_code=NULLIF(?,''),application_summary=?,valid_from=?,valid_to=NULLIF(?,''),legal_basis=?,source_url=? WHERE rule_id=? AND status='draft'");
} else {
    $version_row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT COALESCE(MAX(rule_version),0)+1 AS next_version FROM colombia_withholding_rules WHERE rule_key='" . escapeSql($rule_key) . "'"));
    $version = intval($version_row['next_version'] ?? 1);
    $created_by = intval($session_user_id);
    $stmt = mysqli_prepare($mysqli, "INSERT INTO colombia_withholding_rules (rule_key,rule_version,rule_name,rule_type,withholding_scope,beneficiary_ciiu,transaction_concept_code,legal_income_classification,rate_percent,minimum_base_uvt,municipality_code,application_summary,valid_from,valid_to,legal_basis,source_url,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,NULLIF(?,''),?,?,NULLIF(?,''),?,?,?)");
}
if (!$stmt) {
    flashAlert('No se pudo guardar el borrador de regla tributaria.', 'error');
    redirect('colombia_withholding_rules.php');
}
if ($rule_id > 0) {
    mysqli_stmt_bind_param($stmt, 'ssssssddssssssi', $name, $type, $scope, $beneficiary_ciiu, $transaction_concept, $legal_income_classification, $rate, $minimum_uvt, $municipality, $summary, $valid_from, $valid_to, $basis, $source, $rule_id);
} else {
    mysqli_stmt_bind_param($stmt, 'sissssssddssssssi', $rule_key, $version, $name, $type, $scope, $beneficiary_ciiu, $transaction_concept, $legal_income_classification, $rate, $minimum_uvt, $municipality, $summary, $valid_from, $valid_to, $basis, $source, $created_by);
}
if (!mysqli_stmt_execute($stmt)) {
    mysqli_stmt_close($stmt);
    flashAlert('No se pudo guardar el borrador. Revisa que la clave de regla y versión no estén repetidas.', 'error');
    redirect('colombia_withholding_rules.php');
}
if ($rule_id < 1) $rule_id = mysqli_insert_id($mysqli);
mysqli_stmt_close($stmt);
logAudit('Regla tributaria Colombia', 'Guardar borrador', "$session_name guardó " . escapeSql($rule_key) . " v$version", 0, $rule_id);
flashAlert('Borrador guardado. No se utilizará para calcular retenciones hasta aprobarlo.');
redirect('colombia_withholding_rules.php');

