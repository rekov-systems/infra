# Auditoría funcional de Rekov Ops

Fecha de revisión: 6 de diciembre de 2026.

Esta auditoría describe lo que se encontró en el código vendorizado de `apps/rekov-ops/`, no lo que está desplegado en producción. ITFlow y el servidor MCP están incluidos en el mismo producto y se construyen desde este repositorio; no dependen de clonar los repositorios upstream en cada despliegue.

## Módulos y alcance comprobados

| Área | Implementación encontrada | Estado real |
| --- | --- | --- |
| Clientes y contactos | Registros nativos de ITFlow; perfiles fiscales DIAN y contactos de facturación reutilizados al preparar una factura. | Implementado; requiere completar y revisar datos maestros antes de emitir. |
| Catálogo de productos y servicios | Catálogo nativo de ITFlow, líneas y perfiles de impuestos; catálogo público opcional para consultas generales de ChatterMate. | Implementado; publicación pública desactivada por defecto. |
| Cotizaciones | Campos comerciales para alcance, entregables, exclusiones, responsabilidades, cronograma, pago, garantía y aceptación; PDF y flujo de aceptación. | Implementado; la cotización no es documento fiscal. |
| Contratos | Plantillas, datos derivados de cotización aceptada, firma y contrafirma, copia firmada y relación con proyecto/facturación recurrente. | Implementado; requiere revisión jurídica de las plantillas de Rekov. |
| Proyectos y entregables | Proyecto derivado de cotización, hitos, acta congelada con hash, respuesta de aceptación/cambios firmada por el contacto del proyecto, aprobación para crear borrador interno y lectura MCP limitada al cliente verificado. | Implementado en código y cubierto por regresiones estáticas/MCP. Falta probar el recorrido real con correo, base de datos instalada y un contacto de prueba. |
| Tickets y soporte | Funciones nativas de ITFlow y herramientas MCP; el correo de soporte permanece en el buzón y se gestiona desde el sistema que defina Rekov, sin importación automática a ChatterMate. | Implementado en código; no se debe importar el mismo buzón a ITFlow. |
| Tiempo, gastos y activos | Módulos nativos de ITFlow; gastos de proveedores pueden generar Documento Soporte bajo condiciones estrictas. | Implementado; el DS solo cubre el caso documentado y aprobado, no todos los gastos. |
| Impuestos colombianos | Perfiles con tratamiento, fundamento, vigencia, revisión; referencia UVT anual con fuente DIAN y cronología normativa. La pantalla tributaria permite registrar el valor anual cuando se publique la resolución definitiva; los registros son inmutables y auditados. | Base de control, no motor tributario. No se precargan tarifas legales automáticas. Requiere aprobación contable. |
| Factura electrónica de venta | Borrador nativo pasa por prevalidación; se bloquea, se guarda la clave idempotente y se envía a JCFlow. El prefijo, consecutivo, CUFE/CUDE, estado y artefactos fiscales vienen de JCFlow. | Parcial y condicionado: el mapeo documentado cubre COP y perfiles gravados con códigos explícitos; descuento, crédito interno y tratamiento exento/excluido/no sujeto bloquean la emisión hasta que exista contrato de API confirmado. |
| Notas crédito/débito | Nota crédito tipo 4 y nota débito tipo 5, concepto de ajuste de valor; autorización explícita, referencia al documento aceptado y ledger separado. | Parcial y sin aceptación real probada con la cuenta JCFlow de Rekov. No se habilitan conceptos ambiguos. |
| Documento Soporte / nota de ajuste | DS para proveedor revisado como no obligado, retenciones 07/05 elegidas desde reglas aprobadas; nota 95 de anulación soportada. | Parcial; ajustes parciales de DS y varios tratamientos siguen bloqueados porque JCFlow no publica el esquema completo. |
| Pagos y cartera | Registros nativos de ITFlow y certificado de retención informado por cliente separado del pago. | Parcial; no se encontró adaptador de pasarela colombiana ni conciliación automática de extractos. |
| MCP y verificación | Perfil público de lectura general, perfil interno, identidad firmada por sesión y código de correo enviado al contacto ya registrado. | Implementado en código; debe comprobarse en el despliegue real con cada canal de ChatterMate. No se aceptan IDs de cliente aportados por el modelo como autorización. |
| Idioma | Español Colombia predeterminado, selector ES/EN y formatos regionales independientes; etiquetas revisadas en PHP, modales, correo y algunos mensajes JS. | Mejorado; aún incompleto en traducciones de textos no catalogados, validaciones, ayuda, correos del sistema y cadenas dinámicas. |
| Despliegue | Compose único para base de datos, ITFlow, cron y MCP; MCP privado; workflows de despliegue y backup. | Preparado en el repositorio. No equivale a despliegue remoto ni a restauración probada. |

