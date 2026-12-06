<?php

require_once "includes/inc_all_admin.php";

$page_title = 'Reglas de retención · Colombia';
$rules = [];
$result = mysqli_query($mysqli, "SELECT * FROM colombia_withholding_rules ORDER BY rule_key, rule_version DESC");
if ($result) while ($row = mysqli_fetch_assoc($result)) $rules[] = $row;
$editing_id = intval($_GET['rule_id'] ?? 0);
$editing = null;
foreach ($rules as $rule) if (intval($rule['rule_id']) === $editing_id && $rule['status'] === 'draft') $editing = $rule;
$csrf = $_SESSION['csrf_token'];
?>
<div class="row"><div class="col-12">
  <div class="card">
    <div class="card-header bg-dark py-2 d-flex align-items-center">
      <h3 class="card-title mt-2"><i class="fas fa-fw fa-scale-balanced me-2"></i><?= escapeHtml($page_title) ?></h3>
      <a class="btn btn-sm btn-outline-light ms-auto" href="colombia_fiscal.php">Volver al perfil tributario</a>
    </div>
    <div class="card-body">
      <div class="alert alert-warning"><strong>Las reglas no vienen precargadas.</strong> Ingresa únicamente reglas revisadas por tu contador, con vigencia, base, municipio si aplica y fuente oficial. Guardar crea un borrador; aprobarlo registra quién hizo la revisión. Las reglas aprobadas quedan inmutables.</div>
      <h4 class="h5"><?= $editing ? 'Editar borrador' : 'Crear borrador de regla' ?></h4>
      <form method="post" action="post.php" class="row g-3 mb-4">
        <input type="hidden" name="csrf_token" value="<?= escapeHtml($csrf) ?>">
        <input type="hidden" name="rule_id" value="<?= intval($editing['rule_id'] ?? 0) ?>">
        <div class="col-md-3"><label class="form-label">Clave estable</label><input class="form-control" name="rule_key" required pattern="[a-z0-9][a-z0-9_.-]{1,63}" value="<?= escapeHtml((string)($editing['rule_key'] ?? '')) ?>" <?= $editing ? 'readonly' : '' ?>><small class="text-muted">Ej.: servicios_profesionales</small></div>
        <div class="col-md-3"><label class="form-label">Nombre</label><input class="form-control" name="rule_name" maxlength="160" required value="<?= escapeHtml((string)($editing['rule_name'] ?? '')) ?>"></div>
        <div class="col-md-3"><label class="form-label">Tipo</label><select class="form-select" name="rule_type" required><?php foreach (['retefuente'=>'ReteFuente · JCFlow 07','reteiva'=>'ReteIVA · no publicada por el endpoint actual','reteica'=>'ReteICA · JCFlow 05','autorretefuente'=>'Autorretención · no publicada por el endpoint actual'] as $key=>$label) { ?><option value="<?= escapeHtml($key) ?>" <?= ($editing['rule_type'] ?? '') === $key ? 'selected' : '' ?>><?= escapeHtml($label) ?></option><?php } ?></select></div>
        <div class="col-md-3"><label class="form-label">Tarifa (%)</label><input class="form-control" type="number" name="rate_percent" min="0.000001" max="100" step="0.000001" required value="<?= escapeHtml((string)($editing['rate_percent'] ?? '')) ?>"></div>
        <div class="col-md-3"><label class="form-label">Base mínima (UVT)</label><input class="form-control" type="number" name="minimum_base_uvt" min="0" step="0.0001" required value="<?= escapeHtml((string)($editing['minimum_base_uvt'] ?? '0')) ?>"><small class="text-muted">La UVT se toma de la tabla oficial anual.</small></div>
        <div class="col-md-3"><label class="form-label">Municipio DANE</label><input class="form-control" name="municipality_code" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" value="<?= escapeHtml((string)($editing['municipality_code'] ?? '')) ?>"><small class="text-muted">Obligatorio para ReteICA.</small></div>
        <div class="col-md-3"><label class="form-label">Vigente desde</label><input class="form-control" type="date" name="valid_from" required value="<?= escapeHtml((string)($editing['valid_from'] ?? '')) ?>"></div>
        <div class="col-md-3"><label class="form-label">Vigente hasta (opcional)</label><input class="form-control" type="date" name="valid_to" value="<?= escapeHtml((string)($editing['valid_to'] ?? '')) ?>"></div>
        <div class="col-md-6"><label class="form-label">Resumen de aplicación / condiciones</label><textarea class="form-control" name="application_summary" maxlength="1000" required><?= escapeHtml((string)($editing['application_summary'] ?? '')) ?></textarea></div>
        <div class="col-md-6"><label class="form-label">Fundamento normativo</label><input class="form-control" name="legal_basis" maxlength="500" required value="<?= escapeHtml((string)($editing['legal_basis'] ?? '')) ?>"></div>
        <div class="col-md-8"><label class="form-label">Fuente oficial HTTPS</label><input class="form-control" type="url" name="source_url" required value="<?= escapeHtml((string)($editing['source_url'] ?? '')) ?>"></div>
        <div class="col-md-4 d-flex align-items-end"><button class="btn btn-primary" name="save_colombia_withholding_rule" value="1">Guardar borrador</button></div>
      </form>
      <h4 class="h5 mt-4">Historial de versiones</h4>
      <?php if (!$rules) { ?><div class="alert alert-info">Todavía no hay reglas. Las retenciones no se calcularán automáticamente.</div><?php } else { ?>
      <div class="table-responsive"><table class="table table-hover align-middle"><thead><tr><th>Regla</th><th>Tipo</th><th>Tarifa / base</th><th>Vigencia</th><th>Municipio</th><th>Estado / revisión</th><th>Acciones</th></tr></thead><tbody>
      <?php foreach ($rules as $rule) { ?><tr>
        <td><strong><?= escapeHtml($rule['rule_name']) ?></strong><br><code><?= escapeHtml($rule['rule_key']) ?> · v<?= intval($rule['rule_version']) ?></code><br><small><?= escapeHtml($rule['legal_basis']) ?> · <a href="<?= escapeHtml($rule['source_url']) ?>" target="_blank" rel="noopener noreferrer">Fuente</a></small></td>
        <td><?= escapeHtml($rule['rule_type']) ?><?= $rule['jcflow_support_code'] ? ' · JCFlow ' . escapeHtml($rule['jcflow_support_code']) : '' ?></td>
        <td><?= escapeHtml((string)$rule['rate_percent']) ?>%<br><small>Desde <?= escapeHtml((string)$rule['minimum_base_uvt']) ?> UVT</small></td>
        <td><?= escapeHtml($rule['valid_from']) ?> – <?= escapeHtml($rule['valid_to'] ?: 'sin fecha final') ?></td>
        <td><?= escapeHtml($rule['municipality_code'] ?: 'General') ?></td>
        <td><?= escapeHtml($rule['status']) ?><?= $rule['reviewed_at'] ? '<br><small>Revisada ' . escapeHtml($rule['reviewed_at']) . '</small>' : '' ?></td>
        <td class="text-nowrap">
          <?php if ($rule['status'] === 'draft') { ?><a class="btn btn-sm btn-outline-secondary" href="?rule_id=<?= intval($rule['rule_id']) ?>">Editar</a>
            <form method="post" action="post.php" class="d-inline"><input type="hidden" name="csrf_token" value="<?= escapeHtml($csrf) ?>"><input type="hidden" name="rule_id" value="<?= intval($rule['rule_id']) ?>"><label class="small"><input type="checkbox" name="confirm_legal_review" value="1" required> Revisada</label><button class="btn btn-sm btn-success" name="approve_colombia_withholding_rule" value="1">Aprobar</button></form>
          <?php } elseif ($rule['status'] === 'approved') { ?><form method="post" action="post.php" class="d-inline"><input type="hidden" name="csrf_token" value="<?= escapeHtml($csrf) ?>"><input type="hidden" name="rule_id" value="<?= intval($rule['rule_id']) ?>"><button class="btn btn-sm btn-outline-danger" name="suspend_colombia_withholding_rule" value="1">Suspender</button></form><?php } ?>
        </td>
      </tr><?php } ?>
      </tbody></table></div><?php } ?>
    </div>
  </div>
</div></div>
<?php require_once "includes/footer.php"; ?>
