# CBM: infraestructura y estado de lanzamiento

El código original se conserva dentro de `apps/cbm`; los archivos locales (`.env*`, `.data`, `.next`, dependencias instaladas y resultados de pruebas) se excluyeron al copiarlo.

## Topología prevista

- Web Next.js en el OCI existente, detrás del Caddy de ChatterMate. Comparte las redes existentes y no publica un puerto de producción.
- Staging está desplegado en el mismo host, en `staging.cbm.rekov.co`; el contenedor solo expone su puerto dentro de la red Docker compartida y usa recursos Cloudflare/Kelviq Sandbox separados.
- `api-staging.cbm.rekov.co` y `api.cbm.rekov.co` son Workers con D1 y un bucket R2 privado cada uno. Los entornos mantienen datos y llaves Kelviq separados.
- `cbm.rekov.co` y `staging.cbm.rekov.co` llegan al Caddy del host OCI. No se instala otro proxy ni se abre un puerto público adicional. Staging se retira al terminar su validación.
- Los snapshots compartidos existentes pasan a D1 (índice, propietario y caducidad) y R2 (contenido). La web llama el Worker desde sus rutas Next; la clave entre servicios nunca llega al navegador.
- Los productos y precios se consultan desde Kelviq. El catálogo público ofrece Free, Web Pro mensual y Desktop perpetuo por instalación. Los planes Sandbox y producción se configuran por separado con sus identificadores; el workflow valida Web Pro USD 14,99/mes y Desktop USD 499 una sola vez. El webhook de Sandbox es `POST https://api-staging.cbm.rekov.co/webhooks/kelviq`; producción usa `POST https://api.cbm.rekov.co/webhooks/kelviq`. La migración `0008_remove_unused_billing_tables.sql` elimina el esquema de pagos previo, que no tuvo ventas.
- Las bases D1 incluyen Time Travel automático de Cloudflare; verificar su retención real al provisionar el recurso (7 días en Workers Free, 30 en Paid). Los objetos de snapshots están en R2 privado; el contenido público solo se entrega a través del Worker.

## Secretos de Infisical requeridos

Mantenerlos en entornos separados de Infisical `staging` y `production`; el workflow solo requiere el nombre y la inyección segura. Nunca agregarlos a Wrangler, `.env.example` o al repo.

- Existentes: `OCI_NEXT_SSH_PRIVATE_KEY` y credenciales del backend remoto Terraform (`R2_STORAGE_*`).
- Cloudflare existente: `TF_VAR_cloudflare_api_token`, `TF_VAR_cloudflare_account_id` y `TF_VAR_cloudflare_zone_id`, ya usados por Terraform y los workflows de Rekov.
- Compartido: `CBM_SESSION_SECRET` (mínimo 32 caracteres). Staging/Sandbox: `CBM_STAGING_INTERNAL_API_TOKEN`, `KELVIQ_SANDBOX_SERVER_API_KEY`, `KELVIQ_SANDBOX_WEB_PLAN_IDENTIFIER`, `KELVIQ_SANDBOX_DESKTOP_PLAN_IDENTIFIER`, `KELVIQ_SANDBOX_WEBHOOK_SECRET`. Producción: `CBM_INTERNAL_API_TOKEN`, `KELVIQ_PRODUCTION_SERVER_API_KEY`, `KELVIQ_PRODUCTION_WEB_PLAN_IDENTIFIER`, `KELVIQ_PRODUCTION_DESKTOP_PLAN_IDENTIFIER`, `KELVIQ_PRODUCTION_WEBHOOK_SECRET`. La clave API debe corresponder al mismo entorno que los identificadores del plan y el webhook secret. No se requiere correo para registrar el webhook: Kelviq envía eventos HTTP directamente a las URLs anteriores.
- Opcional mientras las cuentas sigan en modo local: `CBM_DATABASE_URL`. La sincronización de cuentas/proyectos PostgreSQL aún no se migró a D1.

En el dashboard de Kelviq Sandbox, registrar la URL `https://api-staging.cbm.rekov.co/webhooks/kelviq` y activar `checkout.completed`, `order.created`, `order.updated`, `order.refunded`, `refund.created`, `refund.updated`, `subscription.created`, `subscription.updated`, `subscription.cancelled`, `subscription.paused`, `subscription.resumed` y `subscription.plan_changed`. Kelviq firma los eventos con el secreto del webhook; el Worker valida la firma y deduplica por ID. No se necesita una dirección de correo.

## Estado pendiente

- El Worker registra checkouts, pagos, suscripciones y reembolsos y retransmite activación/validación/desactivación de licencias a Kelviq. El Worker y la migración D1 están preparados para Staging; falta ejecutar y verificar el despliegue antes de usar la URL de webhook.
- El staging web y el Worker de staging están desplegados y responden por Cloudflare. Producción (`cbm.rekov.co` y `api.cbm.rekov.co`) no se ha publicado.
- La autenticación actual es código propio, no Better Auth. El endpoint de staging `/api/auth` responde `configured:false`: falta `CBM_DATABASE_URL`, así que no hay registro, inicio de sesión ni sincronización cloud funcionales allí. Los proyectos locales en el navegador siguen funcionando.
- No hay aplicación Tauri funcional ni instaladores `.exe`, `.msi`, `.AppImage` o `.deb` en el repositorio; la publicación de la licencia Desktop queda bloqueada hasta generar y validar esos artefactos.
- Las compras de Staging usan Kelviq Sandbox. Deben validarse con un pago Sandbox y el webhook real antes de considerar completo el ciclo de compra y acceso.
- Staging se puede retirar después de validar el lanzamiento. La producción y su DNS permanecen separados.
- El workflow valida los planes Sandbox USD 14,99/mes para Web Pro y USD 499 por instalación Desktop antes de desplegar. La publicación de producción sigue siendo explícita y requiere `publish_production=true`.
