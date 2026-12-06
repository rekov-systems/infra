<?php

require_once "includes/inc_all_admin.php";
require_once __DIR__ . '/../functions/colombia_withholding.php';

$page_title = rekovT('JCFlow DIAN');
$api_url = rtrim((string) (getenv('REKOV_OPS_MCP_INTERNAL_URL') ?: 'http://mcp:8700/internal/jcflow'), '/');
$token = trim((string) getenv('INTERNAL_JCFLOW_API_KEY'));
$result = null;
$error = '';
$invoice_id = intval($_POST['invoice_id'] ?? $_GET['invoice_id'] ?? 0);
$credit_invoice_id = intval($_POST['credit_invoice_id'] ?? $_GET['credit_invoice_id'] ?? 0);
$support_expense_id = intval($_POST['support_expense_id'] ?? $_GET['support_expense_id'] ?? 0);
$adjust_expense_id = intval($_POST['adjust_expense_id'] ?? $_GET['adjust_expense_id'] ?? 0);
$posted_environment = $_POST['environment'] ?? 'test';
$environment = in_array($posted_environment, ['test', 'production'], true) ? $posted_environment : 'test';
$document_type = 1;
$action = (string) ($_POST['action'] ?? '');
$settings = null;
$issuances = [];
$adjustments = [];
$withholding_rules = [];
$withholding_rules_result = mysqli_query($mysqli, "SELECT rule_id, rule_name, rule_key, rule_version, rule_type, jcflow_support_code, rate_percent, minimum_base_uvt, municipality_code, valid_from, valid_to FROM colombia_withholding_rules WHERE status='approved' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND jcflow_support_code IN ('07','05') ORDER BY rule_type, rule_name, rule_version DESC");
if ($withholding_rules_result) while ($withholding_rule = mysqli_fetch_assoc($withholding_rules_result)) $withholding_rules[] = $withholding_rule;
$draft_invoices = mysqli_query($mysqli, "SELECT invoice_id, invoice_prefix, invoice_number, invoice_scope, invoice_amount, invoice_currency_code, client_name FROM invoices JOIN clients ON clients.client_id = invoices.invoice_client_id WHERE invoice_status = 'Draft' ORDER BY invoice_created_at DESC, invoice_id DESC LIMIT 500");
$creditable_invoices = mysqli_query($mysqli, "SELECT invoice_id, invoice_prefix, invoice_number, invoice_scope, invoice_amount, invoice_currency_code, invoice_jcflow_document_id, invoice_jcflow_status, client_name FROM invoices JOIN clients ON clients.client_id = invoices.invoice_client_id WHERE invoice_status = 'Sent' AND invoice_jcflow_document_id > 0 AND invoice_jcflow_status LIKE '%Acept%' ORDER BY invoice_date DESC, invoice_id DESC LIMIT 500");
$support_expenses = mysqli_query($mysqli, "SELECT e.expense_id, e.expense_description, e.expense_amount, e.expense_date, e.expense_currency_code, e.expense_reference, e.expense_jcflow_document_id, e.expense_jcflow_prefix, e.expense_jcflow_number, e.expense_jcflow_status, v.vendor_name FROM expenses e JOIN vendors v ON v.vendor_id = e.expense_vendor_id WHERE e.expense_client_id = 0 AND e.expense_vendor_id > 0 AND e.expense_archived_at IS NULL AND COALESCE(e.expense_refund_of_id, 0) = 0 AND e.expense_amount > 0 AND e.expense_tax_amount = 0 AND e.expense_currency_code = 'COP' AND v.vendor_archived_at IS NULL AND v.vendor_invoice_obligation = 'not_obligated' AND v.vendor_fiscal_reviewed_at IS NOT NULL AND COALESCE(v.vendor_invoice_obligation_basis, '') <> '' AND (COALESCE(e.expense_jcflow_document_id, 0) = 0 OR e.expense_id = $support_expense_id) ORDER BY e.expense_date DESC, e.expense_id DESC LIMIT 500");
$adjustable_support_expenses = mysqli_query($mysqli, "SELECT e.expense_id, e.expense_description, e.expense_amount, e.expense_date, e.expense_jcflow_document_id, e.expense_jcflow_prefix, e.expense_jcflow_number, e.expense_jcflow_status, e.expense_jcflow_environment, v.vendor_name FROM expenses e JOIN vendors v ON v.vendor_id = e.expense_vendor_id WHERE e.expense_client_id = 0 AND e.expense_jcflow_document_id > 0 AND e.expense_jcflow_status LIKE '%Acept%' AND e.expense_archived_at IS NULL AND v.vendor_archived_at IS NULL AND (e.expense_id = $adjust_expense_id OR $adjust_expense_id = 0) ORDER BY e.expense_date DESC, e.expense_id DESC LIMIT 500");

