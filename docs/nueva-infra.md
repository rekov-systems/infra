# Infraestructura actual de Rekov Ops

Revisado el 16 de diciembre de 2026. Este documento describe la configuración de código e infraestructura del repositorio; no prueba que los servicios estén sanos ni que una versión local esté desplegada.

| Componente | Responsabilidad | Ubicación/entrada |
|---|---|---|
| ChatterMate | Atención, preventa y soporte | `support.rekov.co` |
| ITFlow / Rekov Ops | CRM, cotizaciones, contratos, proyectos, soporte, cobros y pagos administrativos | `management.rekov.co` |
| MariaDB | Persistencia de ITFlow | Volumen persistente de Compose |
| ITFlow MCP | Consultas y acciones permitidas desde ChatterMate | Solo red Docker privada compartida |
| Caddy | TLS y reverse proxy ya existente | Contenedor de ChatterMate |
| Proveedor fiscal externo | Emisión y contabilidad fuera de Rekov Ops | Sin integración; cualquier referencia se registra manualmente |

Rekov Ops no se conecta con proveedores fiscales ni con servicios de la DIAN. No crea, transmite, consulta ni valida documentos tributarios. ITFlow conserva cotizaciones, contratos, solicitudes y documentos administrativos internos; el equipo puede registrar manualmente la referencia y archivos de documentos fiscales emitidos externamente. Un archivo adjunto o estado digitado no acredita que un documento haya sido aceptado por una autoridad.

ChatterMate es el canal conversacional. La integración MCP obtiene acceso a datos de cliente solo después de verificar el correo contra un contacto registrado; el servidor deriva los registros permitidos y no confía en identificadores proporcionados por el modelo. Las acciones fiscales no están expuestas al chat.

## Despliegue y límites

- El workflow `Deploy Rekov Ops` es de producción y apunta a OCI; comparte la red privada y Caddy existentes.
- Antes de reemplazar la aplicación, genera un respaldo cifrado y verifica que quedó en R2. El despliegue actual no recrea datos de negocio desde cero.
- **No hay un entorno de staging de ITFlow definido en este repositorio.** Por tanto, una migración comercial/administrativa no debe probarse en producción como sustituto de staging.
- La rutina de despliegue conserva volúmenes de base de datos y archivos, pero el proceso de restauración de backup todavía necesita una prueba aislada documentada.
- Cambios de infraestructura, rutas de Caddy, contenedores compartidos y datos persistentes requieren validar el impacto sobre ChatterMate y los demás servicios de la VPS.

El estado local de esta revisión no se ha desplegado. Para datos y estado de la aplicación, consulta [README de Rekov Ops](../apps/rekov-ops/README.md), [auditoría funcional](../apps/rekov-ops/docs/AUDITORIA-FUNCIONAL.md) y [estado Colombia](../apps/rekov-ops/docs/COLOMBIA-READY.md).
