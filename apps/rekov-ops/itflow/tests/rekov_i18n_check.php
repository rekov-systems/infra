<?php
putenv('REKOV_OPS_LOCALE=es_CO');
require_once __DIR__ . '/../functions/rekov_i18n.php';
define('FROM_SETUP', true);
require_once __DIR__ . '/../setup/setup_forms.php';

$cases = [
    'Spanish locale option is visible in Spanish' => ['Spanish (Colombia)', 'Español (Colombia)'],
    'recurrent activity state is translated' => ['Running', 'En curso'],
    'support copy action is localized' => ['Copy for Support', 'Copiar para soporte'],
    'admin health check is localized' => ['Check Again', 'Volver a comprobar'],
    'login role choice is translated' => ['Log in as Agent', 'Iniciar como agente'],
    'login client role choice is translated' => ['Log in as Client', 'Iniciar como cliente'],
    'login MFA instructions are translated' => ['Enter the 6-digit code from your authenticator app.', 'Ingresa el código de 6 dígitos de tu aplicación de autenticación.'],
    'login passkey action is translated' => ['Sign in with a passkey', 'Iniciar sesión con una llave de acceso'],
    'MFA setup heading is translated' => ['Set up multi-factor authentication', 'Configura la autenticación de dos factores'],
    'billing AI writer ticket selection is translated as a full label' => ['Use ticket', 'Usar ticket'],
    'recurring billing period help is translated' => ['in the scope, notes or an invoice line. Each invoice then shows the period it covers.', 'en el alcance, las notas o una línea de la factura. Así, cada factura indicará el periodo que cubre.'],
    'customer invoice contact prompt is localized' => ['Questions about this invoice? Contact', '¿Tienes preguntas sobre esta factura? Contacta a'],
    'customer contact methods use natural Spanish' => ['by email', 'por correo'],
    'customer phone fallback is localized' => ['by phone', 'por teléfono'],
    'customer phone alternative is localized' => ['or by phone', 'o por teléfono'],
    'login MFA action is translated' => ['Verify & Sign In', 'Verificar e iniciar sesión'],
    'login help link is translated' => ['Help center', 'Centro de ayuda'],
    'login remembered browser duration uses a translated format string' => [sprintf(rekovT('Remember this browser for %d days'), 30), 'Recordar este navegador durante 30 días'],
    'database structure heading is localized' => ['Structure', 'Estructura'],
    'database collation repair action is localized' => ['Repair Collations', 'Reparar intercalaciones'],
    'database exact-count action is localized' => ['Count exactly', 'Contar exactamente'],
    'custom links administration is localized' => ['Custom Links', 'Enlaces personalizados'],
    'scheduled job switch is localized' => ['Turn Cron Off', 'Desactivar Cron'],
    'test email action is localized' => ['Send a test email', 'Enviar un correo de prueba'],
    'credential decryption label is localized' => ['Credential decryption password', 'Contraseña para descifrar credenciales'],
    'one-time API key warning is localized' => ['Copy both now - they aren\'t shown again.', 'Copia ambos valores ahora; no volverán a mostrarse.'],
    'app log export action is localized' => ['Export App Logs', 'Exportar registros de la aplicación'],
    'asset type creation is localized' => ['New Asset Type', 'Nuevo tipo de activo'],
    'client profitability report is localized' => ['Client Profitability', 'Rentabilidad por cliente'],
    'API call count label is localized' => ['API calls', 'Llamadas a la API'],
    'no-MFA status label is localized' => ['No MFA', 'Sin MFA'],
    'missing dates use a Spanish label' => ['No date', 'Sin fecha'],
    'equipment manufacturer uses Spanish terminology' => ['Manufacturer', 'Fabricante'],
    'same-day financial comparison is localized' => ['on the same days of', 'en los mismos días de'],
    'removed inventory sync state is localized' => ['stopped listing it', 'dejó de mostrarlo'],
    'canned response helper text is localized' => ['Set on the reply when it is picked', 'Se añade a la respuesta al seleccionarla.'],
    'review summary label is localized' => ['A summary for it', 'Resumen'],
    'expense markup label uses Colombian wording' => ['Markup', 'Recargo'],
    'AI models navigation is localized' => ['Models', 'Modelos'],
    'unlinked external-service client status is localized' => ['Its client was deleted', 'Se eliminó el cliente asociado'],
    'unlinked external-service recovery hint is localized' => ['Its client was deleted in ITFlow - link it again', 'El cliente asociado se eliminó de Rekov Ops; vuelve a vincularlo.'],
    'document fill-in field uses Spanish' => ['Answer', 'Respuesta'],
    'product repricing table labels the document column' => ['Document', 'Documento'],
    'certificate action uses the Spanish verb' => ['Check', 'Verificar'],
    'bulk edit action is translated' => ['Set', 'Aplicar'],
    'mail technical headers are translated' => ['Headers', 'Encabezados'],
    'network subnet label is translated' => ['Subnet', 'Subred'],
    'modal selection action is translated' => ['Pick', 'Elegir'],
    'Locale is described as formatting, not interface language' => ['Regional format and currency', 'Formato regional y moneda'],
    'Regional selector does not claim to switch application language' => ['- Regional format -', '- Formato regional -'],
    'Quote action is translated' => ['Make Invoice', 'Crear factura'],
    'Quote pipeline is localized' => ['Awaiting answer', 'Pendiente de respuesta'],
    'Quote conversion pipeline is localized' => ['Accepted, to invoice', 'Aceptadas, pendientes de facturar'],
    'Invoice collection period is localized' => ['Collected, 30 days', 'Recaudado · últimos 30 días'],
    'Quote count wording is localized' => ['out with clients', 'enviadas a clientes'],
    'Invoice counter has a reviewed singular label' => ['unpaid invoice', 'factura pendiente de pago'],
    'Invoice counter has a reviewed plural label' => ['unpaid invoices', 'facturas pendientes de pago'],
    'Payment counter has a reviewed plural label' => ['payments', 'pagos'],
    'Quote counter has a reviewed plural label' => ['quotes', 'cotizaciones'],
    'Invoice status help is localized' => ['Past their due date and not paid in full', 'Vencidas y pendientes de pago total.'],
    'Invoice overdue status help matches the live label' => ['Sent, and not paid in full', 'Enviadas y pendientes de pago total.'],
    'Quote validity uses Colombian Spanish' => ['Good until', 'Válida hasta'],
    'Quote expiration explains the last acceptance day' => ['Last day to accept', 'Último día para aceptar'],
    'Quote countdown interpolates remaining days' => [sprintf(rekovT('%d days remain'), 3), 'Quedan 3 días'],
    'Quote continuation prompt is localized' => ['Tell us if you would like to proceed.', 'Cuéntanos si deseas continuar.'],
    'Expired quote state is localized' => ['This quote has expired', 'Esta cotización venció'],
    'Quote update action is localized' => ['Request an updated quote', 'Solicitar una cotización actualizada'],
    'New quote action is localized' => ['Request a new quote', 'Solicitar una nueva cotización'],
    'Accepted quote thank-you state is localized' => ['Accepted - thank you', 'Aceptada. Gracias.'],
    'Supplier fiscal tab is localized' => ['Fiscal profile', 'Perfil fiscal'],
    'Colombian client identity type label is localized' => ['Identification type (Colombia)', 'Tipo de identificación (Colombia)'],
    'Colombian supplier identity type label is localized' => ['Colombian identity document type', 'Tipo de documento de identidad colombiano'],
    'PPT identity type is localized' => ['Temporary Protection Permit (PPT)', 'Permiso por Protección Temporal (PPT)'],
    'PEP identity type is localized' => ['Special Stay Permit (PEP)', 'Permiso Especial de Permanencia (PEP)'],
    'minor identity type is localized' => ['Identity card for minors', 'Tarjeta de identidad'],
    'client briefing notes are localized' => ['Gate codes, quirks, who to ask for - anything the next person should know', 'Instrucciones de acceso, particularidades y contactos que le servirán a la siguiente persona.'],
    'Supplier classification does not guess legal status' => ['Not verified', 'Sin verificar'],
    'Quote acceptance confirmation is translated' => ['Mark quote accepted', 'Marcar cotización como aceptada'],
    'Open action and state are distinct' => ['Open', 'Abrir'],
    'Open state has a contextual label' => ['Open status', 'Abierto'],
    'Billing cadence is not translated as a past-tense verb' => ['Billing frequency', 'Frecuencia de cobro'],
    'Product sourcing tab uses Spanish' => ['Ordering', 'Abastecimiento'],
    'Product public listing explanation is Spanish' => ['What the client sees under the line - what it covers, per user per month, what is included', 'Describe lo que verá el cliente en el concepto: alcance, inclusiones y unidad de cobro.'],
    'Product cost is clearly internal' => ['what it costs you', 'costo interno'],
    'Quote state keeps feminine agreement' => ['Accepted quote', 'Aceptada'],
    'Customer PDF identifies recipient in Spanish' => ['Bill to', 'Facturar a'],
    'Customer PDF uses Colombian tax identifier label' => ['Due on', 'Vence el'],
    'Customer PDF recurring period is localized' => ['quarter', 'trimestre'],
    'Customer quote uses Spanish commercial heading' => ['Commercial proposal', 'Propuesta comercial'],
    'Tax reference page title is translated' => ['Colombian tax references', 'Referencias tributarias de Colombia'],
    'Tax reference warning distinguishes draft from law' => ['A draft project is not an enacted annual value.', 'Un proyecto de resolución no es un valor anual promulgado.'],
    'Annual UVT section is translated' => ['Annual UVT values', 'Valores anuales de la UVT'],
    'Internal billing paper is not called a fiscal invoice' => ['Internal billing document', 'Documento interno de cobro'],
    'Colombian installation region is translated' => ['Region', 'Región'],
    'Colombian quote line treatment is translated' => ['Tax treatment', 'Tratamiento tributario'],
    'Credit note is translated using Colombian fiscal term' => ['Credit note', 'Nota crédito'],
    'Missing fiscal artifact response is localized' => ['Fiscal artifact is not stored yet', 'El archivo fiscal aún no se ha guardado.'],
    'Regional setting explains its actual scope' => [
        'Controls number, date and currency formatting. It does not change the application language.',
        'Controla el formato de números, fechas y moneda. No cambia el idioma de la interfaz.',
    ],
    'Application language is explicit on localization screen' => ['Application language', 'Idioma de la interfaz'],
    'email wording editor labels its opening paragraph in Spanish' => ['Opening text', 'Texto inicial'],
    'email wording editor labels its closing paragraph in Spanish' => ['Closing text', 'Texto de cierre'],
    'email wording editor explains automatic placeholders in Spanish' => ['Filled in as it goes', 'Datos que se completan automáticamente'],
    'email wording editor explains the closing text in Spanish' => ['Under the button, in smaller print.', 'Aparece debajo del botón, en texto más pequeño.'],
    'email wording editor reset uses Rekov branding' => ['Restore default wording', 'Restablecer texto predeterminado'],
    'email wording editor reset description is Spanish' => ['Restore Rekov Ops default subject, heading and wording.', 'Restablece el asunto, el encabezado y el texto predeterminados de Rekov Ops.'],
    'email template placeholder description is Spanish' => ['its number - TCK-123', 'su número, por ejemplo TCK-123'],
    'backup screen title is localized' => ['Schedule and retention', 'Programación y retención'],
    'backup encryption warning is localized' => ['Keep a copy somewhere other than this server.', 'Guarda una copia fuera de este servidor.'],
    'restore upload action is localized' => ['Upload a backup to restore', 'Subir una copia para restaurarla'],
    'backup status is localized' => ['Backup status: Complete', 'Completada'],
    'backup type remains understandable in Spanish' => ['Full Backup', 'Copia completa'],
    'scheduled backup explanation is localized' => [sprintf(rekovT('A %1$s is made every night at %2$s'), rekovT('Full Backup'), '02:30'), 'La copia programada (Copia completa) se crea cada noche a las 02:30.'],
    'database backup description is localized' => ['is smaller and quicker, without attachments or documents.', 'es más pequeña y rápida; no incluye archivos adjuntos ni documentos.'],
    'credential vault old-copy confirmation is localized' => [sprintf(rekovT('%1$d old credential copies will stop opening the vault. An agent gets a new one when an admin resets their password; an API key has to be made again to read credentials.'), 2), '2 copias antiguas dejarán de abrir la bóveda. Un agente recibirá una copia nueva cuando un administrador restablezca su contraseña; para una clave API, tendrás que crear otra para volver a consultar credenciales.'],
    'email template placeholder syntax remains intact in the translated hint' => ["Keep [Subject] as it is, so the client's mail program keeps the ticket's emails together.", 'Conserva [Subject] para que el correo del cliente agrupe los mensajes del ticket en la misma conversación.'],
    'Regional format is distinct from application language' => [
        'The interface uses reviewed Spanish (Colombia) labels. The regional settings below only control dates, numbers and currency.',
        'La interfaz usa etiquetas revisadas en español (Colombia). Las opciones regionales de abajo solo controlan el formato de fechas, números y moneda.',
    ],
    'Client onboarding action is translated' => ['Onboard a Client', 'Registrar un cliente'],
    'Project completion action is translated' => ['Mark Complete', 'Marcar como completado'],
    'Project milestone acceptance actions are translated' => ['Require customer acceptance before billing', 'Exigir aceptación del cliente antes de facturar'],
    'Customer response states are translated' => ['Changes requested', 'Cambios solicitados'],
    'Public milestone acceptance action is translated' => ['Accept delivery', 'Aceptar entrega'],
    'Milestone acceptance email is localized' => ['Project delivery ready for your review', 'La entrega del proyecto está lista para revisión'],
    'Milestone change-request action is localized' => ['Save revised delivery', 'Guardar entrega revisada'],
    'Ticket resolution helper is translated' => ['Resolve - No Response...', 'Resolver por falta de respuesta…'],
    'Contract lifecycle summary is translated' => ['Won\'t renew themselves', 'No se renovarán automáticamente'],
    'Product inventory action is translated' => ['Write Off', 'Dar de baja'],
    'Expense bulk action is translated' => ['Set Payment Method', 'Asignar medio de pago'],
    'Project scheduling guidance is translated' => ['Open and not booked', 'Abierto y sin agendar'],
    'Ticket internal visibility is translated' => ['Only your team can see this.', 'Solo tu equipo puede ver este contenido.'],
    'Product catalogue empty state is translated' => ['Nothing in the catalog yet', 'El catálogo aún está vacío'],
    'Ticket queue filters use Colombian support terms' => ['Needs reply', 'Requiere respuesta'],
    'SLA filter is localized' => ['SLA breached', 'ANS incumplido'],
    'Device search placeholder is localized' => ['Search devices...', 'Buscar equipos…'],
    'Client device empty state is localized' => ['No devices yet', 'Aún no hay equipos'],
    'Account empty state is localized' => ['No accounts yet.', 'Aún no hay cuentas.'],
    'Empty search result is localized' => ['Nothing matches.', 'No hay coincidencias.'],
    'Contact search placeholder is localized' => ['Search contacts...', 'Buscar contactos…'],
    'Document upload action is localized' => ['Upload a File', 'Subir un archivo'],
    'Contract template search is localized' => ['Search templates...', 'Buscar plantillas…'],
    'Ticket follow-up action is localized' => ['Work on This One', 'Trabajar en este'],
    'Client portal domain empty state is localized' => ['No domains yet', 'Aún no hay dominios'],
    'Client portal certificate empty state is localized' => ['No certificates yet', 'Aún no hay certificados'],
    'Monthly quote heading is localized' => ['Every month', 'Cada mes'],
    'Quarterly quote heading is localized' => ['Every quarter', 'Cada trimestre'],
    'Annual quote heading is localized' => ['Every year', 'Cada año'],
    'Monthly recurring amount is localized' => ['Each month', 'Cada mes'],
    'Quarterly recurring amount is localized' => ['Each quarter', 'Cada trimestre'],
    'Annual recurring amount is localized' => ['Each year', 'Cada año'],
    'Project list search is localized' => ['Search projects...', 'Buscar proyectos…'],
    'Ticket response action is localized' => ['Send Reply', 'Enviar respuesta'],
    'Customer access language is localized' => ['Accept Quote', 'Aceptar cotización'],
    'Document version actions are localized' => ['Restore This Version', 'Restaurar esta versión'],
    'Markdown import guidance is localized' => ['Nothing is imported until you press Import on the review.', 'No se importa nada hasta que selecciones Importar en la pantalla de revisión.'],
    'Customer payment processor notice is localized' => ['Your card goes straight to Stripe, our payment processor - we never see its number.', 'Los datos de tu tarjeta se envían directamente a Stripe, nuestro procesador de pagos. Rekov nunca ve el número.'],
    'Client overview financial panel is localized' => ['Invoiced and paid', 'Facturado y pagado'],
    'Client overview empty tickets state is localized' => ['No open tickets.', 'No hay tickets abiertos.'],
    'Client overview note status is localized' => ['Saves when you click away', 'Se guarda al salir del campo'],
    'Client overview no-notes placeholder is localized' => ['No notes', 'Sin notas'],
    'Client overview empty invoice state is localized' => ['All invoices are paid.', 'Todas las facturas están pagadas.'],
    'Contract changed after signature warning is translated' => [
        'The contract has changed since it was signed. Send it to sign again for the new version.',
        'El contrato cambió después de firmarse. Envíalo nuevamente para que se firme la versión actualizada.',
    ],
    'Expense receipt action is translated' => ['Download Receipt', 'Descargar comprobante'],
    'Asset navigation vocabulary is translated' => ['Asset', 'Activo'],
    'License administration is translated' => ['New License', 'Nueva licencia'],
    'Password and account controls are translated' => ['Change Password', 'Cambiar contraseña'],
    'Billing collection labels are translated' => ['Pay Invoices', 'Pagar facturas'],
    'Quote email action is translated' => ['Send Quote', 'Enviar cotización'],
    'Quote edit and copy actions are translated' => ['Copy Quote', 'Copiar cotización'],
    'Quote email explanation is translated' => ['An email with a link to view it, accept or decline it, and download it as a PDF.', 'Correo con un enlace para consultar la cotización, aceptarla o rechazarla y descargarla en PDF.'],
    'Recurring quote billing selector is translated' => ['Bill it on', 'Facturar en'],
    'Recurring invoice delivery choice is translated' => ['Emailed as they are made', 'Enviar por correo al generarlas'],
    'Recurring invoice draft choice is translated' => ['Left as drafts to check', 'Dejarlas como borradores para revisar'],
    'Quote invoice action is translated' => ['Make Invoice', 'Crear factura'],
    'Invoice edit action is translated' => ['Edit Invoice', 'Editar factura'],
    'Invoice send action is translated' => ['Send Invoice', 'Enviar factura'],
    'Quote expiry label is translated' => ['valid until', 'Válida hasta'],
    'No recipient email explanation is translated' => ['This client has no primary, billing, technical or important contact with an email address. Type the address to send it to below, flag a contact with one of those roles, or use Mark Sent to record that the quote went out some other way.', 'Este cliente no tiene un contacto principal, de facturación, técnico o importante con correo electrónico. Escribe abajo la dirección de envío, asigna uno de esos roles a un contacto o usa «Marcar como enviada» para registrar que la cotización se envió por otro medio.'],
    'Project and infrastructure actions are translated' => ['New Project', 'Nuevo proyecto'],
    'Internal project option is translated' => ['Internal (no client)', 'Interno (sin cliente)'],
    'Contract signature state is translated' => ['Signed by both', 'Firmado por ambas partes'],
    'Contract signer label is translated' => ['Signed by', 'Firmado por'],
    'Withholding base label is fiscal Spanish' => ['Taxable base', 'Base gravable'],
    'Certificate upload requirement is translated' => ['Upload the certificate to the client files first', 'Primero carga el certificado en los archivos del cliente'],
    'Settings actions use Colombian Spanish' => ['Require Approval', 'Requiere aprobación'],
    'Text-message controls are translated' => ['Send a Test Text', 'Enviar mensaje de texto de prueba'],
    'Backup recovery is translated' => ['Restore a backup', 'Restaurar una copia de seguridad'],
    'Recurring billing is translated' => ['Recurring invoices', 'Facturas recurrentes'],
    'License template administration is translated' => ['New License Template', 'Nueva plantilla de licencia'],
    'Login page title is translated while keeping the company name' => ['Login', 'Iniciar sesión'],
    'Help center label is translated' => ['Help Center', 'Centro de ayuda'],
    'Getting Started setup page title is translated' => ['Get started', 'Primeros pasos'],
    'Getting Started billing setup is translated' => ['Billing', 'Facturación'],
    'Getting Started translated operational description' => [
        'A client to raise tickets and send invoices for - or the demo data, to look around first.',
        'Registra un cliente para crear tickets y enviarle documentos, o carga datos de demostración para explorar primero.',
    ],
    'Getting Started setup action is translated' => ['Skip all', 'Omitir todo'],
    'contract document sent-copy status is localized' => ['Copy sent', 'Copia enviada'],
    'contract signature trail is localized' => ['Opened by the client', 'Abierto por el cliente'],
    'contract paper date label is localized' => ['As of', 'Vigente al'],
    'contract signature placeholder is localized' => ['Name, title and date', 'Nombre, cargo y fecha'],
    'contract document explains the sent snapshot in Spanish' => ['what was signed, as it was.', 'conserva exactamente lo que se firmó.'],
    'signature consent is localized' => ['I have read this contract and agree to it for', 'He leído este contrato y lo acepto en nombre de'],
    'customer contract portal explains the term in Spanish' => ['The term', 'Vigencia'],
    'signature drawing guidance is localized' => ['Sign here with your mouse, finger or pen', 'Firma aquí con el mouse, el dedo o un lápiz'],
    'contract invitation mail body is localized' => ['Please read and sign this contract online. It takes about one minute. After we countersign it, you will receive a copy with both signatures.', 'Lee y firma este contrato en línea; te tomará cerca de un minuto. Cuando lo firmemos por Rekov, recibirás una copia con ambas firmas.'],
    'contract signature mail subject is localized' => ['Sign this contract', 'Firma este contrato'],
    'contract signature duration is localized' => ['1 year', '1 año'],
    'connection controls are translated' => ['Test the Connection', 'Probar la conexión'],
    'support access controls are translated' => ['Multi-factor authentication', 'Autenticación multifactor'],
    'support contact labels are translated' => ['Support phone', 'Teléfono de soporte'],
    'project template actions are translated' => ['New Project Template', 'Nueva plantilla de proyecto'],
    'API key controls are translated' => ['New API Key', 'Nueva clave API'],
    'backup controls are translated' => ['Back Up Now', 'Crear copia de seguridad ahora'],
    'audit navigation is translated' => ['Audit Logs', 'Registros de auditoría'],
    'customer contact entry is translated' => ['Client contacts', 'Contactos del cliente'],
    'client-facing security instructions are translated' => ['Add a Passkey', 'Agregar una llave de acceso'],
    'email-to-ticket action is translated' => ['Split into a New Ticket', 'Dividir en un ticket nuevo'],
    'project billing hours are explained in Spanish' => ["Tickets' time is drawn from the hours included each month - for that month only - and from any hours bought on the contract, before it is billed.", 'El tiempo de los tickets se descuenta primero de las horas incluidas para ese mes y luego de las horas contratadas; el excedente se factura.'],
    'project billable time is localized' => ['Time on billable tickets', 'Tiempo de tickets facturables'],
    'project unbilled time is localized' => ['not invoiced', 'sin facturar'],
    'project ticket ordering is localized' => ['Open ones first.', 'Primero se muestran los abiertos.'],
    'project empty ticket state is localized' => ['No tickets on it yet.', 'Aún no hay tickets en este proyecto.'],
    'project hidden ticket count explanation is localized' => ['more tickets belong to clients you cannot access; they still count towards project progress.', 'tickets adicionales pertenecen a clientes a los que no tienes acceso; también cuentan para el avance del proyecto.'],
    'project schedule collision explanation is localized' => ['tickets are booked at the same time as another ticket assigned to the same agent.', 'tickets coinciden en horario con otro ticket asignado al mismo agente.'],
    'contract included hours rule is localized' => ['Time is drawn from them only while the contract is active.', 'Las horas se descuentan únicamente mientras el contrato está activo.'],
    'contract cancellation hours rule is localized' => ['Cancelled - time is drawn from them until its last day,', 'Cancelado: las horas se descuentan hasta su último día,'],
    'contract terms empty state is localized' => ['No terms written down.', 'Aún no se han registrado condiciones.'],
    'contract terms edit action is localized' => ['Add them', 'Agregar condiciones'],
    'contract low hours notice is localized' => ['Running low.', 'Quedan pocas horas.'],
    'contract exhausted hours notice is localized' => ['All used.', 'Se agotaron.'],
    'contract overage billing notice is localized' => ['Time beyond them goes to Unbilled Time to bill as usual.', 'Las horas adicionales pasan a Tiempo sin facturar para cobrarlas normalmente.'],
    'contract expiry notice is localized' => ['run out on', 'vencen el'],
    'contract time balance label is localized' => ['left', 'disponibles'],
    'contract block validity label is localized' => ['Good for', 'Vigencia'],
    'contract expired hours label is localized' => ['Ran out', 'Vencidas'],
    'contract unlimited expiry label is localized' => ['no end', 'sin vencimiento'],
    'contract included hours label is localized' => ['In the contract', 'Incluido en el contrato'],
    'contract ticket hours usage heading is localized' => ['Drawn by tickets', 'Horas consumidas por tickets'],
    'contract ticket hours usage label is localized' => ['Drawn', 'Consumidas el'],
    'contract partial hours billing label is localized' => ['part - the rest is billed', 'parcial; el excedente se factura'],
    'contract no rate status is localized' => ['No rate', 'Sin tarifa'],
    'contract after-hours rate status is localized' => ['No after-hours rate', 'Sin tarifa fuera del horario laboral'],
    'contract duration unit is localized' => ['hr', 'h'],
    'contract included month hours explanation is localized' => ["This month's included hours are added once it is active.", 'Las horas incluidas del mes se agregan cuando el contrato se activa.'],
    'contract return-hours action is localized' => ['Put the hours back', 'Devolver las horas'],
    'contract return-hours action label is localized' => ['Put back', 'Restituir horas'],
    'contract return-hours confirmation is localized' => ['Its go back on prepaid hours; move the ticket to unbilled time normally.', 'Las horas se reintegrarán al saldo prepagado y el ticket volverá a Tiempo sin facturar para cobrarlo normalmente. El descuento de esta noche no las afectará.'],
    'contract fallback rate explanation is localized' => ['What it leaves empty - another contract in force for the client, else the default in Admin > Settings > Defaults', 'Si este campo queda vacío, se usa otro contrato vigente del cliente; si no hay, se aplica el valor predeterminado en Administración > Configuración > Valores predeterminados.'],
    'contract after-hours explanation is localized' => ['For tickets opened outside the business days and hours in Admin > SLAs', 'Para tickets creados fuera de los días y horarios laborales configurados en Administración > ANS.'],
    'contract remaining days label is localized' => ['remaining', 'restantes'],
    'project open ticket count is localized' => ['open', 'abiertos'],
    'contract notice deadline label is localized' => ['By', 'Hasta el'],
    'contract included monthly hours are explained in Spanish' => ['included each month, for that month only', 'incluidas cada mes y válidas únicamente durante ese mes'],
    'milestone approval creates an internal billing draft' => ['Approve and create draft', 'Aprobar y crear borrador'],
    'milestone draft creation failure explains the saved approval' => ['Milestone approval was saved, but the invoice draft could not be created:', 'La aprobación del hito se guardó, pero no se pudo crear el borrador de factura:'],
    'recurring invoice lifecycle is translated' => ['It starts and stops with the contract', 'Comienza y finaliza con el contrato'],
    'financial statement import is translated' => ['Import Deposits - Income', 'Importar depósitos: ingresos'],
    'predefined response controls are translated' => ['Save Your Reply as a Canned Response', 'Guardar respuesta como predefinida'],
    'backup confirmation protocol token remains unchanged' => ['RESTORE', 'RESTORE'],
    'security key setup is translated' => ['Enter the 6-digit code it shows:', 'Escribe el código de 6 dígitos que aparece:'],
    'scheduled invoice lifecycle label is translated' => ['Waiting for approval', 'Pendiente de aprobación'],
    'phone system state is translated in context' => ['What it sends is turned away', 'Las llamadas entrantes se rechazan'],
    'phone system confirmation explains disabled behavior' => ['What it sends is turned away - calls aren\'t kept and caller ID gets no names - until it is on again.', 'Mientras esté desactivado, se rechazarán las llamadas y no se mostrarán los nombres de quien llama.'],
    'operational backup label is translated' => ['Backup', 'Copia de seguridad'],
    'purchase order finance labels are localized' => ['New Purchase Order', 'Nueva orden de compra'],
    'vendor billing labels are localized' => ['Record Vendor Bill', 'Registrar factura del proveedor'],
    'reconciliation action is localized' => ['Reconcile', 'Conciliar'],
    'recurring expense action is localized' => ['New Recurring Expense', 'Nuevo gasto recurrente'],
    'internal ticket visibility action is localized' => ['Mark as internal', 'Marcar como interno'],
    'billable time action is localized' => ['Mark Billable', 'Marcar como facturable'],
    'purchase stock explanation is localized' => ['Ordered as needed - invoicing it doesn\'t touch stock.', 'Se compra según necesidad; facturarlo no modifica las existencias.'],
    'no project selector is localized' => ['- No project -', '- Sin proyecto -'],
    'order and invoice reference is localized' => ['Order / invoice reference', 'Referencia de orden o factura'],
    'vendor order number is localized' => ['Their order number', 'Número de orden del proveedor'],
    'credit action is localized' => ['Apply Credit', 'Aplicar crédito'],
    'predefined response control is localized' => ['Canned Response', 'Respuesta predefinida'],
    'Primary navigation projects are translated' => ['Projects', 'Proyectos'],
    'Common save action is translated' => ['Save Changes', 'Guardar cambios'],
    'New invoice action is translated' => ['New Invoice', 'Nueva factura'],
    'MFA links and login labels are translated' => ['Email Me a Link', 'Enviarme un enlace'],
    'password form confirmation is translated' => ['Password again *', 'Repite la contraseña *'],
    'card payment action is translated' => ['Pay Invoice', 'Pagar factura'],
    'billing autopay label is translated' => ['Autopay is on', 'Los pagos automáticos están activados'],
    'card billing section is translated' => ['Cards & Autopay', 'Tarjetas y pagos automáticos'],
    'customer portal access is translated' => ['Portal access', 'Acceso al portal'],
    'DANE municipality field uses correct UTF-8 source' => ['Código municipio DANE', 'Código del municipio (DANE)'],
    'DANE catalog validation error is localized' => ['Enter a valid five-digit DANE municipality code from the official DIVIPOLA catalog.', 'Ingresa un código municipal DANE válido de cinco dígitos según el catálogo oficial DIVIPOLA.'],
    'DANE municipality lookup is searchable in Spanish' => ['Search by code, municipality, or department.', 'Busca por código, municipio o departamento.'],
    'legacy DANE code status is explained in Spanish' => ['Existing code is outside the current DANE catalog.', 'El código registrado no aparece en el catálogo DANE vigente.'],
    'DIAN contact selector is translated' => ['- Select a contact -', '- Selecciona un contacto -'],
    'physical asset selector is translated' => ['Set Physical Location', 'Asignar ubicación física'],
    'role assignment control is translated' => ['Set Roles', 'Asignar roles'],
    'phone assignment control is translated' => ['Set Phone Number', 'Asignar número de teléfono'],
    'IPv6 field is translated' => ['IPv6 address', 'Dirección IPv6'],
    'NAT field is translated' => ['NAT address', 'Dirección NAT'],
    'subscription link label is translated' => ['Subscription link', 'Enlace de suscripción'],
    'ticket request action is translated' => ['Raise a New Ticket', 'Crear un ticket nuevo'],
    'ticket request details prompt is translated' => ['What is happening? *', '¿Qué está ocurriendo? *'],
    'ticket attachment label is translated' => ['Screenshots or files', 'Capturas de pantalla o archivos'],
    'ticket follow-up preferences are translated' => ['About your tickets', 'Sobre tus tickets'],
    'client privacy link action is translated' => ['Forget Them', 'Eliminar esos datos'],
    'client quote acceptance consent is translated' => ['I can accept this quote for', 'Puedo aceptar esta cotización en nombre de'],
    'quote feedback prompt is translated' => ['What would change your mind?', '¿Qué te haría cambiar de opinión?'],
    'secure contact action is translated' => ['Send securely', 'Enviar de forma segura'],
    'client document upload is translated' => ['Upload a File', 'Subir un archivo'],
    'client invite action is translated' => ['Email the Invite Again', 'Reenviar la invitación'],
    'project licensing label is translated' => ['Licenses on it', 'Licencias asignadas'],
    'setup account action is translated' => ['Create your account', 'Crear tu cuenta'],
    'database setup action is translated' => ['Connect and create the tables', 'Conectar y crear las tablas'],
    'backup restoration action is translated' => ['Restore the backup', 'Restaurar la copia de seguridad'],
    'email verification step is translated' => ['Email me a code', 'Enviarme un código por correo'],
    'email verification resend action is translated' => ['Send another code', 'Enviar otro código'],
    'DIAN customer identity type label is translated' => ['Tipo de documento DIAN', 'Tipo de documento DIAN'],
    'unknown device option is translated' => ['None, or not sure', 'Ninguno o no estoy seguro'],
    'stock location filter is translated' => ['- Any site -', '- Cualquier sede -'],
    'document delivery selector is translated' => ['How was it sent? *', '¿Cómo se envió? *'],
    'service catalogue exclusion option is translated' => ['- Not from the catalog -', '- No está en el catálogo -'],
    'client invitation explains portal access in Spanish' => [
        'Give them portal access and email an invite So they can raise and follow tickets here themselves',
        'Dales acceso al portal y envíales una invitación para que puedan crear y consultar sus tickets.',
    ],
    'setup screen action is translated' => ['Set up ITFlow', 'Configurar Rekov Ops'],
    'installation troubleshooting guidance is translated' => ['Where to look when something goes wrong', 'Dónde consultar si algo sale mal'],
    'backup encryption field is translated' => ['Backup encryption key *', 'Clave de cifrado de la copia de seguridad *'],
    'backup restore action is translated' => ['Restoring from the command line instead', 'Restaurar desde la línea de comandos'],
    'multi-factor secret guidance is translated' => ['2FA secret - if it has one, and you can', 'Secreto de autenticación de dos factores, si existe y está disponible'],
    'remembered browser security section is translated' => ['Remembered browsers', 'Navegadores recordados'],
    'MFA turn-off control is translated' => ['Turn MFA Off', 'Desactivar la autenticación multifactor'],
    'calendar preference is translated' => ['Calendars start on', 'La semana del calendario empieza el'],
    'user notification preference is translated' => ['Email me reminders too', 'Enviarme también recordatorios por correo'],
    'canned response sharing guidance is translated' => [
        'Share with everyone - every agent is offered it; it is kept in Admin > Templates > Canned Responses',
        'Compartir con todo el equipo. La respuesta estará disponible en Administración > Plantillas > Respuestas predefinidas.',
    ],
    'bulk expense billing option is translated' => ['Expenses to bill', 'Gastos por facturar'],
    'ticket billing grouping option is translated' => ['A line for each ticket', 'Un concepto por ticket'],
    'mileage report label is translated' => ['Mileage Report', 'Informe de kilometraje'],
    'software type filter is translated' => ['- Any software type -', '- Cualquier tipo de software -'],
    'monthly schedule label is translated' => ['Every month', 'Cada mes'],
    'autopay off option explains the customer action' => ['Off - the client pays each invoice', 'Desactivado: el cliente paga cada factura por separado'],
    'bank statement editing action is translated' => ['Change the Statement', 'Editar el extracto'],
    'bank reconciliation action is translated' => ['Start Reconciling', 'Iniciar conciliación'],
    'statement transaction selection is translated' => ['Tick All Shown', 'Seleccionar todos los visibles'],
    'DANE field uses the valid UTF-8 label' => ['Código municipio DANE', 'Código del municipio (DANE)'],
    'purchase order receiving status is translated' => ['Ordered POs', 'Órdenes de compra emitidas'],
    'received quantity heading is translated' => ['In so far', 'Cantidad recibida'],
    'asset receiving choice is translated' => ['Don\'t add to assets', 'No agregar a activos'],
    'rack view heading is translated' => ['In this rack', 'En este rack'],
    'hardware form labels are translated' => ['Make / model', 'Marca y modelo'],
    'purchase approval action is translated' => ['Send for Approval', 'Enviar a aprobación'],
    'vendor bill label is translated' => ['Vendor bill', 'Factura del proveedor'],
    'inventory count document is translated' => ['Count Sheet', 'Hoja de conteo'],
    'free network addresses label is translated' => ['Free addresses', 'Direcciones IP disponibles'],
    'network bulk actions have a Spanish heading' => ['Make them', 'Convertir en'],
    'network usage column is translated' => ['What has it', 'Uso o asignación'],
    'vendor template comparison is translated' => ['The template says', 'Valor de la plantilla'],
    'network trip ticket selector is translated' => ['For the ticket', 'Para el ticket'],
    'trip reimbursement action is translated' => ['Pay it back now', 'Reembolsar ahora'],
    'billable trip choice is translated' => ['Bill the client for them', 'Facturar estos desplazamientos al cliente'],
    'transaction export action is translated' => ['Export Transactions', 'Exportar transacciones'],
    'task estimate field is translated' => ['Time estimate (minutes)', 'Tiempo estimado (minutos)'],
    'task approver selector is translated' => ['Who can approve', 'Quién puede aprobar'],
    'approval source label is translated' => ['Approval comes from *', 'La aprobación debe venir de *'],
    'ticket SLA action is translated' => ['Change SLA Plan', 'Cambiar el plan de ANS'],
    'ticket reply redaction action is translated' => ['Redact Reply', 'Ocultar datos de la respuesta'],
    'ticket conversion to quote is translated' => ['Create Quote from Ticket', 'Crear cotización a partir del ticket'],
    'ticket merger keeps replies option is translated' => ['Also move this ticket\'s replies onto it', 'También trasladar las respuestas de este ticket'],
    'ticket merge action is translated' => ['Merge and Close', 'Combinar y cerrar'],
    'ticket edit controls use Spanish' => ['Edit Ticket', 'Editar ticket'],
    'ticket document action uses Spanish' => ['Create Document', 'Crear documento'],
    'ticket merge dialog uses Spanish' => ['Ticket number to merge this ticket into *', 'Número del ticket en el que se combinará este *'],
    'ticket merge reason uses Spanish' => ['Reason for merge *', 'Motivo de la combinación *'],
    'ticket transfer project control uses Spanish' => ['Assign Project to', 'Asignar proyecto a'],
    'new ticket contact selector uses Spanish' => ['- Select a contact or type an email address -', '- Selecciona un contacto o escribe un correo electrónico -'],
    'license seat heading uses Spanish' => ['Seats on', 'Licencias asignadas a'],
    'license renewal period uses Spanish' => ['Renew for', 'Renovar por'],
    'license date control uses Spanish' => ['New date', 'Nueva fecha'],
    'license key assignment uses Spanish' => ['Used by', 'Asignado a'],
    'license type selector uses Spanish' => ['- Select a license type -', '- Selecciona un tipo de licencia -'],
    'license export uses Spanish' => ['Export Licenses', 'Exportar licencias'],
    'new ticket from selector uses Spanish' => ['Open a Ticket from', 'Crear un ticket a partir de'],
    'share action uses Spanish' => ['Save to Credentials', 'Guardar en credenciales'],
    'share repeat action uses Spanish' => ['Make Another', 'Crear otro'],
    'service export uses Spanish' => ['Export Services', 'Exportar servicios'],
    'knowledge article action uses Spanish' => ['New Article', 'Nuevo artículo'],
    'folder removal uses Spanish' => ['Delete Folder', 'Eliminar carpeta'],
    'service association label uses Spanish' => ['Services that use it', 'Servicios que lo utilizan'],
    'client editing action uses Spanish' => ['Edit Client', 'Editar cliente'],
    'lead classification uses Spanish' => ['Is Lead', 'Es prospecto'],
    'certificate creation action uses Spanish' => ['New Certificate', 'Nuevo certificado'],
    'contact assignment action uses Spanish' => ['Assign Contact', 'Asignar contacto'],
    'AI review action uses Spanish' => ['Review with AI', 'Revisar con IA'],
    'recurring ticket type uses Spanish' => ['Recurring Ticket', 'Ticket recurrente'],
    'work progress status uses Spanish' => ['Working on it', 'En proceso'],
    'customer work email field uses Spanish' => ['Your work email address', 'Tu correo electrónico laboral'],
    'paid invoice state uses Spanish' => ['Paid in full', 'Pagada en su totalidad'],
    'invoice editor toolbar is Spanish' => ['Bulleted list', 'Lista con viñetas'],
    'automatic payment option uses Spanish' => ['Pay automatically from now on', 'Activar pagos automáticos'],
    'new ticket issue prompt is translated' => ['What is the issue? *', '¿Cuál es el problema? *'],
    'supplier ticket reference is translated' => ['Vendor\'s ticket number', 'Número de ticket del proveedor'],
    'inbound email title is translated' => ['The Email as It Arrived', 'El correo tal como se recibió'],
    'quote line description field is translated' => ['Item description', 'Descripción del concepto'],
    'ticket export action is translated' => ['Export Tickets', 'Exportar tickets'],
    'tax registration helper is translated clearly' => ['Registration number - printed on invoices', 'Número de registro; se imprime en las facturas'],
    'tax line configuration uses Colombian Spanish' => ['How lines are taxed', 'Tratamiento tributario de los conceptos'],
    'default tax rate label is translated' => ['Default rate', 'Tarifa predeterminada'],
    'default tax action is translated' => ['Make Default', 'Establecer como predeterminado'],
    'discount order help is translated' => ['Take discounts off before tax', 'Aplicar los descuentos antes de calcular los impuestos'],
    'tax collected report stays tax-neutral' => ['Tax Collected', 'Impuestos recaudados'],
    'SLA policy help is translated without changing its meaning' => [
        'A new ticket gets the SLA its client\'s contract gives its priority, else the default for the priority. With neither, it has none and nothing about it changes.',
        'Cada ticket toma el ANS que el contrato del cliente define para su prioridad; si no existe, usa el ANS predeterminado de esa prioridad. Si ninguno está configurado, el ticket queda sin ANS.',
    ],
    'SLA target explanation is translated' => ['Targets are business time.', 'Los tiempos objetivo se cuentan dentro del horario laboral configurado.'],
    'SLA reports are translated' => ['SLA Performance Report', 'Informe de cumplimiento de ANS'],
    'customer portal attribution is translated' => ['Powered by ITFlow', 'Con tecnología de ITFlow'],
    'demo industry examples are translated' => ['Healthcare, Legal, Construction', 'Salud, servicios jurídicos y construcción'],
    'default tax treatment helper is translated' => [
        'For new lines when the client has no rate of its own - after the product\'s rate, for a product\'s line. Products set to no tax stay untaxed, and tax exempt clients get none.',
        'Se aplica a conceptos nuevos cuando el cliente no tiene una tarifa propia; en productos, prevalece la tarifa configurada en el producto. Los productos configurados sin impuesto y los clientes exentos conservan ese tratamiento.',
    ],
    'AI model administration is translated' => ['New Model', 'Nuevo modelo'],
    'AI model privacy description is translated' => ['It runs on your own network - what is sent to it doesn\'t leave it', 'Se ejecuta en tu propia red; la información que recibe no sale de ella.'],
    'AI token counts are translated' => ['Tokens in', 'Tokens de entrada'],
    'AI secret handling is translated' => ['Secrets kept out', 'Secretos omitidos'],
    'AI integration revocation is translated' => ['Revoke', 'Revocar'],
    'asset type creation is translated' => ['New Type', 'Nuevo tipo'],
    'asset type report is translated' => ['Activity Report', 'Informe de actividad'],
    'contract templates are translated' => ['Contract Templates', 'Plantillas de contrato'],
    'starter canned responses are translated' => ['Starter Canned Responses', 'Respuestas guardadas iniciales'],
    'scheduled task management is translated' => ['Change the Schedule', 'Cambiar la programación'],
    'scheduled task command copy is translated' => ['Copy the Command to Run It', 'Copiar el comando de ejecución'],
    'scheduled task last run label is translated' => ['Last ran', 'Última ejecución'],
    'scheduled task email alerts are translated' => ['Email alerts', 'Alertas por correo'],
    'scheduled task uptime monitor is translated' => ['Uptime monitor', 'Monitor de disponibilidad'],
    'routing rule creation is translated' => ['New Routing Rule', 'Nueva regla de enrutamiento'],
    'ignored sender action is translated' => ['Stop Ignoring', 'Dejar de ignorar'],
    'identity provider administration is translated' => ['Identity Providers', 'Proveedores de identidad'],
    'identity provider creation is translated' => ['New Identity Provider', 'Nuevo proveedor de identidad'],
    'email domain setting is translated' => ['Email domains', 'Dominios de correo'],
    'scheduled job category is translated' => ['Cron', 'Tareas programadas'],
    'scheduled task first-run instructions are fully Spanish' => ['ITFlow runs background work through a scheduled task on the server: it sends email, creates tickets from incoming messages, generates recurring invoices and reminders, and makes backups. It has not received a signal from that task yet.', 'ITFlow ejecuta tareas en segundo plano mediante una tarea programada en el servidor: envía correos, crea tickets a partir de mensajes recibidos, genera facturas recurrentes y recordatorios, y crea copias de seguridad. Aún no se ha recibido una señal de esa tarea.'],
    'scheduled task paused notice is Spanish' => ['will keep running; the other tasks will wait until the instance is active again.', 'seguirán ejecutándose; las demás esperarán hasta que la instancia vuelva a estar activa.'],
    'scheduled task queued notice is Spanish' => ['cron picks it up within a minute', 'el programador la ejecutará en menos de un minuto'],
    'scheduled task error notice is Spanish' => ['and never reported how it ended - it may have been interrupted by a restart or time limit. It will run again at its next scheduled time, or sooner if you choose Run now.', 'y no informó cómo terminó; quizá se interrumpió por un reinicio o por alcanzar el límite de tiempo. Volverá a ejecutarse en su próximo horario o antes si eliges Ejecutar ahora.'],
    'scheduled task page explains Run Now in Spanish' => ['doesn\'t run a task in your browser - the scheduler picks it up within a minute, and this page shows the result. Each task\'s activity is in', 'no ejecuta la tarea desde el navegador: el programador la iniciará en menos de un minuto y esta página mostrará el resultado. La actividad de cada tarea está en'],
    'scheduled task count is localized with singular agreement' => ['active scheduled task', 'tarea programada activa'],
    'scheduled task count is localized with plural agreement' => ['active scheduled tasks', 'tareas programadas activas'],
    'scheduled task health monitor instructions are Spanish' => ['Email alone cannot report that the scheduler stopped, because the scheduler sends the email. Configure an uptime monitor (such as Uptime Kuma or UptimeRobot) to check this address every five minutes: it returns', 'El correo no puede avisar que el programador se detuvo, porque el propio programador envía ese correo. Configura un monitor de disponibilidad (como Uptime Kuma o UptimeRobot) para consultar esta dirección cada cinco minutos: devuelve'],
    'scheduled task health monitor warning is Spanish' => ['when everything is healthy, and an error (HTTP 503) when the scheduler is stopped or a task has a problem. Keep this address private; it reveals which tasks are failing.', 'cuando todo funciona correctamente y un error (HTTP 503) si el programador se detuvo o hay un problema con una tarea. Mantén privada esta dirección; revela qué tareas están fallando.'],
    'scheduled task notification summary is Spanish' => ['When a task fails, gets stuck or falls behind, Cron Watch sends an email when the problem starts, once a day while it continues, and when it is fixed.', 'Cuando una tarea falla, se bloquea o se retrasa, Cron Watch envía un correo al detectar el problema, una vez al día mientras continúa y cuando se resuelve.'],
    'scheduled task notification disabled warning is Spanish' => ['Cron Watch is off, so no alerts are sent. Turn it on in Scheduled Tasks.', 'Cron Watch está desactivado, así que no se envían alertas. Actívalo en Tareas programadas.'],
    'scheduled task crontab explanation is Spanish' => ['This command runs every minute and determines which tasks are due. Changing a task schedule here does not require changing this command. In a hosting control panel, configure a scheduled task that runs every minute.', 'Este comando se ejecuta cada minuto y determina qué tareas deben correr. Cambiar la programación de una tarea aquí no requiere modificar este comando. En el panel de tu proveedor, configura una tarea programada para ejecutarse cada minuto.'],
    'unconfigured native asset type warning is translated' => ['On assets, but not set up - they show as Other:', 'Asignado a activos, pero sin configurar; aparece como «Otro»:'],
    'internal asset type limitation is translated' => ['One of ITFlow\'s own - it can be switched off, but not changed', 'Tipo propio de ITFlow; se puede desactivar, pero no modificar.'],
    'email alert recipients are translated' => ['Email addresses, with commas between. Left empty, they go to every active admin', 'Direcciones de correo separadas por comas. Si lo dejas vacío, se enviarán a todos los administradores activos.'],
    'integration settings heading is translated' => ['SETTINGS', 'CONFIGURACIÓN'],
    'dashboard month-comparison label is translated' => ['compared with the same days last month', 'comparado con los mismos días del mes anterior'],
    'dashboard dynamic sentence template is translated' => ["It's {date}.", 'Hoy es {date}.'],
    'dashboard ticket summary singular template is translated' => ['You have {count} open ticket assigned to you.', 'Tienes {count} ticket abierto asignado.'],
    'dashboard ticket summary plural template is translated' => ['You have {count} open tickets assigned to you.', 'Tienes {count} tickets abiertos asignados.'],
    'dashboard financial summary label is translated' => ['Receivables', 'Cartera por cobrar'],
    'dashboard attention singular item is translated' => ['Overdue invoice', 'Factura vencida'],
    'dashboard SLA sentence is translated' => ['All have breached their SLA.', 'Todos incumplen el ANS.'],
    'dashboard generated day count is translated' => ['Next {count} days', 'Próximos {count} días'],
    'customer quote empty state is translated' => ["That quote isn't here", 'No encontramos esa cotización'],
    'customer quote total prompt is translated' => ['That is', 'El total es'],
    'customer quote signature upload help is translated' => ['Need us to have the quote signed, or a purchase order? Send the PDF here.', '¿Necesitas enviarnos la cotización firmada o una orden de compra? Adjunta aquí el PDF.'],
    'customer quote acceptance placeholder is translated' => ['Optional - a PO number, when to start, who to talk to', 'Opcional: número de orden de compra, fecha de inicio o persona de contacto'],
    'customer quote question subject is translated' => ['Question about quote {number}', 'Consulta sobre la cotización {number}'],
];

