# Infraestructura Rekov

## Arquitectura objetivo

- `rekov.co`: sitio corporativo estático servido por Cloudflare Workers Static Assets.
- `support.rekov.co`: atención, preventa y soporte con ChatterMate; FreeITSM gestiona
  proyectos, tareas e incidencias detrás del canal de atención.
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
- `support.rekov.co` llega por HTTPS a ChatterMate. FreeITSM y su base de datos
  no están publicados: FreeITSM usa `127.0.0.1:8080` y la red Docker privada.
- Contabo conserva su VPS y sistema operativo; sus contenedores y volúmenes
  anteriores se limpiaron. No aloja aplicaciones Rekov.
- El servidor MCP está preparado en el repositorio, pero sigue desactivado. Hace
  falta crear una API key de FreeITSM limitada a la empresa y permisos necesarios,
  configurar la clave como secreto y probar autorización antes de habilitarlo.
- El sitio se compiló y cargó como Worker de Cloudflare. Cloudflare rechazó la
  creación de las rutas `rekov.co/*` y `www.rekov.co/*` por falta del permiso
  `Workers Routes: Write` en el token. El sitio sigue sirviéndose desde el origen
  existente hasta corregir ese permiso y volver a asociar las rutas.
- No se han conectado todavía los canales de WhatsApp, correo, redes sociales,
  proveedor de IA ni automatizaciones comerciales. Cada uno requiere credenciales
  y configuración de la cuenta respectiva.

El despliegue y sus decisiones operativas están descritos en
[docs/nueva-infra.md](docs/nueva-infra.md).

Consulta [docs/nueva-infra.md](docs/nueva-infra.md) para componentes, secuencia y
condiciones de lanzamiento.
