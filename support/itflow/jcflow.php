<?php

require_once "includes/inc_all_admin.php";

$page_title = 'JCFlow DIAN';
$api_url = 'http://127.0.0.1:8700/internal/jcflow';
$token_file = '/etc/rekov/itflow-mcp-admin.token';
$result = null;
$error = '';
$invoice_id = intval($_POST['invoice_id'] ?? 0);
$posted_environment = $_POST['environment'] ?? 'test';
$environment = in_array($posted_environment, ['test', 'production'], true) ? $posted_environment : 'test';
$posted_document_type = intval($_POST['document_type'] ?? 1);
$document_type = in_array($posted_document_type, [1, 4, 5], true) ? $posted_document_type : 1;
$reference_document_id = intval($_POST['reference_document_id'] ?? 0);
$reason_code = trim((string) ($_POST['reason_code'] ?? ''));
$action = (string) ($_POST['action'] ?? '');
$settings = null;
$test_company_id = trim((string) ($_POST['test_company_id'] ?? ''));
$production_company_id = trim((string) ($_POST['production_company_id'] ?? ''));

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
        throw new RuntimeException('The internal JCFlow module is unavailable.');
    }
    $decoded = json_decode($body, true);
    if (!is_array($decoded)) {
        throw new RuntimeException('The JCFlow module returned an invalid response.');
    }
    if ($status < 200 || $status >= 300) {
        throw new RuntimeException((string) ($decoded['error'] ?? 'JCFlow request failed.'));
    }
    return $decoded;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    validateCSRFToken();
    try {
        $token = trim((string) @file_get_contents($token_file));
        if ($token === '') {
            throw new RuntimeException('JCFlow module credentials are not installed on this server.');
        }
        if ($action === 'save_credentials') {
            $settings = rekovJcflowPost($api_url . '/settings', $token, [
                'test_api_key' => trim((string) ($_POST['test_api_key'] ?? '')),
                'test_company_id' => $test_company_id,
                'production_api_key' => trim((string) ($_POST['production_api_key'] ?? '')),
                'production_company_id' => $production_company_id,
            ]);
        } else {
        if ($invoice_id < 1) {
            throw new RuntimeException('Enter a valid ITFlow invoice ID.');
        }
        $params = [
            'invoice_id' => $invoice_id,
            'environment' => $environment,
            'document_type' => $document_type,
            'reference_document_id' => $reference_document_id ?: null,
            'reason_code' => $reason_code ?: null,
        ];
        if ($action === 'preview') {
            $result = rekovJcflowPost($api_url . '/issue', $token, $params + ['confirm_issue' => false]);
            $_SESSION['rekov_jcflow_preview'] = hash('sha256', json_encode($params));
        } elseif ($action === 'issue') {
            $expected = hash('sha256', json_encode($params));
            if (!hash_equals((string) ($_SESSION['rekov_jcflow_preview'] ?? ''), $expected)) {
                throw new RuntimeException('Preview this exact draft again before confirming issuance.');
            }
            $confirmation = $environment === 'production' ? 'EMITIR EN PRODUCCIÓN' : 'EMITIR EN PRUEBAS';
            if (!hash_equals($confirmation, (string) ($_POST['confirmation'] ?? ''))) {
                throw new RuntimeException('Type the displayed confirmation phrase to issue this document.');
            }
            $result = rekovJcflowPost($api_url . '/issue', $token, $params + ['confirm_issue' => true]);
            unset($_SESSION['rekov_jcflow_preview']);
        } elseif ($action === 'status') {
            $result = rekovJcflowPost($api_url . '/status', $token, [
                'invoice_id' => $invoice_id,
                'environment' => $environment,
                'document_type' => $document_type,
            ]);
        } else {
            throw new RuntimeException('Choose preview, issue, or check status.');
        }
        }
    } catch (Throwable $exception) {
        $error = $exception->getMessage();
    }
}