$failures = [];
foreach ($cases as $label => [$source, $expected]) {
    if (rekovT($source) !== $expected) $failures[] = $label;
}
$config_rekov_interface_language = 'en_US';
if (rekovT('Projects') !== 'Projects') $failures[] = 'English interface preference preserves source labels';
$config_rekov_interface_language = 'es_CO';
if (rekovT('Projects') !== 'Proyectos') $failures[] = 'Spanish interface preference applies reviewed labels';
if ($failures) {
    fwrite(STDERR, implode("\n", $failures) . "\n");
    exit(1);
}
echo count($cases) . " Spanish localization assertions passed.\n";

require_once __DIR__ . '/../functions/dashboard.php';
$config_rekov_interface_language = 'es_CO';
if (dashboardShortMonth('2026-12-01') !== 'dic'
    || dashboardShortDate('2026-12-07') !== '7 dic'
    || dashboardShortWeekday('2026-12-07') !== 'lun') {
    fwrite(STDERR, "Dashboard chart date axes must use Colombian Spanish month and weekday labels.\n");
    exit(1);
}
$config_rekov_interface_language = 'en_US';
if (dashboardShortMonth('2026-12-01') !== 'Dec'
    || dashboardShortDate('2026-12-07') !== 'Dec 7'
    || dashboardShortWeekday('2026-12-07') !== 'Mon') {
    fwrite(STDERR, "Dashboard chart date axes must preserve English labels when English is selected.\n");
    exit(1);
}
$config_rekov_interface_language = 'es_CO';
echo "Dashboard month and weekday axes follow the selected interface language.\n";

