<?php

require_once $_SERVER['DOCUMENT_ROOT'] . '/guest/includes/inc_all_guest.php';

$round = projectMilestoneAcceptanceReady() ? projectMilestoneAcceptanceByKey($_GET['id'] ?? 0, $_GET['key'] ?? '') : null;
if (!$round) {
    echo guestDeadEndHtml('fa-flag-checkered', 'This acceptance link is unavailable', 'Ask the Rekov project contact to send you the current review link.');
    require_once $_SERVER['DOCUMENT_ROOT'] . '/includes/footer.php';
    exit();
}
if (!hash_equals((string) $round['acceptance_snapshot_hash'], hash('sha256', (string) $round['acceptance_snapshot']))) {
    http_response_code(409);
    echo guestDeadEndHtml('fa-shield-alt', 'This delivery record could not be verified', 'Contact the project team before responding.');
    require_once $_SERVER['DOCUMENT_ROOT'] . '/includes/footer.php';
    exit();
}

projectMilestoneAcceptanceViewed($round);
$open = $round['acceptance_response'] === 'pending' && empty($round['acceptance_withdrawn_at']);
$company = billingCompany();
$back = '/guest/guest_view_milestone_acceptance.php?id=' . intval($round['acceptance_id']) . '&key=' . rawurlencode((string) $round['acceptance_url_key']);
$signature_pad = [
    'id' => 'milestone',
    'name' => (string) $round['acceptance_sent_to_name'],
    'title' => '',
    'agree' => 'I confirm that I reviewed this delivery and accept it electronically for my organization.',
];
?>
<div class="container py-4">
    <div class="row justify-content-center"><div class="col-xl-10">
        <div class="d-flex justify-content-between align-items-center mb-3"><div><div class="text-body-secondary small"><?= escapeHtml($company['company_name'] ?? 'Rekov Systems') ?></div><h1 class="h3 mb-0"><?= escapeHtml($round['project_name']) ?></h1></div><span class="badge text-bg-<?= $round['acceptance_response'] === 'accepted' ? 'success' : ($round['acceptance_response'] === 'pending' ? 'warning' : 'secondary') ?>"><?= escapeHtml(rekovT(['pending' => 'Awaiting response', 'accepted' => 'Accepted', 'changes_requested' => 'Changes requested'][$round['acceptance_response']] ?? 'Unavailable')) ?></span></div>
        <div class="card mb-3"><div class="card-body itflow-paper"><?= $round['acceptance_snapshot'] ?></div></div>
        <?php if ($open) { ?>
            <div class="card mb-3"><div class="card-body"><h2 class="h5"><?= escapeHtml(rekovT('Accept the delivery')) ?></h2><p class="text-body-secondary"><?= escapeHtml(rekovT('Your electronic signature and the reviewed delivery record will be saved together.')) ?></p>
                <form action="guest_post.php" method="post" autocomplete="off"><input type="hidden" name="milestone_acceptance_id" value="<?= intval($round['acceptance_id']) ?>"><input type="hidden" name="key" value="<?= escapeHtml($round['acceptance_url_key']) ?>"><input type="hidden" name="snapshot_hash" value="<?= escapeHtml($round['acceptance_snapshot_hash']) ?>"><?php require $_SERVER['DOCUMENT_ROOT'] . '/includes/contract_signature_pad.php'; ?><button type="submit" name="accept_project_milestone" class="btn btn-success btn-lg w-100 mt-3"><?= escapeHtml(rekovT('Accept delivery')) ?></button></form>
            </div></div>
            <div class="card"><div class="card-body"><h2 class="h5"><?= escapeHtml(rekovT('Request changes')) ?></h2><form action="guest_post.php" method="post"><input type="hidden" name="milestone_acceptance_id" value="<?= intval($round['acceptance_id']) ?>"><input type="hidden" name="key" value="<?= escapeHtml($round['acceptance_url_key']) ?>"><input type="hidden" name="snapshot_hash" value="<?= escapeHtml($round['acceptance_snapshot_hash']) ?>"><label class="form-label" for="responseName"><?= escapeHtml(rekovT('Full name')) ?></label><input class="form-control mb-2" id="responseName" name="signer_name" maxlength="200" required><label class="form-label" for="responseNote"><?= escapeHtml(rekovT('Describe the changes requested')) ?></label><textarea class="form-control" id="responseNote" name="response_note" maxlength="2000" required></textarea><button type="submit" name="request_project_milestone_changes" class="btn btn-outline-primary mt-3"><?= escapeHtml(rekovT('Send change request')) ?></button></form></div></div>
        <?php } elseif ($round['acceptance_response'] === 'accepted') { ?>
            <div class="alert alert-success"><strong><?= escapeHtml($round['acceptance_client_name']) ?></strong> <?= escapeHtml(rekovT('accepted this delivery on')) ?> <?= escapeHtml(formatDate($round['acceptance_client_signed_at'])) ?>.<?php if (!empty($round['acceptance_client_title'])) { ?> · <?= escapeHtml($round['acceptance_client_title']) ?><?php } ?><?php if (!empty($round['acceptance_client_image'])) { ?><div class="mt-2"><img src="<?= escapeHtml($round['acceptance_client_image']) ?>" alt="<?= escapeHtml(rekovT('Electronic signature')) ?>" style="max-width:260px;max-height:100px"></div><?php } ?></div>
        <?php } elseif ($round['acceptance_response'] === 'changes_requested') { ?>
            <div class="alert alert-info"><strong><?= escapeHtml($round['acceptance_client_name']) ?></strong>: <?= nl2br(escapeHtml($round['acceptance_client_note'])) ?></div>
        <?php } else { ?>
            <div class="alert alert-secondary"><?= escapeHtml(rekovT('This acceptance request has been replaced or withdrawn. Ask for the current link.')) ?></div>
        <?php } ?>
    </div></div>
</div>
<?php if ($open) { ?><script src="<?= staticFileUrl('/js/signature_pad.js') ?>"></script><?php } ?>
<?php require_once $_SERVER['DOCUMENT_ROOT'] . '/includes/footer.php';
