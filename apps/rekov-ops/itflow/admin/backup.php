<?php

/*
 * Maintenance > Backup. One answer at the top - backed up, one being made, the last one
 * failed, none yet - with the buttons that take one. Under it the backups on this server,
 * then the schedule and how long backups are kept. Beside them: where backups stand at a
 * glance, the key they are encrypted with, how one is restored, and the credential vault's
 * master key.
 *
 * Nothing is built here. Back up now records a Pending row and asks the dispatcher for a
 * run (backupQueue()), and cron/backup.php builds it - so while one is on its way the page
 * reloads itself (js/auto_reload.js), as Maintenance > Update does. The handlers are
 * admin/post/backup.php; the schedule's own switch and time are the Backup job's, edited
 * in the Cron page's window (modals/cron/cron_edit.php), which comes back here.
 */

// The list: newest first until a heading is clicked
$sort = "backup_created_at";
$order = "DESC";

require_once "includes/inc_all_admin.php";

$backup_key = backupEncryptionKey();
$backup_dir = backupStorageDir();
$csrf = $_SESSION['csrf_token'];

$row = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT config_enable_cron, config_cron_last_dispatch_at, config_backup_retention_days, config_backup_retention_count, config_backup_cron_type FROM settings WHERE company_id = 1"));

$config_enable_cron = intval($row['config_enable_cron']);
$cron_last_dispatch_at = $row['config_cron_last_dispatch_at'];
$config_backup_retention_days = intval($row['config_backup_retention_days']);
$config_backup_retention_count = intval($row['config_backup_retention_count']);
$config_backup_cron_type = in_array($row['config_backup_cron_type'], backupUnattendedTypes(), true) ? $row['config_backup_cron_type'] : BACKUP_TYPE_FULL;

// Same heartbeat rule as Maintenance > Cron - backups are built by the dispatcher, so
// without it the buttons below queue work that never runs
$cron_heartbeat = $cron_last_dispatch_at !== null && (time() - strtotime($cron_last_dispatch_at)) < 300;
$cron_is_running = $cron_heartbeat && $config_enable_cron === 1;

$backup_job = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT cron_job_id, cron_job_enabled, cron_job_daily_at, cron_job_last_status, cron_job_last_run_at FROM cron_jobs WHERE cron_job_name = 'backup'"));
$schedule_on = !empty($backup_job) && intval($backup_job['cron_job_enabled']) === 1;
$schedule_time = substr((string) ($backup_job['cron_job_daily_at'] ?? ''), 0, 5);
$backup_job_id = intval($backup_job['cron_job_id'] ?? 0);

// The copies of the vault's key - each agent's and API key's - and which are still in the old format (functions/security.php)
$vault = vaultCopies();
$vault_old = count($vault['users']) + count($vault['keys']);
$vault_own_current = !vaultWrapIsLegacy(getFieldById('users', $session_user_id, 'user_specific_encryption_ciphertext'));

// The newest finished backup of each kind cron can make - the vault's key isn't a backup
$latest = [];
foreach (backupUnattendedTypes() as $type) {
    $latest[$type] = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT backup_type, backup_size, backup_source, backup_created_by, backup_created_at
        FROM backups WHERE backup_status = 'Complete' AND backup_type = '$type' ORDER BY backup_created_at DESC, backup_id DESC LIMIT 1"));
}
$last_good = null;
foreach (array_filter($latest) as $candidate) {
    if (!$last_good || strtotime($candidate['backup_created_at']) > strtotime($last_good['backup_created_at'])) {
        $last_good = $candidate;
    }
}
$last_full = $latest[BACKUP_TYPE_FULL];

// A failure matters while nothing has worked since
$last_failed = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT backup_type, backup_error, backup_created_at FROM backups
    WHERE backup_status = 'Failed' AND backup_type <> '" . BACKUP_TYPE_MASTER_KEY . "' ORDER BY backup_created_at DESC, backup_id DESC LIMIT 1"));
if ($last_failed && $last_good && strtotime($last_failed['backup_created_at']) <= strtotime($last_good['backup_created_at'])) {
    $last_failed = null;
}

// What is queued or being built
$queue = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT COUNT(*) AS backups, COALESCE(SUM(backup_status = 'Running'), 0) AS started, MIN(backup_created_at) AS since, MIN(backup_type) AS type FROM backups WHERE backup_status IN ('Pending', 'Running')"));
$queued = intval($queue['backups']);
$started = intval($queue['started']) > 0;
// Waiting longer than cron takes to come round, with the Backup job not at work, is stuck -
// cron stopped, or the job died part way. The nightly job tidies it; no need to wait for that
$job_at_work = ($backup_job['cron_job_last_status'] ?? '') === 'Running' && !empty($backup_job['cron_job_last_run_at'])
    && strtotime($backup_job['cron_job_last_run_at']) > strtotime('-6 hours');
$stuck = $queued > 0 && strtotime($queue['since']) < strtotime('-10 minutes') && !$job_at_work;

$kept = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT COUNT(*) AS backups, COALESCE(SUM(backup_size), 0) AS bytes FROM backups WHERE backup_status = 'Complete'"));
$free_bytes = @disk_free_space($backup_dir);

/*
 * The one thing to say at the top. In this order, because each hides the ones after it:
 * no key to encrypt with, one on its way, a failure nothing has made up for, none at all,
 * one too old to count on, then all is well.
 */
$stale_days = 7;    // the age Debug's backup check starts warning at
if ($backup_key === '') {
    $state = 'nokey';
} elseif ($queued > 0) {
    $state = $stuck ? 'stuck' : 'working';
} elseif ($last_failed) {
    $state = 'failed';
} elseif (!$last_good) {
    $state = 'none';
} elseif (strtotime($last_good['backup_created_at']) < strtotime("-$stale_days days")) {
    $state = 'stale';
} else {
    $state = 'current';
}

$working_title = $queued === 1
    ? sprintf(rekovT('Making a %s'), backupTypeLabel((string) $queue['type']) . ($queue['type'] === BACKUP_TYPE_FULL ? '' : ' backup'))
    : sprintf(rekovT('Making %d backups'), $queued);
$hero = [
    'nokey' => ['icon' => 'fa-key', 'tone' => 'danger', 'title' => "Backups can't be made yet"],
    'working' => ['icon' => 'fa-circle-notch fa-spin', 'tone' => 'primary', 'title' => $working_title],
    'stuck' => ['icon' => 'fa-hourglass-half', 'tone' => 'warning', 'title' => $started ? 'A backup stopped part way' : ($queued === 1 ? 'A backup is waiting to be made' : "$queued backups are waiting to be made")],
    'failed' => ['icon' => 'fa-exclamation-triangle', 'tone' => 'danger', 'title' => "The last backup didn't finish"],
    'none' => ['icon' => 'fa-life-ring', 'tone' => 'warning', 'title' => 'No backup yet'],
    'stale' => ['icon' => 'fa-history', 'tone' => 'warning', 'title' => sprintf(rekovT('The last backup is %d days old'), $last_good ? floor((time() - strtotime($last_good['backup_created_at'])) / 86400) : 0)],
    'current' => ['icon' => 'fa-check', 'tone' => 'success', 'title' => sprintf(rekovT('Backed up %s'), $last_good ? timeAgo($last_good['backup_created_at']) : '')],
][$state];