$dashboardPage = file_get_contents(__DIR__ . '/../agent/dashboard.php');
$dashboardFunctions = file_get_contents(__DIR__ . '/../functions/dashboard.php');
$dashboardJs = file_get_contents(__DIR__ . '/../js/dashboard.js');
if (!str_contains($dashboardPage, 'str_replace(\'{date}\', formatDate(date(\'Y-m-d\'))')
    || !str_contains($dashboardPage, 'rekovT($hour < 12')
    || !str_contains($dashboardPage, 'window.itflowDashboardUi')
    || !str_contains($dashboardPage, 'dashboardAttention($access)')
    || !str_contains($dashboardFunctions, "'label' => rekovT('Income')")
    || !str_contains($dashboardFunctions, '$item[\'label\'] = rekovT($item[\'label\']);')
    || !str_contains($dashboardJs, "ui['Expected income'] || 'Expected income'")
    || !str_contains($dashboardJs, "ui.Opened || 'Opened'")) {
    fwrite(STDERR, "Dashboard dynamic labels and summaries must pass through the reviewed localization catalog.\n");
    exit(1);
}
echo "Dashboard greetings, summaries, attention items and financial labels use reviewed Spanish translations.\n";

$clientQuote = file_get_contents(__DIR__ . '/../client/quote.php');
$clientQuotes = file_get_contents(__DIR__ . '/../client/quotes.php');
if (!str_contains($clientQuote, 'formatDate($quote[\'quote_expire\'])')
    || !str_contains($clientQuote, "rekovT('This quote has expired')")
    || !str_contains($clientQuote, "rekovT('Request an updated quote')")
    || !str_contains($clientQuote, "rekovT('Need us to have the quote signed, or a purchase order? Send the PDF here.')")
    || !str_contains($clientQuote, "rekovT('That is')")
    || !str_contains($clientQuote, "rekovT('Drop PDFs here, or')")
    || !str_contains($clientQuote, "rekovT('Optional - the price, the timing, what is missing')")
    || !str_contains($clientQuotes, 'formatDate($row[\'quote_date\'])')
    || !str_contains($clientQuotes, "rekovT('Good until')")) {
    fwrite(STDERR, "Client quote pages must use regional dates and reviewed Spanish wording.\n");
    exit(1);
}
echo "Client quote pages use localized text and regional dates.\n";

