# Publicación en Cloudflare Workers

El sitio es estático. `npm run build:cloudflare` prepara solo las páginas y
recursos públicos; deja fuera `.git`, `flatbase/` y el archivo `CNAME` de GitHub
Pages. `npm run deploy:cloudflare` publica ese directorio como assets estáticos
del Worker `rekov-site`, configurado para las rutas apex y `www` de `rekov.co`.

## Primera publicación

El workflow de `infra` publica el sitio desde el repositorio `rekov` usando el
token ya almacenado en Infisical. Las rutas de Worker solo abarcan `rekov.co` y
`www.rekov.co`; no editan DNS ni registros de correo o de otros servicios.
También se puede publicar manualmente con `CLOUDFLARE_API_TOKEN` y
`CLOUDFLARE_ACCOUNT_ID` en el entorno y `npm run deploy:cloudflare`.

Antes de publicar se debe confirmar que ambas rutas tienen registros proxied en
Cloudflare. Si no, Wrangler rechazará la ruta; no se cambiarán DNS MX ni DNS de
otros servicios para sortearlo.

## Correo

Cloudflare Email Service se configura por separado del hosting. Para enviar a
clientes, habilita Email Sending y verifica SPF, DKIM y DMARC. El plan Workers
Free solo permite enviar a destinatarios verificados; el servicio de Email
Sending se ofrece como beta paga según la documentación vigente. ChatterMate
debe recibir credenciales SMTP/API como secretos; no se guardan aquí. El envío
no habilita correo entrante: confirma una bandeja IMAP/SMTP compatible con la
versión desplegada de ChatterMate. Email Routing no es una bandeja IMAP.
