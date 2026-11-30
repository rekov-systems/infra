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

- El repositorio anterior traía workflows que podían reinstalar Contabo y retirar
  servicios de las VPS. Se han dejado inertes para evitar ejecuciones accidentales.
- La web corporativa se prepara desde su propio repositorio para publicarse en
  Cloudflare. El inicio OAuth local está pendiente; el token de Cloudflare
  disponible en Infisical debe usarse desde el flujo de despliegue autorizado.
- ChatterMate, FreeITSM y el servidor MCP todavía no se han desplegado juntos ni
  se ha comprobado el aislamiento entre clientes. La integración se habilitará
  primero con datos de prueba y operaciones limitadas.
- El servidor público será `support.rekov.co`; reservar ese nombre en DNS al
  publicar el servicio, sin tocar los registros actuales de Contabo.

Consulta [docs/nueva-infra.md](docs/nueva-infra.md) para componentes, secuencia y
condiciones de lanzamiento.