$backupAdminPage = file_get_contents(__DIR__ . '/../admin/backup.php');
if (!str_contains($backupAdminPage, "rekovT('The backup is created by the background scheduler.")
    || !str_contains($backupAdminPage, "rekovT('Development mode sends all email to the test inbox")
    || !str_contains($backupAdminPage, "rekovT('Backup status: Complete')")) {
    fwrite(STDERR, "Backup and recovery admin messages must use the reviewed Spanish localization catalog.\n");
    exit(1);
}
echo "Backup and recovery admin messages use the reviewed Spanish catalog.\n";
$backupAdmin = file_get_contents(__DIR__ . '/../admin/backup.php');
if (!str_contains($backupAdmin, "rekovT('A %1\$s is made every night at %2\$s')")
    || !str_contains($backupAdmin, "rekovT('The rest are sealed the weaker way from before, and move on by themselves - an agent\\'s the next time they sign in, an API key\\'s on its next call that reads credentials.')")
    || !str_contains($backupAdmin, "rekovT('%1\$d old credential copies will stop opening the vault.")) {
    fwrite(STDERR, "Backup scheduling and vault lifecycle copy should use the reviewed Spanish catalog.\n");
    exit(1);
}
echo "Backup schedule and credential-vault lifecycle copy is wired to Spanish translations.\n";

