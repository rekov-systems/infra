const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(new URL('../js/rekov_i18n.js', `file://${__filename}`), 'utf8');
const document = {
    documentElement: { lang: 'es-CO' },
    readyState: 'loading',
    addEventListener() {}
};
const window = {};
vm.runInNewContext(source, { window, document, Node: {}, Element: function Element() {} });

assert.equal(window.rekovTranslateJsText('That window could not be opened - try again.'), 'No se pudo abrir la ventana. Inténtalo de nuevo.');
assert.equal(window.rekovTranslateJsText('Translated into English - Undo puts your words back.'), 'Texto traducido (English) · Deshacer restaura el texto anterior.');
assert.equal(window.rekovTranslateJsText('Could not draft it.'), 'No se pudo preparar el borrador.');
assert.equal(window.rekovTranslateJsText('Makes $12,500.00 each - 25.0% markup'), 'Genera $12,500.00 por unidad · recargo sobre costo 25.0%');
assert.equal(window.rekovTranslateJsText('Makes $12,500.00 each - 20.0% markup, 16.7% margin'), 'Genera $12,500.00 por unidad · recargo sobre costo 20.0% · margen sobre precio 16.7%');
assert.equal(window.rekovTranslateJsText('Keep typing to narrow down 3 more'), 'Sigue escribiendo para reducir las 3 coincidencias restantes');
assert.equal(window.rekovTranslateJsText('now - 4 seats'), 'ahora · 4 seats');
assert.equal(window.rekovTranslateJsText('4 ticked - $90.00 in, $12.00 out'), '4 marcados · entradas $90.00 · salidas $12.00');
assert.equal(window.rekovTranslateJsText('That passkey didn\'t sign you in - try again, or sign in with your email and password.'), 'La llave de acceso no pudo iniciar tu sesión. Inténtalo de nuevo o usa tu correo y contraseña.');
assert.equal(window.rekovTranslateJsText('Passkeys work at mail.rekov.co - open ITFlow there and try again.'), 'Las llaves de acceso funcionan en mail.rekov.co. Abre Rekov Ops allí e inténtalo de nuevo.');
assert.equal(window.rekovTranslateJsText("That didn't work (503) - try again."), 'La operación falló (código 503). Inténtalo de nuevo.');
assert.equal(window.rekovTranslateJsText('Passkeys are turned off - sign in with your email and password.'), 'Las llaves de acceso están desactivadas. Inicia sesión con tu correo y contraseña.');

document.documentElement.lang = 'en-US';
assert.equal(window.rekovTranslateJsText('Could not draft it.'), 'Could not draft it.');
console.log('JavaScript localization helper runtime checks passed.');
