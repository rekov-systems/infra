# Infraestructura de Rekov: transición a Nextcloud

## Arquitectura objetivo

| Servicio | Servidor | Estado en el repositorio |
|---|---|---|
| Nextcloud Hub (`workspace.rekov.co`) | Contabo | Pendiente de configurar y desplegar |
| ChatterMate (`support.rekov.co`) | Contabo | Despliegue actual aún requiere migración desde OCI |
| Correo (`mail.rekov.co`) | OCI | Se conserva; esta transición no cambia su configuración ni sus datos |
| ITFlow / Rekov Ops y su MCP | Ninguno | Retirados del árbol de trabajo y de los workflows de despliegue |

Esta descripción expresa el destino solicitado, no certifica el estado remoto. La retirada local de ITFlow no elimina por sí sola sus contenedores, volúmenes o datos en los servidores. La instalación de Nextcloud y el traslado de ChatterMate tampoco se han desplegado todavía.

## Límites de esta transición

- No instalar, modificar, reiniciar ni borrar el servicio de correo en OCI.
- No volver a desplegar ITFlow ni su MCP.
- Antes de publicar `workspace.rekov.co`, validar el proxy y los puertos disponibles en Contabo sin afectar los servicios existentes.
- Nextcloud debe usar almacenamiento persistente propio y un hostname dedicado detrás del proxy existente.
- ChatterMate debe conservar sus datos y canales; su migración debe cambiar el destino de aplicación sin cambiar el servicio de correo.