$rackDom = new DOMDocument();
$rackDom->loadHTML('<h3 id="rack">In this rack (12)</h3>');
$rackHeading = $rackDom->getElementById('rack');
if (!$rackHeading || rekovTranslateUiText(trim($rackHeading->textContent), $rackHeading) !== 'En este rack (12)') {
    fwrite(STDERR, "Dynamic rack heading must translate while keeping its count.\n");
    exit(1);
}

$draftDom = new DOMDocument();
$draftDom->loadHTML('<span id="stale-draft">Drafts made more than 7 days ago and still not sent</span>');
$draftHeading = $draftDom->getElementById('stale-draft');
if (!$draftHeading || rekovTranslateUiText(trim($draftHeading->textContent), $draftHeading) !== 'Borradores de hace más de 7 días que aún no se han enviado') {
    fwrite(STDERR, "The dynamic stale-invoice-draft help must be localized without losing its day count.\n");
    exit(1);
}
echo "Dynamic invoice draft status help is localized.\n";
echo "Dynamic rack heading preserves its count in Spanish.\n";

if (setupSuggestLocale('CO', 'en-US,en;q=0.9', ['es_CO' => 'Spanish (Colombia)', 'en_US' => 'English (United States)']) !== 'es_CO') {
    fwrite(STDERR, "Colombia setup must suggest Spanish (Colombia) regardless of browser language.\n");
    exit(1);
}
if (setupSuggestTimezone('CO') !== 'America/Bogota') {
    fwrite(STDERR, "Colombia setup must suggest America/Bogota.\n");
    exit(1);
}
echo "Colombian setup locale and timezone defaults passed.\n";

