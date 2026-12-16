<?php

require_once '../../../includes/modal_header.php';
enforceUserPermission('module_sales', 2);

$contract = contractRow(intval($_GET['id'] ?? 0));
if ($contract) {
    $client_id = intval($contract['contract_client_id']);
    enforceClientAccess();
}
$owners = [];
if ($contract) {
    $owner_id = intval($contract['contract_owner_id']);
    $result = mysqli_query($mysqli, "SELECT user_id, user_name, user_avatar FROM users WHERE user_type = 1" . serviceAccountsOutSql() . " AND (user_archived_at IS NULL OR user_id = $owner_id) ORDER BY user_name");
    while ($result && ($row = mysqli_fetch_assoc($result))) $owners[] = $row;
}

ob_start();
?>
<?php if (!$contract) { ?>
    <div class="modal-body text-center text-secondary py-5"><?= escapeHtml(rekovT('That contract is gone - it may have been deleted.')) ?></div>
<?php } elseif ($contract['contract_status'] === 'Draft') { ?>
    <div class="modal-body"><div class="alert alert-warning mb-0"><?= escapeHtml(rekovT('Use the full contract editor while this contract is a draft.')) ?></div></div>
<?php } else { ?>
<div class="modal-header bg-dark">
    <h5 class="modal-title"><i class="fas fa-fw fa-user-edit me-2"></i><?= escapeHtml(rekovT('Edit internal details')) ?> <span class="fw-normal text-white-50 ms-1"><?= escapeHtml($contract['contract_name']) ?></span></h5>
    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="<?= escapeHtml(rekovT('Close')) ?>"></button>
</div>
<form action="post.php" method="post" autocomplete="off">
    <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
    <input type="hidden" name="contract_id" value="<?= intval($contract['contract_id']) ?>">
    <div class="modal-body">
        <div class="alert alert-info py-2"><?= escapeHtml(rekovT('Signed contract terms stay unchanged here. Use an amendment or renewal to change the agreement.')) ?></div>
        <div class="mb-3">
            <label class="form-label" for="contractInternalOwner"><?= escapeHtml(rekovT('Owner')) ?></label>
            <select class="form-select select2" name="owner_id" id="contractInternalOwner">
                <option value="0"><?= escapeHtml(rekovT('- Nobody -')) ?></option>
                <?php foreach ($owners as $owner) { ?>
                    <option value="<?= intval($owner['user_id']) ?>" <?= intval($owner['user_id']) === intval($contract['contract_owner_id']) ? 'selected' : '' ?>><?= escapeHtml($owner['user_name']) ?></option>
                <?php } ?>
            </select>
        </div>
        <div>
            <label class="form-label" for="contractInternalNotes"><?= escapeHtml(rekovT('Internal notes')) ?></label>
            <textarea class="form-control" name="notes" id="contractInternalNotes" rows="6" maxlength="10000"><?= escapeHtml((string) ($contract['contract_notes'] ?? '')) ?></textarea>
            <div class="form-text"><?= escapeHtml(rekovT('Only agents see these.')) ?></div>
        </div>
    </div>
    <div class="modal-footer">
        <button type="submit" name="edit_contract_internal" class="btn btn-primary fw-bold"><i class="fas fa-check me-2"></i><?= escapeHtml(rekovT('Save internal details')) ?></button>
        <button type="button" class="btn btn-light" data-bs-dismiss="modal"><?= escapeHtml(rekovT('Cancel')) ?></button>
    </div>
</form>
<?php } ?>
<?php require_once '../../../includes/modal_footer.php'; ?>
