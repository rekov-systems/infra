# Infraestructura Rekov

## Arquitectura objetivo

- `rekov.co`: sitio corporativo estático servido por Cloudflare Workers Static Assets.
- `support.rekov.co`: atención, preventa y soporte con ChatterMate.
- `itsm.rekov.co`: gestión de proyectos, tareas e incidencias con FreeITSM y su
  inicio de sesión independiente.
- La VM OCI **existente** de **2 vCPU y 12 GB RAM** será el único servidor para ChatterMate, FreeITSM, su
  integración MCP, proxy HTTPS y las bases de datos que exijan sus despliegues.
- Cloudflare DNS, Workers y Email Service para el sitio, DNS y correo transaccional.
- No se crea ninguna VM adicional. RMS se retira de OCI y la instancia OCI se
  reutiliza solo para esta plataforma. Contabo se conserva como instancia y se
  limpia de las aplicaciones anteriores, sin reinstalar ni eliminar la VPS.

Se usará la OCI de 2 vCPU/12 GB ya disponible, no una VM nueva ni la alternativa
de 1 vCPU/6 GB. No ejecutar Ollama local en esa máquina; usar un proveedor de
modelos o un servicio administrado. Antes de limpiarla se inventariará lo que
queda y se guardará un respaldo recuperable de lo que se retire.

## Estado

- OCI (`rekov-control`) es el único servidor de aplicaciones. ChatterMate y
  FreeITSM están desplegados allí; RMS y sus servicios anteriores se retiraron.
- `support.rekov.co` llega por HTTPS a ChatterMate e `itsm.rekov.co` a FreeITSM
  mediante Caddy. FreeITSM conserva un puerto solo en loopback para túneles SSH;
  la base de datos sigue en la red Docker privada.
- Correo propio con Stalwart + Bulwark Lite integrado en Contabo: preparado,
  todavía no desplegado. Ver [docs/stalwart-contabo.md](docs/stalwart-contabo.md).
- El servidor MCP está preparado en el repositorio, pero sigue desactivado. Hace
  falta crear una API key de FreeITSM limitada a la empresa y permisos necesarios,
  configurar la clave como secreto y probar autorización antes de habilitarlo.
- El sitio se sirve como Worker de Cloudflare en `rekov.co` y `www.rekov.co`;
  ambos responden HTTP 200. Se asociaron las rutas y se crearon registros web
  proxied, conservando los MX/TXT existentes.
- El checkout remoto `stiven-pm/rekov` ya no existe. El código local del sitio
  está en `/home/yei/Documentos/Rekov Systems/rekov`; el Worker actual sigue
  activo, pero la publicación automatizada de cambios futuros requiere restaurar
  o actualizar la referencia al repositorio fuente.
- No se han conectado todavía los canales de WhatsApp, correo, redes sociales,
  proveedor de IA ni automatizaciones comerciales. Cada uno requiere credenciales
  y configuración de la cuenta respectiva.

El despliegue y sus decisiones operativas están descritos en
[docs/nueva-infra.md](docs/nueva-infra.md).

El correo propio se monta en la VPS Contabo existente con **un contenedor
Stalwart** y **Bulwark Lite servido por Stalwart**. El workflow no cambia DNS ni
MX automáticamente. Consulta [docs/stalwart-contabo.md](docs/stalwart-contabo.md)
para el primer inicio y la preparación de la migración.

Consulta [docs/nueva-infra.md](docs/nueva-infra.md) para componentes, secuencia y
condiciones de lanzamiento.