$html = '<!doctype html><html lang="en"><head><title>Rekov Systems | Login</title></head><body><nav class="app-sidebar"><p>Clients</p></nav>'
    . '<button>Mark Complete</button><button>Onboard a Client</button><button>Write Off</button><button>Create Quote</button>'
    . '<label>Search</label><button>Save</button><button>Open</button><span class="badge">Open</span><p>Customer supplied text stays as entered.</p>'
    . '<aside class="app-sidebar"><p>FINANCE</p><a class="nav-link">Income</a></aside><button aria-label="Logout">Logout</button>'
    . '<div class="user-content"><p>Open</p></div><script>const label = "Clients";</script>'
    . '<div class="message-content"><a title="Open" aria-label="Close">Open</a></div>'
    . '<button data-confirm-title="Approve this task?" data-confirm-button="Approve">Approve</button>'
    . '<input placeholder="Search..."></body></html>';
$translated = rekovTranslateHtmlResponse($html);
foreach ([
    'translated sidebar navigation' => 'Clientes',
    'translated project action' => '<button>Marcar como completado</button>',
    'translated client action' => '<button>Registrar un cliente</button>',
    'translated inventory action' => '<button>Dar de baja</button>',
    'translated ticket action' => '<button>Crear cotizaci&oacute;n</button>',
    'translated form label' => 'Buscar',
    'translated button' => 'Guardar',
    'translated open action' => '<button>Abrir</button>',
    'translated open status' => '<span class="badge">Abierto</span>',
    'translated section header' => '<p>FINANZAS</p>',
    'translated sidebar item' => '<a class="nav-link">Ingresos</a>',
    'translated logout action' => 'aria-label="Cerrar sesi&oacute;n"',
    'translated placeholder' => 'placeholder="Buscar&hellip;"',
    'translated confirmation dialog title' => 'data-confirm-title="&iquest;Aprobar esta tarea?"',
    'translated confirmation action' => 'data-confirm-button="Aprobar"',
    'full document language is Colombian Spanish' => 'lang="es-CO"',
    'login page title keeps company name and uses Spanish' => '<title>Rekov Systems | Iniciar sesi&oacute;n</title>',
    'dynamic text unchanged' => 'Customer supplied text stays as entered.',
    'user-authored content unchanged' => '<p>Open</p>',
    'user-authored title attribute unchanged' => 'title="Open"',
    'user-authored aria attribute unchanged' => 'aria-label="Close"',
    'script unchanged' => 'const label = "Clients";',
] as $assertion => $needle) {
    if (!str_contains($translated, $needle)) {
        fwrite(STDERR, "Missing $assertion: $needle\n");
        exit(1);
    }
}