// Shown once, straight after an export, then dropped - it must not survive a reload
$master_key_reveal = '';
if (!empty($_SESSION['backup_master_key_reveal'])) {
    $master_key_reveal = $_SESSION['backup_master_key_reveal'];
    unset($_SESSION['backup_master_key_reveal']);
}

// A restore - waiting for cron, being done, or how the last one went, for a week (functions/backup_restore.php)
$restore_status = backupRestoreStatus();
$restore_state = (string) ($restore_status['state'] ?? '');
if ($restore_state === 'queued' && !backupRestoreRequest()) {
    $restore_state = 'running';   // cron took the request and is about to say so
}
if ($restore_state === 'running' && !backupRestoreInProgress() && strtotime((string) ($restore_status['started'] ?? $restore_status['at'] ?? '')) < strtotime('-6 hours')) {
    $restore_state = 'lost';
}
if (in_array($restore_state, ['done', 'failed', 'cancelled'], true) && strtotime((string) ($restore_status['at'] ?? '')) < strtotime('-7 days')) {
    $restore_state = '';
}
$restore_open = intval($_GET['restore'] ?? 0);

// The page reloads while a backup or a restore is on its way - but never out from under a key shown once
$reload = ($state === 'working' || in_array($restore_state, ['queued', 'running'], true)) && $master_key_reveal === '';

// A time as "3 hours ago", with the date and time behind it
$ago = function ($datetime) {
    return '<span title="' . escapeHtml($datetime) . '">' . escapeHtml(timeAgo($datetime)) . '</span>';
};
// Who a backup is down to, from its row
$made_by = function ($backup) {
    return backupMadeBy($backup);
};
$schedule_text = $schedule_on ? sprintf(rekovT('Every night at %s'), $schedule_time) : rekovT('Off');
// A type as it reads in a sentence - "a Full Backup", "a Database Only backup"
$type_noun = function ($type) {
    return match ((string) $type) {
        BACKUP_TYPE_FULL => rekovT('Full Backup'),
        BACKUP_TYPE_DATABASE => rekovT('Database Only backup'),
        BACKUP_TYPE_MASTER_KEY => rekovT('Master Key export'),
        default => backupTypeLabel((string) $type),
    };
};

// The restore command, as this server runs it - the user that owns the files, in this folder
$install_root = dirname(__DIR__);
$file_owner = '';
if (function_exists('posix_getpwuid')) {
    $file_owner = (string) (posix_getpwuid(intval(@fileowner($install_root . '/scripts/restore_cli.php')))['name'] ?? '');
}
$shell_word = function ($word) {
    return preg_match('/^[A-Za-z0-9_\/.@%+=:,-]+$/', $word) ? $word : escapeshellarg($word);
};
$cli_command = "cd " . $shell_word($install_root) . "\n" . ($file_owner !== '' ? "sudo -u " . $shell_word($file_owner) . " " : '') . "php scripts/restore_cli.php \\\n    --file=/path/to/backup.zip";

// The list - only these sort; an unknown column would take the page down
$sortable_columns = [
    'backup_created_at' => "backup_created_at $order, backup_id $order",
    'backup_type' => "backup_type $order, backup_created_at DESC, backup_id DESC",
    'backup_size' => "backup_size $order, backup_created_at DESC, backup_id DESC",
    'backup_status' => "backup_status $order, backup_created_at DESC, backup_id DESC",
];
if (!isset($sortable_columns[$sort])) {
    $sort = 'backup_created_at';
}