if ($settings === null) {
    try {
        $token = trim((string) @file_get_contents($token_file));
        if ($token !== '') {
            $settings = rekovJcflowPost($api_url . '/settings', $token, [], 'GET');
            $test_company_id = (string) ($settings['test_company_id'] ?? '');
            $production_company_id = (string) ($settings['production_company_id'] ?? '');
        }
    } catch (Throwable $exception) {
        if ($error === '') $error = $exception->getMessage();
    }
}
?>
<div class="container-fluid">
  <div class="row"><div class="col-12">
    <div class="card card-dark">
      <div class="card-header"><h3 class="card-title">JCFlow · Facturación electrónica DIAN</h3></div>
      <div class="card-body">
        <p>Emite desde un borrador de ITFlow. Elige el ambiente; la emisión real requiere revisar la vista previa y escribir la frase de confirmación.</p>
        <?php if ($error !== '') { ?><div class="alert alert-danger"><?= escapeHtml($error) ?></div><?php } ?>
        <div class="card card-outline card-info"><div class="card-header"><h4 class="card-title">Credenciales JCFlow por ambiente</h4></div><div class="card-body">
          <p>Se guardan cifradas en el almacenamiento persistente de esta instalación ITFlow. Los campos de clave quedan vacíos al cargar; déjalos vacíos para conservar la clave existente. No se almacenan en Infisical.</p>
          <form method="post" class="row g-3">
            <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
            <div class="col-md-6"><h5>Pruebas</h5><label class="form-label">Clave JCFlow <small><?= !empty($settings['test_key_set']) ? 'Configurada' : 'Sin configurar' ?></small></label><input class="form-control" type="password" name="test_api_key" autocomplete="new-password" placeholder="sk_test_… (vacío conserva la actual)"></div>
            <div class="col-md-6"><h5>Producción</h5><label class="form-label">Clave JCFlow <small><?= !empty($settings['production_key_set']) ? 'Configurada' : 'Sin configurar' ?></small></label><input class="form-control" type="password" name="production_api_key" autocomplete="new-password" placeholder="sk_live_… (vacío conserva la actual)"></div>
            <div class="col-md-6"><label class="form-label">ID de empresa en JCFlow · pruebas</label><input class="form-control" name="test_company_id" inputmode="numeric" value="<?= escapeHtml($test_company_id) ?>"></div>
            <div class="col-md-6"><label class="form-label">ID de empresa en JCFlow · producción</label><input class="form-control" name="production_company_id" inputmode="numeric" value="<?= escapeHtml($production_company_id) ?>"></div>
            <div class="col-12"><button class="btn btn-primary" name="action" value="save_credentials">Guardar credenciales JCFlow</button></div>
          </form>
        </div></div>
        <form method="post" class="row g-3">
          <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
          <div class="col-md-3"><label class="form-label">ID de factura ITFlow</label><input class="form-control" type="number" min="1" name="invoice_id" value="<?= $invoice_id ?: '' ?>" required></div>
          <div class="col-md-3"><label class="form-label">Ambiente JCFlow</label><select class="form-select" name="environment"><option value="test" <?= $environment === 'test' ? 'selected' : '' ?>>Pruebas</option><option value="production" <?= $environment === 'production' ? 'selected' : '' ?>>Producción DIAN</option></select></div>
          <div class="col-md-3"><label class="form-label">Documento</label><select class="form-select" name="document_type"><option value="1" <?= $document_type === 1 ? 'selected' : '' ?>>Factura electrónica</option><option value="4" <?= $document_type === 4 ? 'selected' : '' ?>>Nota crédito</option><option value="5" <?= $document_type === 5 ? 'selected' : '' ?>>Nota débito</option></select></div>
          <div class="col-md-3"><label class="form-label">ID documento JCFlow original (NC/ND)</label><input class="form-control" type="number" min="1" name="reference_document_id" value="<?= $reference_document_id ?: '' ?>"></div>
          <div class="col-md-4"><label class="form-label">Código DIAN del motivo (NC/ND)</label><input class="form-control" name="reason_code" value="<?= escapeHtml($reason_code) ?>" maxlength="16"></div>
          <div class="col-12 d-flex flex-wrap gap-2">
            <button class="btn btn-outline-primary" name="action" value="preview">Vista previa (no emite)</button>
            <button class="btn btn-outline-secondary" name="action" value="status">Consultar estado / conciliar</button>
          </div>
          <?php if (is_array($result) && !empty($result['preview_only'])) { ?>
            <div class="col-12"><div class="alert alert-info"><strong>Vista previa; todavía no se emitió.</strong><pre class="mb-0 mt-2"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre></div></div>
            <div class="col-md-5"><label class="form-label">Para emitir, escribe: <?= $environment === 'production' ? 'EMITIR EN PRODUCCIÓN' : 'EMITIR EN PRUEBAS' ?></label><input class="form-control" name="confirmation" autocomplete="off"></div>
            <div class="col-12"><button class="btn btn-danger" name="action" value="issue">Confirmar emisión</button></div>
          <?php } elseif (is_array($result)) { ?>
            <div class="col-12"><div class="alert alert-secondary"><pre class="mb-0"><?= escapeHtml(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) ?></pre></div></div>
          <?php } ?>
        </form>
        <div class="alert alert-warning mt-3 mb-0">Producción envía el documento a la DIAN. ITFlow no admite descuentos fiscales con el mapeo actual; esas facturas se bloquean antes de emitir.</div>
      </div>
    </div>
  </div></div>
</div>
<?php require_once "includes/footer.php"; ?>
