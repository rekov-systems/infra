<script src="<?= staticFileUrl('/js/http.js') ?>"></script>
<script src="<?= staticFileUrl('/js/autocomplete.js') ?>"></script>
<script src="<?= staticFileUrl('/js/itflow_select.js') ?>"></script>
<script src="<?= staticFileUrl('/js/app.js') ?>"></script>

<?php
    $content = ob_get_clean();

    // Modal content travels inside a JSON envelope, so translate the HTML
    // fragment here rather than touching the JSON response or its scripts.
    if (function_exists('rekovTranslateHtmlResponse')) {
        $content = rekovTranslateHtmlResponse($content);
    }

    // Return the title and content as a JSON response
    echo json_encode(['content' => $content]);
    exit();
?>
