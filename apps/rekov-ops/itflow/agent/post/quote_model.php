<?php
defined('FROM_POST_HANDLER') || die("Direct file access is not allowed");

$date = escapeSql($_POST['date']);
$expire = escapeSql($_POST['expire']);
$category = intval($_POST['category']);
$scope = escapeSql($_POST['scope'] ?? '');
$quote_discount = round(floatval($_POST['quote_discount'] ?? 0), 2);

// Bound and SQL-escape proposal text at the request boundary. These are
// commercial terms only; fiscal documents are registered separately when issued externally.
$quote_text = function ($key) use ($mysqli) {
    $value = trim((string) ($_POST[$key] ?? ''));
    if (strlen($value) > 20000) {
        flashAlert('Cada sección de la propuesta admite hasta 20.000 bytes.', 'error');
        redirect();
    }
    return mysqli_real_escape_string($mysqli, $value);
};
$quote_object = $quote_text('quote_object');
$quote_requirements = $quote_text('quote_requirements');
$quote_deliverables = $quote_text('quote_deliverables');
$quote_exclusions = $quote_text('quote_exclusions');
$quote_timeline = $quote_text('quote_timeline');
$quote_payment_terms = $quote_text('quote_payment_terms');
$quote_warranty = $quote_text('quote_warranty');
$quote_acceptance = $quote_text('quote_acceptance');

$quote_proposal_sql = "quote_object = '$quote_object', quote_requirements = '$quote_requirements', quote_deliverables = '$quote_deliverables', quote_exclusions = '$quote_exclusions', quote_timeline = '$quote_timeline', quote_payment_terms = '$quote_payment_terms', quote_warranty = '$quote_warranty', quote_acceptance = '$quote_acceptance'";

$config_quote_prefix = escapeSql($config_quote_prefix);
