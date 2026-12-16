<?php

/*
 * A quote as the client opens it from its link - the quote on the left, as
 * it prints; on the right what it comes to (up front, and each month,
 * quarter or year for its recurring lines), how long it is good for, and
 * Accept and Decline while it waits for an answer. Once accepted, the
 * client can send back a signed copy or a purchase order. Opening it marks
 * a sent quote viewed and tells the agents.
 */

require_once $_SERVER['DOCUMENT_ROOT'] . '/guest/includes/inc_all_guest.php';

$quote = billingRow('quote', intval($_GET['quote_id'] ?? 0), false);
$url_key = (string) ($_GET['url_key'] ?? '');

if (!$quote || (string) $quote['quote_url_key'] === '' || !hash_equals((string) $quote['quote_url_key'], $url_key)) {
    echo guestDeadEndHtml('fa-comment-dollar', 'Este enlace de cotización no está disponible', 'Puede estar incompleto o haber sido reemplazado. Solicita un enlace nuevo a quien te envió la cotización.');
    require_once $_SERVER['DOCUMENT_ROOT'] . '/includes/footer.php';
    exit();
}

// Answered, or ran out, long enough ago - its link has stopped working (functions/guest_link.php)
if (guestLinkExpired('quote', $quote['quote_id'])) {
    echo guestLinkExpiredHtml('quote');
    require_once $_SERVER['DOCUMENT_ROOT'] . '/includes/footer.php';
    exit();
}

$quote_id = intval($quote['quote_id']);
$number = billingNumber('quote', $quote);
$status = (string) $quote['quote_status'];
$currency = (string) $quote['quote_currency_code'];

billingGuestViewed('quote', $quote);

$items = billingItems('quote', $quote_id);
$totals = billingTotals('quote', $quote, $items);
$company = billingCompany();
$expired = quoteExpired($quote);
$awaiting = in_array($status, ['Sent', 'Viewed'], true) && !$expired;
$query_key = rawurlencode($url_key);
$days_left = intval(round((strtotime((string) $quote['quote_expire']) - strtotime(date('Y-m-d'))) / 86400));

$paper = [
    'type' => 'quote',
    'row' => $quote,
    'items' => $items,
    'totals' => $totals,
    'logo_url' => $company['logo_url'],
];

?>

