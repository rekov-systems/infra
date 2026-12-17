# Rekov: transición a Nextcloud y Contabo

## Estado y destinos

| Servicio | Destino | Estado verificado |
|---|---|---|
| Nextcloud Hub AIO (`workspace.rekov.co`) | Contabo | Activo; contenedores de aplicación sanos y HTTP 200 |
| ChatterMate (`support.rekov.co`) | Contabo | Pendiente de migrar; la compilación x86_64 funcionó, el preflight abortó antes del corte |
| Correo Stalwart (`mail.rekov.co`) | OCI | Se conserva en OCI; no se cambia su configuración ni sus datos |
| ITFlow y su MCP dedicado | Ninguno | Código retirado del repositorio; eliminación remota y limpieza de copias antiguas pendientes |

La última migración de ChatterMate no cambió DNS ni detuvo el origen. OCI sigue sirviendo `support.rekov.co`; Contabo mantiene Nextcloud y sus volúmenes. Antes del siguiente corte se debe identificar y corregir la condición exacta del preflight.

## Nextcloud

El AIO de Contabo responde en `workspace.rekov.co`. Están habilitados Assistant, Calendar, Collectives, Context Chat, Deck, Forms, Tables, Approval, Group folders, Workflow, Office y EuroOffice. Context Agent y el proveedor de IA aún no están configurados; por eso todavía no se puede afirmar que Nextcloud ejecute acciones solicitadas en lenguaje natural.

## Retirada de ITFlow

- No respaldar ni migrar datos de ITFlow.
- Borrar su proyecto, bases de datos, archivos, volúmenes, servicio MCP dedicado y ruta `management.rekov.co` en OCI.
- No borrar ChatterMate, Nextcloud, FreeITSM independiente ni Stalwart como parte de esa limpieza.
- Revisar los snapshots cifrados existentes y retirar de ellos únicamente los componentes de ITFlow, preservando los datos de correo y de los demás servicios.

## Límites operativos

- No reiniciar, reconfigurar ni cambiar DNS/MX de Stalwart en OCI.
- ChatterMate debe terminar en Contabo; no se considera cumplido solo porque siga respondiendo desde OCI.
- El despliegue de Contabo debe preservar el túnel Cloudflare y todos los servicios ajenos a ChatterMate.