function rekovJcflowPost(string $url, string $token, array $payload, string $method = 'POST'): array
{
    $curl = curl_init($url);
    $options = [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 90,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $token],
    ];
    if ($method !== 'GET') {
        $options[CURLOPT_POSTFIELDS] = json_encode($payload, JSON_THROW_ON_ERROR);
    }
    curl_setopt_array($curl, $options);
    $body = curl_exec($curl);
    $status = intval(curl_getinfo($curl, CURLINFO_RESPONSE_CODE));
    $curl_error = curl_error($curl);
    curl_close($curl);
    if ($body === false || $curl_error !== '') {
        throw new RuntimeException(rekovT('The internal JCFlow module is unavailable.'));
    }
    $decoded = json_decode($body, true);
    if (!is_array($decoded)) {
        throw new RuntimeException(rekovT('The JCFlow module returned an invalid response.'));
    }
    if ($status < 200 || $status >= 300) {
        throw new RuntimeException(rekovT((string) ($decoded['error'] ?? 'JCFlow request failed.')));
    }
    return $decoded;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    validateCSRFToken();
    try {
        if ($token === '') {
            throw new RuntimeException(rekovT('Internal JCFlow integration credentials are not configured.'));
        }
        if ($action === 'save_credentials') {
            $settings = rekovJcflowPost($api_url . '/settings', $token, [
                'test_api_key' => trim((string) ($_POST['test_api_key'] ?? '')),
                'production_api_key' => trim((string) ($_POST['production_api_key'] ?? '')),
            ]);
        } elseif ($action === 'save_production_gate') {
            $settings = rekovJcflowPost($api_url . '/settings', $token, [
                'production_release_confirmed' => (string) ($_POST['production_release_confirmed'] ?? '0'),
                'production_test_passed' => (string) ($_POST['production_test_passed'] ?? '0'),
                'production_release_confirmation' => trim((string) ($_POST['production_release_confirmation'] ?? '')),
            ]);
        } elseif (str_starts_with($action, 'credit_')) {
            $creditParams = [
                'invoice_id' => $credit_invoice_id,
                'document_type' => 4,
                'environment' => $environment,
                'reason_code' => '2',
                'reason' => trim((string) ($_POST['credit_reason'] ?? '')),
            ];
            if ($action === 'credit_preview') {
                $result = rekovJcflowPost($api_url . '/issue', $token, $creditParams + ['confirm_issue' => false]);
                $_SESSION['rekov_jcflow_credit_preview'] = hash('sha256', json_encode($creditParams));
            } elseif ($action === 'credit_issue') {
                if (!hash_equals((string) ($_SESSION['rekov_jcflow_credit_preview'] ?? ''), hash('sha256', json_encode($creditParams)))) {
                    throw new RuntimeException('Vuelve a previsualizar esta nota crédito exacta antes de confirmar.');
                }
                $confirmation = $environment === 'production' ? 'ANULAR FACTURA EN PRODUCCIÓN' : 'ANULAR FACTURA EN PRUEBAS';
                if (!hash_equals($confirmation, (string) ($_POST['confirmation'] ?? ''))) {
                    throw new RuntimeException('Escribe la frase de confirmación indicada para emitir la nota crédito.');
                }
                $result = rekovJcflowPost($api_url . '/issue', $token, $creditParams + ['confirm_issue' => true]);
                unset($_SESSION['rekov_jcflow_credit_preview']);
            } elseif ($action === 'credit_status') {
                $result = rekovJcflowPost($api_url . '/status', $token, [
                    'invoice_id' => $credit_invoice_id, 'environment' => $environment, 'document_type' => 4,
                ]);
            } elseif ($action === 'credit_history') {
                $history = rekovJcflowPost($api_url . '/issuances', $token, [
                    'invoice_id' => $credit_invoice_id, 'environment' => $environment,
                ]);
                $issuances = array_values(array_filter($history['issuances'] ?? [], static fn($row) => intval($row['document_type'] ?? 0) === 4));
            } else {
                throw new RuntimeException('Elige previsualizar, emitir o consultar el estado de la nota crédito.');
            }
        } elseif (str_starts_with($action, 'support_adjust_')) {
            $adjustParams = [
                'expense_id' => $adjust_expense_id,
                'environment' => $environment,
                'concept' => (string) ($_POST['adjustment_concept'] ?? ''),
                'reason' => trim((string) ($_POST['adjustment_reason'] ?? '')),
            ];
            $adjustUrl = $api_url . '/support/adjustment';
            if ($action === 'support_adjust_preview') {
                $result = rekovJcflowPost($adjustUrl, $token, $adjustParams);
                $_SESSION['rekov_jcflow_adjust_preview'] = hash('sha256', json_encode($adjustParams));
            } elseif ($action === 'support_adjust_issue') {
                $expected = hash('sha256', json_encode($adjustParams));
                if (!hash_equals((string) ($_SESSION['rekov_jcflow_adjust_preview'] ?? ''), $expected)) {
                    throw new RuntimeException('Vuelve a previsualizar este ajuste exacto antes de confirmarlo.');
                }
                $confirmation = $environment === 'production' ? 'AJUSTAR DOCUMENTO SOPORTE EN PRODUCCIÓN' : 'AJUSTAR DOCUMENTO SOPORTE EN PRUEBAS';
                if (!hash_equals($confirmation, (string) ($_POST['confirmation'] ?? ''))) {
                    throw new RuntimeException('Escribe la frase de confirmación indicada para emitir la nota.');
                }
                $result = rekovJcflowPost($adjustUrl, $token, $adjustParams + ['confirm_issue' => true]);
                unset($_SESSION['rekov_jcflow_adjust_preview']);
            } elseif ($action === 'support_adjust_history') {
                $history = rekovJcflowPost($api_url . '/support/adjustments', $token, [
                    'expense_id' => $adjust_expense_id, 'environment' => $environment,
                ]);
                $adjustments = is_array($history['adjustments'] ?? null) ? $history['adjustments'] : [];
            } else {
                throw new RuntimeException('Elige previsualizar, emitir o consultar el historial del ajuste.');
            }
        } elseif (str_starts_with($action, 'support_')) {
            $supportParams = [
                'expense_id' => $support_expense_id,
                'environment' => $environment,
                'payment_form' => (string) ($_POST['payment_form'] ?? '1'),
                'payment_method' => (string) ($_POST['payment_method'] ?? '10'),
                'retentions' => [],
                'no_retention_confirmed' => isset($_POST['no_retention_confirmed']),
            ];
            $withholdingAudit = [];
            if (in_array($action, ['support_preview', 'support_issue'], true)) {
                $withholding_date = trim((string) ($_POST['withholding_date'] ?? ''));
                $withholding_municipality = trim((string) ($_POST['withholding_municipality_code'] ?? ''));
                $selectedExpense = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT expense_amount FROM expenses WHERE expense_id=" . intval($support_expense_id) . " AND expense_client_id=0 LIMIT 1"));
                if (!$selectedExpense) throw new RuntimeException('No se encontró el gasto seleccionado.');
                $withholdingBase = (float) $selectedExpense['expense_amount'];
                $hasSelectedRule = intval($_POST['retention_rule_07'] ?? 0) > 0 || intval($_POST['retention_rule_05'] ?? 0) > 0;
                $uvtRow = null;
                if ($hasSelectedRule) {
                    $uvtYear = intval(substr($withholding_date, 0, 4));
                    $uvtResult = mysqli_query($mysqli, "SELECT uvt_value FROM colombia_uvt_values WHERE tax_year=$uvtYear AND legal_status='enacted' AND valid_from <= '" . escapeSql($withholding_date) . "' AND valid_to >= '" . escapeSql($withholding_date) . "' LIMIT 1");
                    $uvtRow = $uvtResult ? mysqli_fetch_assoc($uvtResult) : null;
                    if (!$uvtRow) throw new RuntimeException('No hay un valor UVT oficial registrado para la fecha de retención seleccionada.');
                }
                foreach (['07' => 'retefuente', '05' => 'reteica'] as $retentionCode => $expectedType) {
                    $selectedRuleId = intval($_POST['retention_rule_' . $retentionCode] ?? 0);
                    if ($selectedRuleId < 1) continue;
                    $ruleResult = mysqli_query($mysqli, "SELECT * FROM colombia_withholding_rules WHERE rule_id=$selectedRuleId LIMIT 1");
                    $rule = $ruleResult ? mysqli_fetch_assoc($ruleResult) : null;
                    if (!$rule || $rule['rule_type'] !== $expectedType || $rule['jcflow_support_code'] !== $retentionCode) {
                        throw new RuntimeException('La regla elegida no corresponde al tipo de retención admitido por el endpoint de JCFlow.');
                    }
                    $calculation = colombiaWithholdingCalculate($rule, $withholding_date, $withholdingBase, (float)$uvtRow['uvt_value'], $withholding_municipality ?: null);
                    $withholdingAudit[] = $calculation + ['rule_name' => $rule['rule_name'], 'municipality_code' => $rule['municipality_code'], 'uvt_cop' => (float)$uvtRow['uvt_value'], 'valid_from' => $rule['valid_from'], 'valid_to' => $rule['valid_to'], 'jcflow_support_code' => $rule['jcflow_support_code']];
                    if ($calculation['applies']) {
                        $supportParams['retentions'][] = [
                            'tipo' => $retentionCode,
                            'porcentaje' => (string)$calculation['rate_percent'],
                            'base' => (string)$calculation['base_cop'],
                        ];
                    }
                }
                $supportParams['rule_provenance'] = $withholdingAudit;
                if ($hasSelectedRule) {
                    logAudit('Documento soporte JCFlow', $action === 'support_preview' ? 'Previsualizar retenciones' : 'Emitir con retenciones', json_encode([
                        'gasto_id' => $support_expense_id, 'ambiente' => $environment, 'fecha' => $withholding_date,
                        'municipio' => $withholding_municipality, 'uvt_cop' => (float)$uvtRow['uvt_value'],
                        'reglas' => $withholdingAudit,
                    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 0, $support_expense_id);
                }
            }
            $supportUrl = $api_url . '/support/issue';
            if ($action === 'support_preview') {
                $result = rekovJcflowPost($supportUrl, $token, $supportParams);
                $_SESSION['rekov_jcflow_support_preview'] = hash('sha256', json_encode($supportParams));
            } elseif ($action === 'support_issue') {
                $expected = hash('sha256', json_encode($supportParams));
                if (!hash_equals((string) ($_SESSION['rekov_jcflow_support_preview'] ?? ''), $expected)) {
                    throw new RuntimeException(rekovT('Preview this exact supplier expense again before confirming issuance.'));
                }
                $confirmation = $environment === 'production' ? 'EMITIR DOCUMENTO SOPORTE EN PRODUCCIÓN' : 'EMITIR DOCUMENTO SOPORTE EN PRUEBAS';
                if (!hash_equals($confirmation, (string) ($_POST['confirmation'] ?? ''))) {
                    throw new RuntimeException(rekovT('Type the displayed confirmation phrase to issue this document.'));
                }
                $result = rekovJcflowPost($supportUrl, $token, $supportParams + ['confirm_issue' => true]);
                unset($_SESSION['rekov_jcflow_support_preview']);
            } elseif ($action === 'support_history') {
                $history = rekovJcflowPost($api_url . '/support/issuances', $token, [
                    'expense_id' => $support_expense_id, 'environment' => $environment,
                ]);
                $issuances = is_array($history['issuances'] ?? null) ? $history['issuances'] : [];
            } elseif ($action === 'support_status') {
                $result = rekovJcflowPost($api_url . '/support/status', $token, [
                    'expense_id' => $support_expense_id, 'environment' => $environment,
                ]);
            } else {
                throw new RuntimeException(rekovT('Choose preview, issue, or history for the supplier support document.'));
            }
        } else {
        if ($invoice_id < 1) {
            throw new RuntimeException(rekovT('Enter a valid ITFlow invoice ID.'));
        }
        $params = [
            'invoice_id' => $invoice_id,
            'environment' => $environment,
            'document_type' => $document_type,
        ];
        if ($action === 'preview') {
            $result = rekovJcflowPost($api_url . '/issue', $token, $params + ['confirm_issue' => false]);
            $_SESSION['rekov_jcflow_preview'] = hash('sha256', json_encode($params));
        } elseif ($action === 'issue') {
            $expected = hash('sha256', json_encode($params));
            if (!hash_equals((string) ($_SESSION['rekov_jcflow_preview'] ?? ''), $expected)) {
                throw new RuntimeException(rekovT('Preview this exact draft again before confirming issuance.'));
            }
            $confirmation = $environment === 'production' ? 'EMITIR EN PRODUCCIÓN' : 'EMITIR EN PRUEBAS';
            if (!hash_equals($confirmation, (string) ($_POST['confirmation'] ?? ''))) {
                throw new RuntimeException(rekovT('Type the displayed confirmation phrase to issue this document.'));
            }
            $result = rekovJcflowPost($api_url . '/issue', $token, $params + ['confirm_issue' => true]);
            unset($_SESSION['rekov_jcflow_preview']);
        } elseif ($action === 'status') {
            $result = rekovJcflowPost($api_url . '/status', $token, [
                'invoice_id' => $invoice_id,
                'environment' => $environment,
                'document_type' => $document_type,
            ]);
        } elseif ($action === 'history') {
            $history = rekovJcflowPost($api_url . '/issuances', $token, [
                'invoice_id' => $invoice_id,
                'environment' => $environment,
            ]);
            $issuances = is_array($history['issuances'] ?? null) ? $history['issuances'] : [];
        } else {
            throw new RuntimeException(rekovT('Choose preview, issue, check status, or history.'));
        }
        }
    } catch (Throwable $exception) {
        $error = $exception->getMessage();
    }
}

if ($settings === null) {
    try {
        if ($token !== '') {
            $settings = rekovJcflowPost($api_url . '/settings', $token, [], 'GET');
        }
    } catch (Throwable $exception) {
        if ($error === '') $error = $exception->getMessage();
    }
}
?>
<div class="container-fluid">
  <div class="row"><div class="col-12">
    <div class="card card-dark">
      <div class="card-header d-flex align-items-center"><h3 class="card-title mb-0">JCFlow · Facturación electrónica DIAN</h3><a class="btn btn-sm btn-outline-secondary ms-auto" href="colombia_withholding_rules.php">Reglas de retención</a></div>
      <div class="card-body">
        <p>Emite desde un borrador de ITFlow. Elige el ambiente; la emisión real requiere revisar la vista previa y escribir la frase de confirmación.</p>
        <div class="alert alert-info py-2">Los documentos que JCFlow deja en cola, esperando respuesta o en recuperación se consultan automáticamente cada cinco minutos. El proceso actualiza el estado DIAN y adjunta los archivos disponibles; nunca vuelve a emitir un documento.</div>
        <?php if ($error !== '') { ?><div class="alert alert-danger"><?= escapeHtml($error) ?></div><?php } ?>
        <div class="card card-outline card-info"><div class="card-header"><h4 class="card-title">Credenciales JCFlow por ambiente</h4></div><div class="card-body">
          <p>Guarda una API key de JCFlow por ambiente. La clave determina la empresa; el módulo guarda automáticamente el ID que JCFlow devuelve al emitir. Las claves se cifran en el almacenamiento persistente de esta instalación y no se guardan en Infisical. Deja los campos vacíos para conservar las claves actuales.</p>
          <form method="post" class="row g-3">
            <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
            <div class="col-md-6"><h5>Pruebas</h5><label class="form-label">Clave JCFlow <small><?= !empty($settings['test_key_set']) ? 'Configurada' : 'Sin configurar' ?></small></label><input class="form-control" type="password" name="test_api_key" autocomplete="new-password" placeholder="sk_test_… (vacío conserva la actual)"></div>
            <div class="col-md-6"><h5>Producción</h5><label class="form-label">Clave JCFlow <small><?= !empty($settings['production_key_set']) ? 'Configurada' : 'Sin configurar' ?></small></label><input class="form-control" type="password" name="production_api_key" autocomplete="new-password" placeholder="sk_live_… (vacío conserva la actual)"></div>
            <div class="col-12"><button class="btn btn-primary" name="action" value="save_credentials">Guardar credenciales JCFlow</button></div>
          </form>
        </div></div>
        <div class="card card-outline card-warning"><div class="card-header"><h4 class="card-title">Habilitación de emisiones en producción</h4></div><div class="card-body">
          <?php if (!empty($settings['production_release_enabled'])) { ?><div class="alert alert-success py-2">Emisión de producción habilitada.</div><?php } else { ?><div class="alert alert-warning py-2">Producción está bloqueada. La documentación de JCFlow aún declara Anexo DIAN 1.8 y DIAN publica Anexo 1.9; no emitas documentos reales hasta confirmar compatibilidad y validar una emisión aceptada en pruebas.</div><?php } ?>
          <form method="post" class="row g-3">
            <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
            <div class="col-12 form-check"><input class="form-check-input" type="checkbox" name="production_release_confirmed" value="1" id="jcflowProductionRelease" <?= !empty($settings['production_release_enabled']) ? 'checked' : '' ?>><label class="form-check-label" for="jcflowProductionRelease">Confirmo que JCFlow opera con Anexo DIAN 1.9 y que ya validé una factura de prueba aceptada.</label></div>
            <div class="col-12 form-check"><input class="form-check-input" type="checkbox" name="production_test_passed" value="1" id="jcflowProductionTestPassed"><label class="form-check-label" for="jcflowProductionTestPassed">He revisado el XML, el estado DIAN, consecutivo y archivos de la prueba.</label></div>
            <div class="col-md-8"><label class="form-label" for="jcflowProductionPhrase">Para habilitar producción, escribe <code>HABILITAR PRODUCCIÓN JCFlow</code>. Desmarca la casilla para bloquearla.</label><input class="form-control" id="jcflowProductionPhrase" name="production_release_confirmation" autocomplete="off" placeholder="HABILITAR PRODUCCIÓN JCFlow"></div>
            <div class="col-12 form-text">Referencias: <a href="https://doc.jcflow.com.co/facturacion/" target="_blank" rel="noopener">API de JCFlow</a> · <a href="https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documentacion-tecnica/" target="_blank" rel="noopener">Anexo técnico vigente de DIAN</a>.</div>
            <div class="col-12"><button class="btn btn-warning" name="action" value="save_production_gate">Guardar habilitación de producción</button></div>
          </form>
        </div></div>
        <form method="post" class="row g-3">
          <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
          <div class="col-md-5"><label class="form-label">Borrador de factura ITFlow</label><select class="form-select" name="invoice_id" required><option value="">Selecciona una factura pendiente</option><?php while ($draft = mysqli_fetch_assoc($draft_invoices)) { $draftId = intval($draft['invoice_id']); ?><option value="<?= $draftId ?>" <?= $invoice_id === $draftId ? 'selected' : '' ?>><?= escapeHtml(trim(($draft['invoice_prefix'] ?? '') . $draft['invoice_number'])) ?> · <?= escapeHtml($draft['client_name']) ?> · <?= escapeHtml($draft['invoice_scope']) ?> · <?= escapeHtml($draft['invoice_currency_code'] . ' ' . number_format((float) $draft['invoice_amount'], 2, ',', '.')) ?></option><?php } ?></select></div>
          <div class="col-md-3"><label class="form-label">Ambiente JCFlow</label><select class="form-select" name="environment"><option value="test" <?= $environment === 'test' ? 'selected' : '' ?>>Pruebas</option><option value="production" <?= $environment === 'production' ? 'selected' : '' ?>>Producción DIAN</option></select></div>
          <div class="col-md-3"><label class="form-label">Documento</label><input class="form-control" value="Factura electrónica de venta" readonly></div>
          <div class="col-12 d-flex flex-wrap gap-2">
            <button class="btn btn-outline-primary" name="action" value="preview">Vista previa (no emite)</button>
            <button class="btn btn-outline-secondary" name="action" value="status">Consultar estado / conciliar</button>
            <button class="btn btn-outline-secondary" name="action" value="history">Ver intentos registrados</button>
          </div>
          <?php if (!str_starts_with($action, 'support_') && !str_starts_with($action, 'credit_') && is_array($result) && !empty($result['preview_only'])) { ?>
            <div class="col-12"><div class="alert alert-info"><strong>Vista previa; todavía no se emitió.</strong><pre class="mb-0 mt-2"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre></div></div>
            <div class="col-md-5"><label class="form-label">Para emitir, escribe: <?= $environment === 'production' ? 'EMITIR EN PRODUCCIÓN' : 'EMITIR EN PRUEBAS' ?></label><input class="form-control" name="confirmation" autocomplete="off"></div>
            <div class="col-12"><button class="btn btn-danger" name="action" value="issue">Confirmar emisión</button></div>
          <?php } elseif (!str_starts_with($action, 'support_') && !str_starts_with($action, 'credit_') && is_array($result) && $action !== 'history') { ?>
            <div class="col-12"><div class="alert alert-secondary"><pre class="mb-0"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre></div></div>
          <?php } ?>
          <?php if ($action === 'history') { ?>
            <div class="col-12">
              <?php if (!$issuances) { ?><div class="alert alert-info">No hay intentos registrados para esta factura y ambiente.</div><?php } else { ?>
                <div class="table-responsive"><table class="table table-sm align-middle">
                  <thead><tr><th>Estado</th><th>Referencia externa</th><th>Documento JCFlow</th><th>CUFE / CUDE</th><th>Actualizado</th><th>Intentos</th></tr></thead>
                  <tbody><?php foreach ($issuances as $issuance) { ?>
                    <tr>
                      <td><?= escapeHtml((string) ($issuance['state'] ?? '')) ?></td>
                      <td><code><?= escapeHtml((string) ($issuance['reference'] ?? '')) ?></code></td>
                      <td><?= escapeHtml(trim((string) ($issuance['prefix'] ?? '') . ' ' . (string) ($issuance['number'] ?? ''))) ?><?= !empty($issuance['jcflow_document_id']) ? ' · ID ' . intval($issuance['jcflow_document_id']) : '' ?></td>
                      <td class="text-break"><small><?= escapeHtml((string) ($issuance['fiscal_id'] ?? '')) ?></small></td>
                      <td><?= escapeHtml(date('Y-m-d H:i:s', intval($issuance['updated_at'] ?? 0))) ?></td>
                      <td><?= intval($issuance['attempts'] ?? 0) ?></td>
                    </tr>
                    <?php if (!empty($issuance['message'])) { ?><tr><td colspan="6" class="text-body-secondary"><small><?= escapeHtml((string) $issuance['message']) ?></small></td></tr><?php } ?>
                  <?php } ?></tbody>
                </table></div>
                <p class="small text-body-secondary mb-0">Esta bitácora excluye claves API, solicitudes completas y respuestas sin filtrar.</p>
              <?php } ?>
            </div>
          <?php } ?>
        </form>
        <hr class="my-4">
        <div class="card card-outline card-warning"><div class="card-header"><h4 class="card-title">Notas crédito · anulación total</h4></div><div class="card-body">
          <p>Solo se habilita la anulación total de una factura que figure aceptada por DIAN. JCFlow valida el estado otra vez antes de preparar la nota. Esto no sirve para descuentos, devoluciones parciales ni correcciones de valor.</p>
          <form method="post" class="row g-3">
            <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
            <div class="col-lg-6"><label class="form-label">Factura aceptada por DIAN</label><select class="form-select" name="credit_invoice_id" required><option value="">Selecciona una factura original</option><?php while ($creditInvoice = mysqli_fetch_assoc($creditable_invoices)) { $creditOptionId = intval($creditInvoice['invoice_id']); ?><option value="<?= $creditOptionId ?>" data-environment="<?= str_contains(strtolower((string) $creditInvoice['invoice_jcflow_status']), 'producción') ? 'production' : 'test' ?>" <?= $credit_invoice_id === $creditOptionId ? 'selected' : '' ?>><?= escapeHtml(trim((string) $creditInvoice['invoice_prefix'] . $creditInvoice['invoice_number'])) ?> · JCFlow ID <?= intval($creditInvoice['invoice_jcflow_document_id']) ?> · <?= escapeHtml($creditInvoice['client_name']) ?> · <?= escapeHtml((string) $creditInvoice['invoice_jcflow_status']) ?></option><?php } ?></select></div>
            <div class="col-md-3"><label class="form-label">Ambiente JCFlow</label><select class="form-select" name="environment"><option value="test" <?= $environment === 'test' ? 'selected' : '' ?>>Pruebas</option><option value="production" <?= $environment === 'production' ? 'selected' : '' ?>>Producción DIAN</option></select></div>
            <div class="col-md-3"><label class="form-label">Concepto DIAN</label><input class="form-control" value="2 · Anulación de factura electrónica" readonly></div>
            <div class="col-12"><label class="form-label">Motivo específico de anulación (15–500 caracteres)</label><textarea class="form-control" name="credit_reason" minlength="15" maxlength="500" required><?= escapeHtml((string) ($_POST['credit_reason'] ?? '')) ?></textarea></div>
            <div class="col-12 d-flex flex-wrap gap-2"><button class="btn btn-outline-primary" name="action" value="credit_preview">Previsualizar nota (no emite)</button><button class="btn btn-outline-secondary" name="action" value="credit_status">Consultar estado DIAN</button><button class="btn btn-outline-secondary" name="action" value="credit_history">Ver historial</button></div>
            <?php if ($action === 'credit_preview' && is_array($result) && !empty($result['preview_only'])) { $creditConfirmation = $environment === 'production' ? 'ANULAR FACTURA EN PRODUCCIÓN' : 'ANULAR FACTURA EN PRUEBAS'; ?>
              <div class="col-12"><div class="alert alert-warning"><strong>Vista previa: todavía no se emitió.</strong><pre class="mb-0 mt-2"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre></div></div>
              <div class="col-md-6"><label class="form-label">Para emitir, escribe <code><?= escapeHtml($creditConfirmation) ?></code></label><input class="form-control" name="confirmation" autocomplete="off"></div><div class="col-12"><button class="btn btn-danger" name="action" value="credit_issue">Confirmar anulación total</button></div>
            <?php } elseif (str_starts_with($action, 'credit_') && $action !== 'credit_history' && is_array($result)) { ?><div class="col-12"><div class="alert alert-secondary"><pre class="mb-0"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre></div></div><?php } ?>
            <?php if ($action === 'credit_history') { ?><div class="col-12"><?php if (!$issuances) { ?><div class="alert alert-info">No hay notas crédito registradas para esta factura y ambiente.</div><?php } else { ?><div class="table-responsive"><table class="table table-sm"><thead><tr><th>Estado</th><th>Referencia</th><th>Documento JCFlow</th><th>CUDE</th><th>Actualizado</th></tr></thead><tbody><?php foreach ($issuances as $row) { ?><tr><td><?= escapeHtml((string) ($row['state'] ?? '')) ?></td><td><code><?= escapeHtml((string) ($row['reference'] ?? '')) ?></code></td><td><?= escapeHtml(trim((string) ($row['prefix'] ?? '') . ' ' . (string) ($row['number'] ?? ''))) ?><?= !empty($row['jcflow_document_id']) ? ' · ID ' . intval($row['jcflow_document_id']) : '' ?></td><td class="text-break"><?= escapeHtml((string) ($row['fiscal_id'] ?? '')) ?></td><td><?= escapeHtml(date('Y-m-d H:i:s', intval($row['updated_at'] ?? 0))) ?></td></tr><?php } ?></tbody></table></div><?php } ?></div><?php } ?>
          </form>
        </div></div>
        <hr class="my-4">
        <div class="card card-outline card-warning">
          <div class="card-header"><h4 class="card-title"><?= escapeHtml(rekovT('Supplier support documents · JCFlow')) ?></h4></div>
          <div class="card-body">
            <p><?= escapeHtml(rekovT('Create a JCFlow electronic support document from a reviewed Rekov company expense. Only suppliers reviewed as not required to issue a sales invoice appear here.')) ?></p>
            <div class="alert alert-warning"><?= escapeHtml(rekovT('The current JCFlow endpoint documents only ReteFuente and ReteICA on a line. Review the withholding treatment and values with your accountant. Expenses with VAT are blocked because the endpoint page does not document a purchase-VAT field.')) ?></div>
            <form method="post" class="row g-3">
              <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
              <?php $selected_support_expense_issued = false; ?>
              <div class="col-lg-6"><label class="form-label"><?= escapeHtml(rekovT('Company expense')) ?></label><select class="form-select" name="support_expense_id" required><option value=""><?= escapeHtml(rekovT('Select a reviewed supplier expense')) ?></option><?php while ($expense = mysqli_fetch_assoc($support_expenses)) { $expenseOptionId = intval($expense['expense_id']); $expenseDocumentId = intval($expense['expense_jcflow_document_id'] ?? 0); if ($expenseOptionId === $support_expense_id && $expenseDocumentId > 0) $selected_support_expense_issued = true; ?><option value="<?= $expenseOptionId ?>" <?= $support_expense_id === $expenseOptionId ? 'selected' : '' ?>>#<?= $expenseOptionId ?> · <?= escapeHtml($expense['vendor_name']) ?> · <?= escapeHtml($expense['expense_date']) ?> · <?= escapeHtml(number_format((float) $expense['expense_amount'], 2, ',', '.')) ?> COP · <?= escapeHtml($expense['expense_description']) ?><?= $expenseDocumentId > 0 ? ' · JCFlow ' . escapeHtml(trim((string) $expense['expense_jcflow_prefix'] . ' ' . (string) $expense['expense_jcflow_number'])) . ' · ' . escapeHtml((string) $expense['expense_jcflow_status']) : '' ?></option><?php } ?></select></div>
              <div class="col-md-3"><label class="form-label"><?= escapeHtml(rekovT('JCFlow environment')) ?></label><select class="form-select" name="environment"><option value="test" <?= $environment === 'test' ? 'selected' : '' ?>><?= escapeHtml(rekovT('Test')) ?></option><option value="production" <?= $environment === 'production' ? 'selected' : '' ?>><?= escapeHtml(rekovT('Production DIAN')) ?></option></select></div>
              <div class="col-md-3"><label class="form-label"><?= escapeHtml(rekovT('Payment form')) ?></label><select class="form-select" name="payment_form"><option value="1">1 · <?= escapeHtml(rekovT('Cash / paid')) ?></option><option value="2">2 · <?= escapeHtml(rekovT('Credit')) ?></option></select></div>
              <div class="col-md-3"><label class="form-label"><?= escapeHtml(rekovT('Payment method')) ?></label><select class="form-select" name="payment_method"><option value="10">10 · <?= escapeHtml(rekovT('Cash')) ?></option><option value="42">42 · <?= escapeHtml(rekovT('Bank transfer')) ?></option><option value="48">48 · <?= escapeHtml(rekovT('Credit card')) ?></option></select></div>
              <div class="col-12"><h5 class="mb-1"><?= escapeHtml(rekovT('Withholdings on this expense')) ?></h5><p class="small text-body-secondary">Selecciona una regla aprobada. La base se toma del valor del gasto seleccionado; la tarifa y el umbral provienen de la regla con vigencia normativa. El administrador debe confirmar fecha y municipio aplicables.</p></div>
              <div class="col-md-6"><label class="form-label">Fecha del pago o abono en cuenta</label><input class="form-control" type="date" name="withholding_date" value="<?= escapeHtml((string)($_POST['withholding_date'] ?? date('Y-m-d'))) ?>" required></div>
              <div class="col-md-6"><label class="form-label">Municipio DANE de la operación (ReteICA)</label><input class="form-control" name="withholding_municipality_code" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" value="<?= escapeHtml((string)($_POST['withholding_municipality_code'] ?? '')) ?>"><small class="text-muted">Debe coincidir con el municipio de la regla seleccionada.</small></div>
              <?php foreach (['07'=>'ReteFuente','05'=>'ReteICA'] as $retentionCode=>$retentionLabel) { ?>
              <div class="col-md-6"><label class="form-label"><?= $retentionCode ?> · <?= escapeHtml($retentionLabel) ?></label><select class="form-select" name="retention_rule_<?= $retentionCode ?>"><option value="">Sin esta retención</option><?php foreach ($withholding_rules as $withholdingRule) { if ($withholdingRule['jcflow_support_code'] !== $retentionCode) continue; ?><option value="<?= intval($withholdingRule['rule_id']) ?>" <?= intval($_POST['retention_rule_' . $retentionCode] ?? 0) === intval($withholdingRule['rule_id']) ? 'selected' : '' ?>><?= escapeHtml($withholdingRule['rule_name']) ?> · <?= escapeHtml((string)$withholdingRule['rate_percent']) ?>% · desde <?= escapeHtml((string)$withholdingRule['minimum_base_uvt']) ?> UVT<?= $withholdingRule['municipality_code'] ? ' · municipio ' . escapeHtml($withholdingRule['municipality_code']) : '' ?> · v<?= intval($withholdingRule['rule_version']) ?></option><?php } ?></select></div>
              <?php } ?>
              <?php if (!$withholding_rules) { ?><div class="col-12"><div class="alert alert-info">No hay reglas aprobadas compatibles con este endpoint. Primero configura y aprueba las reglas en Perfil tributario → Reglas de retención. También puedes confirmar explícitamente que no aplica retención.</div></div><?php } ?>
              <div class="col-12 form-check"><input class="form-check-input" type="checkbox" name="no_retention_confirmed" value="1" id="jcflowNoRetention" <?= isset($_POST['no_retention_confirmed']) ? 'checked' : '' ?>><label class="form-check-label" for="jcflowNoRetention"><?= escapeHtml(rekovT('I reviewed this supplier and expense; no supported withholding applies.')) ?></label></div>
              <div class="col-12 d-flex flex-wrap gap-2"><?php if (!$selected_support_expense_issued) { ?><button class="btn btn-outline-primary" name="action" value="support_preview"><?= escapeHtml(rekovT('Preview support document (does not issue)')) ?></button><?php } ?><button class="btn btn-outline-secondary" name="action" value="support_status"><?= escapeHtml(rekovT('Check DIAN status')) ?></button><button class="btn btn-outline-secondary" name="action" value="support_history"><?= escapeHtml(rekovT('View support-document attempts')) ?></button></div>
              <?php if ($action === 'support_preview' && is_array($result) && !empty($result['preview_only'])) { $supportConfirmation = $environment === 'production' ? 'EMITIR DOCUMENTO SOPORTE EN PRODUCCIÓN' : 'EMITIR DOCUMENTO SOPORTE EN PRUEBAS'; ?>
                <div class="col-12"><div class="alert alert-info"><strong><?= escapeHtml(rekovT('Preview only; nothing was issued.')) ?></strong><pre class="mb-0 mt-2"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre></div></div>
                <div class="col-md-6"><label class="form-label"><?= escapeHtml(rekovT('To issue, type')) ?>: <code><?= escapeHtml($supportConfirmation) ?></code></label><input class="form-control" name="confirmation" autocomplete="off"></div>
                <div class="col-12"><button class="btn btn-danger" name="action" value="support_issue"><?= escapeHtml(rekovT('Confirm support-document issuance')) ?></button></div>
              <?php } elseif (in_array($action, ['support_issue', 'support_status'], true) && is_array($result)) { ?>
                <div class="col-12"><div class="alert alert-secondary"><pre class="mb-0"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre></div></div>
              <?php } ?>
              <?php if ($action === 'support_history') { ?><div class="col-12"><?php if (!$issuances) { ?><div class="alert alert-info"><?= escapeHtml(rekovT('No attempts recorded for this expense and environment.')) ?></div><?php } else { ?><div class="table-responsive"><table class="table table-sm"><thead><tr><th><?= escapeHtml(rekovT('Attempt state')) ?></th><th><?= escapeHtml(rekovT('JCFlow document')) ?></th><th>CUDS</th><th><?= escapeHtml(rekovT('Status')) ?></th><th><?= escapeHtml(rekovT('Updated')) ?></th><th>Reglas tributarias aplicadas</th></tr></thead><tbody><?php foreach ($issuances as $row) { ?><tr><td><?= escapeHtml((string) ($row['state'] ?? '')) ?></td><td><?= escapeHtml(trim((string) ($row['prefix'] ?? '') . ' ' . (string) ($row['number'] ?? ''))) ?><?= !empty($row['jcflow_document_id']) ? ' · ID ' . intval($row['jcflow_document_id']) : '' ?></td><td><?= escapeHtml((string) ($row['fiscal_id'] ?? '')) ?></td><td><?= escapeHtml((string) ($row['status'] ?? '')) ?></td><td><?= escapeHtml(date('Y-m-d H:i:s', intval($row['updated_at'] ?? 0))) ?></td><td><?php foreach (($row['rule_provenance'] ?? []) as $ruleSnapshot) { ?><div><strong><?= escapeHtml((string) ($ruleSnapshot['rule_name'] ?? $ruleSnapshot['rule_key'] ?? 'Regla')) ?></strong> · v<?= intval($ruleSnapshot['rule_version'] ?? 0) ?> · <?= escapeHtml((string) ($ruleSnapshot['rate_percent'] ?? '')) ?>% · base <?= escapeHtml((string) ($ruleSnapshot['base_cop'] ?? '')) ?> COP · retención <?= escapeHtml((string) ($ruleSnapshot['amount_cop'] ?? '')) ?> COP · fecha <?= escapeHtml((string) ($ruleSnapshot['withholding_date'] ?? '')) ?><br><small>UVT <?= escapeHtml((string) ($ruleSnapshot['uvt_cop'] ?? '')) ?> COP · vigencia <?= escapeHtml((string) ($ruleSnapshot['valid_from'] ?? '')) ?> a <?= escapeHtml((string) ($ruleSnapshot['valid_to'] ?? 'indefinida')) ?> · <?= escapeHtml((string) ($ruleSnapshot['legal_basis'] ?? '')) ?> · <?= escapeHtml((string) ($ruleSnapshot['source_url'] ?? '')) ?></small></div><?php } ?></td></tr><?php } ?></tbody></table></div><?php } ?></div><?php } ?>
            </form>
            <hr class="my-4">
            <h5>Notas de ajuste de documentos soporte</h5>
            <p class="small text-body-secondary">Solo se habilitan documentos aceptados por la DIAN. La ruta pública de JCFlow no documenta idempotencia ni consulta de estado para estas notas: cada envío queda bloqueado para reintento y debe reconciliarse en JCFlow si el resultado es incierto. Los ajustes parciales se mantienen deshabilitados porque JCFlow no publica el esquema de sus líneas.</p>
            <form method="post" class="row g-3">
              <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
              <div class="col-lg-6"><label class="form-label">Documento soporte original aceptado</label><select class="form-select" id="jcflowAdjustmentExpense" name="adjust_expense_id" required><option value="">Selecciona un documento aceptado</option><?php while ($expense = mysqli_fetch_assoc($adjustable_support_expenses)) { $adjustOptionId = intval($expense['expense_id']); $adjustEnv = in_array($expense['expense_jcflow_environment'], ['test', 'production'], true) ? $expense['expense_jcflow_environment'] : 'test'; ?><option value="<?= $adjustOptionId ?>" data-environment="<?= escapeHtml($adjustEnv) ?>" <?= $adjust_expense_id === $adjustOptionId ? 'selected' : '' ?>>Gasto #<?= $adjustOptionId ?> · <?= escapeHtml($expense['vendor_name']) ?> · JCFlow <?= escapeHtml(trim((string) $expense['expense_jcflow_prefix'] . ' ' . (string) $expense['expense_jcflow_number'])) ?> · <?= $adjustEnv === 'production' ? 'Producción' : 'Pruebas' ?> · <?= escapeHtml((string) $expense['expense_jcflow_status']) ?></option><?php } ?></select></div>
              <?php $selected_adjust_environment = $environment; if ($adjust_expense_id > 0) { $envLookup = mysqli_query($mysqli, "SELECT expense_jcflow_environment FROM expenses WHERE expense_id = $adjust_expense_id LIMIT 1"); $envRow = $envLookup ? mysqli_fetch_assoc($envLookup) : null; if (in_array($envRow['expense_jcflow_environment'] ?? '', ['test', 'production'], true)) $selected_adjust_environment = $envRow['expense_jcflow_environment']; } ?>
              <input type="hidden" id="jcflowAdjustmentEnvironment" name="environment" value="<?= escapeHtml($selected_adjust_environment) ?>">
              <div class="col-md-3"><label class="form-label">Ambiente del documento</label><div class="form-control-plaintext" id="jcflowAdjustmentEnvironmentLabel"><?= $selected_adjust_environment === 'production' ? 'Producción DIAN' : 'Pruebas' ?></div></div>
              <div class="col-md-3"><label class="form-label">Concepto DIAN</label><select class="form-select" name="adjustment_concept"><option value="1" <?= ($_POST['adjustment_concept'] ?? '') === '1' ? 'selected' : '' ?>>1 · Devolución o anulación</option><option value="2" <?= ($_POST['adjustment_concept'] ?? '') === '2' ? 'selected' : '' ?>>2 · Anulación por no cobro</option></select></div>
              <div class="col-12"><label class="form-label">Motivo específico</label><textarea class="form-control" name="adjustment_reason" minlength="15" maxlength="500" required><?= escapeHtml((string) ($_POST['adjustment_reason'] ?? '')) ?></textarea></div>
              <div class="col-12 d-flex gap-2"><button class="btn btn-outline-primary" name="action" value="support_adjust_preview">Previsualizar nota (no emite)</button><button class="btn btn-outline-secondary" name="action" value="support_adjust_history">Consultar historial del ajuste</button></div>
              <?php if ($action === 'support_adjust_preview' && is_array($result) && !empty($result['preview_only'])) { $adjustConfirmation = $environment === 'production' ? 'AJUSTAR DOCUMENTO SOPORTE EN PRODUCCIÓN' : 'AJUSTAR DOCUMENTO SOPORTE EN PRUEBAS'; ?>
                <div class="col-12"><div class="alert alert-warning"><strong>Vista previa; todavía no se emitió.</strong><pre class="mb-2 mt-2"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre><div>JCFlow no publica idempotencia para esta operación; confirma solo una vez.</div></div></div>
                <div class="col-md-6"><label class="form-label">Para emitir, escribe <code><?= escapeHtml($adjustConfirmation) ?></code></label><input class="form-control" name="confirmation" autocomplete="off"></div>
                <div class="col-12"><button class="btn btn-danger" name="action" value="support_adjust_issue">Emitir nota de ajuste</button></div>
              <?php } elseif ($action === 'support_adjust_issue' && is_array($result)) { ?>
                <div class="col-12"><div class="alert alert-secondary"><pre class="mb-0"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre></div></div>
              <?php } elseif ($action === 'support_adjust_history') { ?>
                <div class="col-12"><?php if (!$adjustments) { ?><div class="alert alert-info">No hay intentos de ajuste para este gasto y ambiente.</div><?php } else { ?><div class="table-responsive"><table class="table table-sm"><thead><tr><th>Estado</th><th>Gasto</th><th>Documento original</th><th>Concepto</th><th>Motivo</th><th>Nota JCFlow</th><th>Identificador fiscal</th><th>Actualizado</th></tr></thead><tbody><?php foreach ($adjustments as $row) { ?><tr><td><?= escapeHtml((string) $row['state']) ?></td><td>#<?= intval($row['expense_id']) ?></td><td><?= intval($row['source_jcflow_document_id'] ?? 0) ?></td><td><?= ($row['concept'] ?? '') === '2' ? '2 · Anulación por no cobro' : '1 · Devolución o anulación' ?></td><td><?= escapeHtml((string) ($row['reason'] ?? '')) ?></td><td><?= escapeHtml(trim((string) ($row['prefix'] ?? '') . ' ' . (string) ($row['number'] ?? ''))) ?><?= !empty($row['jcflow_adjustment_id']) ? ' · ID ' . intval($row['jcflow_adjustment_id']) : '' ?></td><td class="text-break"><small><?= escapeHtml((string) ($row['fiscal_id'] ?? '')) ?></small></td><td><?= escapeHtml(date('Y-m-d H:i:s', intval($row['updated_at'] ?? 0))) ?></td></tr><?php if (!empty($row['message'])) { ?><tr><td colspan="8"><?= escapeHtml((string) $row['message']) ?></td></tr><?php } ?><?php } ?></tbody></table></div><?php } ?></div>
              <?php } elseif ($action === 'support_adjust_issue' && $error !== '') { ?>
                <div class="col-12"><div class="alert alert-danger"><?= escapeHtml($error) ?></div></div>
              <?php } ?>
            </form>
            <script>
              (() => {
                const expense = document.getElementById('jcflowAdjustmentExpense');
                const environment = document.getElementById('jcflowAdjustmentEnvironment');
                const label = document.getElementById('jcflowAdjustmentEnvironmentLabel');
                if (!expense || !environment || !label) return;
                const syncEnvironment = () => {
                  const selected = expense.options[expense.selectedIndex];
                  const value = selected?.dataset.environment === 'production' ? 'production' : 'test';
                  environment.value = value;
                  label.textContent = value === 'production' ? 'Producción DIAN' : 'Pruebas';
                };
                expense.addEventListener('change', syncEnvironment);
                syncEnvironment();
              })();
            </script>
          </div>
        </div>
        <div class="alert alert-warning mt-3 mb-0">Producción transmite documentos reales a la DIAN. Las notas crédito/débito de ventas y las correcciones parciales de documentos soporte siguen bloqueadas hasta implementar los esquemas publicados por JCFlow y su conciliación completa.</div>
      </div>
    </div>
  </div></div>
</div>
<?php require_once "includes/footer.php"; ?>
