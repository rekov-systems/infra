# CBM: infraestructura y estado de lanzamiento

El código original se conserva dentro de `apps/cbm`; los archivos locales (`.env*`, `.data`, `.next`, dependencias instaladas y resultados de pruebas) se excluyeron al copiarlo.

## Topología prevista

- Web Next.js en el OCI existente, detrás del Caddy de ChatterMate. Comparte las redes existentes y no publica un puerto de producción.
- Staging está desplegado en el mismo host, en `staging.cbm.rekov.co`; el contenedor solo expone su puerto dentro de la red Docker compartida y usa recursos Cloudflare/Creem separados.
- `api-staging.cbm.rekov.co` y `api.cbm.rekov.co` son Workers con D1 y un bucket R2 privado cada uno. Los entornos mantienen datos y llaves Creem separados.
- `cbm.rekov.co` y `staging.cbm.rekov.co` llegan al Caddy del host OCI. No se instala otro proxy ni se abre un puerto público adicional. Staging se retira al terminar su validación.
- Los snapshots compartidos existentes pasan a D1 (índice, propietario y caducidad) y R2 (contenido). La web llama el Worker desde sus rutas Next; la clave entre servicios nunca llega al navegador.
- Los productos y precios se consultan en Creem. El catálogo tiene Free (sin ID de Creem), Web Pro mensual y Desktop perpetuo por instalación. `CREEM_PRODUCT_IDS` es una lista permitida; los IDs de prueba y producción son distintos. En Infisical, `CREEM_TEST_PRODUCT_IDS` debe contener exactamente los dos IDs de prueba separados por coma (Web Pro y Desktop, en cualquier orden). El workflow los consulta y valida: Web Pro USD 14,99/mes (`recurring`/`every-month`) y Desktop USD 499 una sola vez (`onetime`); no crea duplicados. El Worker recibe la cantidad de instalaciones compradas; la activación de escritorio y sus límites efectivos siguen pendientes.
- Las bases D1 incluyen Time Travel automático de Cloudflare; verificar su retención real al provisionar el recurso (7 días en Workers Free, 30 en Paid). Los objetos de snapshots están en R2 privado; el contenido público solo se entrega a través del Worker.

## Secretos de Infisical requeridos

Mantenerlos en entornos separados de Infisical `staging` y `production`; el workflow solo requiere el nombre y la inyección segura. Nunca agregarlos a Wrangler, `.env.example` o al repo.

- Existentes: `OCI_NEXT_SSH_PRIVATE_KEY` y credenciales del backend remoto Terraform (`R2_STORAGE_*`).
- Cloudflare existente: `TF_VAR_cloudflare_api_token`, `TF_VAR_cloudflare_account_id` y `TF_VAR_cloudflare_zone_id`, ya usados por Terraform y los workflows de Rekov.
- Compartido: `CBM_SESSION_SECRET` (mínimo 32 caracteres). Producción: `CBM_INTERNAL_API_TOKEN`, `CREEM_API_KEY`, `CREEM_WEBHOOK_SECRET`, `CREEM_PRODUCT_IDS`. Pruebas: `CBM_STAGING_INTERNAL_API_TOKEN`, `CREEM_TEST_API_KEY`, `CREEM_TEST_PRODUCT_IDS`, `CREEM_TEST_WEBHOOK_SECRET`. `CREEM_TEST_PRODUCT_IDS` es una lista separada por coma con un ID por producto. Los IDs y el API key deben ser del mismo modo de prueba de Creem.
- Opcional mientras las cuentas sigan en modo local: `CBM_DATABASE_URL`. La sincronización de cuentas/proyectos PostgreSQL aún no se migró a D1.

Registrar en Creem un webhook para `https://api-staging.cbm.rekov.co/webhooks/creem` y otro para `https://api.cbm.rekov.co/webhooks/creem`; activar eventos `checkout.completed`, suscripciones, `refund.created` y `dispute.created`. Configurar excepción WAF/Bot para estas dos rutas y validar por firma HMAC `creem-signature`.

## Estado pendiente

- El Worker registra checkouts, pagos, suscripciones, reembolsos y disputas, y retransmite activación/validación/desactivación de licencias a Creem. La entrega de claves depende de activar la función de licencias y el correo en cada producto Creem; CBM aún no incluye la app de escritorio Tauri ni su interfaz de activación.
- El staging web y el Worker de staging están desplegados y responden por Cloudflare. Producción (`cbm.rekov.co` y `api.cbm.rekov.co`) no se ha publicado.
- La autenticación actual es código propio, no Better Auth. El endpoint de staging `/api/auth` responde `configured:false`: falta `CBM_DATABASE_URL`, así que no hay registro, inicio de sesión ni sincronización cloud funcionales allí. Los proyectos locales en el navegador siguen funcionando.
- No hay aplicación Tauri ni instaladores `.exe`, `.msi`, `.AppImage` o `.deb` en el repositorio. El producto Desktop de Creem está configurado como checkout de staging, pero no debe venderse hasta entregar instaladores y activación verificable.
- El checkout de Creem en staging está en modo de prueba; se comprobó la creación de una sesión de checkout, no un pago real ni la concesión completa de acceso.
- Staging se puede retirar después de validar el lanzamiento. La producción y su DNS permanecen separados.
- Los productos de producción no se crean automáticamente. El catálogo de pruebas usa USD 14,99/mes para Web Pro y USD 499 por instalación Desktop, de acuerdo con los valores elegidos en la conversación.