<div class="row g-3 my-1">

    <div class="col-lg-8 itflow-paper-col">
        <?php require $_SERVER['DOCUMENT_ROOT'] . '/includes/billing_paper.php'; ?>
    </div>

    <div class="col-lg-4 d-print-none">

        <div class="card mb-3">
            <div class="card-body">
                <?php if ($totals['recurring']) { ?>
                    <div class="d-flex flex-wrap gap-4 mb-3">
                        <?php foreach ($totals['groups'] as $frequency => $group) {
                            if ($frequency === '' && !$group['items'] && $group['discount'] == 0) {
                                continue;
                            } ?>
                            <div>
                            <div class="itflow-billing-stat-label"><?= $frequency === '' ? 'Pago único' : escapeHtml($group['label']) ?></div>
                                <div class="itflow-billing-stat-value"><?= escapeHtml(billingMoney($group['total'], $currency)) ?></div>
                            </div>
                        <?php } ?>
                    </div>
                <?php } else { ?>
                    <div class="itflow-billing-stat-label">Total de la cotización</div>
                    <div class="itflow-billing-stat-value mb-3"><?= escapeHtml(billingMoney($totals['total'], $currency)) ?></div>
                <?php } ?>

                <?php if ($awaiting) { ?>
                    <p class="small text-body-secondary mb-3">
                        Válida hasta <?= formatDate($quote['quote_expire']) ?><?= $days_left === 0 ? ' · hoy es el último día' : ' · quedan ' . $days_left . ' ' . ($days_left === 1 ? 'día' : 'días') ?>.
                        Confírmanos si deseas continuar.
                    </p>
                    <?php /* Buttons that post, not links - a mail scanner or link preview opening links on the page must not answer the quote */ ?>
                    <form class="d-grid gap-2 mb-3" action="guest_post.php" method="post">
                        <input type="hidden" name="quote_id" value="<?= $quote_id ?>">
                        <input type="hidden" name="url_key" value="<?= escapeHtml($url_key) ?>">
                        <div class="mb-1">
                            <label class="form-label" for="quoteResponseName">Tu nombre <strong class="text-danger">*</strong></label>
                            <input class="form-control" id="quoteResponseName" name="respondent_name" maxlength="200" autocomplete="name" required>
                        </div>
                        <div class="form-check mb-1">
                            <input class="form-check-input" type="checkbox" id="quoteResponseAuthorised" name="authorised" value="1" required>
                            <label class="form-check-label" for="quoteResponseAuthorised">Confirmo que estoy autorizado para responder por <?= escapeHtml($quote['client_name']) ?> y que acepto el alcance, precio y condiciones descritos en esta cotización.</label>
                        </div>
                        <div class="mb-1">
                            <label class="form-label" for="quoteResponseNote">Nota para el equipo (opcional)</label>
                            <textarea class="form-control" id="quoteResponseNote" name="respondent_note" rows="2" maxlength="2000"></textarea>
                        </div>
                        <button type="submit" name="accept_quote" value="1" class="btn btn-success btn-lg confirm-link"
                            data-confirm-title="¿Aceptar <?= escapeHtml($number) ?>?" data-confirm-text="<?= $totals['recurring'] ? 'El valor es ' . escapeHtml(quoteAmountText($totals['groups'], $currency)) . '. ' : '' ?>Notificaremos al equipo para coordinar el inicio." data-confirm-button="Aceptar">
                            <i class="fas fa-thumbs-up me-2"></i>Aceptar
                        </button>
                        <button type="submit" name="decline_quote" value="1" formnovalidate class="btn btn-outline-danger confirm-link"
                            data-confirm-title="¿Rechazar <?= escapeHtml($number) ?>?" data-confirm-text="Notificaremos al equipo. Si necesitas un cambio, responde al correo para preparar una nueva cotización." data-confirm-button="Rechazar">
                            <i class="fas fa-thumbs-down me-2"></i>Rechazar
                        </button>
                    </form>
                <?php } elseif ($expired) { ?>
                    <div class="d-flex align-items-center gap-3 mb-3">
                        <span class="itflow-asset-icon bg-warning-subtle text-warning-emphasis" aria-hidden="true"><i class="fas fa-hourglass-end"></i></span>
                        <div>
                            <div class="fw-semibold">Esta cotización venció</div>
                            <div class="small text-body-secondary">Su vigencia terminó el <?= formatDate($quote['quote_expire']) ?>. Contáctanos para solicitar una versión actualizada.</div>
                        </div>
                    </div>
                <?php } elseif (in_array($status, ['Accepted', 'Invoiced'], true)) { ?>
                    <div class="d-flex align-items-center gap-3 mb-3">
                        <span class="itflow-asset-icon bg-success-subtle text-success-emphasis" aria-hidden="true"><i class="fas fa-check"></i></span>
                        <div>
                            <div class="fw-semibold">Cotización aceptada. Gracias.</div>
                            <div class="small text-body-secondary">Nuestro equipo se pondrá en contacto para coordinar el inicio.</div>
                        </div>
                    </div>
                    <?php if ($status === 'Accepted') { ?>
                        <button type="button" class="btn btn-outline-success w-100 mb-3" data-bs-toggle="modal" data-bs-target="#uploadFileModal">
                            <i class="fas fa-file-upload me-2"></i>Enviar copia firmada u orden de compra
                        </button>
                    <?php } ?>
                <?php } elseif ($status === 'Declined') { ?>
                    <div class="d-flex align-items-center gap-3 mb-3">
                        <span class="itflow-asset-icon bg-secondary-subtle text-secondary-emphasis" aria-hidden="true"><i class="fas fa-times"></i></span>
                        <div>
                            <div class="fw-semibold"><?= escapeHtml(rekovT('Declined quote')) ?></div>
                    <div class="small text-body-secondary">Si necesitas algún cambio, avísanos para preparar una nueva cotización.</div>
                        </div>
                    </div>
                <?php } else { ?>
                    <p class="small text-body-secondary mb-3">Esta cotización está en preparación y puede cambiar.</p>
                <?php } ?>

                <div class="d-flex gap-2">
                    <a class="btn btn-outline-primary flex-fill" href="guest_post.php?export_quote_pdf=<?= $quote_id ?>&url_key=<?= $query_key ?>"><i class="fas fa-file-pdf me-2"></i><?= escapeHtml(rekovT('Download PDF')) ?></a>
                    <button type="button" class="btn btn-outline-secondary" onclick="window.print();" title="<?= escapeHtml(rekovT('Print')) ?>"><i class="fas fa-print"></i></button>
                </div>
            </div>
        </div>

        <?php if (!empty($company['company_email']) || !empty($company['phone_display'])) { ?>
            <div class="small text-body-secondary px-1">
                ¿Tienes preguntas sobre esta cotización? Contacta a <?= escapeHtml($company['company_name']) ?>
                <?php if (!empty($company['company_email'])) { ?> en <a href="mailto:<?= escapeHtml($company['company_email']) ?>?subject=<?= rawurlencode("Cotización $number") ?>"><?= escapeHtml($company['company_email']) ?></a><?php } ?>
                <?php if (!empty($company['phone_display'])) { ?> o llama al <?= escapeHtml($company['phone_display']) ?><?php } ?>.
            </div>
        <?php } ?>
        <div class="small text-secondary px-1 mt-2">¿Necesitas presentar una petición, queja o reclamo? <a href="/guest/consumer_request.php">Radica tu solicitud y consulta su seguimiento</a>.</div>

    </div>