$sql = mysqli_query($mysqli, "SELECT SQL_CALC_FOUND_ROWS backup_id, backup_type, backup_file_name, backup_size, backup_sha256, backup_status, backup_error,
    backup_source, backup_created_by, backup_created_at, backup_downloaded_at
    FROM backups ORDER BY {$sortable_columns[$sort]} LIMIT $record_from, $record_to");

$num_rows = mysqli_fetch_row(mysqli_query($mysqli, "SELECT FOUND_ROWS()"));


$type_looks = [
    BACKUP_TYPE_FULL => ['icon' => 'fa-box-open', 'tone' => 'itflow-asset-tone-server'],
    BACKUP_TYPE_DATABASE => ['icon' => 'fa-database', 'tone' => 'itflow-asset-tone-network'],
    BACKUP_TYPE_MASTER_KEY => ['icon' => 'fa-key', 'tone' => 'itflow-asset-tone-phone'],
];
$status_looks = [
    'Complete' => ['label' => rekovT('Backup status: Complete'), 'tone' => 'success'],
    'Pending' => ['label' => 'Queued', 'tone' => 'secondary'],
    'Running' => ['label' => 'Being made', 'tone' => 'primary'],
    'Failed' => ['label' => rekovT('Backup status: Failed'), 'tone' => 'danger'],
    'Missing' => ['label' => rekovT('Missing'), 'tone' => 'warning'],
];

?>

<?php if ($master_key_reveal !== '') { ?>
    <div class="alert alert-warning" data-backup-master-key>
        <h5 class="alert-heading"><i class="fas fa-fw fa-key me-2"></i><?= escapeHtml(rekovT('The credential vault\'s master key')) ?></h5>
        <p class="mb-2"><?= escapeHtml(rekovT('Shown this once - it is gone when the page reloads. It opens every saved credential, so keep it the way you\'d keep those.')) ?></p>
        <div class="input-group">
            <input type="text" class="form-control font-monospace" value="<?= escapeHtml($master_key_reveal) ?>" readonly aria-label="Master key">
            <button class="btn btn-dark clipboardjs" type="button" data-clipboard-text="<?= escapeHtml($master_key_reveal) ?>"><i class="far fa-fw fa-copy me-2"></i><?= escapeHtml(rekovT('Copy')) ?></button>
        </div>
    </div>
<?php } ?>

<?php if ($restore_state !== '') {
    $restore_tone = ['queued' => 'info', 'running' => 'primary', 'done' => empty($restore_status['warnings']) ? 'success' : 'warning', 'failed' => 'danger', 'lost' => 'danger', 'cancelled' => 'secondary'][$restore_state];
    $restore_icon = ['queued' => 'fa-hourglass-half', 'running' => 'fa-circle-notch fa-spin', 'done' => 'fa-check-circle', 'failed' => 'fa-exclamation-triangle', 'lost' => 'fa-exclamation-triangle', 'cancelled' => 'fa-ban'][$restore_state];
    $restore_label = (string) ($restore_status['label'] ?? 'a backup'); ?>
    <!-- A restore, and how the last one went (functions/backup_restore.php) -->
    <div class="alert alert-<?= $restore_tone ?> d-flex gap-3 align-items-start" data-backup-restore-state="<?= $restore_state ?>"<?= $reload && in_array($restore_state, ['queued', 'running'], true) ? ' data-itflow-reload-seconds="10"' : '' ?>>
        <i class="fas fa-fw <?= $restore_icon ?> mt-1" aria-hidden="true"></i>
        <div class="flex-grow-1 min-w-0">
            <?php if ($restore_state === 'queued') { ?>
                <strong><?= escapeHtml(rekovT('A restore is waiting to start')) ?></strong> - the <?= escapeHtml($restore_label) ?><?= escapeHtml(rekovT(', asked for by')) ?> <?= escapeHtml((string) ($restore_status['who'] ?? '')) ?> <?= $ago((string) ($restore_status['queued'] ?? $restore_status['at'] ?? '')) ?>.
                <?= $cron_is_running ? 'Cron starts it within a minute.' : 'Cron isn\'t running, so it starts when cron does - and not at all once ' . BACKUP_RESTORE_WAIT_MINUTES . ' minutes have gone by.' ?>
                <div class="mt-2">
                    <a class="btn btn-sm btn-light border confirm-link" href="post.php?cancel_restore=1&amp;csrf_token=<?= $csrf ?>" data-confirm-title="Cancel the restore?" data-confirm-text="Nothing is changed, and nothing is restored." data-confirm-button="Cancel it"><i class="fas fa-fw fa-ban me-1"></i><?= escapeHtml(rekovT('Cancel the Restore')) ?></a>
                </div>
            <?php } elseif ($restore_state === 'running') { ?>
                <strong><?= escapeHtml(rekovT('Restoring')) ?></strong> the <?= escapeHtml($restore_label) ?> - started <?= $ago((string) ($restore_status['started'] ?? $restore_status['at'] ?? '')) ?> <?= escapeHtml(rekovT('by')) ?> <?= escapeHtml((string) ($restore_status['who'] ?? '')) ?>.
                ITFlow is backed up as it is first, then replaced. Anyone working meanwhile may see errors, and you may be signed out - sign in again once it's done.
            <?php } elseif ($restore_state === 'lost') { ?>
                <strong><?= escapeHtml(rekovT('The last restore didn\'t say it finished.')) ?></strong> The <?= escapeHtml($restore_label) ?> was started <?= $ago((string) ($restore_status['started'] ?? $restore_status['at'] ?? '')) ?> <?= escapeHtml(rekovT('by')) ?> <?= escapeHtml((string) ($restore_status['who'] ?? '')) ?> - the Backup job may have been stopped part way.
                Check that ITFlow works, and <a href="cron.php"><?= escapeHtml(rekovT('Maintenance > Cron')) ?></a> <?= escapeHtml(rekovT('and')) ?> <a href="app_logs.php"><?= escapeHtml(rekovT('App Logs')) ?></a> <?= escapeHtml(rekovT('for what happened. The')) ?> <strong><?= escapeHtml(rekovT('Before restore')) ?></strong> <?= escapeHtml(rekovT('backup, if it\'s in the list, is ITFlow as it was.')) ?>
            <?php } else { ?>
                <strong><?= ['done' => 'Last restore', 'failed' => "The last restore didn't work", 'cancelled' => 'Last restore cancelled'][$restore_state] ?></strong>
                <span class="text-body-secondary">(<?= escapeHtml((string) ($restore_status['who'] ?? '')) ?>, <?= $ago((string) ($restore_status['at'] ?? '')) ?>)</span> -
                <?= escapeHtml((string) ($restore_status['message'] ?? '')) ?>
                <?php foreach ((array) ($restore_status['warnings'] ?? []) as $restore_warning) { ?>
                    <div class="mt-1"><i class="fas fa-fw fa-exclamation-triangle me-1"></i><?= escapeHtml((string) $restore_warning) ?></div>
                <?php } ?>
            <?php } ?>
        </div>
    </div>
<?php } ?>

<div class="row g-3">

    <div class="col-lg-8">

        <!-- Where backups stand, and the buttons that take one -->
        <div class="card mb-3" data-backup-state="<?= $state ?>">
            <div class="card-body p-4"<?= $reload ? ' data-itflow-reload-seconds="10"' : '' ?>>
                <div class="d-flex align-items-start gap-3">
                    <span class="itflow-asset-icon itflow-asset-icon-lg rounded-circle bg-<?= $hero['tone'] ?>-subtle text-<?= $hero['tone'] ?>-emphasis" aria-hidden="true"><i class="fas <?= $hero['icon'] ?>"></i></span>
                    <div class="flex-grow-1 min-w-0">
                        <h2 class="h4 mb-1"><?= escapeHtml(rekovT($hero['title'])) ?></h2>

                        <?php if ($state === 'nokey') { ?>
                            <p class="mb-0 text-body-secondary">
                                <?= escapeHtml(rekovT('Every backup is encrypted, and ITFlow couldn\'t write an encryption key to')) ?> <strong>config.php</strong>. <?= escapeHtml(rekovT('Make config.php writable by the web server\'s user and reload this page, or add this line to it yourself:')) ?>
                            </p>
                            <pre class="itflow-command bg-body-tertiary border rounded p-2 mt-2 mb-0 small"><code>$config_backup_key = '<?= escapeHtml(randomString(32)) ?>';</code></pre>

                        <?php } elseif ($state === 'working') { ?>
                            <p class="mb-0 text-body-secondary">
                                <?= escapeHtml(rekovT($started ? 'Backup creation started' : 'Backup requested')) ?> <?= $ago($queue['since']) ?>. <?= escapeHtml(rekovT('The backup is created by the background scheduler. You can leave this page; a notification will appear when it is ready.')) ?>
                            </p>

                        <?php } elseif ($state === 'stuck') { ?>
                            <p class="mb-0 text-body-secondary">
                                <?= escapeHtml(rekovT('The backup did not complete. Check the Backup job under Maintenance > Cron, remove the incomplete entry, and try again.')) ?>
                            </p>

                        <?php } elseif ($state === 'failed') { ?>
                            <p class="mb-2 text-body-secondary">
                                <?= escapeHtml($type_noun($last_failed['backup_type'])) ?> · <?= $ago($last_failed['backup_created_at']) ?><?= (string) $last_failed['backup_error'] !== '' ? ' ·' : '.' ?>
                            </p>
                            <?php if ((string) $last_failed['backup_error'] !== '') { ?>
                                <pre class="itflow-command bg-body-tertiary border rounded p-2 mb-2 small"><?= escapeHtml($last_failed['backup_error']) ?></pre>
                            <?php } ?>
                            <p class="mb-0 text-body-secondary">
                                <?= escapeHtml(rekovT('There is no successful backup yet. Fix the reported error and create another copy.')) ?>
                            </p>

                        <?php } elseif ($state === 'none') { ?>
                            <p class="mb-0 text-body-secondary">
                                <?= escapeHtml(rekovT('Take a Full Backup now - the database and everything uploaded, in one encrypted file.')) ?>
                                <?= $schedule_on ? escapeHtml(sprintf(rekovT('The schedule is enabled for %s at %s each night.'), backupTypeLabel($config_backup_cron_type), $schedule_time)) : escapeHtml(rekovT('The schedule is disabled. Turn it on below to create a backup each night.')) ?>
                            </p>

                        <?php } else { ?>
                            <p class="mb-0 text-body-secondary">
                                <?= escapeHtml(sprintf(rekovT('The most recent backup is %s (%s), created %s.'), backupTypeLabel((string) $last_good['backup_type']), backupFormatBytes($last_good['backup_size']), $made_by($last_good))) ?>
                                <?php if ($last_good['backup_type'] !== BACKUP_TYPE_FULL) { ?>
                                    <?= $last_full ? escapeHtml(sprintf(rekovT('The last successful copy was %s.'), timeAgo($last_full['backup_created_at']))) : escapeHtml(rekovT('There\'s no Full Backup yet - attachments and documents aren\'t in a Database Only one.')) ?>
                                <?php } ?>
                                <?php if ($state === 'stale') { ?>
                                    <?= $schedule_on ? escapeHtml(sprintf(rekovT('One is due every night at %s, so something is stopping it.'), $schedule_time)) : escapeHtml(rekovT('The schedule is off, so the next one is whenever you take it.')) ?>
                                <?php } else { ?>
                                    <?= $schedule_on ? escapeHtml(sprintf(rekovT('The next scheduled one is at %s.'), $schedule_time)) : escapeHtml(rekovT('The schedule is off, so the next one is whenever you take it.')) ?>
                                <?php } ?>
                            </p>
                        <?php } ?>

                        <?php if (!in_array($state, ['nokey', 'working'], true)) { ?>
                            <div class="d-flex flex-wrap gap-2 mt-3">
                                <a class="btn btn-primary" href="post.php?queue_backup=full&amp;csrf_token=<?= $csrf ?>" data-backup-now>
                                    <i class="fas fa-fw fa-box-open me-2"></i><?= escapeHtml(rekovT('Back Up Now')) ?>
                                </a>
                                <a class="btn btn-outline-secondary" href="post.php?queue_backup=database&amp;csrf_token=<?= $csrf ?>">
                                    <i class="fas fa-fw fa-database me-2"></i><?= escapeHtml(rekovT('Database Only')) ?>
                                </a>
                            </div>
                            <p class="mb-0 mt-2 small text-body-secondary">
                                <strong><?= escapeHtml(rekovT('Back Up Now')) ?></strong> <?= escapeHtml(rekovT('makes a Full Backup: the database and every uploaded file.')) ?> <strong><?= escapeHtml(rekovT('Database Only')) ?></strong> <?= escapeHtml(rekovT('is smaller and quicker, without attachments or documents.')) ?>
                            </p>
                        <?php } ?>
                    </div>
                </div>

                <?php if ($state !== 'nokey' && !$cron_is_running) { ?>
                    <div class="alert alert-warning mt-3 mb-0 small" data-backup-cron-warning>
                        <i class="fas fa-fw fa-exclamation-circle me-1"></i>
                        <?php if ($config_enable_cron !== 1) { ?>
                            <?= escapeHtml(rekovT('Cron is switched off, so no backup is made - scheduled or started here - until it\'s back on in')) ?> <a href="cron.php" class="alert-link"><?= escapeHtml(rekovT('Maintenance > Cron')) ?></a>.
                        <?php } else { ?>
                            <?= escapeHtml(rekovT('Cron hasn\'t run in the last five minutes. Backups are built by cron, not by your browser, so one started here waits until it runs. Check')) ?> <a href="cron.php" class="alert-link"><?= escapeHtml(rekovT('Maintenance > Cron')) ?></a>.
                        <?php } ?>
                    </div>
                <?php } ?>
            </div>
        </div>

        <?php if ($num_rows[0] > 0) { // with none at all, the card above has said so ?>
        <!-- The backups on this server -->
        <div class="card mb-3">
            <div class="card-header py-3">
                <h3 class="card-title"><i class="fas fa-fw fa-archive me-2"></i><?= escapeHtml(rekovT('Backups')) ?></h3>
            </div>
            <div class="table-responsive">
                <table class="table table-hover align-middle mb-0" data-backup-list>
                    <thead class="table-light text-nowrap">
                    <tr>
                        <th class="ps-3"><?= sortLink('backup_type', 'Backup') ?></th>
                        <th class="d-none d-sm-table-cell"><?= sortLink('backup_created_at', 'Made') ?></th>
                        <th class="d-none d-sm-table-cell"><?= sortLink('backup_size', 'Size') ?></th>
                        <th><?= sortLink('backup_status', 'Status') ?></th>
                        <th></th>
                    </tr>
                    </thead>
                    <tbody>
                    <?php while ($backup = mysqli_fetch_assoc($sql)) {
                        $backup_id = intval($backup['backup_id']);
                        $status = $backup['backup_status'];
                        $type_label = backupTypeLabel((string) $backup['backup_type']);
                        $type_as_noun = $type_noun($backup['backup_type']);
                        $type_look = $type_looks[$backup['backup_type']] ?? ['icon' => 'fa-file-archive', 'tone' => 'itflow-asset-tone-other'];
                        $status_look = $status_looks[$status] ?? ['label' => $status, 'tone' => 'secondary'];
                        $made_at = formatDateTime($backup['backup_created_at']);
                        $backup_path = $status === 'Complete' ? backupResolvePath((string) $backup['backup_file_name']) : false;
                        // A finished one is deleted, file and all; one still waiting is taken off the queue; the rest are only rows
                        $remove = [
                            'Complete' => ['Delete', 'Delete this backup?', "The $type_as_noun from $made_at is deleted from this server for good. A copy you've downloaded isn't touched."],
                            'Pending' => ['Take off the queue', 'Take it off the queue?', "The $type_as_noun asked for at $made_at won't be made."],
                            'Running' => ['Remove', 'Remove this backup?', "It's taken off this list, along with anything written so far."],
                        ][$status] ?? ['Remove', 'Remove it from the list?', "The $type_as_noun from $made_at is taken off this list. There is no file left to delete."];
                        ?>
                        <tr data-backup-id="<?= $backup_id ?>" data-backup-status="<?= escapeHtml($status) ?>">
                            <td class="ps-3">
                                <div class="d-flex align-items-center gap-2">
                                    <span class="itflow-asset-icon <?= $type_look['tone'] ?> d-none d-sm-inline-flex" aria-hidden="true"><i class="fas <?= $type_look['icon'] ?>"></i></span>
                                    <div class="min-w-0">
                                        <div class="fw-semibold text-nowrap"><?= escapeHtml($type_label) ?></div>
                                        <div class="small text-body-secondary text-truncate"><?= escapeHtml($made_by($backup)) ?></div>
                                        <?php // On a phone the Made column goes, and its date sits here ?>
                                        <div class="small text-body-secondary text-nowrap d-sm-none"><?= $made_at ?></div>
                                    </div>
                                </div>
                            </td>
                            <td class="text-nowrap d-none d-sm-table-cell">
                                <div><?= $made_at ?></div>
                                <div class="small text-body-secondary"><?= escapeHtml(timeAgo($backup['backup_created_at'])) ?></div>
                            </td>
                            <td class="d-none d-sm-table-cell text-nowrap"><?= $backup['backup_size'] > 0 ? escapeHtml(backupFormatBytes($backup['backup_size'])) : '<span class="text-body-secondary">-</span>' ?></td>
                            <td>
                                <span class="badge rounded-pill bg-<?= $status_look['tone'] ?>-subtle text-<?= $status_look['tone'] ?>-emphasis"><?php if ($status === 'Running') { ?><i class="fas fa-circle-notch fa-spin me-1"></i><?php } ?><?= escapeHtml($status_look['label']) ?></span>
                                <?php if ($status === 'Failed' && (string) $backup['backup_error'] !== '') { ?>
                                    <div class="small text-danger-emphasis mt-1"><?= escapeHtml($backup['backup_error']) ?></div>
                                <?php } elseif ($status === 'Missing') { ?>
                                    <div class="small text-body-secondary mt-1"><?= escapeHtml(rekovT('Its file is no longer on this server')) ?></div>
                                <?php } elseif ($status === 'Complete' && !empty($backup['backup_downloaded_at'])) { ?>
                                    <div class="small text-body-secondary mt-1" title="<?= formatDateTime($backup['backup_downloaded_at']) ?>"><i class="fas fa-fw fa-download me-1"></i><?= escapeHtml(rekovT('Downloaded')) ?> <?= escapeHtml(timeAgo($backup['backup_downloaded_at'])) ?></div>
                                <?php } ?>
                            </td>
                            <td class="text-end text-nowrap pe-3">
                                <?php if ($status === 'Complete') { ?>
                                    <a class="btn btn-sm btn-light" href="backup_download.php?backup_id=<?= $backup_id ?>&amp;csrf_token=<?= $csrf ?>" title="Download this backup">
                                        <i class="fas fa-fw fa-download"></i><span class="d-none d-md-inline ms-1"><?= escapeHtml(rekovT('Download')) ?></span>
                                    </a>
                                <?php } ?>
                                <div class="dropdown dropstart d-inline-block">
                                    <button class="btn btn-sm btn-light" title="<?= escapeHtml(rekovT('More actions')) ?>" type="button" data-bs-toggle="dropdown"><i class="fas fa-fw fa-ellipsis-v"></i></button>
                                    <div class="dropdown-menu">
                                        <?php if ($backup_path !== false) { ?>
                                            <button type="button" class="dropdown-item clipboardjs" data-clipboard-text="<?= escapeHtml($backup_path) ?>" title="For restoring it from the command line"><i class="fas fa-fw fa-terminal text-secondary me-2"></i><?= escapeHtml(rekovT('Copy Its Path on This Server')) ?></button>
                                        <?php } ?>
                                        <?php if ($status === 'Complete' && (string) $backup['backup_sha256'] !== '') { ?>
                                            <button type="button" class="dropdown-item clipboardjs" data-clipboard-text="<?= escapeHtml($backup['backup_sha256']) ?>" title="To check a copy is the same file"><i class="fas fa-fw fa-fingerprint text-secondary me-2"></i><?= escapeHtml(rekovT('Copy Its SHA-256 Checksum')) ?></button>
                                        <?php } ?>
                                        <?php if ($status === 'Complete' && $backup['backup_type'] !== BACKUP_TYPE_MASTER_KEY) { ?>
                                            <button type="button" class="dropdown-item ajax-modal" data-modal-url="modals/backup/backup_restore.php?backup_id=<?= $backup_id ?>" data-backup-restore-open="<?= $backup_id ?>">
                                                <i class="fas fa-fw fa-undo text-secondary me-2"></i><?= escapeHtml(rekovT('Restore')) ?>
                                            </button>
                                        <?php } ?>
                                        <?php if ($status === 'Complete') { ?>
                                            <div class="dropdown-divider"></div>
                                        <?php } ?>
                                        <a class="dropdown-item text-danger confirm-link" href="post.php?delete_backup=<?= $backup_id ?>&amp;csrf_token=<?= $csrf ?>"
                                            data-confirm-title="<?= escapeHtml($remove[1]) ?>" data-confirm-text="<?= escapeHtml($remove[2]) ?>" data-confirm-button="<?= $status === 'Pending' ? 'Take it off' : $remove[0] ?>">
                                            <i class="fas fa-fw fa-<?= $status === 'Pending' ? 'ban' : 'trash' ?> me-2"></i><?= $remove[0] ?>
                                        </a>
                                    </div>
                                </div>
                            </td>
                        </tr>
                    <?php } ?>
                    </tbody>
                </table>
            </div>
            <?php require_once "../includes/filter_footer.php"; ?>
        </div>
        <?php } ?>

        <!-- The schedule, and how long backups are kept -->
        <div class="card mb-3">
            <div class="card-header py-3">
                <h3 class="card-title"><i class="fas fa-fw fa-clock me-2"></i><?= escapeHtml(rekovT('Schedule and retention')) ?></h3>
            </div>
            <div class="list-group list-group-flush border-bottom">
                <div class="list-group-item d-flex flex-wrap flex-md-nowrap align-items-center gap-3 py-3<?= $schedule_on ? '' : ' bg-warning-subtle' ?>" data-backup-schedule="<?= $schedule_on ? 'on' : 'off' ?>">
                    <i class="fas fa-fw fa-<?= $schedule_on ? 'check-circle text-success' : 'pause-circle text-warning-emphasis' ?>" aria-hidden="true"></i>
                    <div class="flex-grow-1 min-w-0">
                        <?php if ($schedule_on) { ?>
                            <div class="fw-semibold"><?= escapeHtml(sprintf(rekovT('A %1$s is made every night at %2$s'), $type_noun($config_backup_cron_type), $schedule_time)) ?></div>
                            <div class="small text-body-secondary"><?= escapeHtml(rekovT('It\'s the Backup job in')) ?> <a href="cron.php"><?= escapeHtml(rekovT('Maintenance > Cron')) ?></a>.</div>
                        <?php } else { ?>
                            <div class="fw-semibold"><?= escapeHtml(rekovT('Scheduled backups are off')) ?></div>
                            <div class="small text-body-secondary"><?= escapeHtml(rekovT('Backups are only made when someone starts one here. Turn the schedule on and one is made every night')) ?><?= $schedule_time !== '' ? " at $schedule_time" : '' ?>.</div>
                        <?php } ?>
                    </div>
                    <?php if ($backup_job_id) { ?>
                        <?php // The Backup job's own switch and time (admin/post/cron.php) - both come back to this page ?>
                        <div class="d-flex gap-2 flex-shrink-0">
                            <?php if (!$schedule_on) { ?>
                                <a class="btn btn-sm btn-primary" href="post.php?enable_cron_job=<?= $backup_job_id ?>&amp;csrf_token=<?= $csrf ?>" data-backup-schedule-on>
                                    <i class="fas fa-fw fa-power-off me-1"></i><?= escapeHtml(rekovT('Turn On')) ?>
                                </a>
                            <?php } ?>
                            <button type="button" class="btn btn-sm btn-light border ajax-modal" data-modal-url="modals/cron/cron_edit.php?id=<?= $backup_job_id ?>" data-backup-schedule-edit>
                                <i class="fas fa-fw fa-clock me-1"></i><?= escapeHtml(rekovT('Change the Time')) ?>
                            </button>
                        </div>
                    <?php } ?>
                </div>
            </div>
            <div class="card-body">
                <form action="post.php" method="post" autocomplete="off">
                    <input type="hidden" name="csrf_token" value="<?= $csrf ?>">

                    <div class="row g-3">
                        <div class="col-md-4">
                            <label class="form-label" for="backupCronType"><?= escapeHtml(rekovT('The scheduled backup is a')) ?></label>
                            <div class="input-group">
                                <span class="input-group-text"><i class="fas fa-fw fa-box-open"></i></span>
                                <select class="form-select" name="config_backup_cron_type" id="backupCronType">
                                    <?php foreach (backupUnattendedTypes() as $type) { ?>
                                        <option value="<?= $type ?>" <?= $config_backup_cron_type === $type ? 'selected' : '' ?>><?= escapeHtml(backupTypeLabel($type)) ?></option>
                                    <?php } ?>
                                </select>
                            </div>
                            <div class="form-text"><?= escapeHtml(rekovT('Database Only leaves out attachments and documents.')) ?></div>
                        </div>
                        <div class="col-md-4">
                            <label class="form-label" for="backupRetentionDays"><?= escapeHtml(rekovT('Keep backups for')) ?></label>
                            <div class="input-group">
                                <span class="input-group-text"><i class="fas fa-fw fa-calendar-alt"></i></span>
                                <input type="number" class="form-control" name="config_backup_retention_days" id="backupRetentionDays" min="0" max="36500" value="<?= $config_backup_retention_days ?>">
                                <span class="input-group-text"><?= escapeHtml(rekovT('days')) ?></span>
                            </div>
                            <div class="form-text"><?= escapeHtml(rekovT('0 keeps them whatever their age.')) ?></div>
                        </div>
                        <div class="col-md-4">
                            <label class="form-label" for="backupRetentionCount"><?= escapeHtml(rekovT('Keep at most')) ?></label>
                            <div class="input-group">
                                <span class="input-group-text"><i class="fas fa-fw fa-layer-group"></i></span>
                                <input type="number" class="form-control" name="config_backup_retention_count" id="backupRetentionCount" min="1" max="100000" value="<?= $config_backup_retention_count ?>">
                                <span class="input-group-text"><?= escapeHtml(rekovT('of each type')) ?></span>
                            </div>
                            <div class="form-text"><?= escapeHtml(rekovT('The newest of each type is never removed.')) ?></div>
                        </div>
                    </div>

                    <div class="d-flex flex-wrap align-items-center gap-3 mt-3">
                        <button type="submit" name="edit_backup_settings" class="btn btn-primary"><i class="fas fa-fw fa-check me-2"></i><?= escapeHtml(rekovT('Save')) ?></button>
                        <span class="small text-body-secondary"><?= escapeHtml(rekovT('Older backups are removed by the nightly job, not by a backup itself - so one that fails never costs you the one before it.')) ?></span>
                    </div>
                </form>
            </div>
        </div>

    </div>

    <div class="col-lg-4">

        <!-- Where backups stand, at a glance -->
        <div class="card mb-3">
            <div class="card-header py-3">
                <h3 class="card-title"><i class="fas fa-fw fa-shield-alt me-2"></i><?= escapeHtml(rekovT('At a glance')) ?></h3>
            </div>
            <ul class="list-group list-group-flush small" data-backup-glance>
                <li class="list-group-item d-flex justify-content-between gap-3">
                    <span class="text-body-secondary"><?= escapeHtml(rekovT('Last Full Backup')) ?></span>
                    <span class="text-end fw-semibold"><?= $last_full ? $ago($last_full['backup_created_at']) : '<span class="text-warning-emphasis">' . escapeHtml(rekovT('No backup yet')) . '</span>' ?></span>
                </li>
                <?php if ($latest[BACKUP_TYPE_DATABASE]) { ?>
                    <li class="list-group-item d-flex justify-content-between gap-3">
                        <span class="text-body-secondary"><?= escapeHtml(rekovT('Last Database Only')) ?></span>
                        <span class="text-end fw-semibold"><?= $ago($latest[BACKUP_TYPE_DATABASE]['backup_created_at']) ?></span>
                    </li>
                <?php } ?>
                <li class="list-group-item d-flex justify-content-between gap-3">
                    <span class="text-body-secondary"><?= escapeHtml(rekovT('Schedule')) ?></span>
                    <span class="text-end">
                        <span class="fw-semibold<?= $schedule_on ? '' : ' text-warning-emphasis' ?>"><?= escapeHtml($schedule_text) ?></span>
                        <?php if ($schedule_on) { ?><span class="d-block text-body-secondary"><?= escapeHtml(backupTypeLabel($config_backup_cron_type)) ?></span><?php } ?>
                    </span>
                </li>
                <li class="list-group-item d-flex justify-content-between gap-3">
                    <span class="text-body-secondary"><?= escapeHtml(rekovT('Kept')) ?></span>
                    <span class="text-end fw-semibold"><?= $config_backup_retention_days > 0 ? $config_backup_retention_days . ' ' . escapeHtml(rekovT($config_backup_retention_days === 1 ? 'day' : 'days')) . ', ' : '' ?><?= $config_backup_retention_count ?> <?= escapeHtml(rekovT('of each type')) ?></span>
                </li>
                <li class="list-group-item d-flex justify-content-between gap-3">
                    <span class="text-body-secondary"><?= escapeHtml(rekovT('On this server')) ?></span>
                    <span class="text-end fw-semibold"><?= intval($kept['backups']) ?> backup<?= intval($kept['backups']) === 1 ? '' : 's' ?><?= intval($kept['backups']) > 0 ? ', ' . escapeHtml(backupFormatBytes($kept['bytes'])) : '' ?></span>
                </li>
                <?php if ($free_bytes !== false && $free_bytes !== null) { ?>
                    <li class="list-group-item d-flex justify-content-between gap-3">
                        <span class="text-body-secondary"><?= escapeHtml(rekovT('Free space')) ?></span>
                        <?php // Room for the next one - less than twice the last full backup is cutting it fine ?>
                        <span class="text-end fw-semibold<?= $last_full && $free_bytes < 2 * $last_full['backup_size'] ? ' text-danger-emphasis' : '' ?>"><?= escapeHtml(backupFormatBytes($free_bytes)) ?></span>
                    </li>
                <?php } ?>
                <li class="list-group-item d-flex justify-content-between gap-3">
                    <span class="text-body-secondary"><?= escapeHtml(rekovT('Cron')) ?></span>
                    <a href="cron.php" class="<?= $cron_is_running ? 'text-success-emphasis' : 'text-danger-emphasis' ?>">
                        <i class="fas fa-fw fa-<?= $cron_is_running ? 'check-circle' : 'times-circle' ?> me-1"></i><?= escapeHtml(rekovT($cron_is_running ? 'Running' : ($config_enable_cron !== 1 ? 'Switched off' : 'Not running'))) ?>
                    </a>
                </li>
                <li class="list-group-item">
                    <div class="text-body-secondary"><?= escapeHtml(rekovT('Kept in')) ?></div>
                    <code class="text-break text-body" data-backup-folder><?= escapeHtml($backup_dir) ?></code>
                    <?php if (empty($config_backup_path)) { ?>
                        <div class="text-body-secondary mt-1"><?= escapeHtml(rekovT('Inside ITFlow\'s own folder.')) ?> <code>$config_backup_path</code> <?= escapeHtml(rekovT('in config.php keeps them somewhere else - another disk, or a mounted share.')) ?></div>
                    <?php } ?>
                </li>
            </ul>
        </div>

        <!-- The key every backup is encrypted with -->
        <div class="card mb-3">
            <div class="card-header py-3">
                <h3 class="card-title"><i class="fas fa-fw fa-lock me-2"></i><?= escapeHtml(rekovT('Encryption key')) ?></h3>
            </div>
            <div class="card-body small">
                <p class="text-body-secondary"><?= escapeHtml(rekovT('Every backup is encrypted with this key, and can\'t be opened or restored without it - not by you, not by anyone.')) ?> <strong class="text-body"><?= escapeHtml(rekovT('Keep a copy somewhere other than this server.')) ?></strong></p>
                <?php if ($backup_key !== '') { ?>
                    <div class="input-group mb-2">
                        <span class="input-group-text"><i class="fas fa-fw fa-key"></i></span>
                        <input type="password" class="form-control font-monospace" data-toggle="password" value="<?= escapeHtml($backup_key) ?>" readonly autocomplete="off" aria-label="Backup encryption key" data-backup-key>
                        <span class="input-group-text"><i class="fas fa-fw fa-eye"></i></span>
                        <button class="btn btn-light border clipboardjs" type="button" title="Copy the key" data-clipboard-text="<?= escapeHtml($backup_key) ?>"><i class="far fa-fw fa-copy"></i></button>
                    </div>
                <?php } else { ?>
                    <p class="text-danger-emphasis mb-2"><i class="fas fa-fw fa-exclamation-triangle me-1"></i><?= escapeHtml(rekovT('There isn\'t one yet - config.php couldn\'t be written.')) ?></p>
                <?php } ?>
                <p class="text-body-secondary mb-0"><?= escapeHtml(rekovT('It is kept in config.php and never in the database, so a backup that gets out doesn\'t carry its own key.')) ?></p>
                <details class="mt-2">
                    <summary class="text-body-secondary"><?= escapeHtml(rekovT('Opening a backup by hand')) ?></summary>
                    <p class="text-body-secondary mt-2 mb-0"><?= escapeHtml(rekovT('A backup is an AES-256 encrypted zip.')) ?> <strong>7-Zip, WinZip, PeaZip and Keka</strong> <?= escapeHtml(rekovT('open it with this key. The')) ?> <code>unzip</code> <?= escapeHtml(rekovT('command, Windows Explorer and the macOS Archive Utility can\'t - they don\'t do AES.')) ?></p>
                </details>
            </div>
        </div>

        <!-- Development mode, for a test copy - kept in config.php, so a restore can't turn it off (functions/dev_mode.php) -->
        <?php $dev_on = devModeOn(); $dev_mail_to = devModeMailTo(); ?>
        <div class="card mb-3<?= $dev_on ? ' border-danger' : '' ?>" id="dev-mode" data-dev-mode-card="<?= $dev_on ? 'on' : 'off' ?>">
            <div class="card-header py-3">
                <h3 class="card-title"><i class="fas fa-fw fa-flask me-2"></i><?= escapeHtml(rekovT('Development mode')) ?>
                    <span class="badge rounded-pill <?= $dev_on ? 'text-bg-danger' : 'text-bg-secondary' ?> ms-1"><?= $dev_on ? 'On' : 'Off' ?></span>
                </h3>
            </div>
            <div class="card-body small">
                <p class="text-body-secondary"><?= escapeHtml(rekovT('Development mode sends all email to the test inbox and turns off texts, the ticket mailbox, AI triage, Stripe, log forwarding, and manager check-ins. Enable it before restoring a production backup. Never enable it in production.')) ?></p>
                <?php if ($dev_on && $dev_mail_to === '') { ?>
                    <p class="text-warning-emphasis"><i class="fas fa-fw fa-exclamation-triangle me-1"></i><?= escapeHtml(rekovT('There\'s no test inbox, so no email is sent at all.')) ?></p>
                <?php } ?>
                <?php if (devModeConfigWritable()) { ?>
                    <form action="post.php" method="post" autocomplete="off">
                        <input type="hidden" name="csrf_token" value="<?= $_SESSION['csrf_token'] ?>">
                        <div class="form-check form-switch mb-2">
                            <input class="form-check-input" type="checkbox" role="switch" id="devMode" name="dev_mode" value="1" <?= $dev_on ? 'checked' : '' ?>>
                            <label class="form-check-label" for="devMode"><?= escapeHtml(rekovT('Development mode')) ?></label>
                        </div>
                        <label class="form-label" for="devMailTo"><?= escapeHtml(rekovT('Test inbox')) ?></label>
                        <div class="input-group">
                            <span class="input-group-text"><i class="fas fa-fw fa-envelope"></i></span>
                            <input type="email" class="form-control" id="devMailTo" name="dev_mail_to" maxlength="200" placeholder="dev@yourcompany.com" value="<?= escapeHtml($dev_mail_to) ?>">
                        </div>
                        <div class="form-text"><?= escapeHtml(rekovT('Every email goes here, with who it was for at the front of its subject.')) ?></div>
                        <button type="submit" name="edit_dev_mode" class="btn btn-sm btn-primary mt-3"><i class="fas fa-fw fa-check me-1"></i><?= escapeHtml(rekovT('Save')) ?></button>
                    </form>
                <?php } else { ?>
                    <p class="text-body-secondary mb-1"><?= escapeHtml(rekovT('config.php cannot be written here. To change Development mode, update the following lines on the server:')) ?></p>
                    <pre class="itflow-command bg-body-tertiary border rounded p-2 mb-0"><code>$config_dev_mode = <?= $dev_on ? 'false' : 'true' ?>;
$config_dev_mail_to = '<?= escapeHtml($dev_mail_to !== '' ? $dev_mail_to : 'dev@yourcompany.com') ?>';</code></pre>
                <?php } ?>
            </div>
        </div>

        <!-- Restoring - a backup in the list, one uploaded, or from the command line (functions/backup_restore.php) -->
        <div class="card mb-3" id="restoring">
            <div class="card-header py-3">
                <h3 class="card-title"><i class="fas fa-fw fa-undo me-2"></i><?= escapeHtml(rekovT('Restoring')) ?></h3>
            </div>
            <div class="card-body small">
                <p class="text-body-secondary"><?= escapeHtml(rekovT('Restoring temporarily replaces the database and uploaded files. ITFlow first creates a safety backup. Other users may see errors or need to sign in again while the restore runs.')) ?> <?= escapeHtml(rekovT('Select Restore from a backup menu or upload a backup from another ITFlow. The safety copy is named Before restore and lets you undo the restore.')) ?></p>
                <form action="post.php" method="post" enctype="multipart/form-data" autocomplete="off" data-backup-upload data-max="<?= BACKUP_RESTORE_MAX_BYTES ?>">
                    <input type="hidden" name="csrf_token" value="<?= $csrf ?>">
                    <label class="form-label" for="backupUploadFile"><?= escapeHtml(rekovT('Upload a backup to restore')) ?></label>
                    <div class="input-group mb-2">
                        <span class="input-group-text"><i class="fas fa-fw fa-file-archive"></i></span>
                        <input type="file" class="form-control" name="backup_file" id="backupUploadFile" accept=".zip,application/zip" required>
                    </div>
                    <div class="input-group">
                        <span class="input-group-text"><i class="fas fa-fw fa-key"></i></span>
                        <input type="password" class="form-control" data-toggle="password" name="restore_key" placeholder="Its key, if from another ITFlow" autocomplete="off" aria-label="<?= escapeHtml(rekovT('Its encryption key')) ?>">
                        <span class="input-group-text"><i class="fas fa-fw fa-eye"></i></span>
                    </div>
                    <div class="form-text">Up to <?= escapeHtml(backupFormatBytes(BACKUP_RESTORE_MAX_BYTES)) ?>. It joins the list as Uploaded, and its Restore window opens. A restore needs free space of about three times the backup's size.</div>
                    <button type="submit" name="backup_upload" class="btn btn-sm btn-light border mt-2" data-backup-upload-button><i class="fas fa-fw fa-upload me-1"></i><?= escapeHtml(rekovT('Upload')) ?></button>
                    <div class="mt-2" data-backup-upload-progress hidden>
                        <div class="progress" role="progressbar" aria-label="<?= escapeHtml(rekovT('Upload')) ?>"><div class="progress-bar progress-bar-striped progress-bar-animated" style="width: 0%"></div></div>
                        <div class="text-body-secondary mt-1" data-backup-upload-text></div>
                    </div>
                </form>
                <details class="mt-3">
                    <summary class="text-body-secondary"><?= escapeHtml(rekovT('From the command line')) ?></summary>
                    <div class="position-relative mt-2">
                        <pre class="itflow-command bg-body-tertiary border rounded p-2 pe-5 mb-2"><code><?= escapeHtml($cli_command) ?></code></pre>
                        <button type="button" class="btn btn-sm btn-link position-absolute top-0 end-0 clipboardjs" title="Copy" data-clipboard-text="<?= escapeHtml($cli_command) ?>"><i class="far fa-copy"></i></button>
                    </div>
                    <p class="text-body-secondary mb-0"><?= escapeHtml(rekovT('For a backup of any size, or when cron isn\'t running. Add')) ?> <code>--inspect</code> <?= escapeHtml(rekovT('to see what\'s in one without changing anything, and')) ?> <code>--key=</code> <?= escapeHtml(rekovT('for a backup from another server, which needs that server\'s key.')) ?> <?= escapeHtml(rekovT('A backup\'s menu copies its path. On a new server, the setup wizard at')) ?> <code>/setup</code> <?= escapeHtml(rekovT('offers to restore a backup before the first user exists.')) ?></p>
                </details>
            </div>
        </div>

        <!-- The credential vault's own key - not part of a backup, and rarely needed -->
        <div class="card mb-3">
            <div class="card-header py-3">
                <h3 class="card-title"><i class="fas fa-fw fa-key me-2"></i><?= escapeHtml(rekovT('Credential vault key')) ?></h3>
            </div>
            <div class="card-body small">
                <p class="text-body-secondary"><?= escapeHtml(rekovT('The master key that opens every saved credential. A restore brings the vault back by itself, as long as one user still knows their password - this is for when none does.')) ?></p>
                <button type="button" class="btn btn-sm btn-light border ajax-modal" data-modal-url="modals/backup/backup_master_key.php" data-backup-master-key-export>
                    <i class="fas fa-fw fa-key me-2"></i><?= escapeHtml(rekovT('Export the Master Key')) ?>
                </button>

                <hr>
                <h4 class="h6 mb-2"><i class="fas fa-fw fa-user-lock me-1 text-body-secondary"></i><?= escapeHtml(rekovT('Copies of the key')) ?></h4>
                <p class="text-body-secondary mb-2"><?= escapeHtml(rekovT('Each agent and each API key with access to credentials has its own copy, sealed under its password with AES-256.')) ?>
                    <?= escapeHtml(sprintf(rekovT('%1$d of %2$d use the current protection.'), intval($vault['current']), intval($vault['total']))) ?>
                    <?php if ($vault_old) { ?><?= escapeHtml(rekovT('The rest are sealed the weaker way from before, and move on by themselves - an agent\'s the next time they sign in, an API key\'s on its next call that reads credentials.')) ?><?php } ?>
                </p>
                <?php if ($vault_old) { ?>
                    <ul class="list-unstyled mb-2" data-vault-old>
                        <?php foreach ($vault['users'] as $vault_user) { ?>
                            <li><i class="fas fa-fw fa-user text-body-secondary me-1"></i><?= escapeHtml($vault_user['user_name']) ?> <span class="text-body-secondary"><?= escapeHtml($vault_user['user_email']) ?></span></li>
                        <?php } ?>
                        <?php foreach ($vault['keys'] as $vault_key) { ?>
                            <li><i class="fas fa-fw fa-key text-body-secondary me-1"></i><?= escapeHtml($vault_key['api_key_name']) ?> <span class="text-body-secondary"><?= escapeHtml(rekovT('API key')) ?></span></li>
                        <?php } ?>
                    </ul>
                    <?php if ($vault_own_current) { ?>
                        <a class="btn btn-sm btn-outline-danger confirm-link" href="post.php?retire_old_vault_copies=1&amp;csrf_token=<?= $csrf ?>" data-confirm-title="<?= escapeHtml(rekovT('Retire the old copies?')) ?>"
                            data-confirm-text="<?= escapeHtml(sprintf(rekovT('%1$d old credential copies will stop opening the vault. An agent gets a new one when an admin resets their password; an API key has to be made again to read credentials.'), intval($vault_old))) ?>" data-confirm-button="<?= escapeHtml(rekovT('Retire them')) ?>">
                            <i class="fas fa-fw fa-user-slash me-1"></i><?= escapeHtml(rekovT('Retire the Old Copies')) ?>
                        </a>
                    <?php } ?>
                <?php } ?>
            </div>
        </div>

    </div>

</div>

<?php if ($restore_open) { ?>
    <button type="button" class="d-none ajax-modal" data-modal-url="modals/backup/backup_restore.php?backup_id=<?= $restore_open ?>" data-backup-restore-autoopen></button>
<?php } ?>

<script src="<?= staticFileUrl('/js/auto_reload.js') ?>"></script>
<script src="<?= staticFileUrl('/js/backup_restore.js') ?>"></script>

<?php
require_once "../includes/footer.php";
