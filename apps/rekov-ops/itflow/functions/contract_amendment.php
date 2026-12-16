<?php

/** Return the immutable amendment records for one contract, oldest first. */
function contractAmendmentsForContract($contract_id) {
    global $mysqli;
    $rows = [];
    $contract_id = intval($contract_id);
    if ($contract_id < 1) return $rows;
    $result = mysqli_query($mysqli, "SELECT a.*, s.contract_signature_id, s.contract_signature_url_key,
        s.contract_signature_client_signed_at AS signature_client_signed_at,
        s.contract_signature_agent_signed_at AS signature_agent_signed_at,
        s.contract_signature_withdrawn_at AS signature_withdrawn_at,
        s.contract_signature_document_hash AS signature_document_hash
        FROM contract_amendments a
        LEFT JOIN contract_signatures s ON s.contract_signature_amendment_id = a.contract_amendment_id
        WHERE a.contract_amendment_contract_id = $contract_id
        ORDER BY a.contract_amendment_number DESC");
    if ($result) while ($row = mysqli_fetch_assoc($result)) $rows[] = $row;
    return $rows;
}

/** Build the exact terms captured in the signed amendment snapshot. */
function contractAmendmentDocument(array $contract, array $fields, $number) {
    $bill_to = billingBillTo(intval($contract['contract_client_id'] ?? 0));
    $company = billingCompany();
    $date = static function ($value) {
        return function_exists('formatDate') ? formatDate($value) : date('Y-m-d', strtotime($value));
    };
    $currency = (string) ($contract['client_currency_code'] ?? '');
    $amount = static function ($value) use ($currency) {
        return function_exists('billingMoney') ? billingMoney($value, $currency) : number_format((float) $value, 2) . ' ' . $currency;
    };
    $safe = static fn($value) => escapeHtml((string) $value);
    $title = 'Otrosí ' . intval($number) . ' · ' . $fields['title'];
    $html = '<h1 class="itflow-contract-doc-title">' . $safe($title) . '</h1>'
        . '<p class="itflow-contract-doc-between">Este otrosí se refiere al contrato <strong>' . $safe($contract['contract_name'])
        . '</strong>, celebrado entre <strong>' . $safe($company['company_legal_name_display'] ?? $company['company_name'] ?? '') . '</strong>'
        . (!empty($company['company_trade_name_display']) ? ' (' . $safe(rekovT('Trade name')) . ': ' . $safe($company['company_trade_name_display']) . ')' : '')
        . (!empty($company['company_tax_id_display']) ? ' (' . $safe(rekovT('Tax ID')) . ': ' . $safe($company['company_tax_id_display']) . ')' : '')
        . (!empty($company['company_judicial_address']) ? ', con dirección para notificaciones judiciales en ' . $safe($company['company_judicial_address']) : '')
        . ' y <strong>' . $safe($bill_to['legal_name_display'] ?? $contract['client_name']) . '</strong>'
        . (!empty($bill_to['trade_name_display']) && $bill_to['trade_name_display'] !== ($bill_to['legal_name_display'] ?? '') ? ' (' . $safe(rekovT('Trade name')) . ': ' . $safe($bill_to['trade_name_display']) . ')' : '')
        . (!empty($bill_to['tax_id_display']) ? ', identificada con ' . $safe($bill_to['tax_id_display']) : '')
        . '. Conserva el documento original y deja constancia únicamente de los cambios descritos aquí.</p>'
        . '<h2 class="itflow-contract-doc-heading">Vigencia del cambio</h2><p>Los cambios acordados entrarán en vigor el ' . $safe($date($fields['effective_date'])) . ' una vez firmado por ambas partes.</p>'
        . '<h2 class="itflow-contract-doc-heading">Precio</h2><table class="itflow-contract-doc-table" width="100%" cellpadding="5" cellspacing="0"><tbody>'
        . '<tr><th>Precio anterior</th><td>' . $safe($amount($fields['previous_price'])) . ' · ' . $safe($fields['price_frequency']) . '</td></tr>'
        . '<tr><th>Precio acordado</th><td><strong>' . $safe($amount($fields['new_price'])) . ' · ' . $safe($fields['price_frequency']) . '</strong></td></tr></tbody></table>'
        . (!empty($fields['recurring_item_name']) ? '<p>La línea recurrente <strong>' . $safe($fields['recurring_item_name']) . '</strong> actualizará su precio unitario a partir de la primera fecha de cobro igual o posterior a la vigencia, una vez firmado por ambas partes. Las facturas ya generadas no cambian.</p>' : '')
        . '<h2 class="itflow-contract-doc-heading">Alcance anterior</h2><div>' . nl2br($safe($fields['previous_scope'])) . '</div>'
        . '<h2 class="itflow-contract-doc-heading">Alcance acordado</h2><div>' . nl2br($safe($fields['new_scope'])) . '</div>';
    if ($fields['reason'] !== '') $html .= '<h2 class="itflow-contract-doc-heading">Motivo y condiciones del cambio</h2><div>' . nl2br($safe($fields['reason'])) . '</div>';
    $html .= '<p class="itflow-contract-doc-between">Las demás condiciones del contrato original que no se modifican expresamente en este documento permanecen iguales. Este otrosí y el contrato original deben conservarse juntos.</p>';
    return $html;
}

/** Do not apply a contract price to a recurring schedule with a different period. */
function contractAmendmentFrequencyMatchesRecurring($price_frequency, $recurring_frequency) {
    $frequency = mb_strtolower(trim((string) $price_frequency), 'UTF-8');
    $frequency = strtr($frequency, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u']);
    if (!in_array((string) $recurring_frequency, ['month', 'quarter', 'year'], true)) return false;
    $pattern = match ((string) $recurring_frequency) {
        'month' => '/\b(mensual|mes|meses|monthly|month|months)\b/u',
        'quarter' => '/\b(trimestral|trimestre|trimestres|quarterly|quarter|quarters)\b/u',
        'year' => '/\b(anual|ano|anos|yearly|annual|year|years)\b/u',
        default => '',
    };
    return preg_match($pattern, $frequency) === 1;
}

/** Apply an executed amendment's selected recurring unit price before issuing the first invoice due on or after its effective date. */
function contractAmendmentApplyRecurringPrice($recurring_invoice_id, $through_date) {
    global $mysqli;
    $recurring_invoice_id = intval($recurring_invoice_id);
    $through_date = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $through_date) ? (string) $through_date : date('Y-m-d');
    if (!$recurring_invoice_id) return true;
    $sql = mysqli_query($mysqli, "SELECT a.* FROM contract_amendments a
        JOIN contracts c ON c.contract_id = a.contract_amendment_contract_id
        WHERE c.contract_recurring_invoice_id = $recurring_invoice_id
            AND a.contract_amendment_status = 'executed'
            AND a.contract_amendment_recurring_item_id IS NOT NULL
            AND a.contract_amendment_effective_date <= '" . escapeSql($through_date) . "'
            AND a.contract_amendment_billing_applied_at IS NULL
        ORDER BY a.contract_amendment_effective_date, a.contract_amendment_number");
    if (!$sql) return false;
    while ($amendment = mysqli_fetch_assoc($sql)) {
        $amendment_id = intval($amendment['contract_amendment_id']);
        $item_id = intval($amendment['contract_amendment_recurring_item_id']);
        $item_result = mysqli_query($mysqli, "SELECT item_price, item_quantity FROM recurring_invoice_items WHERE item_id = $item_id AND item_recurring_invoice_id = $recurring_invoice_id LIMIT 1");
        $item = $item_result ? mysqli_fetch_assoc($item_result) : null;
        $issue = '';
        if (!$item) {
            $issue = 'The selected recurring billing line no longer exists. Ask an administrator to repair the amendment link before generating this invoice.';
        } else {
            $current = round((float) $item['item_price'], 2);
            $previous = round((float) $amendment['contract_amendment_previous_price'], 2);
            $new = round((float) $amendment['contract_amendment_new_price'], 2);
            if (abs($current - $new) < 0.005) {
                // A previous run may have changed the line and stopped before recording its application.
            } elseif (abs($current - $previous) >= 0.005) {
                $issue = 'The recurring line price changed after the amendment was sent. Review it against the signed price before generating this invoice.';
            } else {
                $subtotal = round((float) $item['item_quantity'] * $new, 2);
                mysqli_query($mysqli, "UPDATE recurring_invoice_items SET item_price = $new, item_subtotal = $subtotal WHERE item_id = $item_id AND item_recurring_invoice_id = $recurring_invoice_id AND item_price = $previous");
                if (mysqli_affected_rows($mysqli) !== 1) {
                    $check = mysqli_fetch_assoc(mysqli_query($mysqli, "SELECT item_price FROM recurring_invoice_items WHERE item_id = $item_id AND item_recurring_invoice_id = $recurring_invoice_id LIMIT 1"));
                    if (!$check || abs(round((float) $check['item_price'], 2) - $new) >= 0.005) {
                        $issue = 'The recurring line changed concurrently. Review its price before generating this invoice.';
                    }
                }
            }
        }
        if ($issue !== '') {
            mysqli_query($mysqli, "UPDATE contract_amendments SET contract_amendment_billing_issue = '" . escapeSql($issue) . "' WHERE contract_amendment_id = $amendment_id AND contract_amendment_billing_applied_at IS NULL");
            logApp('Contract amendment', 'error', "Recurring price update blocked invoice generation for amendment $amendment_id: $issue");
            return false;
        }
        billingRecalc('recurring', $recurring_invoice_id);
        mysqli_query($mysqli, "UPDATE contract_amendments SET contract_amendment_billing_applied_at = NOW(), contract_amendment_billing_issue = NULL WHERE contract_amendment_id = $amendment_id AND contract_amendment_billing_applied_at IS NULL");
        if (mysqli_affected_rows($mysqli) === 1) {
            $previous = billingMoney($amendment['contract_amendment_previous_price'], $amendment['contract_amendment_currency_code']);
            $new = billingMoney($amendment['contract_amendment_new_price'], $amendment['contract_amendment_currency_code']);
            billingLog('recurring', $recurring_invoice_id, 'Contract amendment', "Applied signed amendment {$amendment['contract_amendment_number']} on its effective billing date: $previous to $new per unit");
        }
    }
    return true;
}

function contractAmendmentStatusLabel(array $amendment) {
    if (!empty($amendment['signature_withdrawn_at'])) return ['Retirado', 'secondary'];
    $status = (string) ($amendment['contract_amendment_status'] ?? '');
    return match ($status) {
        'sent' => ['Enviado para firma', 'primary'],
        'client_signed' => ['Pendiente de firma de Rekov', 'warning'],
        'executed' => ['Firmado por ambas partes', 'success'],
        default => ['Borrador', 'secondary'],
    };
}

/** Human-readable state of the optional recurring-invoice price update. */
function contractAmendmentBillingState(array $amendment) {
    if (empty($amendment['contract_amendment_recurring_item_id'])) return ['Sin cambio automático de cobro recurrente', 'secondary'];
    if (in_array(($amendment['contract_amendment_status'] ?? ''), ['withdrawn', 'declined'], true)) return ['Otrosí retirado; no se aplicará el cambio de precio.', 'secondary'];
    if (!empty($amendment['contract_amendment_billing_issue'])) return ['Revisión requerida: ' . (string) $amendment['contract_amendment_billing_issue'], 'danger'];
    if (!empty($amendment['contract_amendment_billing_applied_at'])) return ['Precio recurrente actualizado el ' . formatDate($amendment['contract_amendment_billing_applied_at']), 'success'];
    if (($amendment['contract_amendment_status'] ?? '') === 'executed') return ['Se actualizará antes de la primera factura desde ' . formatDate($amendment['contract_amendment_effective_date']), 'info'];
    return ['La actualización espera la firma de ambas partes', 'secondary'];
}