</div>

<?php if ($status === 'Accepted') { ?>
    <!-- A signed copy or purchase order, back to us -->
    <div class="modal fade" id="uploadFileModal" tabindex="-1">
        <div class="modal-dialog">
            <div class="modal-content">
                <div class="modal-header bg-dark">
                    <h5 class="modal-title"><i class="fas fa-fw fa-file-upload me-2"></i>Enviar copia firmada u orden de compra</h5>
                    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="<?= escapeHtml(rekovT('Close')) ?>"></button>
                </div>
                <form action="guest_post.php" method="post" enctype="multipart/form-data" autocomplete="off">
                    <input type="hidden" name="quote_id" value="<?= $quote_id ?>">
                    <input type="hidden" name="url_key" value="<?= escapeHtml($url_key) ?>">
                    <div class="modal-body">
                        <label class="form-label" for="quoteUploadFile">Archivo PDF</label>
                        <div class="input-group">
                            <span class="input-group-text"><i class="fas fa-fw fa-file-pdf"></i></span>
                            <input type="file" class="form-control" name="file[]" id="quoteUploadFile" accept=".pdf" required>
                        </div>
                        <div class="form-text">Adjunta la cotización firmada o la orden de compra relacionada con <?= escapeHtml($number) ?>.</div>
                    </div>
                    <div class="modal-footer">
                        <button type="submit" name="guest_quote_upload_file" class="btn btn-primary fw-bold"><i class="fas fa-upload me-2"></i><?= escapeHtml(rekovT('Send')) ?></button>
                        <button type="button" class="btn btn-light" data-bs-dismiss="modal"><i class="fas fa-times me-2"></i><?= escapeHtml(rekovT('Cancel')) ?></button>
                    </div>
                </form>
            </div>
        </div>
    </div>
<?php } ?>

<?php require_once $_SERVER['DOCUMENT_ROOT'] . '/includes/footer.php';
