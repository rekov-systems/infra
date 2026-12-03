# Infraestructura de Rekov Systems

| Componente | Uso | Ubicación |
|---|---|---|
| Rekov web | Sitio corporativo | `rekov.co` |
| ChatterMate | Atención, preventa y soporte con un agente IA | `support.rekov.co` |
| ITFlow | PSA interno: clientes, proyectos, tareas, soporte, contratos y facturas | `management.rekov.co` |
| JCFlow | Emisión electrónica y comunicación DIAN | Pruebas o producción se elige dentro del módulo ITFlow |
| Stalwart + Bulwark | Servidor y cliente web de correo | `mail.rekov.co` |
| ITFlow MCP | Herramientas privadas para ITFlow y canal público seguro | Un contenedor en la red privada de ChatterMate |

ITFlow tiene una sola instalación interna; no es un SaaS para vender a clientes.
No hay un segundo dominio ni despliegue ITFlow de staging. El selector
Pruebas/Producción corresponde únicamente a los dos ambientes fiscales de
JCFlow. FreeITSM se retira porque no contiene datos reales.

El agente ChatterMate es único para todos los canales. Los datos privados de un
cliente requieren verificación de correo mediante código. El backend firma la
identidad verificada y el MCP deriva el cliente permitido desde el contacto de
ITFlow; no se confía en IDs elegidos por el modelo. El agente público puede
crear tickets de entrada, pero no accede a facturación ni emite documentos
fiscales.

ITFlow conserva sus capacidades nativas para cotizaciones, contratos,
recurrentes, borradores, líneas, descuentos, impuestos y pagos registrados. El
módulo JCFlow emite facturas electrónicas y notas crédito/débito desde
borradores revisados, consulta estados y registra los identificadores fiscales
y archivos devueltos. Las combinaciones tributarias sin mapeo exacto se
bloquean hasta probar su payload con JCFlow.
