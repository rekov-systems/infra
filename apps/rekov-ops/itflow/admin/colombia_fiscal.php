<?php

require_once "includes/inc_all_admin.php";

$page_title = rekovT('Colombian tax references');
$uvt_rows = [];
$uvt_query = mysqli_query($mysqli, "SELECT tax_year, uvt_value, valid_from, valid_to, legal_status, legal_source, source_url
    FROM colombia_uvt_values ORDER BY tax_year DESC");
if ($uvt_query) {
    while ($uvt = mysqli_fetch_assoc($uvt_query)) $uvt_rows[] = $uvt;
}
$recorded_years = array_map(static fn($row) => intval($row['tax_year']), $uvt_rows);
$regime_rows = [];
$regime_query = mysqli_query($mysqli, "SELECT regime_key, valid_from, valid_to, status_key, summary, legal_source, source_url
    FROM colombia_withholding_regimes ORDER BY valid_from DESC");
if ($regime_query) {
    while ($regime = mysqli_fetch_assoc($regime_query)) $regime_rows[] = $regime;
}
$local_year = intval((new DateTimeImmutable('now', new DateTimeZone('America/Bogota')))->format('Y'));
$next_year = $local_year + 1;
?>
<div class="row">
  <div class="col-xl-9">
    <div class="card">
      <div class="card-header bg-dark py-2 d-flex align-items-center">
        <h3 class="card-title mt-2"><i class="fas fa-fw fa-landmark me-2"></i><?= escapeHtml($page_title) ?></h3>
        <a class="btn btn-sm btn-outline-light ms-auto" href="tax_rates.php"><i class="fas fa-arrow-left me-1"></i><?= escapeHtml(rekovT('Back to taxes')) ?></a>
      </div>
      <div class="card-body">
        <p><?= escapeHtml(rekovT('This register stores enacted Colombian tax parameters with their source and validity. Draft projects are never treated as law.')) ?></p>
        <h4 class="h6 mt-4"><?= escapeHtml(rekovT('Annual UVT values')) ?></h4>
        <?php if (!$uvt_rows) { ?>
          <div class="alert alert-warning"><?= escapeHtml(rekovT('No enacted UVT value is recorded yet. Do not calculate UVT thresholds until a verified DIAN resolution is entered.')) ?></div>
        <?php } else { ?>
          <div class="table-responsive"><table class="table table-hover align-middle">
            <thead><tr><th><?= escapeHtml(rekovT('Tax year')) ?></th><th><?= escapeHtml(rekovT('UVT value')) ?></th><th><?= escapeHtml(rekovT('Validity')) ?></th><th><?= escapeHtml(rekovT('Legal source')) ?></th></tr></thead>
            <tbody><?php foreach ($uvt_rows as $uvt) { ?>
              <tr>
                <td><?= intval($uvt['tax_year']) ?></td>
                <td>COP <?= number_format((float)$uvt['uvt_value'], 0, ',', '.') ?></td>
                <td><?= escapeHtml($uvt['valid_from']) ?> – <?= escapeHtml($uvt['valid_to']) ?></td>
                <td><a href="<?= escapeHtml($uvt['source_url']) ?>" target="_blank" rel="noopener noreferrer"><?= escapeHtml($uvt['legal_source']) ?> <i class="fas fa-external-link-alt"></i></a></td>
              </tr>
            <?php } ?></tbody>
          </table></div>
        <?php } ?>
        <?php if (!in_array($next_year, $recorded_years, true)) { ?>
          <div class="alert alert-info"><strong><?= escapeHtml(rekovT('No enacted UVT value is recorded for')) ?> <?= $next_year ?>.</strong> <?= escapeHtml(rekovT('Do not use a draft amount for tax calculations.')) ?></div>
        <?php } ?>

        <details class="mt-3">
          <summary class="fw-semibold"><?= escapeHtml(rekovT('Register an enacted annual UVT')) ?></summary>
          <div class="alert alert-warning mt-3 mb-3"><?= escapeHtml(rekovT('Only enter a value after DIAN publishes the final resolution. This record is immutable; corrections require an audited database procedure.')) ?></div>
          <form method="post" action="post.php" autocomplete="off" class="row g-3">
            <input type="hidden" name="csrf_token" value="<?= escapeHtml($_SESSION['csrf_token']) ?>">
            <input type="hidden" name="add_colombia_uvt_value" value="1">
            <div class="col-md-2"><label class="form-label" for="uvt_tax_year"><?= escapeHtml(rekovT('Tax year')) ?></label><input class="form-control" id="uvt_tax_year" name="tax_year" type="number" min="<?= $local_year ?>" max="<?= $local_year + 5 ?>" required></div>
            <div class="col-md-3"><label class="form-label" for="uvt_value"><?= escapeHtml(rekovT('UVT value (COP)')) ?></label><input class="form-control" id="uvt_value" name="uvt_value" type="number" min="1" step="1" required></div>
            <div class="col-md-7"><label class="form-label" for="uvt_legal_source"><?= escapeHtml(rekovT('Final DIAN resolution')) ?></label><input class="form-control" id="uvt_legal_source" name="legal_source" maxlength="255" placeholder="Resolución DIAN 000000 de <?= $local_year ?>, artículo 1" required></div>
            <div class="col-md-9"><label class="form-label" for="uvt_source_url"><?= escapeHtml(rekovT('Official DIAN source URL')) ?></label><input class="form-control" id="uvt_source_url" name="source_url" type="url" maxlength="512" placeholder="https://normograma.dian.gov.co/..." required></div>
            <div class="col-12"><div class="form-check"><input class="form-check-input" type="checkbox" id="confirm_final_resolution" name="confirm_final_resolution" value="1" required><label class="form-check-label" for="confirm_final_resolution"><?= escapeHtml(rekovT('I verified this is the final published resolution, not a draft for comments.')) ?></label></div></div>
            <div class="col-md-3"><button class="btn btn-primary" type="submit"><?= escapeHtml(rekovT('Register enacted UVT')) ?></button></div>
          </form>
        </details>

        <h4 class="h6 mt-4">Vigencia de bases y tarifas de retención</h4>
        <p><a class="btn btn-sm btn-outline-primary" href="colombia_withholding_rules.php">Administrar reglas aprobadas de retención</a></p>
        <p class="small text-secondary">La regla aplicable depende de la fecha del pago o abono en cuenta y del concepto. Esta cronología registra vigencia normativa; no calcula tarifas ni sustituye la revisión tributaria.</p>
        <?php if ($regime_rows) { ?>
          <div class="table-responsive"><table class="table table-hover align-middle">
            <thead><tr><th>Vigencia</th><th>Estado</th><th>Regla aplicable</th><th>Fundamento oficial</th></tr></thead>
            <tbody><?php foreach ($regime_rows as $regime) {
                $status = (string) $regime['status_key'];
                $status_label = $status === 'vigente' ? 'Vigente' : ($status === 'transitorio' ? 'Régimen transitorio' : 'Histórico');
            ?>
              <tr>
                <td class="text-nowrap"><?= escapeHtml($regime['valid_from']) ?> – <?= escapeHtml($regime['valid_to'] ?: 'vigente') ?></td>
                <td><span class="badge <?= $status === 'vigente' ? 'text-bg-success' : 'text-bg-secondary' ?>"><?= escapeHtml($status_label) ?></span></td>
                <td><?= escapeHtml($regime['summary']) ?></td>
                <td><a href="<?= escapeHtml($regime['source_url']) ?>" target="_blank" rel="noopener noreferrer"><?= escapeHtml($regime['legal_source']) ?></a></td>
              </tr>
            <?php } ?></tbody>
          </table></div>
        <?php } else { ?>
          <div class="alert alert-warning">No hay un historial de vigencia registrado. No liquides retenciones automáticamente.</div>
        <?php } ?>

        <h4 class="h6 mt-4"><?= escapeHtml(rekovT('Current technical and legal references')) ?></h4>
        <ul class="mb-0">
          <li><a href="https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documentacion-tecnica/" target="_blank" rel="noopener noreferrer">DIAN · <?= escapeHtml(rekovT('Electronic invoicing technical documentation')) ?></a> — <?= escapeHtml(rekovT('The current published sales-invoice technical annex is version 1.9.')) ?></li>
          <li><a href="https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0238_2025.htm" target="_blank" rel="noopener noreferrer">DIAN · Resolución 000238 de 2025</a> — <?= escapeHtml(rekovT('Sets 2026 UVT at COP 52,374.')) ?></li>
          <li><a href="https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0227_2025.htm" target="_blank" rel="noopener noreferrer">DIAN · Resolución 227 de 2025</a> — Resolución Única en materia tributaria; su Título 5 compila el sistema de facturación y sus modificaciones deben revisarse en la fuente oficial.</li>
          <li><a href="https://www.dian.gov.co/Prensa/Paginas/NN-Proyecto-de-Resolucion-25-11-2026.aspx" target="_blank" rel="noopener noreferrer">DIAN · <?= escapeHtml(rekovT('2027 UVT draft')) ?></a> — La consulta pública cerró el 4 de diciembre de 2026. El proyecto sigue sin incorporarse como valor promulgado en este registro; no se usa para cálculos.</li>
          <li><a href="https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_17683_2026.htm" target="_blank" rel="noopener noreferrer">DIAN · Concepto 017683 de 2026</a> — <?= escapeHtml(rekovT('Explains the effective timing of the 2026 withholding-rule changes.')) ?></li>
        </ul>

      </div>
    </div>
  </div>
</div>
<?php require_once "includes/footer.php"; ?>