$staticHelp = '<p>The interface uses reviewed Spanish (Colombia) labels. The regional settings below only control dates, numbers and currency.</p>'
    . '<p>Customer supplied text stays as entered.</p>';
$translatedHelp = rekovTranslateHtmlResponse($staticHelp);
if (!str_contains($translatedHelp, 'La interfaz usa etiquetas revisadas en español (Colombia).')
    || !str_contains($translatedHelp, 'Customer supplied text stays as entered.')) {
    fwrite(STDERR, "Exact reviewed helper paragraphs should translate without changing unmatched text.\n");
    exit(1);
}
echo "Static helper paragraphs localize without translating unknown text.\n";

foreach ([
    'Spanish project completion confirmation' => ['Mark this project complete?', '¿Marcar este proyecto como completado?'],
    'Spanish contract signing guidance' => ['Not sent to the client to sign yet. They sign from a link in an email, or in the client portal; you countersign after.', 'Aún no se ha enviado al cliente para firmar. Puede firmar desde el enlace del correo o desde el portal; después, Rekov contrafirma.'],
    'Spanish contract recurring billing guidance' => ["Not billed by a recurring invoice. Make one, or link one of the client's - it runs while the contract is active.", 'Este contrato aún no se factura mediante una factura recurrente. Crea una o vincula una del cliente; se ejecutará mientras el contrato esté vigente.'],
] as $assertion => [$source, $expected]) {
    if (rekovT($source) !== $expected) {
        fwrite(STDERR, "Missing $assertion\n");
        exit(1);
    }
}
echo "Project and contract workflow translations passed.\n";

$projectView = file_get_contents(__DIR__ . '/../agent/project.php');
$contractView = file_get_contents(__DIR__ . '/../agent/contract.php');
if (!str_contains($projectView, "rekovT('Internal - our own work')")
    || !str_contains($projectView, "rekovT('Mark this project complete?')")
    || !str_contains($contractView, "rekovT('Not sent to the client to sign yet. They sign from a link in an email, or in the client portal; you countersign after.')")
    || !str_contains($contractView, 'escapeHtml($contract[\'client_name\'])')) {
    fwrite(STDERR, "Project/contract static labels must use Spanish translations while preserving client-authored names.\n");
    exit(1);
}
echo "Project and contract templates use safe static localization.\n";
if (rekovTranslateHtmlResponse('{"label":"Clients"}') !== '{"label":"Clients"}') {
    fwrite(STDERR, "JSON output must not be translated\n");
    exit(1);
}
echo "Rendered UI translation checks passed.\n";

$gettingStartedHtml = '<!doctype html><html lang="en"><body><div class="itflow-gs-wrap">'
    . '<h1>Background jobs</h1><p>Everything that happens without someone clicking - email going out, mail turned into tickets, invoices made, backups taken - is run by cron, once a minute.</p>'
    . '<button title="Hide">Skip all</button><div class="user-content">Alex Morgan</div></div></body></html>';
$gettingStartedTranslated = rekovTranslateHtmlResponse($gettingStartedHtml);
foreach ([
    'standalone Getting Started title is translated' => 'Tareas en segundo plano',
    'standalone Getting Started button is translated' => 'Omitir todo',
    'standalone Getting Started browser language is Colombian Spanish' => 'lang="es-CO"',
    'user-authored name remains unchanged on Getting Started' => 'Alex Morgan',
] as $assertion => $needle) {
    if (!str_contains($gettingStartedTranslated, $needle)) {
        fwrite(STDERR, "Missing $assertion: $needle\n");
        exit(1);
    }
}
echo "Standalone Getting Started localization checks passed.\n";

$fragment = '<div class="modal-header"><h5 class="modal-title">Copy Invoice</h5></div>'
    . '<div class="modal-body"><label>Invoice date</label><label>Category</label>'
    . '<p>Drafts made more than 3 days ago and still not sent</p>'
    . '<input placeholder="Reemplazo de firewall, migración a Microsoft 365, paquete de ingreso">'
    . '<p>Customer written content stays unchanged.</p>'
    . '<script>const action = "Open";</script></div>';
