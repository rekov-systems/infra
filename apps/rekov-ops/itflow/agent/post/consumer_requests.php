<?php
defined('FROM_POST_HANDLER') || die("Direct file access is not allowed");

if (isset($_POST['save_consumer_request'])) {
    validateCSRFToken();
    enforceUserPermission('module_support', 2);
    $request_id = intval($_POST['consumer_request_id'] ?? 0);
    $status = (string) ($_POST['status'] ?? '');
    $allowed = ['received', 'in_progress', 'answered', 'closed'];
    $response = trim((string) ($_POST['response'] ?? ''));
    $row_result = mysqli_query($mysqli, "SELECT consumer_request_reference, consumer_request_client_id FROM consumer_requests WHERE consumer_request_id = $request_id LIMIT 1");
    $row = $row_result ? mysqli_fetch_assoc($row_result) : null;
    if (!$row || !in_array($status, $allowed, true) || mb_strlen($response) > 10000 || ($status === 'answered' && $response === '')) {
        flashAlert('Verifica el radicado, el estado y la respuesta. Para marcarlo respondido, escribe una respuesta para el solicitante.', 'error');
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
    mysqli_begin_transaction($mysqli);
    $saved = mysqli_query($mysqli, "UPDATE consumer_requests SET consumer_request_status = '$status_sql', consumer_request_client_id = $client_id WHERE consumer_request_id = $request_id");
    $event_saved = true;
    if ($response !== '') {
        $response_sql = escapeSql($response);
        $event_saved = mysqli_query($mysqli, "INSERT INTO consumer_request_events SET consumer_request_event_request_id = $request_id,
            consumer_request_event_kind = 'response', consumer_request_event_body = '$response_sql', consumer_request_event_created_by = " . intval($session_user_id));
    }
    if (!$saved || !$event_saved) {
        mysqli_rollback($mysqli);
        flashAlert('No se pudo guardar el cambio. No se publicó la respuesta.', 'error');
        redirect("consumer_requests.php?id=$request_id");
    }
    mysqli_commit($mysqli);
    logAudit('Solicitud de cliente', 'Actualizar', "Se actualizó {$row['consumer_request_reference']} al estado $status", 0, $request_id);
    flashAlert($response !== '' ? 'Estado guardado y respuesta disponible en el enlace privado de seguimiento.' : 'Estado guardado.');
    redirect("consumer_requests.php?id=$request_id");
}
