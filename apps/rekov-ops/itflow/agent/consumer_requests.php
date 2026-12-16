<?php
require_once 'includes/inc_all.php';
enforceUserPermission('module_support', 1);

$status_labels = ['received' => 'Recibida', 'in_progress' => 'En gestión', 'answered' => 'Respondida', 'closed' => 'Cerrada'];
$kind_labels = ['petition' => 'Petición', 'complaint' => 'Queja', 'claim' => 'Reclamo', 'warranty' => 'Garantía o servicio', 'withdrawal' => 'Retracto o devolución', 'privacy' => 'Protección de datos personales', 'other' => 'Otra consulta'];
$route_labels = [
    'unclassified' => 'Pendiente de clasificación',
    'consumer_claim_1480' => 'Respuesta a reclamación de consumo · Ley 1480, art. 58',
    'data_query_1581' => 'Consulta de datos personales · Ley 1581, art. 14',
    'data_claim_1581' => 'Reclamo de datos personales · Ley 1581, art. 15',
    'manual' => 'Otro plazo revisado por el responsable',
];
$refund_labels = [
    'pending_review' => 'Pendiente de revisión',
    'not_applicable' => 'No aplica (motivo registrado)',
    'pending' => 'Devolución pendiente',
    'paid' => 'Devolución realizada',
];
$filter = (string) ($_GET['status'] ?? 'open');
$where = $filter === 'all' ? '1=1' : ($filter === 'closed' ? "consumer_request_status = 'closed'" : "consumer_request_status <> 'closed'");
$requests = mysqli_query($mysqli, "SELECT consumer_request_id, consumer_request_reference, consumer_request_kind, consumer_request_name,
    consumer_request_email, consumer_request_subject, consumer_request_status, consumer_request_received_at,
    consumer_request_client_id, consumer_request_response_due_on, consumer_request_extension_due_on,
    consumer_request_refund_status, consumer_request_refund_due_on, client_name
    FROM consumer_requests LEFT JOIN clients ON client_id = consumer_request_client_id
    WHERE $where " . clientScopeSql('consumer_request_client_id') . " ORDER BY consumer_request_received_at DESC LIMIT 200");
$selected_id = intval($_GET['id'] ?? 0);
$selected = null;
$events = null;
if ($selected_id) {
    $result = mysqli_query($mysqli, "SELECT consumer_requests.*, client_name FROM consumer_requests LEFT JOIN clients ON client_id = consumer_request_client_id
        WHERE consumer_request_id = $selected_id " . clientScopeSql('consumer_request_client_id') . " LIMIT 1");
    $selected = $result ? mysqli_fetch_assoc($result) : null;
    if ($selected) {
        $events = mysqli_query($mysqli, "SELECT consumer_request_event_kind, consumer_request_event_body, consumer_request_event_created_at, consumer_request_event_created_by
            FROM consumer_request_events WHERE consumer_request_event_request_id = $selected_id ORDER BY consumer_request_event_id ASC");
    }
}
$client_options = [];
if (lookupUserPermission('module_client') >= 1) {
    $client_sql = mysqli_query($mysqli, "SELECT client_id, client_name FROM clients WHERE client_archived_at IS NULL " . clientScopeSql('client_id') . " ORDER BY client_name ASC LIMIT 500");
    while ($client_sql && $client_option = mysqli_fetch_assoc($client_sql)) $client_options[] = $client_option;
}
?>
<div class="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-3">
    <div><h1 class="h3 mb-1">Peticiones, quejas y reclamos</h1><p class="text-secondary mb-0">Solicitudes enviadas desde el formulario público y sus radicados de seguimiento.</p></div>
    <a class="btn btn-outline-primary" href="/guest/consumer_request.php" target="_blank" rel="noopener">Abrir formulario público</a>
</div>
<div class="btn-group mb-3" role="group" aria-label="Filtrar solicitudes">
    <a class="btn btn-sm <?= $filter === 'open' ? 'btn-primary' : 'btn-outline-secondary' ?>" href="?status=open">Abiertas</a>
    <a class="btn btn-sm <?= $filter === 'closed' ? 'btn-primary' : 'btn-outline-secondary' ?>" href="?status=closed">Cerradas</a>
    <a class="btn btn-sm <?= $filter === 'all' ? 'btn-primary' : 'btn-outline-secondary' ?>" href="?status=all">Todas</a>
</div>
<div class="row g-3">
    <div class="col-xl-7"><div class="card"><div class="table-responsive"><table class="table table-hover align-middle mb-0">
        <thead><tr><th>Radicado</th><th>Solicitante</th><th>Asunto</th><th>Estado</th><th>Vencimiento</th><th>Recibida</th></tr></thead><tbody>
        <?php $has_requests = false; while ($row = $requests ? mysqli_fetch_assoc($requests) : null) { $has_requests = true; ?>
            <tr class="<?= $selected_id === intval($row['consumer_request_id']) ? 'table-active' : '' ?>">
                <td><a class="fw-semibold" href="?status=<?= escapeHtml(rawurlencode($filter)) ?>&amp;id=<?= intval($row['consumer_request_id']) ?>"><?= escapeHtml($row['consumer_request_reference']) ?></a><div class="small text-secondary"><?= escapeHtml($kind_labels[$row['consumer_request_kind']] ?? 'Otra consulta') ?></div></td>
                <td><?= escapeHtml($row['consumer_request_name']) ?><div class="small text-secondary"><?= escapeHtml($row['consumer_request_email']) ?></div></td>
                <td><?= escapeHtml($row['consumer_request_subject']) ?></td><td><?= escapeHtml($status_labels[$row['consumer_request_status']] ?? $row['consumer_request_status']) ?></td><td class="text-nowrap"><?php $due = $row['consumer_request_extension_due_on'] ?: $row['consumer_request_response_due_on']; if ($due) { $response_overdue = $due < date('Y-m-d') && !in_array($row['consumer_request_status'], ['answered', 'closed'], true); ?><div class="<?= $response_overdue ? 'text-danger fw-semibold' : '' ?>">Respuesta: <?= escapeHtml(formatDate($due)) ?><?= $response_overdue ? ' · vencida' : '' ?></div><?php } else { ?><div class="text-secondary">Respuesta: sin clasificar</div><?php } if ($row['consumer_request_kind'] === 'withdrawal' && $row['consumer_request_refund_status'] === 'pending' && !empty($row['consumer_request_refund_due_on'])) { $refund_overdue = $row['consumer_request_refund_due_on'] < date('Y-m-d'); ?><div class="<?= $refund_overdue ? 'text-danger fw-semibold' : 'text-secondary' ?>">Devolución: <?= escapeHtml(formatDate($row['consumer_request_refund_due_on'])) ?><?= $refund_overdue ? ' · vencida' : '' ?></div><?php } ?></td><td class="text-nowrap"><?= escapeHtml(formatDateTime($row['consumer_request_received_at'])) ?></td>
            </tr>
        <?php } if (!$has_requests) { ?><tr><td colspan="6" class="text-center py-4 text-secondary">No hay solicitudes en esta vista.</td></tr><?php } ?>
        </tbody></table></div></div></div>
    <div class="col-xl-5">
        <?php if ($selected) { ?>
            <section class="card"><div class="card-header"><div class="fw-bold"><?= escapeHtml($selected['consumer_request_reference']) ?> · <?= escapeHtml($selected['consumer_request_subject']) ?></div><div class="small text-secondary"><?= escapeHtml($selected['consumer_request_name']) ?> · <?= escapeHtml($selected['consumer_request_email']) ?><?= $selected['consumer_request_phone'] ? ' · ' . escapeHtml($selected['consumer_request_phone']) : '' ?></div></div>
                <div class="card-body"><p class="small text-secondary mb-2">Recibida <?= escapeHtml(formatDateTime($selected['consumer_request_received_at'])) ?> · <?= escapeHtml($kind_labels[$selected['consumer_request_kind']] ?? 'Otra consulta') ?> · <?= escapeHtml($route_labels[$selected['consumer_request_legal_route'] ?? 'unclassified'] ?? 'Pendiente de clasificación') ?><?= !empty($selected['consumer_request_response_due_on']) ? ' · plazo registrado: ' . escapeHtml(formatDate($selected['consumer_request_response_due_on'])) : '' ?><?= !empty($selected['consumer_request_extension_due_on']) ? ' · ampliada hasta ' . escapeHtml(formatDate($selected['consumer_request_extension_due_on'])) : '' ?><?= $selected['consumer_request_related_reference'] ? ' · referencia ' . escapeHtml($selected['consumer_request_related_reference']) : '' ?><?= !empty($selected['client_name']) ? ' · cliente ' . escapeHtml($selected['client_name']) : '' ?></p>
                    <div class="border rounded p-3 mb-3" style="white-space:pre-wrap"><?= escapeHtml($selected['consumer_request_message']) ?></div>
                    <h2 class="h6">Historial visible al solicitante</h2>
                    <?php $has_events = false; while ($event = $events ? mysqli_fetch_assoc($events) : null) { $has_events = true; ?>
                        <div class="border-start border-3 border-success ps-3 mb-3"><div style="white-space:pre-wrap"><?= escapeHtml($event['consumer_request_event_body']) ?></div><div class="small text-secondary mt-1"><?= escapeHtml(formatDateTime($event['consumer_request_event_created_at'])) ?></div></div>
                    <?php } if (!$has_events) { ?><p class="small text-secondary">Todavía no has publicado una respuesta.</p><?php } ?>
                </div>
                <?php if (lookupUserPermission('module_support') >= 2) { ?>
                    <form class="card-footer" action="post.php" method="post">
                        <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>"><input type="hidden" name="consumer_request_id" value="<?= $selected_id ?>">
                        <?php if (lookupUserPermission('module_client') >= 2) { ?><label class="form-label" for="request_client">Asociar cliente (opcional)</label><select class="form-select mb-3" id="request_client" name="client_id"><option value="0">Sin asociar</option><?php foreach ($client_options as $client_option) { ?><option value="<?= intval($client_option['client_id']) ?>" <?= intval($selected['consumer_request_client_id']) === intval($client_option['client_id']) ? 'selected' : '' ?>><?= escapeHtml($client_option['client_name']) ?></option><?php } ?></select><?php } elseif (!empty($selected['client_name'])) { ?><p class="small text-secondary">Cliente relacionado: <?= escapeHtml($selected['client_name']) ?></p><?php } ?>
                        <label class="form-label" for="request_status">Estado</label><select class="form-select mb-3" id="request_status" name="status" required><?php foreach ($status_labels as $key => $label) { ?><option value="<?= escapeHtml($key) ?>" <?= $selected['consumer_request_status'] === $key ? 'selected' : '' ?>><?= escapeHtml($label) ?></option><?php } ?></select>
                        <label class="form-label" for="request_legal_route">Clasificación del plazo de respuesta</label><select class="form-select mb-2" id="request_legal_route" name="legal_route" required <?= !empty($selected['consumer_request_extension_due_on']) ? 'disabled' : '' ?>><?php foreach ($route_labels as $key => $label) { ?><option value="<?= escapeHtml($key) ?>" <?= ($selected['consumer_request_legal_route'] ?? 'unclassified') === $key ? 'selected' : '' ?>><?= escapeHtml($label) ?></option><?php } ?></select>
                        <?php if (!empty($selected['consumer_request_extension_due_on'])) { ?><input type="hidden" name="legal_route" value="<?= escapeHtml($selected['consumer_request_legal_route']) ?>"><?php } ?>
                        <div class="form-text mb-3">El responsable debe confirmar que la norma aplica y registrar la fecha límite correcta. El sistema no calcula días hábiles ni decide qué trámite corresponde.</div>
                        <label class="form-label" for="request_due_on">Fecha límite registrada</label><input class="form-control mb-3" type="date" id="request_due_on" name="response_due_on" value="<?= escapeHtml($selected['consumer_request_response_due_on'] ?? '') ?>" <?= !empty($selected['consumer_request_extension_due_on']) ? 'disabled' : '' ?>>
                        <?php if (!empty($selected['consumer_request_extension_due_on'])) { ?><input type="hidden" name="response_due_on" value="<?= escapeHtml($selected['consumer_request_response_due_on']) ?>"><?php } ?>
                        <?php if (!empty($selected['consumer_request_extension_due_on'])) { ?><div class="alert alert-info py-2">Ampliación registrada hasta <?= escapeHtml(formatDate($selected['consumer_request_extension_due_on'])) ?>. <?= escapeHtml($selected['consumer_request_extension_reason'] ?? '') ?></div>
                        <?php } elseif (in_array(($selected['consumer_request_legal_route'] ?? ''), ['data_query_1581', 'data_claim_1581'], true)) { ?>
                            <fieldset class="border rounded p-3 mb-3"><legend class="float-none w-auto px-1 fs-6">Ampliación excepcional</legend>
                                <label class="form-label" for="request_extension_due_on">Nueva fecha límite</label><input class="form-control mb-2" type="date" id="request_extension_due_on" name="extension_due_on">
                                <label class="form-label" for="request_extension_reason">Motivo informado</label><textarea class="form-control mb-2" id="request_extension_reason" name="extension_reason" rows="2" maxlength="2000"></textarea>
                                <div class="form-text">Solo para consultas o reclamos de datos personales, si se informa al titular antes del vencimiento. Verifica el máximo legal aplicable y el calendario de días hábiles. La notificación aparecerá en el enlace de seguimiento; no envía correo.</div>
                            </fieldset>
                        <?php } ?>
                        <?php if ($selected['consumer_request_kind'] === 'withdrawal') { ?>
                            <fieldset class="border rounded p-3 mb-3"><legend class="float-none w-auto px-1 fs-6">Seguimiento de devolución</legend>
                                <div class="form-text mb-3">Registra este flujo solo después de revisar si el retracto aplica y si se cumplieron sus condiciones. Cuando aplica en comercio electrónico, la Ley 2439 de 2024 establece un máximo de 15 días calendario para devolver el dinero una vez ejercido el derecho y cumplidas las obligaciones del consumidor. ITFlow no determina aplicabilidad ni calcula el plazo.</div>
                                <label class="form-label" for="refund_status">Estado de revisión</label><select class="form-select mb-3" id="refund_status" name="refund_status" required><?php foreach ($refund_labels as $key => $label) { ?><option value="<?= escapeHtml($key) ?>" <?= ($selected['consumer_request_refund_status'] ?? 'pending_review') === $key ? 'selected' : '' ?>><?= escapeHtml($label) ?></option><?php } ?></select>
                                <div class="row g-2">
                                    <div class="col-sm-6"><label class="form-label" for="refund_amount">Monto</label><input class="form-control" type="number" min="0.01" step="0.01" id="refund_amount" name="refund_amount" value="<?= escapeHtml((string) ($selected['consumer_request_refund_amount'] ?? '')) ?>"></div>
                                    <div class="col-sm-6"><label class="form-label" for="refund_currency">Moneda</label><input class="form-control text-uppercase" type="text" maxlength="3" pattern="[A-Za-z]{3}" id="refund_currency" name="refund_currency" value="<?= escapeHtml($selected['consumer_request_refund_currency'] ?? 'COP') ?>" placeholder="COP / USD"></div>
                                    <div class="col-sm-6"><label class="form-label" for="refund_due_on">Fecha límite revisada</label><input class="form-control" type="date" id="refund_due_on" name="refund_due_on" value="<?= escapeHtml($selected['consumer_request_refund_due_on'] ?? '') ?>"></div>
                                    <div class="col-sm-6"><label class="form-label" for="refund_fulfilled_on">Fecha de devolución</label><input class="form-control" type="date" id="refund_fulfilled_on" name="refund_fulfilled_on" value="<?= escapeHtml($selected['consumer_request_refund_fulfilled_on'] ?? '') ?>"></div>
                                    <div class="col-sm-6"><label class="form-label" for="refund_method">Medio de devolución</label><input class="form-control" type="text" maxlength="64" id="refund_method" name="refund_method" value="<?= escapeHtml($selected['consumer_request_refund_method'] ?? '') ?>"></div>
                                    <div class="col-sm-6"><label class="form-label" for="refund_reference">Referencia interna del pago</label><input class="form-control" type="text" maxlength="120" id="refund_reference" name="refund_reference" value="<?= escapeHtml($selected['consumer_request_refund_reference'] ?? '') ?>"></div>
                                    <div class="col-12"><label class="form-label" for="refund_review_reason">Motivo de revisión / no aplicación</label><textarea class="form-control" id="refund_review_reason" name="refund_review_reason" rows="2" maxlength="2000"><?= escapeHtml($selected['consumer_request_refund_review_reason'] ?? '') ?></textarea></div>
                                </div>
                            </fieldset>
                        <?php } ?>
                        <label class="form-label" for="request_response">Respuesta para el solicitante</label><textarea class="form-control mb-3" id="request_response" name="response" rows="4" maxlength="10000" placeholder="Lo que escribas aquí aparecerá en el enlace privado de seguimiento."></textarea>
                        <button class="btn btn-primary" type="submit" name="save_consumer_request" value="1">Guardar y publicar</button>
                    </form>
                <?php } ?>
            </section>
        <?php } else { ?><div class="card"><div class="card-body text-secondary">Selecciona un radicado para revisar la información y publicar una respuesta.</div></div><?php } ?>
    </div>
</div>
<?php require_once 'includes/footer.php'; ?>