$translatedFragment = rekovTranslateHtmlResponse($fragment);
$decodedFragment = html_entity_decode($translatedFragment, ENT_QUOTES | ENT_HTML5, 'UTF-8');
foreach ([
    'translated modal title' => 'Copiar factura',
    'translated modal form text' => 'Fecha de factura',
    'fragment accents remain valid UTF-8' => 'Categoría',
    'fragment interpolated accents remain valid UTF-8' => '3 días',
    'quote placeholder accents remain valid UTF-8' => 'Reemplazo de firewall, migración a Microsoft 365, paquete de ingreso',
    'customer content unchanged in modal' => 'Customer written content stays unchanged.',
    'modal script unchanged' => 'const action = "Open";',
] as $assertion => $needle) {
    if (!str_contains($decodedFragment, $needle)) {
        fwrite(STDERR, "Missing $assertion: $needle\n");
        exit(1);
    }
}
if (str_contains($decodedFragment, 'CategorÃ­a') || str_contains($decodedFragment, 'dÃ­as') || str_contains($decodedFragment, 'migraciÃ³n')) {
    fwrite(STDERR, "HTML fragment contains mojibake in translated UTF-8 text.\n");
    exit(1);
}
if (str_contains($translatedFragment, '<html') || str_contains($translatedFragment, '<body')) {
    fwrite(STDERR, "HTML fragment must remain a fragment\n");
    exit(1);
}
echo "Rendered modal localization checks passed.\n";

// Exercise the same output-buffer callback installed by each HTML layout.
ob_start();
ob_start('rekovTranslateHtmlResponse');
echo '<!doctype html><html lang="en"><body><nav class="app-sidebar">Clients</nav><p class="user-content">Open</p></body></html>';
ob_end_flush();
$bufferedPage = ob_get_clean();
foreach ([
    'full-page output buffer translates shared chrome' => '<nav class="app-sidebar">Clientes</nav>',
    'full-page output buffer sets Colombian locale' => 'lang="es-CO"',
    'full-page output buffer preserves customer-authored text' => '<p class="user-content">Open</p>',
] as $assertion => $needle) {
    if (!str_contains($bufferedPage, $needle)) {
        fwrite(STDERR, "Missing $assertion: $needle\n");
        exit(1);
    }
}
echo "Full-page localization output-buffer checks passed.\n";

foreach ([
    __DIR__ . '/../includes/header.php',
    __DIR__ . '/../client/includes/header.php',
    __DIR__ . '/../guest/includes/guest_header.php',
] as $layout) {
    if (!str_contains(file_get_contents($layout), 'rekovTranslateHtmlResponse')) {
        fwrite(STDERR, "HTML layout is missing the Spanish response translator: $layout\n");
        exit(1);
    }
}
echo "Staff, client and public layouts are wired to Spanish localization.\n";

$footer = file_get_contents(__DIR__ . '/../includes/footer.php');
$dynamicTranslator = file_get_contents(__DIR__ . '/../js/rekov_i18n.js');
if (!str_contains($footer, "staticFileUrl('/js/rekov_i18n.js')")
    || !str_contains($dynamicTranslator, 'new MutationObserver')
    || !str_contains($dynamicTranslator, 'function isUiNode')
    || !str_contains($dynamicTranslator, "'user-content'")
    || !str_contains($dynamicTranslator, "'AI is reading it...': 'La IA está leyendo el contenido…'")
    || !str_contains($dynamicTranslator, "'Import Markdown Files': 'Importar archivos Markdown'")
    || !str_contains($dynamicTranslator, "'Restore This Version': 'Restaurar esta versión'")) {
    fwrite(STDERR, "Post-load UI localization must be wired, exact-label only, and exclude customer-authored content.\n");
    exit(1);
}
echo "JavaScript-rendered labels use guarded Spanish localization.\n";

$loginPage = file_get_contents(__DIR__ . '/../login.php');
$passkeyScript = file_get_contents(__DIR__ . '/../js/passkey.js');
if (strpos($loginPage, "staticFileUrl('/js/rekov_i18n.js')") === false
    || strpos($loginPage, "staticFileUrl('/js/rekov_i18n.js')") > strpos($loginPage, "staticFileUrl('/js/passkey.js')")
    || !str_contains($passkeyScript, 'window.rekovTranslateJsText(text)')) {
    fwrite(STDERR, "Login passkey errors must use the Spanish helper loaded before the passkey flow.\n");
    exit(1);
}
echo "Login passkey flow uses the shared language-aware UI translator.\n";

$gettingStartedPage = file_get_contents(__DIR__ . '/../admin/getting_started.php');
$gettingStartedJs = file_get_contents(__DIR__ . '/../js/getting_started.js');
$gettingStartedTeam = file_get_contents(__DIR__ . '/../admin/getting_started/team.php');
if (!str_contains($gettingStartedPage, "ob_start('rekovTranslateHtmlResponse')")
    || !str_contains($gettingStartedPage, "'es-CO' : 'en'")
    || !str_contains($gettingStartedPage, 'rekovT($gs_info[\'about\'])')
    || !str_contains($gettingStartedJs, "spanish ? 'Mostrar' : 'Show'")
    || substr_count($gettingStartedTeam, 'user-content') < 4) {
    fwrite(STDERR, "Standalone Getting Started page or its dynamic controls are missing Spanish localization.\n");
    exit(1);
}
echo "Standalone setup page and dynamic control are wired to Spanish localization.\n";

$invoice_list = file_get_contents(__DIR__ . '/../agent/invoices.php');
$quote_list = file_get_contents(__DIR__ . '/../agent/quotes.php');
if (str_contains($invoice_list, "rekovT('unpaid invoice')) ?><?= intval")
    || str_contains($invoice_list, "rekovT('payment')) ?><?= intval")
    || str_contains($quote_list, 'quote<?= intval($pipeline[\'won_count\'])')) {
    fwrite(STDERR, "Billing counters must select complete localized singular/plural labels.\n");
    exit(1);
}
echo "Billing counter pluralization checks passed.\n";

$languagePage = file_get_contents(__DIR__ . '/../admin/settings_localization.php');
$languagePost = file_get_contents(__DIR__ . '/../admin/post/settings_localization.php');
$languageMigration = file_get_contents(__DIR__ . '/../admin/database_updates/4.4.16.php');
$languageSettings = file_get_contents(__DIR__ . '/../admin/settings.php');
$languageTopNav = file_get_contents(__DIR__ . '/../includes/top_nav.php');
$globalSettings = file_get_contents(__DIR__ . '/../includes/load_global_settings.php');
if (!str_contains($languagePage, "'es_CO' => rekovT('Spanish (Colombia)')")
    || !str_contains($languagePage, "'en_US' => rekovT('English')")
    || !str_contains($languagePost, "['es_CO', 'en_US']")
    || !str_contains($languagePost, "'config_rekov_interface_language' =>")
    || !str_contains($languageMigration, "DEFAULT 'es_CO'")
    || !str_contains($languagePage, "settingsSectionStart('interface-language', 'Application language', 'This changes the interface language without changing regional formats.', 'interface-language')")
    || !str_contains($languageTopNav, '/admin/settings_localization.php#interface-language')
    || !str_contains($languageTopNav, "rekovT('Interface language')")
    || !str_contains($languageTopNav, 'Español / English')
    || !str_contains($languageSettings, 'href="settings_localization.php"')
    || !str_contains($languageSettings, "rekovT('Change interface language')")
    || !str_contains($globalSettings, "in_array(\$configured_interface_language, ['es_CO', 'en_US'], true)")) {
    fwrite(STDERR, "Interface language selector must persist Spanish/English independently of locale formatting.\n");
    exit(1);
}
echo "Spanish/English interface selector is persisted separately from regional formatting.\n";

$login = file_get_contents(__DIR__ . '/../login.php');
if (!str_contains($login, '$config_rekov_interface_language = in_array($configured_interface_language, [\'es_CO\', \'en_US\'], true)')
    || !str_contains($login, "realpath(__DIR__ . '/config.php')")
    || !str_contains($login, '<html lang="<?= $config_rekov_interface_language === \'es_CO\' ? \'es-CO\' : \'en\' ?>"')
    || !str_contains($login, 'rekovT(\'Email\')')
    || !str_contains($login, 'rekovT(\'Password\')')
    || !str_contains($login, 'rekovT(\'Sign in\')')
    || !str_contains($login, 'rekov-ops-source.tar.gz')
    || !str_contains($login, "rekovT('Source code')")) {
    fwrite(STDERR, "The public login must honor the saved interface language and translate its labels.\n");
    exit(1);
}
echo "Login page language and labels follow the saved Spanish/English selector.\n";

$header = file_get_contents(__DIR__ . '/../includes/header.php');
if (!str_contains($header, "header('Content-Type: text/html; charset=UTF-8')")
    || !str_contains($header, '<meta charset="utf-8">')) {
    fwrite(STDERR, "HTML pages must declare UTF-8 in both the HTTP response and document.\n");
    exit(1);
}
echo "HTML pages declare UTF-8 consistently at the HTTP and document layers.\n";

$setup = file_get_contents(__DIR__ . '/../setup/index.php');
if (!str_contains($setup, "$" . "setup_config_candidate = __DIR__ . '/../config.php'")
    || !str_contains($setup, "realpath($" . "setup_config_candidate)")) {
    fwrite(STDERR, "The installer must resolve its persisted config independently of Apache's working directory.\n");
    exit(1);
}
echo "Installer config discovery is anchored to its own directory.\n";
