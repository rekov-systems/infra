<?php

require_once '../../../includes/modal_header.php';

enforceUserPermission('module_sales', 2);
$quote_id = intval($_GET['id'] ?? 0);
$quote = billingRow('quote', $quote_id);
if (!$quote) {
    exit(json_encode(['error' => 'That quote no longer exists.']));
}
enforceClientAccess(intval($quote['client_id']));
if (!in_array($quote['quote_status'], ['Sent', 'Viewed'], true) || !quoteExpired($quote)) {
    exit(json_encode(['error' => rekovT('Only expired sent quotes can have their validity extended.')]));
}

ob_start();
?>
<div class="modal-header bg-dark">
    <h5 class="modal-title"><i class="fas fa-fw fa-calendar-plus me-2"></i><?= escapeHtml(rekovT('Extend quote validity')) ?> <span class="fw-normal text-white-50 ms-1"><?= escapeHtml(billingNumber('quote', $quote)) ?></span></h5>
    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="<?= escapeHtml(rekovT('Close')) ?>"></button>
</div>
<form action="post.php" method="post" autocomplete="off">
    <input type="hidden" name="csrf_token" value="<?= $_SESSION['csrf_token'] ?>">
    <input type="hidden" name="quote_id" value="<?= $quote_id ?>">
    <div class="modal-body">
        <p><?= escapeHtml(rekovT('This changes only the response deadline. The prices and terms already sent remain unchanged.')) ?></p>
        <p class="small text-body-secondary"><?= escapeHtml(rekovT('The client is not notified automatically. Use Send Again if you want to email the updated deadline.')) ?></p>
        <label class="form-label" for="quoteExtendUntil"><?= escapeHtml(rekovT('Valid until')) ?> <strong class="text-danger">*</strong></label>
        <input type="date" class="form-control" id="quoteExtendUntil" name="quote_expire" min="<?= date('Y-m-d', strtotime('+1 day')) ?>" value="<?= escapeHtml($quote['quote_expire']) ?>" required>
    </div>
    <div class="modal-footer">
        <button type="submit" class="btn btn-primary fw-bold" name="extend_quote" value="1"><i class="fas fa-check me-2"></i><?= escapeHtml(rekovT('Save new deadline')) ?></button>
        <button type="button" class="btn btn-light" data-bs-dismiss="modal"><?= escapeHtml(rekovT('Cancel')) ?></button>
    </div>
</form>
<?php
require_once '../../../includes/modal_footer.php';
