<?php
/* Regression checks: managed Rekov Ops code is updated only by its unified deployment pipeline. */
$root = dirname(__DIR__);
$app = file_get_contents($root . '/functions/app.php');
$updateCheck = file_get_contents($root . '/cron/update_check.php');
$appUpdate = file_get_contents($root . '/cron/app_update.php');
$admin = file_get_contents($root . '/admin/update.php');
$adminPost = file_get_contents($root . '/admin/post/update.php');
$cli = file_get_contents($root . '/scripts/update_cli.php');
$cronJobs = file_get_contents($root . '/includes/cron_jobs.php');

$assertions = 0;
$assert = static function ($condition, $message) use (&$assertions) {
    $assertions++;
    if (!$condition) {
        fwrite(STDERR, "FAIL: $message\n");
        exit(1);
    }
};

$checkFunction = substr($app, strpos($app, 'function checkForUpdates()'), 10000);
$assert(strpos($checkFunction, "getenv('REKOV_OPS_MANAGED') === '1'") < strpos($checkFunction, 'exec("git fetch'), 'shared update-check helper returns before git fetch in managed mode');
$assert(str_contains($updateCheck, "getenv('REKOV_OPS_MANAGED') === '1'") && strpos($updateCheck, "getenv('REKOV_OPS_MANAGED') === '1'") < strpos($updateCheck, 'checkForUpdates()'), 'scheduled upstream checks stop before running');
$assert(str_contains($appUpdate, "getenv('REKOV_OPS_MANAGED') === '1'") && strpos($appUpdate, "getenv('REKOV_OPS_MANAGED') === '1'") < strpos($appUpdate, '$app_update_script = realpath'), 'scheduled upstream app updates stop before invoking the updater');
$assert(str_contains($admin, "getenv('REKOV_OPS_MANAGED') === '1'") && strpos($admin, "getenv('REKOV_OPS_MANAGED') === '1'") < strpos($admin, 'database_version.php'), 'admin update page exits through managed deployment notice');
$assert(str_contains($adminPost, "managedLocks()['updates']"), 'admin POST actions enforce managed update policy');
$assert(str_contains($cli, "getenv('REKOV_OPS_MANAGED') === '1'") && str_contains($cli, '!in_array(\'--update_db\', $arguments, true)'), 'CLI updater refuses application updates while retaining database-only migrations');
$assert(str_contains($cronJobs, 'Desactivado en Rekov Ops. El flujo de despliegue del repositorio unificado valida y publica las versiones.') && str_contains($cronJobs, 'Desactivado en Rekov Ops. Las versiones de la aplicación se publican mediante el flujo de despliegue del repositorio unificado.'), 'scheduled-task descriptions explain in Spanish that managed release jobs are disabled');

echo "$assertions managed update boundary assertions passed.\n";
