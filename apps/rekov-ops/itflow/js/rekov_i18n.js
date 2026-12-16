/* Exact-label translations for UI rendered after the initial PHP response. */
(function () {
    'use strict';

    var labels = {
        'AI is reading it...': 'La IA está leyendo el contenido…',
        'New type': 'Nuevo tipo',
        'Not a number': 'No es un número',
        'Type the cost to work the price out.': 'Ingresa el costo para calcular el precio.',
        'Saving...': 'Guardando…',
        'Saved': 'Guardado',
        'Not saved - try again': 'No se guardó. Inténtalo de nuevo.',
        'Checking the backup...': 'Comprobando la copia de seguridad…',
        'New Ticket': 'Nuevo ticket',
        'Add to Ticket': 'Agregar al ticket',
        'On a ticket': 'En un ticket',
        "Waiting for the call's record...": 'Esperando el registro de la llamada…',
        'Not a contact in ITFlow': 'No es un contacto registrado',
        'Unknown number': 'Número desconocido',
        'Use the selected value': 'Usar el valor seleccionado',
        'The card form couldn\'t load': 'No se pudo cargar el formulario de pago',
        'Loading...': 'Cargando…',
        'Please wait...': 'Espera…',
        'No results found': 'No se encontraron resultados',
        'Nothing to show': 'No hay elementos para mostrar',
        'Select a client': 'Selecciona un cliente',
        'Select a contact': 'Selecciona un contacto',
        'Search': 'Buscar',
        'Clear': 'Limpiar',
        'Close': 'Cerrar',
        'Cancel': 'Cancelar',
        'Save': 'Guardar',
        'Delete': 'Eliminar',
        'Edit': 'Editar',
        'Create': 'Crear',
        'Update': 'Actualizar',
        'Continue': 'Continuar',
        'Submit': 'Enviar',
        'Required': 'Obligatorio',
        'Optional': 'Opcional',
        'Enabled': 'Activado',
        'Disabled': 'Desactivado',
        'Delete Version': 'Eliminar versión',
        'Restore This Version': 'Restaurar esta versión',
        'AI is reading it...': 'La IA está leyendo el contenido…',
        'Import Markdown Files': 'Importar archivos Markdown',
        'Close the list and go back to the reply (Esc)': 'Cerrar la lista y volver a la respuesta (Esc)',
        'Opens in a new tab - your reply stays here': 'Se abre en una pestaña nueva; tu respuesta permanece aquí.',
        'Nothing is imported until you press Import on the review.': 'No se importa nada hasta que selecciones Importar en la pantalla de revisión.',
        'Emails about your tickets, invoices and quotes still come to you.': 'Seguirás recibiendo los correos sobre tus tickets, facturas y cotizaciones.',
        'That window could not be opened - try again.': 'No se pudo abrir la ventana. Inténtalo de nuevo.',
        'Write something first - Reword works on what is there.': 'Escribe algo primero; la IA trabajará sobre ese texto.',
        'Could not reword the text.': 'No se pudo reformular el texto.',
        'Reworded': 'Reformulado', 'Shortened': 'Resumido', 'Made more formal': 'Hecho más formal',
        'Made friendlier': 'Hecho más cercano', 'Put in plain English': 'Redactado en lenguaje sencillo',
        'Organized': 'Organizado', 'Spelling and grammar fixed': 'Ortografía y gramática corregidas', 'Translated': 'Traducido',
        ' - Undo puts your words back.': ' · Deshacer restaura el texto anterior.',
        'Could not reach ITFlow to reword it - try again.': 'No se pudo conectar con Rekov Ops para reformularlo. Inténtalo de nuevo.',
        'Could not draft it.': 'No se pudo preparar el borrador.',
        'Drafted - read it through before it goes. Undo puts back what was there.': 'Borrador preparado. Revísalo antes de enviarlo; Deshacer restaura el texto anterior.',
        'Could not reach ITFlow to draft it - try again.': 'No se pudo conectar con Rekov Ops para preparar el borrador. Inténtalo de nuevo.',
        'Discard what you typed in this window?': '¿Descartar el texto que escribiste en esta ventana?',
        'Are you sure?': '¿Confirmas esta acción?', 'Yes': 'Sí',
        'Desktop notifications are on in this browser': 'Las notificaciones de escritorio están activadas en este navegador.',
        'Desktop notifications are off in this browser': 'Las notificaciones de escritorio están desactivadas en este navegador.',
        'This browser blocks notifications from ITFlow - allow them in its settings for this site, then try again': 'Este navegador bloquea las notificaciones de Rekov Ops. Permítelas en la configuración del sitio e inténtalo de nuevo.',
        'On in this browser': 'Activadas en este navegador',
        'Blocked by this browser - allow them in its settings for this site': 'Bloqueadas por este navegador. Permítelas en la configuración del sitio.',
        'Off in this browser': 'Desactivadas en este navegador',
        'Tickets assigned to you and client replies on yours show here while you are away from ITFlow.': 'Mientras no estés, aquí aparecerán los tickets asignados a ti y las respuestas de clientes en tus tickets.',
        "That didn't save - loading the page again": 'No se guardó. Recargando la página…',
        "That didn't save - the server couldn't be reached": 'No se guardó. No se pudo conectar con el servidor.',
        'Order saved': 'Orden guardada', "The new order didn't save - reloading": 'La nueva orden no se guardó. Recargando…',
        "That didn't save - try again.": 'No se guardó. Inténtalo de nuevo.',
        "There is nothing of this client's to link here yet.": 'Este cliente aún no tiene elementos para vincular aquí.',
        "That didn't load - try again.": 'No se pudo cargar. Inténtalo de nuevo.',
        'Pick the client first': 'Selecciona primero el cliente.',
        'Turning it into Markdown...': 'Convirtiendo a Markdown…', 'Turning it into rich text...': 'Convirtiendo a texto enriquecido…',
        "It couldn't be switched - try again.": 'No se pudo cambiar el formato. Inténtalo de nuevo.',
        'Couldn’t update the notification': 'No se pudo actualizar la notificación.',
        'Couldn’t mark notifications as read': 'No se pudieron marcar las notificaciones como leídas.',
        'Select the text or picture to redact first': 'Selecciona primero el texto o la imagen que quieres ocultar.',
        'A margin has to be under 100%.': 'El margen debe ser inferior al 100%.',
        'Counting...': 'Calculando…',
        "Couldn't count them just now - it is counted again when saved.": 'No se pudieron contar ahora. Se volverán a contar al guardar.',
        'Counts': 'Cantidad',
        'It balances - Finish it': 'Cuadra. Finalizar',
        'What is ticked comes to less than the statement': 'El total marcado es inferior al del extracto.',
        'What is ticked comes to more than the statement': 'El total marcado supera el del extracto.',
        'That tick was not saved - try again.': 'No se guardó el movimiento. Inténtalo de nuevo.',
        'It could not be saved - reload the page and try again.': 'No se pudo guardar. Recarga la página e inténtalo de nuevo.',
        "It couldn't be saved - reload the page and try again.": 'No se pudo guardar. Recarga la página e inténtalo de nuevo.',
        'That passkey is already added here.': 'Esa llave de acceso ya está agregada en este dispositivo.',
        'This browser or device can\'t make a passkey that ITFlow can use.': 'Este navegador o dispositivo no puede crear una llave de acceso compatible con Rekov Ops.',
        'No passkey was used - it was cancelled or timed out, or there isn\'t one for this address on this device.': 'No se usó ninguna llave de acceso: se canceló, venció el tiempo o no hay una configurada para esta dirección en el dispositivo.',
        'The passkey didn\'t work - try again.': 'La llave de acceso no funcionó. Inténtalo de nuevo.',
        'That passkey didn\'t sign you in.': 'La llave de acceso no pudo iniciar tu sesión.',
        'That passkey isn\'t set up here - sign in with your email and password, then add it in your account.': 'Esa llave de acceso no está configurada aquí. Inicia sesión con tu correo y contraseña; luego agrégala desde tu cuenta.',
        'That passkey didn\'t sign you in - try again, or sign in with your email and password.': 'La llave de acceso no pudo iniciar tu sesión. Inténtalo de nuevo o usa tu correo y contraseña.',
        'That took too long - try again.': 'La operación tardó demasiado. Inténtalo de nuevo.',
        'ITFlow is not set up yet.': 'Rekov Ops aún no está configurado.',
        'Sign in over HTTPS.': 'Inicia sesión mediante HTTPS.',
        'Not here.': 'Esta solicitud no es válida.',
        'Passkeys are turned off - sign in with your email and password.': 'Las llaves de acceso están desactivadas. Inicia sesión con tu correo y contraseña.',
        'Too many failed sign-ins from here - try again later.': 'Hubo demasiados intentos fallidos desde esta conexión. Inténtalo más tarde.'
    };
    var attributes = ['placeholder', 'title', 'aria-label', 'data-confirm-title', 'data-confirm-text', 'data-confirm-button'];
    var excludedClasses = ['user-content', 'message-content', 'email-content', 'ticket-details', 'markdown-body', 'tox-edit-area'];
    var uiClasses = ['app-sidebar', 'card-title', 'form-text', 'invalid-feedback', 'alert', 'modal-title', 'modal-header', 'modal-body', 'breadcrumb', 'nav-tabs', 'dropdown-menu', 'badge', 'status-badge', 'ticket-status', 'invoice-status', 'itflow-dash-section', 'ticket-link-heading', 'itflow-portal-panel-head', 'itflow-portal-tabs', 'itflow-portal-announcement-title', 'itflow-settings-card', 'itflow-gs-wrap', 'itflow-notify-text', 'itflow-notify-type'];

    window.rekovTranslateJsText = function (text) {
        var value = String(text == null ? '' : text);
        if (!spanish()) return value;
        if (Object.prototype.hasOwnProperty.call(labels, value)) return labels[value];
        var passkeyAddress = value.match(/^Passkeys work at (.+) - open ITFlow there and try again\.$/);
        if (passkeyAddress) return 'Las llaves de acceso funcionan en ' + passkeyAddress[1] + '. Abre Rekov Ops allí e inténtalo de nuevo.';
        var passkeyHttp = value.match(/^That didn't work \((\d+)\) - try again\.$/);
        if (passkeyHttp) return 'La operación falló (código ' + passkeyHttp[1] + '). Inténtalo de nuevo.';
        var pricing = value.match(/^Makes (.+) each - (.+)$/);
        if (pricing) {
            var markup = pricing[2].match(/^([0-9]+(?:\.[0-9]+)?)% markup$/);
            var margin = pricing[2].match(/^([0-9]+(?:\.[0-9]+)?)% margin$/);
            var both = pricing[2].match(/^([0-9]+(?:\.[0-9]+)?)% markup, ([0-9]+(?:\.[0-9]+)?)% margin$/);
            if (markup) return 'Genera ' + pricing[1] + ' por unidad · recargo sobre costo ' + markup[1] + '%';
            if (margin) return 'Genera ' + pricing[1] + ' por unidad · margen sobre precio ' + margin[1] + '%';
            if (both) return 'Genera ' + pricing[1] + ' por unidad · recargo sobre costo ' + both[1] + '% · margen sobre precio ' + both[2] + '%';
        }
        var remaining = value.match(/^Keep typing to narrow down (\d+) more$/);
        if (remaining) return 'Sigue escribiendo para reducir las ' + remaining[1] + ' coincidencias restantes';
        var now = value.match(/^now - (.+)$/);
        if (now) return 'ahora · ' + now[1];
        var minimum = value.match(/^billed at the minimum, (.+)$/);
        if (minimum) return 'facturados al mínimo: ' + minimum[1];
        var reconciliation = value.match(/^(\d+) ticked - (.+) in, (.+) out$/);
        if (reconciliation) return reconciliation[1] + ' marcados · entradas ' + reconciliation[2] + ' · salidas ' + reconciliation[3];
        var undo = ' - Undo puts your words back.';
        var translate = 'Translated into ';
        if (value.indexOf(translate) === 0 && value.endsWith(undo)) {
            return 'Texto traducido (' + value.slice(translate.length, -undo.length) + ') · Deshacer restaura el texto anterior.';
        }
        if (value.endsWith(undo)) {
            var action = value.slice(0, -undo.length);
            return (Object.prototype.hasOwnProperty.call(labels, action) ? labels[action] : action) + ' · Deshacer restaura el texto anterior.';
        }
        return value;
    };

    function spanish() {
        return document.documentElement && document.documentElement.lang.toLowerCase().indexOf('es') === 0;
    }

    function excluded(node) {
        for (var el = node.nodeType === 1 ? node : node.parentElement; el; el = el.parentElement) {
            var tag = el.tagName.toLowerCase();
            if (['script', 'style', 'textarea', 'code', 'pre', 'input', 'select', 'option', 'template'].indexOf(tag) !== -1) return true;
            if (el.isContentEditable) return true;
            for (var i = 0; i < excludedClasses.length; i++) {
                if (el.classList && el.classList.contains(excludedClasses[i])) return true;
            }
        }
        return false;
    }

    function translateText(node) {
        if (node.nodeType !== Node.TEXT_NODE || excluded(node) || !isUiNode(node.parentElement)) return;
        var original = node.nodeValue;
        var key = original.trim();
        var translated = window.rekovTranslateJsText(key);
        if (translated === key) return;
        var start = original.indexOf(key);
        node.nodeValue = original.slice(0, start) + translated + original.slice(start + key.length);
    }

    function translateElement(element) {
        if (!(element instanceof Element) || excluded(element) || (!isUiNode(element) && !element.querySelector('button,label,th,option,legend,summary,title,h1,h2,h3,h4,h5,h6,.app-sidebar,.card-title,.form-text,.invalid-feedback,.alert,.modal-title,.modal-header,.modal-body,.breadcrumb,.nav-tabs,.dropdown-menu,.badge,.status-badge,.ticket-status,.invoice-status,.itflow-dash-section,.ticket-link-heading,.itflow-portal-panel-head,.itflow-portal-tabs,.itflow-portal-announcement-title,.itflow-settings-card,.itflow-gs-wrap,.itflow-notify-text,.itflow-notify-type'))) return;
        var walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        var textNodes = [];
        while (walker.nextNode()) textNodes.push(walker.currentNode);
        textNodes.forEach(translateText);
        if (!isUiNode(element)) return;
        attributes.forEach(function (attribute) {
            var value = element.getAttribute(attribute);
            if (value && Object.prototype.hasOwnProperty.call(labels, value)) element.setAttribute(attribute, labels[value]);
        });
    }

    function isUiNode(element) {
        if (!element) return false;
        for (var el = element; el; el = el.parentElement) {
            var tag = el.tagName.toLowerCase();
            if (['button', 'label', 'th', 'option', 'legend', 'summary', 'title', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].indexOf(tag) !== -1) return true;
            if (tag === 'a' && (el.classList.contains('nav-link') || el.classList.contains('dropdown-item') || el.classList.contains('btn') || el.classList.contains('breadcrumb-item'))) return true;
            for (var i = 0; i < uiClasses.length; i++) {
                if (el.classList && el.classList.contains(uiClasses[i])) return true;
            }
        }
        return false;
    }

    function start() {
        if (!spanish()) return;
        translateElement(document.documentElement);
        new MutationObserver(function (records) {
            records.forEach(function (record) {
                if (record.type === 'characterData') translateText(record.target);
                record.addedNodes && record.addedNodes.forEach(function (node) {
                    if (node.nodeType === Node.TEXT_NODE) translateText(node);
                    else if (node.nodeType === Node.ELEMENT_NODE) translateElement(node);
                });
                if (record.type === 'attributes') translateElement(record.target);
            });
        }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: attributes });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
}());
