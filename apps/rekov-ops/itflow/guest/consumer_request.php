<?php

/* Public consumer-service channel. Tracking access is a random bearer key, not an account. */
header('Cache-Control: no-store, private');
require_once $_SERVER['DOCUMENT_ROOT'] . '/guest/includes/inc_all_guest.php';
$company = billingCompany();

$reference = trim((string) ($_GET['reference'] ?? ''));
$tracking_key = trim((string) ($_GET['key'] ?? ''));
if ($reference !== '' && preg_match('/^PQR-[0-9]{4}-[0-9]{7}$/', $reference) && preg_match('/^[a-f0-9]{64}$/', $tracking_key)) {
    $reference_sql = escapeSql($reference);
    $request_result = mysqli_query($mysqli, "SELECT * FROM consumer_requests WHERE consumer_request_reference = '$reference_sql' LIMIT 1");
    $request = $request_result ? mysqli_fetch_assoc($request_result) : null;
    if (!$request || !hash_equals((string) $request['consumer_request_tracking_hash'], hash('sha256', $tracking_key))) {
        http_response_code(404);
        echo guestDeadEndHtml('fa-file-circle-question', 'No encontramos esta solicitud', 'Verifica el número y el enlace de seguimiento que guardaste.');
    } else {
        $request_id = intval($request['consumer_request_id']);
        $events = mysqli_query($mysqli, "SELECT consumer_request_event_kind, consumer_request_event_body, consumer_request_event_created_at FROM consumer_request_events
            WHERE consumer_request_event_request_id = $request_id AND consumer_request_event_kind IN ('response','extension_notice') ORDER BY consumer_request_event_id ASC");
        $status_labels = ['received' => 'Recibida', 'in_progress' => 'En gestión', 'answered' => 'Respondida', 'closed' => 'Cerrada'];
        ?>
        <main class="container py-4" style="max-width: 860px">
            <p class="text-uppercase fw-bold text-success small mb-2">Atención al cliente · <?= escapeHtml($session_company_name) ?></p>
            <h1 class="h2">Seguimiento de tu solicitud</h1>
            <div class="card my-4"><div class="card-body">
                <div class="d-flex flex-wrap justify-content-between gap-3"><div><span class="text-secondary">Radicado</span><div class="fs-4 fw-bold"><?= escapeHtml($request['consumer_request_reference']) ?></div></div>
                    <div><span class="text-secondary">Estado</span><div class="fw-semibold"><?= escapeHtml($status_labels[$request['consumer_request_status']] ?? 'En gestión') ?></div></div>
                    <div><span class="text-secondary">Fecha y hora de radicación</span><div><?= escapeHtml(formatDateTime($request['consumer_request_received_at'])) ?> (hora de Bogotá)</div></div></div>
                <?php if (!empty($request['consumer_request_response_due_on'])) { ?><div class="mt-3"><span class="text-secondary">Fecha límite registrada por Rekov</span><div class="fw-semibold"><?= escapeHtml(formatDate($request['consumer_request_extension_due_on'] ?: $request['consumer_request_response_due_on'])) ?></div><small class="text-secondary">Es una fecha registrada para seguimiento; la clasificación y el cómputo del plazo dependen de la revisión del caso.</small></div><?php } ?>
                <?php if ($request['consumer_request_kind'] === 'withdrawal') { $refund_status_labels = ['pending_review' => 'Pendiente de revisión', 'not_applicable' => 'No aplica según la revisión registrada', 'pending' => 'Devolución pendiente', 'paid' => 'Devolución realizada']; ?>
                    <div class="mt-3 border-top pt-3"><span class="text-secondary">Estado de devolución</span><div class="fw-semibold"><?= escapeHtml($refund_status_labels[$request['consumer_request_refund_status'] ?? 'pending_review'] ?? 'Pendiente de revisión') ?></div>
                        <?php if (in_array($request['consumer_request_refund_status'] ?? '', ['pending', 'paid'], true)) { $refund_parts = explode('.', (string) $request['consumer_request_refund_amount'], 2); ?><div><?= escapeHtml(number_format((int) $refund_parts[0], 0, ',', '.') . ',' . str_pad($refund_parts[1] ?? '00', 2, '0')) ?> <?= escapeHtml($request['consumer_request_refund_currency']) ?></div><?php } ?>
                        <?php if (in_array($request['consumer_request_refund_status'] ?? '', ['pending', 'paid'], true) && !empty($request['consumer_request_refund_due_on'])) { ?><div class="small text-secondary">Fecha límite registrada: <?= escapeHtml(formatDate($request['consumer_request_refund_due_on'])) ?></div><?php } ?>
                        <?php if (($request['consumer_request_refund_status'] ?? '') === 'paid') { ?><div class="small text-secondary">Registrada el <?= escapeHtml(formatDate($request['consumer_request_refund_fulfilled_on'])) ?><?= !empty($request['consumer_request_refund_method']) ? ' · ' . escapeHtml($request['consumer_request_refund_method']) : '' ?></div><?php } ?>
                        <small class="text-secondary">Este estado refleja el registro de Rekov; ITFlow no ejecuta pagos ni determina si el retracto aplica.</small>
                    </div>
                <?php } ?>
                <hr><h2 class="h5"><?= escapeHtml($request['consumer_request_subject']) ?></h2>
                <p class="mb-0" style="white-space:pre-wrap"><?= escapeHtml($request['consumer_request_message']) ?></p>
            </div></div>
            <h2 class="h5">Actualizaciones</h2>
            <?php $has_events = false; while ($event = $events ? mysqli_fetch_assoc($events) : null) { $has_events = true; ?>
                <article class="card mb-3"><div class="card-body"><?php if ($event['consumer_request_event_kind'] === 'extension_notice') { ?><div class="fw-semibold mb-2">Aviso de ampliación del plazo</div><?php } ?><p class="mb-2" style="white-space:pre-wrap"><?= escapeHtml($event['consumer_request_event_body']) ?></p><time class="small text-secondary"><?= escapeHtml(formatDateTime($event['consumer_request_event_created_at'])) ?></time></div></article>
            <?php } if (!$has_events) { ?><p class="text-secondary">Aún no hay una respuesta. Conserva este enlace para consultar las novedades.</p><?php } ?>
            <a class="btn btn-outline-secondary mt-2" href="/guest/consumer_request.php">Radicar otra solicitud</a>
        </main>
        <?php
    }
} else {
    ?>
    <main class="container py-4" style="max-width: 860px">
        <p class="text-uppercase fw-bold text-success small mb-2">Atención al cliente · <?= escapeHtml($session_company_name) ?></p>
        <h1 class="h2">Peticiones, quejas y reclamos</h1>
        <div class="small text-secondary mb-3">
            <strong>Responsable:</strong> <?= escapeHtml($company['company_legal_name_display'] ?: $company['company_name']) ?>
            <?= $company['company_tax_id_display'] !== '' ? ' · NIT ' . escapeHtml($company['company_tax_id_display']) : '' ?>
            <?= !empty($company['company_judicial_address']) ? ' · Notificaciones: ' . escapeHtml($company['company_judicial_address']) : '' ?>
            <?= !empty($company['phone_display']) ? ' · Tel. ' . escapeHtml($company['phone_display']) : '' ?>
            <?= !empty($company['company_email']) ? ' · ' . escapeHtml($company['company_email']) : '' ?>
        </div>
        <p class="text-secondary">Cuéntanos qué necesitas. Al enviar el formulario recibirás en pantalla el número de radicado, la fecha y hora, y un enlace privado para consultar el estado y las respuestas.</p>
        <form class="card" method="post" action="/guest/consumer_request_post.php" autocomplete="on">
            <div class="card-body">
                <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token'] ?? '') ?>">
                <div aria-hidden="true" class="position-absolute" style="left:-10000px"><label for="website">Deja este campo vacío</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div>
                <div class="row g-3">
                    <div class="col-md-6"><label class="form-label" for="request_kind">Tipo de solicitud</label><select class="form-select" id="request_kind" name="kind" required>
                        <option value="">Selecciona una opción</option><option value="petition">Petición</option><option value="complaint">Queja</option><option value="claim">Reclamo</option><option value="warranty">Garantía o servicio</option><option value="withdrawal">Retracto o devolución</option><option value="privacy">Protección de datos personales</option><option value="other">Otra consulta</option>
                    </select></div>
                    <div class="col-md-6"><label class="form-label" for="request_name">Nombre completo</label><input class="form-control" id="request_name" name="name" maxlength="200" autocomplete="name" required></div>
                    <div class="col-md-6"><label class="form-label" for="request_email">Correo para identificar la solicitud</label><input class="form-control" id="request_email" name="email" type="email" maxlength="254" autocomplete="email" required></div>
                    <div class="col-md-6"><label class="form-label" for="request_phone">Teléfono (opcional)</label><input class="form-control" id="request_phone" name="phone" type="tel" maxlength="40" autocomplete="tel"></div>
                    <div class="col-12"><label class="form-label" for="request_related">Cotización, contrato o referencia relacionada (opcional)</label><input class="form-control" id="request_related" name="related_reference" maxlength="120"></div>
                    <div class="col-12"><label class="form-label" for="request_subject">Asunto</label><input class="form-control" id="request_subject" name="subject" maxlength="200" required></div>
                    <div class="col-12"><label class="form-label" for="request_message">Describe tu solicitud</label><textarea class="form-control" id="request_message" name="message" rows="6" maxlength="10000" required></textarea><div class="form-text">No incluyas contraseñas ni datos financieros completos.</div></div>
                    <div class="col-12"><div class="form-check"><input class="form-check-input" type="checkbox" id="privacy_notice_acknowledged" name="privacy_notice_acknowledged" value="1"><label class="form-check-label" for="privacy_notice_acknowledged">He leído el <a href="/guest/privacy.php" target="_blank" rel="noopener">aviso de privacidad</a> (opcional).</label></div><div class="form-text">Esta constancia no es requisito para radicar. Usaremos los datos que envíes para gestionar y dejar constancia de la atención conforme a las obligaciones aplicables.</div></div>
                </div>
            </div>
            <div class="card-footer d-flex flex-wrap gap-2 align-items-center"><button class="btn btn-primary" type="submit"><i class="fas fa-paper-plane me-2" aria-hidden="true"></i>Radicar solicitud</button><span class="small text-secondary">No necesitas crear una cuenta.</span></div>
        </form>
        <div class="mt-4 small text-secondary">Este canal registra y permite hacer seguimiento a tu solicitud. Los plazos y derechos aplicables dependen del tipo de relación y del caso concreto.</div>
        <div class="small mt-2"><a href="https://www.sic.gov.co/denuncias-y-demandas-en-materia-de-proteccion-al-consumidor" target="_blank" rel="noopener noreferrer">Superintendencia de Industria y Comercio · Protección al consumidor</a></div>
    </main>
    <?php
}
require_once $_SERVER['DOCUMENT_ROOT'] . '/includes/footer.php';
