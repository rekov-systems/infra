# Auditoría funcional actual de Rekov Ops

**Revisión de código y regresiones locales: 16 de diciembre de 2026.** Describe esta copia del repositorio, no certifica la versión desplegada ni el cumplimiento jurídico, tributario o contable.

## Qué se gestiona en ITFlow

| Área | Capacidad comprobada en código | Límite conocido |
| --- | --- | --- |
| CRM | Clientes, contactos, proveedores, sedes e identidad legal/tributaria | Depende de que Rekov mantenga completos y vigentes los datos maestros |
| Oferta comercial | Catálogo de productos/servicios, cotizaciones, conceptos, descuentos, impuestos estimados, vigencia, aceptación y documentos PDF | No determina el tratamiento tributario definitivo ni reemplaza revisión comercial/jurídica |
| Contratos | Plantillas, términos, partes, vigencia, firma registrada, copia firmada y relación con proyectos/servicios | La aceptación registrada no constituye una opinión sobre validez de cada cláusula o firma |
| Otrosíes | Precio y alcance anterior/nuevo, motivo, fecha de vigencia, snapshot firmado y contrafirma | La actualización automática de precio aplica solo a la línea recurrente vinculada; otros casos requieren actualización manual |
| Operación | Proyectos, hitos, entregables, tareas, tickets, activos, dominios, certificados e inventario | Requiere pruebas operativas con los permisos y datos reales de Rekov |
| Cobros internos | Solicitudes y documentos administrativos, vencimientos, cartera, saldos, pagos, gastos e informes | Los documentos internos indican que no son factura electrónica ni documento equivalente fiscal |
| Atención al cliente | PQR pública, radicado, seguimiento privado, respuestas, clasificación manual del procedimiento, fecha límite, avisos de ampliación y seguimiento separado de reembolsos por retracto | No decide qué norma aplica, no ejecuta pagos ni calcula días hábiles/calendarios; el responsable revisa y registra montos/fechas |
| Documentos fiscales externos | Registro manual de facturas y notas emitidas fuera de ITFlow, CUFE, fechas, valores, saldo, estado declarado y referencias de archivos; importes con precisión ISO 4217 vigente y comparación decimal exacta | Adjuntar PDF/XML/soporte no comprueba autenticidad, transmisión ni aceptación oficial; la precisión ISO sólo se aplica a este registro y no convierte a los demás módulos en contabilidad internacional |
| ChatterMate ↔ ITFlow | MCP interno para consultas administrativas autorizadas y verificadas; incluye cotizaciones, contratos, cobros, pagos y datos permitidos de documentos fiscales externos | Las pruebas de contrato no sustituyen la prueba completa con cuentas/canales reales |

Los números internos de cotización, contrato, cobro y pago son administrativos; no reservan ni sustituyen consecutivos fiscales externos.

## Colombia

- Interfaz en español, con formato regional y zona horaria configurables; la instalación Rekov usa `es_CO` y `America/Bogota`.
- Clientes/proveedores admiten identificación tributaria, tipo de persona y documento, razón social/nombre comercial y ubicación. El DV del NIT se guarda separado y se transcribe del RUT; no se calcula ni se consulta automáticamente.
- La identidad configurada de Rekov separa razón social, nombre comercial, NIT, dirección de notificación judicial y datos de contacto. Las cotizaciones web/PDF y documentos contractuales nuevos muestran los campos disponibles.
- Los impuestos y retenciones son registros y cálculos administrativos configurables, con vigencias/fuentes y revisión interna donde corresponde. No constituyen asesoría tributaria ni decisión automática de aplicabilidad.
- Las referencias legales y UVT deben mantenerse revisadas por fecha. La pantalla de reglas no debe tratar una tarifa cargada como aprobación contable.
- No existe integración fiscal externa ni conexión con servicios de la DIAN. Los documentos emitidos fuera de ITFlow se registran manualmente.

