# CBM: infraestructura y estado de lanzamiento

El código original se conserva dentro de `apps/cbm`; los archivos locales (`.env*`, `.data`, `.next`, dependencias instaladas y resultados de pruebas) se excluyeron al copiarlo.

## Topología prevista

- Web Next.js en el OCI existente, detrás del Caddy de ChatterMate. Comparte las redes existentes y no publica un puerto de producción.
- Prueba de staging temporal en el mismo host, en `staging.cbm.rekov.co`; el contenedor solo expone su puerto dentro de la red Docker compartida y usa recursos Cloudflare/Creem separados.
- `api-staging.cbm.rekov.co` y `api.cbm.rekov.co` son Workers con D1 y un bucket R2 privado cada uno. Los entornos mantienen datos y llaves Creem separados.
- `cbm.rekov.co` y `staging.cbm.rekov.co` llegan al Caddy del host OCI. No se instala otro proxy ni se abre un puerto público adicional. Staging se retira al terminar su validación.
- Los snapshots compartidos existentes pasan a D1 (índice, propietario y caducidad) y R2 (contenido). La web llama el Worker desde sus rutas Next; la clave entre servicios nunca llega al navegador.
- Los productos y precios se consultan en Creem. `CREEM_PRODUCT_IDS` es una lista permitida; los IDs de prueba y producción son distintos. Los productos de escritorio deben activar la función de claves de licencia y su correo de entrega en Creem. El Worker sirve como proxy seguro para activar, validar y desactivar claves sin exponer `CREEM_API_KEY`.
- Las bases D1 incluyen Time Travel automático de Cloudflare; verificar su retención real al provisionar el recurso (7 días en Workers Free, 30 en Paid). Los objetos de snapshots están en R2 privado; el contenido público solo se entrega a través del Worker.

## Secretos de Infisical requeridos

Mantenerlos en entornos separados de Infisical `staging` y `production`; el workflow solo requiere el nombre y la inyección segura. Nunca agregarlos a Wrangler, `.env.example` o al repo.

- Existentes: `OCI_NEXT_SSH_PRIVATE_KEY` y credenciales del backend remoto Terraform (`R2_STORAGE_*`).
- Cloudflare: `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`. El token requiere permisos para publicar Workers, administrar D1/R2 y crear Custom Domains/DNS del dominio.
- Compartido: `CBM_SESSION_SECRET` (mínimo 32 caracteres). Producción: `CBM_INTERNAL_API_TOKEN`, `CREEM_API_KEY`, `CREEM_WEBHOOK_SECRET`, `CREEM_PRODUCT_IDS`. Pruebas: `CBM_STAGING_INTERNAL_API_TOKEN`, `CREEM_TEST_API_KEY`, `CREEM_TEST_WEBHOOK_SECRET`, `CREEM_TEST_PRODUCT_IDS`.
- Opcional mientras las cuentas sigan en modo local: `CBM_DATABASE_URL`. La sincronización de cuentas/proyectos PostgreSQL aún no se migró a D1.

Registrar en Creem un webhook para `https://api-staging.cbm.rekov.co/webhooks/creem` y otro para `https://api.cbm.rekov.co/webhooks/creem`; activar eventos `checkout.completed`, suscripciones, `refund.created` y `dispute.created`. Configurar excepción WAF/Bot para estas dos rutas y validar por firma HMAC `creem-signature`.

## Estado pendiente

- El Worker registra checkouts, pagos, suscripciones, reembolsos y disputas, y retransmite activación/validación/desactivación de licencias a Creem. La entrega de claves depende de activar la función de licencias y el correo en cada producto Creem; CBM aún no incluye la app de escritorio Tauri ni su interfaz de activación.
- La autenticación y sincronización de cuentas/proyectos existentes aún dependen de PostgreSQL; D1 ya aloja enlaces compartidos y registros comerciales.
- No se ha creado ni desplegado ningún recurso de Cloudflare ni se ha modificado el DNS de producción. Este entorno no tiene sesión de Cloudflare.
- El despliegue OCI no se ejecuta hasta que la acción tenga los secretos/variables de ambos entornos y el proyecto se publique en el remoto usado por GitHub Actions.
- Precios reales y modalidad (pago único/recurrente) provienen de los productos Creem; no se crean productos automáticamente ni se asumen precios no aprobados.
