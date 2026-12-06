<?php
/* Regression checks: Rekov Ops leaves fiscal customer delivery and issuance to JCFlow. */
function lookupUserPermission($permission) { return 2; }
require_once __DIR__ . '/../functions/billing.php';
require_once __DIR__ . '/../functions/invoice_actions.php';

$assertions = 0;
$assert = static function ($condition, $message) use (&$assertions) {
    $assertions++;
    if (!$condition) {
        fwrite(STDERR, "FAIL: $message\n");
        exit(1);
    }
};

putenv('REKOV_OPS_MANAGED=1');
$assert(billingUsesJcflowForFiscalInvoices(), 'managed deployment selects JCFlow as fiscal sender');
$assert(billingInvoiceIssue(123, 'regression-test') === [], 'internal invoice issue does not send or mark an invoice sent');
$assert(invoiceBulkCan('email') === false && invoiceBulkCan('sent') === false, 'bulk internal invoice delivery and mark-sent are disabled');

$root = dirname(__DIR__);
$billing = file_get_contents($root . '/functions/billing.php');
$recurringUpdate = file_get_contents($root . '/api/v1/recurring_invoices/update.php');
$recurringForm = file_get_contents($root . '/agent/modals/billing/billing_form.php');
$recurringPage = file_get_contents($root . '/agent/recurring_invoice.php');
$sendApi = file_get_contents($root . '/api/v1/invoices/send.php');
$markSentApi = file_get_contents($root . '/api/v1/invoices/mark_sent.php');
$post = file_get_contents($root . '/agent/post/invoice.php');
$cron = file_get_contents($root . '/cron/nightly_tasks.php');
$jcflowReconcileCron = file_get_contents($root . '/cron/jcflow_reconcile.php');
$cronRegistry = file_get_contents($root . '/includes/cron_jobs.php');
$jcflowAdmin = file_get_contents($root . '/admin/jcflow.php');
$invoiceActions = file_get_contents($root . '/functions/invoice_actions.php');
$i18n = file_get_contents($root . '/functions/rekov_i18n.php');
$recurringMigration = file_get_contents($root . '/admin/database_updates/4.4.15.php');
$recurringPost = file_get_contents($root . '/agent/post/recurring_invoice.php');
$compose = file_get_contents(dirname($root) . '/compose.yml');
$cronService = substr($compose, strpos($compose, "  cron:\n"));

$assert(str_contains($billing, '!billingUsesJcflowForFiscalInvoices()') && str_contains($billing, 'intval($row[\'recurring_invoice_auto_send\']) === 1'), 'cron skips internal auto-email in managed mode');
$assert(str_contains($billing, '// JCFlow is the only sender/issuer of customer fiscal invoices in Rekov Ops.') && str_contains(substr($billing, strpos($billing, 'function billingInvoiceIssue('), 400), 'if (billingUsesJcflowForFiscalInvoices())'), 'invoice_now cannot deliver an internal PDF or mark it sent');
$assert(str_contains($recurringUpdate, '$auto_send = billingUsesJcflowForFiscalInvoices() ? 0'), 'recurring API updates cannot re-enable auto-send');
$assert(str_contains($billing, '$auto_send = billingUsesJcflowForFiscalInvoices() ? 0'), 'recurring API create forces draft generation');
$assert(str_contains($recurringForm, 'name="auto_send" value="0"') && str_contains($recurringForm, 'name="jcflow_auto"') && str_contains($recurringForm, 'No se envía un PDF interno'), 'recurring form defaults to draft and exposes explicit JCFlow auto-issue policy');
$assert(str_contains($billing, 'recurringJcflowAutoIssue($recurring_invoice_id, $invoice_id') && str_contains($billing, 'JCFlow did not confirm the automatic issuance'), 'recurring automatic delivery records and surfaces unconfirmed outcomes');
$assert(str_contains($recurringMigration, 'recurring_invoice_jcflow_auto') && str_contains($recurringMigration, "DEFAULT 'test'") && str_contains($recurringMigration, 'DEFAULT 0'), 'new recurring JCFlow policy is test-only and approval-first by default');
$assert(str_contains($recurringPost, "jcflow_auto'] ??") && str_contains($recurringPost, "jcflow_environment'] ??") && str_contains($recurringPost, 'recurring_invoice_jcflow_environment'), 'staff can save an explicit per-schedule JCFlow mode and environment');
$assert(str_contains($cronService, 'INTERNAL_JCFLOW_API_KEY_FILE: /run/secrets/internal_jcflow_api_key') && str_contains($cronService, 'mcp_api_key') && str_contains($cronService, 'internal_jcflow_api_key]'), 'the existing ITFlow scheduler receives the private JCFlow credential needed for opted-in recurring issuance');
$assert(str_contains($cronRegistry, "'name' => 'jcflow_reconcile'") && str_contains($cronRegistry, "'interval_minutes' => 5"), 'existing ITFlow cron registry schedules safe JCFlow reconciliation every five minutes');
$assert(str_contains($jcflowReconcileCron, "'/reconcile-pending'") && str_contains($jcflowReconcileCron, "'limit' => 3") && str_contains($jcflowReconcileCron, '\'Authorization: Bearer \' . $token'), 'the scheduled job calls the authenticated bounded poll endpoint and never does issuance itself');
$assert(str_contains($jcflowAdmin, 'Los documentos que JCFlow deja en cola') && str_contains($jcflowAdmin, 'nunca vuelve a emitir un documento'), 'the billing screen explains automatic status refresh and its no-resubmission guarantee');
$assert(str_contains($recurringPage, '$auto_send && !billingUsesJcflowForFiscalInvoices()'), 'recurring UI hides the automatic delivery control');
$assert(str_contains($sendApi, 'billingUsesJcflowForFiscalInvoices() || billingFiscalLocked'), 'invoice send API blocks internal fiscal delivery');
$assert(str_contains($markSentApi, 'billingUsesJcflowForFiscalInvoices()'), 'mark-sent API blocks bypassing JCFlow');
$assert(str_contains($post, 'billingRejectInternalInvoiceDelivery($invoice_id)'), 'invoice page action blocks internal customer delivery');
$assert(str_contains($sendApi, '!billingUsesJcflowForFiscalInvoices() && $attach_pdf') && str_contains($post, '!billingUsesJcflowForFiscalInvoices() && $attach_pdf'), 'email reminders cannot attach an internal invoice PDF');
$assert(str_contains($cron, '!billingUsesJcflowForFiscalInvoices() && $reminder_rules[\'attach_pdf\']') && str_contains($invoiceActions, '!billingUsesJcflowForFiscalInvoices() && billingReminderRules()'), 'automated and bulk reminders cannot attach an internal invoice PDF');
$assert(str_contains($i18n, 'Emite la factura fiscal desde JCFlow'), 'managed delivery block has reviewed Spanish copy');

echo "$assertions JCFlow delivery guard assertions passed.\n";