## Contrato de JCFlow contrastado

La pantalla de facturación usa el endpoint unificado `POST /v1/api/facturacion`, documenta `Idempotency-Key`, y separa factura (1), exportación (2), nota crédito (4), nota débito (5), Documento Soporte (10) y ajuste de Documento Soporte (12). JCFlow devuelve su ID fiscal, prefijo/consecutivo y CUFE/CUDE; el estado se consulta con el ID de empresa y ambiente. El número interno de Rekov Ops no reserva ni sustituye el consecutivo DIAN.

La documentación pública consultada declara respuestas síncronas y asíncronas; producción fuerza procesamiento síncrono según sus propias notas. El adaptador manda `async: false`, persiste la clave de idempotencia antes de llamar a JCFlow y no vuelve a emitir automáticamente un resultado incierto. La respuesta síncrona exacta, las credenciales de pruebas de Rekov, los estados y descargas todavía deben validarse en una prueba real controlada.

La documentación pública presenta una inconsistencia que permanece como bloqueo: el sitio publica el anexo técnico DIAN 1.9, pero la sección de producción de JCFlow describe comportamiento conforme al anexo 1.8. La aplicación no debe habilitar emisión de producción hasta que JCFlow confirme por escrito la versión vigente y se validen ejemplos aceptados por DIAN.

## Brechas que impiden declarar “listo para producción”

1. No se ha ejecutado una emisión de prueba real de factura, nota crédito, nota débito, Documento Soporte y ajuste con los API keys de Rekov ni se han comparado los documentos resultantes en JCFlow.
2. No se ha ensayado la restauración completa de base de datos, archivos, configuración y secreto de cifrado desde el backup externo.
3. Falta terminar y revisar profesionalmente la traducción integral al español Colombia.
4. La aceptación formal de hito ya está implementada; falta probarla de extremo a extremo con correo, además de la conciliación de pagos/pasarela que cubra la operación de Rekov.
5. Falta validación contable y jurídica de perfiles, retenciones, plantillas, contratos y reglas vigentes. Los valores ilustrativos no se deben tratar como reglas automáticas.
6. Falta una prueba extremo a extremo en el entorno destino: cliente/contacto → código de verificación → consulta/solicitud MCP → aprobación interna → factura en JCFlow → estado y archivo fiscal → correo registrado.

## Cambios de localización aplicados en esta revisión

El catálogo ya tenía etiquetas traducidas y revisadas que no se estaban aplicando a algunas plantillas HTML estáticas. Se ejecutó `scripts/localize-static-itflow.php --write`: añadió 116 usos de esas traducciones en 71 plantillas PHP. No traduce automáticamente texto de cliente, campos editables, valores de protocolo ni cadenas JavaScript arbitrarias.

En esta continuación se agregaron 14 traducciones revisadas en 6 plantillas, para campos de formularios, respuestas, acceso al portal y certificados. También se localizaron el encabezado de validaciones de servicios y la etiqueta de estado del proveedor de identidad. La suite ahora verifica 347 casos de español. La traducción de la interfaz sigue siendo parcial: quedan textos de ayuda, actualización y algunas pantallas administrativas por revisar.

Comprobación: todos los scripts `itflow/tests/*.php` pasaron en el contenedor local de ITFlow después de agregar el flujo de aceptación de hitos. Esto valida regresiones de interfaz y lógica local, no integración real con JCFlow/DIAN.

## Validación MCP de esta continuación

El 6 de diciembre de 2026 se ejecutó el conjunto completo de `mcp/tests` en un contenedor Python temporal, instalando solo las dependencias de desarrollo fijadas en `requirements-dev.lock`: **99 pruebas pasaron**. La imagen de ejecución del MCP no incluye pytest, por lo que esta ejecución no modificó la imagen ni el Compose de producción. Estas pruebas cubren el contrato del adaptador y dobles de ITFlow/JCFlow; no reemplazan una prueba de extremo a extremo con las instancias reales.