La bandeja permite registrar fechas para procedimientos que el responsable confirme como aplicables: reclamación directa de consumo (art. 58 de la Ley 1480: 15 días hábiles), consulta de datos personales (art. 14 de la Ley 1581: 10 días hábiles, extensión máxima legal de 5 si se informa antes del vencimiento) y reclamo de datos personales (art. 15: 15 días hábiles desde el día siguiente a recibirlo completo, extensión máxima legal de 8 bajo aviso oportuno). Fuentes oficiales: [Ley 1480, artículo 58](https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=44306#page=17) y [Ley 1581, artículos 14 y 15](https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981). Para retractos, la [Ley 2439 de 2024](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=257116) dispone un máximo de 15 días calendario para devolver el dinero cuando se ejerció el derecho y el consumidor cumplió las condiciones aplicables. ITFlow permite registrar manualmente estado, valor, moneda, fecha límite revisada y fecha/medio de devolución, y mostrarlos en el seguimiento privado. No determina si existe derecho, no calcula la fecha límite y no ejecuta pagos. El equipo debe evaluar cada operación, sus excepciones, condiciones y evidencia con asesoría profesional.

La referencia de datos del proveedor para ofertas electrónicas es el artículo 50 de la [Ley 1480 de 2011](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=44306). Tener campos y mostrarlos no acredita por sí solo el cumplimiento integral de comercio electrónico.

## Uso internacional

Se admiten códigos de moneda ISO 4217, direcciones internacionales y campos tributarios genéricos. No hay validación integral de identificación fiscal, impuestos, retenciones, privacidad, cláusulas, consumidor o tipo de cambio para cada jurisdicción. No presentar esa configuración como cumplimiento internacional.

## Migración fiscal retirada

La instalación nueva ya no incorpora columnas ni pantallas del proveedor fiscal anterior. La migración `4.4.27` archiva los valores técnicos preexistentes en `external_fiscal_document_history` con una nota que indica que son históricos y no verificados; luego elimina las columnas y la tabla operativa obsoletas. La migración `4.4.20` conserva además los datos de emisión anteriores en el registro manual de documentos externos. La tabla de archivo es de consulta histórica, no una integración ni una fuente para afirmar validación fiscal.

## Evidencia de esta revisión

- Todos los `tests/*_check.php` de ITFlow pasaron en la imagen local `rekov/ops-itflow:local`.
- Pasaron 447 aserciones españolas, 24 validaciones de cotización/cobro comercial, pruebas de NIT e identidad legal, y el flujo de otrosí/precio recurrente.
- Las respuestas JSON de ITFlow declaran ahora `charset=utf-8`; el modal de cotización tiene una regresión específica para el aviso fiscal actual. El chequeo estático confirma que no queda ningún endpoint JSON de la aplicación sin charset explícito.
- El 16 de diciembre se construyó una imagen desde esta copia, se instaló ITFlow desde cero contra MariaDB 10.11 vacía y se aplicó la cadena real de migraciones hasta `4.4.29`. La aplicación inició y respondió HTTP 200 en el acceso.
- Con una sesión de administrador de prueba, se pidió por HTTP el modal real de cotización. El JSON decodificado conservó `Categoría`, `Válida hasta`, `migración a Microsoft 365` y el aviso fiscal actual; no contenía mojibake ni textos de un proveedor fiscal. La captura adjunta corresponde a una versión distinta/anterior o a datos ya guardados con codificación dañada: esa ruta actual devuelve el texto correcto, pero no se inspeccionó ni reparó información de producción.
- Se eliminaron traducciones heredadas de acciones de emisión/consulta DIAN que ya no existen y se aclaró que el CIIU del beneficiario es un dato revisado, no una instrucción de generación fiscal. La búsqueda en código activo no encontró dichas acciones; las comprobaciones PHP completas y los 27 tests MCP pasan.
- El MCP expone documentos fiscales externos sólo para el cliente verificado, con lista explícita de campos y sin adjuntos/notas; lo probó su suite E2E contra datos simulados. Además, la imagen actualizada arrancó en un contenedor QA temporal con MariaDB 11.8: el endpoint PHP respondió 401 sin credencial y 200 JSON UTF-8 con la única fila del cliente de prueba. Esto no verifica el servicio desplegado ni cuentas productivas.
- La referencia fiscal documentada es la Resolución Única DIAN 227 de 2025 y sus modificaciones posteriores, incluida la Resolución 11 de 2026. El proyecto de UVT 2027 sigue fuera del registro de valores promulgados; no se usa para cálculos.
- La migración `4.4.27` se ejecutó contra MariaDB 11.8 temporal con cinco registros de ejemplo: archivó cinco filas, conservó valores de factura/gasto/regla/recurrencia/nota y eliminó las columnas/tablas retiradas.
- El arranque limpio completó desde el esquema `4.4.0` las migraciones `4.4.1` a `4.4.29`, sin errores; un segundo arranque confirmó que la base ya estaba actualizada. Esto prueba instalación limpia y repetición del actualizador en una base vacía, pero no sustituye un ensayo de actualización sobre copia anonimizada de la base productiva.
- Se simuló además una instalación anterior en MariaDB 10.11, con una factura y nota de crédito históricas, se ejecutó el `update_cli.php --update_db` real desde `4.4.19` a `4.4.29` y se comprobó que ambas quedaron como documentos externos `unknown`, vinculados y con sus referencias/observaciones, que el archivo histórico se creó y que desaparecieron las columnas y tabla operativas antiguas. La primera ejecución detectó una comparación de collations incompatibles en la deduplicación de notas; se corrigió y la reejecución completa terminó correctamente. Esta prueba sintética no equivale a actualizar un backup real de producción ni a restaurarlo.
- Se creó un backup completo cifrado con la rutina de ITFlow, se modificó un cliente y un archivo de carga y luego se restauró el archivo en la misma instalación desechable. La prueba recuperó el registro de base de datos y el archivo exactamente como estaban al respaldar. No se restauró el paquete previo al despliegue de producción ni un backup del host activo.
- `git diff --check` pasó después de los cambios.
- La revisión posterior añadió campos de razón social, nombre comercial, domicilio y país del proveedor, más identificación fiscal con jurisdicción ISO y tipo genérico. Los códigos de identificación DIAN se restringen a Colombia. La migración `4.4.28` pasó dos veces sobre una tabla anterior de MariaDB 10.11: preservó jurisdicción `CO` conocida y dejó sin clasificar un ID extranjero ambiguo.
- Clientes también guardan tipo y jurisdicción de ID fiscal genérico. El servidor limita los campos DIAN a jurisdicción `CO`, y documentos comerciales etiquetan el identificador extranjero según el tipo capturado. La migración `4.4.29` pasó dos veces sobre una tabla anterior de MariaDB 10.11, asignando `CO` al NIT/DV identificado por el tipo DIAN y dejando una identificación genérica ambigua sin país. Las pruebas cubren EIN/US, NIT/CO, UI, persistencia, exportación y asignación del país.
- Pasaron los 25 scripts PHP `tests/*_check.php` en una imagen Docker construida desde esta copia, incluidas 16 comprobaciones de identidad legal del cliente, 8 de su ID fiscal internacional, 15 del perfil fiscal del proveedor y 9 del retiro de la integración fiscal anterior.
- No se desplegó esta revisión ni se verificó la base de datos productiva.
- La migración `4.4.32` añade a PQR clasificación manual de la vía revisada, fecha límite, ampliación notificada y fecha de resolución. Las ampliaciones de derechos de datos se publican en el enlace privado con motivo; se bloquean si el plazo ya venció, falta el aviso público o el caso se marca como resuelto. La fecha y la norma aplicable siguen siendo decisión manual. Pasaron 20 comprobaciones PQR, lint PHP de los archivos actualizados y `git diff --check`; falta una actualización ensayada con copia anonimizada de producción.
- La migración `4.4.33` conserva el timestamp de las aceptaciones históricas, pero cambia el formulario nuevo para que solo ofrezca constancia opcional de lectura del aviso, sin convertirla en requisito para radicar. Las solicitudes nuevas siguen registrando la versión del aviso que se mostró y si la persona marcó esa constancia.
- La migración `4.4.34` agrega un registro separado de devolución por retracto: estado revisado, monto/moneda, fecha límite, fecha y medio de pago, referencia interna y motivo. La página privada muestra estado, monto y fechas al solicitante. El sistema no ejecuta ni revierte pagos y no decide la procedencia; la actualización del caso debe ser revisada por una persona.

## Antes de convertirlo en sistema principal

1. Completar razón social, NIT/DV, dirección judicial, teléfono, correo y demás datos reales de Rekov.
2. Tomar y verificar un backup restaurable; aplicar la migración primero en staging y revisar el archivo histórico resultante antes de actualizar producción.
3. Probar en staging, con roles reales, cotización → aprobación → contrato/otrosí → servicio recurrente → solicitud interna → registro manual del documento externo → pagos, saldo y reporte.
4. Revisar con contador colombiano las reglas/impuestos, retenciones, soportes y tratamiento contable; revisar con abogado las plantillas, firmas, privacidad, conservación y flujos B2C/B2B aplicables.
5. Probar ChatterMate con el flujo de verificación y los límites de permisos en una cuenta/contacto de prueba.
6. Hacer QA visual y de contenido en español en cada formulario, PDF, correo y portal; las pruebas de cadenas no demuestran que cada pantalla se vea bien ni que todos los textos estén traducidos.
7. Para cada país de venta, definir y revisar separadamente impuestos, privacidad, consumidor, moneda, contratos y obligaciones locales antes de usarlo allí.

**Estado:** la base operativa y comercial está implementada en esta copia y sus regresiones locales pasan. Aún no debe describirse como legalmente certificada, contablemente completa ni lista para producción sin esas verificaciones y la validación profesional correspondiente.
