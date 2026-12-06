<?php

/* Customer-certified withholdings on issued sales invoices; never cash or JCFlow payload fields. */

function colombiaSalesWithholdingTypes(): array
{
    return [
        'retefuente' => 'Income tax withholding (ReteFuente)',
        'reteiva' => 'VAT withholding (ReteIVA)',
        'reteica' => 'Municipal ICA withholding (ReteICA)',
        'autorretefuente' => 'Income tax self-withholding',
    ];
}

function colombiaSalesWithholdingRows(int $invoice_id): array
{
    global $mysqli;
    $invoice_id = intval($invoice_id);
    $rows = [];
    $sql = mysqli_query($mysqli, "SELECT w.*, f.file_name FROM colombia_sales_withholdings w
        LEFT JOIN files f ON f.file_id = w.file_id AND f.file_client_id = w.client_id
        WHERE w.invoice_id = $invoice_id ORDER BY w.created_at DESC, w.withholding_id DESC");
    while ($row = mysqli_fetch_assoc($sql)) {
        $rows[] = $row;
    }
    return $rows;
}

function colombiaSalesWithheld(int $invoice_id): float
{
    global $mysqli;
    $invoice_id = intval($invoice_id);
    $row = mysqli_fetch_row(mysqli_query($mysqli, "SELECT COALESCE(SUM(withheld_amount), 0)
        FROM colombia_sales_withholdings WHERE invoice_id = $invoice_id AND status = 'verified'"));
    return round((float) ($row[0] ?? 0), 2);
}

function colombiaSalesWithholdingFiles(int $client_id): array
{
    global $mysqli;
    $client_id = intval($client_id);
    $rows = [];
    $sql = mysqli_query($mysqli, "SELECT file_id, file_name, file_created_at FROM files
        WHERE file_client_id = $client_id AND file_archived_at IS NULL AND file_ext IN ('pdf','png','jpg','jpeg')
        ORDER BY file_created_at DESC, file_id DESC LIMIT 200");
    while ($row = mysqli_fetch_assoc($sql)) {
        $rows[] = $row;
    }
    return $rows;
}

/** Validate what the customer's certificate states; this does not calculate Colombian tax. */
function colombiaSalesWithholdingInput(array $input): array
{
    $type = trim((string) ($input['withholding_type'] ?? ''));
    $certificate = trim((string) ($input['certificate_number'] ?? ''));
    $date = trim((string) ($input['withholding_date'] ?? ''));
    $base_raw = trim((string) ($input['taxable_base'] ?? ''));
    $rate_raw = trim((string) ($input['rate_percent'] ?? ''));
    $amount_raw = trim((string) ($input['withheld_amount'] ?? ''));
    $file_id = intval($input['file_id'] ?? 0);
    $notes = trim((string) ($input['notes'] ?? ''));
    $parsed_date = DateTimeImmutable::createFromFormat('!Y-m-d', $date);

    if (!array_key_exists($type, colombiaSalesWithholdingTypes())) {
        throw new InvalidArgumentException('Selecciona un tipo de retención admitido.');
    }
    if ($certificate === '' || mb_strlen($certificate) > 120) {
        throw new InvalidArgumentException('Ingresa el número del certificado de retención.');
    }
    if (!$parsed_date || $parsed_date->format('Y-m-d') !== $date) {
        throw new InvalidArgumentException('La fecha del certificado no es válida.');
    }
    foreach (['base' => $base_raw, 'tarifa' => $rate_raw, 'valor' => $amount_raw] as $label => $value) {
        if ($value === '' || !is_numeric($value) || !is_finite((float) $value)) {
            throw new InvalidArgumentException("El $label certificado debe ser numérico.");
        }
    }
    $base = round((float) $base_raw, 2, PHP_ROUND_HALF_UP);
    $rate = round((float) $rate_raw, 6, PHP_ROUND_HALF_UP);
    $amount = round((float) $amount_raw, 2, PHP_ROUND_HALF_UP);
    if ($base <= 0 || $rate <= 0 || $rate > 100 || $amount <= 0) {
        throw new InvalidArgumentException('La base, tarifa y retención deben ser valores positivos; la tarifa no puede superar 100%.');
    }
    if ($file_id < 1) {
        throw new InvalidArgumentException('Adjunta el certificado desde los archivos del cliente antes de registrarlo.');
    }
    if (mb_strlen($notes) > 1000) {
        throw new InvalidArgumentException('Las notas no pueden superar 1.000 caracteres.');
    }
    return [
        'type' => $type, 'certificate' => $certificate, 'date' => $date,
        'base' => $base, 'rate' => $rate, 'amount' => $amount,
        'file_id' => $file_id, 'notes' => $notes,
    ];
}

function colombiaSalesWithholdingStatusLabel(string $status): string
{
    $label = [
        'reported' => 'Reported · pending review',
        'verified' => 'Verified',
        'rejected' => 'Rejected',
    ][$status] ?? 'Unknown status';
    return function_exists('rekovT') ? rekovT($label) : $label;
}
