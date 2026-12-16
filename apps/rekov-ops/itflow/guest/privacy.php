<?php
require_once $_SERVER['DOCUMENT_ROOT'] . '/guest/includes/inc_all_guest.php';
$company = billingCompany();
?>
<main class="container py-4" style="max-width: 860px">
    <p class="text-uppercase fw-bold text-success small mb-2">Rekov Ops · Información de privacidad</p>
    <h1 class="h2">Tratamiento de datos personales</h1>
    <p>Esta información describe el tratamiento de datos ingresados en los formularios públicos de atención operados por <?= escapeHtml($company['company_name'] ?? $session_company_name) ?>. La confirmación de lectura es opcional y no condiciona la radicación de una solicitud ni el ejercicio de tus derechos.</p>
    <h2 class="h5 mt-4">Responsable y contacto</h2>
    <p><strong><?= escapeHtml($company['company_legal_name_display'] ?? $session_company_name) ?></strong><?= !empty($company['company_tax_id_display']) ? ' · NIT ' . escapeHtml($company['company_tax_id_display']) : '' ?><?= !empty($company['company_judicial_address']) ? ' · Dirección de notificación: ' . escapeHtml($company['company_judicial_address']) : '' ?><?= !empty($company['phone_display']) ? ' · Teléfono: ' . escapeHtml($company['phone_display']) : '' ?><?= !empty($company['company_email']) ? ' · Correo: ' . escapeHtml($company['company_email']) : '' ?>.</p>
    <p>Para ejercer consultas o solicitudes sobre tus datos personales, utiliza el <a href="/guest/consumer_request.php">formulario de atención</a> e indica que se trata de un asunto de protección de datos. Verificaremos la identidad antes de entregar o modificar información.</p>
    <h2 class="h5 mt-4">Datos y finalidades</h2>
    <p>En el formulario de peticiones, quejas y reclamos se solicitan nombre y correo; el teléfono y la referencia comercial son opcionales. El texto que envíes puede contener otros datos que decidas aportar. Se usan para recibir, clasificar, gestionar, responder y permitir el seguimiento de tu solicitud, mantener el registro de atención y atender obligaciones legales aplicables.</p>
    <h2 class="h5 mt-4">Acceso, conservación y seguridad</h2>
    <p>La información queda en el sistema administrativo de la organización y es accesible a personal autorizado que gestiona solicitudes. El enlace privado de seguimiento permite consultar el radicado y las respuestas; guárdalo y no lo compartas con terceros. Los datos se conservan durante el tiempo necesario para gestionar la solicitud, documentar su atención y cumplir los periodos legales o contractuales que correspondan.</p>
    <h2 class="h5 mt-4">Tus derechos</h2>
    <p>Puedes solicitar consulta, actualización, corrección o supresión cuando proceda, y revocar la autorización en los casos previstos por la ley. La solicitud debe identificar los datos y permitir verificar tu identidad. La supresión puede estar limitada por obligaciones de conservación o defensa de derechos. Si consideras que tu solicitud no fue atendida, puedes acudir a la Superintendencia de Industria y Comercio.</p>
    <p class="small text-secondary mt-4">Versión PQR-privacy-2026-12.2 · 16 de diciembre de 2026.</p>
</main>
<?php require_once $_SERVER['DOCUMENT_ROOT'] . '/includes/footer.php'; ?>
