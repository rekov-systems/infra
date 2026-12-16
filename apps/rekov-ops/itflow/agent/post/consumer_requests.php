<?php
defined('FROM_POST_HANDLER') || die("Direct file access is not allowed");

if (isset($_POST['save_consumer_request'])) {
    validateCSRFToken();
    enforceUserPermission('module_support', 2);
    $request_id = intval($_POST['consumer_request_id'] ?? 0);
    $status = (string) ($_POST['status'] ?? '');
    $allowed = ['received', 'in_progress', 'answered', 'closed'];
    $response = trim((string) ($_POST['response'] ?? ''));
    $legal_route = (string) ($_POST['legal_route'] ?? 'unclassified');
    $response_due_on = trim((string) ($_POST['response_due_on'] ?? ''));
    $extension_due_on = trim((string) ($_POST['extension_due_on'] ?? ''));
    $extension_reason = trim((string) ($_POST['extension_reason'] ?? ''));
    $refund_update = array_key_exists('refund_status', $_POST);
    $refund_status = (string) ($_POST['refund_status'] ?? '');
    $refund_amount_raw = str_replace(',', '.', trim((string) ($_POST['refund_amount'] ?? '')));
    $refund_amount_normalized = null;
    if (preg_match('/^(\d{1,13})(?:\.(\d{1,2}))?$/', $refund_amount_raw, $refund_amount_parts)) {
        $refund_whole = ltrim($refund_amount_parts[1], '0');
        $refund_amount_normalized = ($refund_whole === '' ? '0' : $refund_whole) . '.' . str_pad($refund_amount_parts[2] ?? '', 2, '0');
    }
    $refund_currency = strtoupper(trim((string) ($_POST['refund_currency'] ?? '')));
    $refund_due_on = trim((string) ($_POST['refund_due_on'] ?? ''));
    $refund_fulfilled_on = trim((string) ($_POST['refund_fulfilled_on'] ?? ''));
    $refund_method = trim((string) ($_POST['refund_method'] ?? ''));
    $refund_reference = trim((string) ($_POST['refund_reference'] ?? ''));
    $refund_review_reason = trim((string) ($_POST['refund_review_reason'] ?? ''));
    $row_result = mysqli_query($mysqli, "SELECT consumer_request_reference, consumer_request_client_id, consumer_request_kind,
        consumer_request_legal_route, consumer_request_response_due_on, consumer_request_extension_due_on,
        consumer_request_refund_status, consumer_request_refund_amount, consumer_request_refund_currency,
        consumer_request_refund_due_on, consumer_request_refund_fulfilled_on, consumer_request_refund_method
        FROM consumer_requests WHERE consumer_request_id = $request_id LIMIT 1");
    $row = $row_result ? mysqli_fetch_assoc($row_result) : null;
    $routes = ['unclassified', 'consumer_claim_1480', 'data_query_1581', 'data_claim_1581', 'manual'];
    $valid_date = static function ($date) {
        $parsed = DateTime::createFromFormat('!Y-m-d', $date);
        return $parsed && $parsed->format('Y-m-d') === $date;
    };
    $error = '';
    if (!$row || !in_array($status, $allowed, true) || mb_strlen($response) > 10000 || ($status === 'answered' && $response === '')) {
        $error = 'Verifica el radicado, el estado y la respuesta. Para marcarlo respondido, escribe una respuesta para el solicitante.';
    } elseif (!in_array($legal_route, $routes, true)) {
        $error = 'La clasificación del plazo no es válida.';
    } elseif (in_array($legal_route, ['data_query_1581', 'data_claim_1581'], true) && $row['consumer_request_kind'] !== 'privacy') {
        $error = 'Los términos de protección de datos solo se asignan a solicitudes clasificadas como protección de datos personales.';
    } elseif ($legal_route === 'consumer_claim_1480' && !in_array($row['consumer_request_kind'], ['complaint', 'claim', 'warranty', 'withdrawal'], true)) {
        $error = 'Revisa el tipo de solicitud antes de clasificarla como reclamación directa de consumo.';
    } elseif ($legal_route === 'unclassified' && $response_due_on !== '') {
        $error = 'Registra una clasificación o selecciona otro plazo revisado antes de guardar la fecha límite.';
    } elseif ($legal_route !== 'unclassified' && !$valid_date($response_due_on)) {
        $error = 'Selecciona una fecha límite válida para el plazo clasificado.';
    } elseif (!empty($row['consumer_request_extension_due_on'])
        && ($legal_route !== $row['consumer_request_legal_route'] || $response_due_on !== (string) $row['consumer_request_response_due_on'])) {
        $error = 'La clasificación y los plazos no se pueden cambiar después de notificar una ampliación.';
    } elseif ($extension_due_on !== '' || $extension_reason !== '') {
        if (!in_array($legal_route, ['data_query_1581', 'data_claim_1581'], true)
            || !$valid_date($response_due_on) || !$valid_date($extension_due_on) || $extension_reason === ''
            || mb_strlen($extension_reason) > 2000 || $response === ''
            || in_array($status, ['answered', 'closed'], true)
            || !empty($row['consumer_request_extension_due_on']) || $extension_due_on <= $response_due_on
            || date('Y-m-d') > $response_due_on) {
            $error = 'Para ampliar el plazo, confirma una consulta o reclamo de datos, indica motivo y nueva fecha posterior al plazo vigente, y publica el aviso antes del vencimiento. Solo se admite una ampliación.';
        }
    }
    if ($error === '' && $refund_update) {
        $refund_statuses = ['pending_review', 'not_applicable', 'pending', 'paid'];
        if ($row['consumer_request_kind'] !== 'withdrawal') {
            $error = 'El seguimiento de devolución solo está disponible para solicitudes clasificadas como retracto o devolución.';
        } elseif (!in_array($refund_status, $refund_statuses, true)) {
            $error = 'El estado de devolución no es válido.';
        } elseif ($row['consumer_request_refund_status'] === 'paid' && $refund_status !== 'paid') {
            $error = 'Una devolución registrada como realizada no puede volver a un estado pendiente. Documenta la corrección en el historial interno.';
        } elseif ($refund_status === 'not_applicable' && ($refund_review_reason === '' || mb_strlen($refund_review_reason) > 2000)) {
            $error = 'Registra el motivo revisado para indicar que no aplica una devolución.';
        } elseif (in_array($refund_status, ['pending', 'paid'], true)
            && ($refund_amount_normalized === null || $refund_amount_normalized === '0.00'
                || !preg_match('/^[A-Z]{3}$/', $refund_currency) || !$valid_date($refund_due_on))) {
            $error = 'Para una devolución pendiente o realizada, registra monto mayor que cero, moneda ISO y fecha límite revisada.';
        } elseif ($refund_status === 'paid' && (!$valid_date($refund_fulfilled_on) || $refund_method === '' || mb_strlen($refund_method) > 64)) {
            $error = 'Para marcar la devolución como realizada, registra la fecha y el medio de pago.';
        } elseif (mb_strlen($refund_reference) > 120 || mb_strlen($refund_review_reason) > 2000) {
            $error = 'La referencia o el motivo exceden la longitud permitida.';
        }
    }
    if ($error !== '') {
        flashAlert(escapeHtml($error), 'error');
        redirect("consumer_requests.php?id=$request_id");
    }
    $old_client_id = intval($row['consumer_request_client_id']);
    $client_id = $old_client_id;
    if (array_key_exists('client_id', $_POST)) {
        if (lookupUserPermission('module_client') < 2) {
            flashAlert('No tienes permiso para cambiar el cliente relacionado.', 'error');
            redirect("consumer_requests.php?id=$request_id");
        }
        $client_id = intval($_POST['client_id']);
        if (($old_client_id && !hasClientAccess($old_client_id)) || ($client_id && (!getFieldById('clients', $client_id, 'client_name') || !hasClientAccess($client_id)))) {
            http_response_code(404);
            exit;
        }
    } elseif ($old_client_id && !hasClientAccess($old_client_id)) {
        http_response_code(404);
        exit;
    }
    $status_sql = escapeSql($status);
    $route_sql = escapeSql($legal_route);
    $due_sql = $response_due_on === '' ? 'NULL' : "'" . escapeSql($response_due_on) . "'";
    $is_extension = $extension_due_on !== '';
    $extension_due_sql = $is_extension ? "'" . escapeSql($extension_due_on) . "'" : 'consumer_request_extension_due_on';
    $extension_reason_sql = $is_extension ? "'" . escapeSql($extension_reason) . "'" : 'consumer_request_extension_reason';
    $extension_notified_sql = $is_extension ? 'NOW()' : 'consumer_request_extension_notified_at';
    $refund_sql = '';
    if ($refund_update) {
        $refund_status_sql = escapeSql($refund_status);
        $refund_amount_sql = in_array($refund_status, ['pending', 'paid'], true) ? "'" . escapeSql((string) $refund_amount_normalized) . "'" : 'NULL';
        $refund_currency_sql = in_array($refund_status, ['pending', 'paid'], true) ? "'" . escapeSql($refund_currency) . "'" : 'NULL';
        $refund_due_sql = in_array($refund_status, ['pending', 'paid'], true) ? "'" . escapeSql($refund_due_on) . "'" : 'NULL';
        $refund_fulfilled_sql = $refund_status === 'paid' ? "'" . escapeSql($refund_fulfilled_on) . "'" : 'NULL';
        $refund_method_sql = $refund_status === 'paid' ? "'" . escapeSql($refund_method) . "'" : 'NULL';
        $refund_reference_sql = $refund_reference === '' ? 'NULL' : "'" . escapeSql($refund_reference) . "'";
        $refund_reason_sql = $refund_review_reason === '' ? 'NULL' : "'" . escapeSql($refund_review_reason) . "'";
        $refund_sql = ", consumer_request_refund_status = '$refund_status_sql', consumer_request_refund_amount = $refund_amount_sql,
            consumer_request_refund_currency = $refund_currency_sql, consumer_request_refund_due_on = $refund_due_sql,
            consumer_request_refund_fulfilled_on = $refund_fulfilled_sql, consumer_request_refund_method = $refund_method_sql,
            consumer_request_refund_reference = $refund_reference_sql, consumer_request_refund_review_reason = $refund_reason_sql,
            consumer_request_refund_updated_by = " . intval($session_user_id) . ', consumer_request_refund_updated_at = NOW()';
    }
    mysqli_begin_transaction($mysqli);
    $saved = mysqli_query($mysqli, "UPDATE consumer_requests SET consumer_request_status = '$status_sql', consumer_request_client_id = $client_id,
        consumer_request_legal_route = '$route_sql', consumer_request_response_due_on = $due_sql,
        consumer_request_extension_due_on = $extension_due_sql, consumer_request_extension_reason = $extension_reason_sql,
        consumer_request_extension_notified_at = $extension_notified_sql,
        consumer_request_resolved_at = CASE WHEN '$status_sql' IN ('answered','closed') THEN COALESCE(consumer_request_resolved_at, NOW()) ELSE NULL END$refund_sql
        WHERE consumer_request_id = $request_id");
    $event_saved = true;
    if ($response !== '') {
        $event_kind = $is_extension ? 'extension_notice' : 'response';
        $event_kind_sql = escapeSql($event_kind);
        $event_body = $is_extension
            ? 'Ampliación de plazo hasta ' . formatDate($extension_due_on) . '. Motivo: ' . $extension_reason . "\n\n" . $response
            : $response;
        $response_sql = escapeSql($event_body);
        $event_saved = mysqli_query($mysqli, "INSERT INTO consumer_request_events SET consumer_request_event_request_id = $request_id,
            consumer_request_event_kind = '$event_kind_sql', consumer_request_event_body = '$response_sql', consumer_request_event_created_by = " . intval($session_user_id));
    }
    if (!$saved || !$event_saved) {
        mysqli_rollback($mysqli);
        flashAlert('No se pudo guardar el cambio. No se publicó la respuesta.', 'error');
        redirect("consumer_requests.php?id=$request_id");
    }
    mysqli_commit($mysqli);
    $refund_audit = $refund_update
        ? ', devolución ' . $row['consumer_request_refund_status'] . ' → ' . $refund_status
            . ', monto ' . ($row['consumer_request_refund_amount'] ?? 'sin dato') . ' ' . ($row['consumer_request_refund_currency'] ?? '') . ' → ' . ($refund_amount_normalized ?? 'sin dato') . ' ' . ($refund_currency ?: '')
            . ', fecha límite ' . ($row['consumer_request_refund_due_on'] ?? 'sin dato') . ' → ' . ($refund_due_on ?: 'sin dato')
            . ', realizada ' . ($row['consumer_request_refund_fulfilled_on'] ?? 'sin dato') . ' → ' . ($refund_fulfilled_on ?: 'sin dato')
        : '';
    logAudit('Solicitud de cliente', 'Actualizar', "Se actualizó {$row['consumer_request_reference']}: estado $status, clasificación " . $row['consumer_request_legal_route'] . ' → ' . $legal_route . ', vencimiento ' . ($row['consumer_request_response_due_on'] ?: 'sin fecha') . ' → ' . ($response_due_on ?: 'sin fecha') . ($is_extension ? ", ampliación hasta $extension_due_on" : '') . $refund_audit, 0, $request_id);
    flashAlert($is_extension ? 'Ampliación registrada y aviso publicado en el enlace privado de seguimiento.' : ($refund_update ? 'Seguimiento de devolución actualizado y visible en el enlace privado.' : ($response !== '' ? 'Estado guardado y respuesta disponible en el enlace privado de seguimiento.' : 'Estado y plazo guardados.')));
    redirect("consumer_requests.php?id=$request_id");
}
