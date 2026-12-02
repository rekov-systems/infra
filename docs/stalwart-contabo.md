# Correo Rekov: Stalwart + Bulwark Lite

## Montaje elegido

- Una VPS: la Contabo existente.
- Un contenedor de correo: Stalwart `v1.2.2`.
- Bulwark Lite `1.22.1` se instala como aplicación web dentro de Stalwart. `https://mail.rekov.co/`
  abre el webmail; `/admin/` es el administrador del servidor y `/account/` la gestión de
  cuenta de cada usuario. Las rutas sin barra final redirigen a su forma canónica con `/`.
- Los datos de Stalwart persisten en los volúmenes Docker `stalwart-etc` y
  `stalwart-data`. El bundle de Bulwark se conserva en `/opt/rekov/stalwart/apps`.
- Protocolos para aplicaciones: JMAP por HTTPS, SMTP para envío, IMAP para
  lectura e informes/eventos mediante webhooks de Stalwart.

No se despliega Bulwark completo, n8n, Mox ni un servidor web adicional. Los
webhooks anuncian eventos; la aplicación receptora puede consultar el mensaje
completo mediante JMAP. ChatterMate debe configurarse con IMAP/SMTP o con una
integración compatible con JMAP y luego probarse de extremo a extremo.

## Estado y despliegue

El workflow **Deploy Stalwart mail on Contabo** instala el contenedor, ejecuta
el setup inicial mediante la API de bootstrap, crea/actualiza el administrador,
instala Bulwark Lite `1.22.1` y verifica su SHA-256. También abre en UFW los
puertos de SSH y correo, añade reglas al firewall de red de Contabo si está
vinculado y configura el PTR IPv4 si la API permite actualizar el registro
existente. También configura la gestión DNS automática de Cloudflare para MX, SPF,
DKIM, DMARC, autoconfiguración y registros relacionados. No borra buzones. El setup no requiere SSH interactivo ni
pasos manuales dentro del servidor.

Antes de ejecutarlo, configura en GitHub el environment `production` y las
variables de Infisical que ya usa el workflow de Contabo:
`INFISICAL_IDENTITY_ID`, `INFISICAL_PROJECT_SLUG`, `INFISICAL_ENV_SLUG`, más las
credenciales `CONTABO_API_USER`, `CONTABO_API_PASSWORD`, `CONTABO_CLIENT_ID`,
`CONTABO_CLIENT_SECRET`, `CONTABO_PRODUCT_ID`, `CONTABO_REGION`,
`CONTABO_SSH_PRIVATE_KEY` y opcionalmente `CONTABO_SSH_USER`. Añade también el
secreto `STALWART_ADMIN_PASSWORD` a Infisical (mínimo 16 caracteres); se usa para
el buzón administrador `ops@rekov.co`. El flujo lo monta brevemente como credencial de
recuperación durante la instalación, luego la elimina del contenedor y del disco.
El token `TF_VAR_cloudflare_api_token` necesita permisos `Zone / Zone / Read` y
`Zone / DNS / Edit` limitados a `rekov.co`. Stalwart conserva el token en su
configuración para mantener los registros sincronizados; el archivo temporal se elimina.
El descubrimiento debe resolver la VPS existente cuyo hostname es `vmi3742078`;
el script aborta si resuelve otro servidor.

1. Ejecuta el workflow con `confirm_existing_contabo=true`. Stalwart queda
   configurado y Bulwark Lite instalado automáticamente. La raíz abre el webmail;
   `/admin/` y `/account/` conservan sus funciones habituales.
2. El workflow crea el A de `mail.rekov.co`. Stalwart publica y mantiene por API
   los registros de correo en Cloudflare, incluido MX, SPF, DKIM, DMARC, SRV,
   CAA, TLS-RPT y autoconfiguración. Los registros de correo usan **DNS only**,
   nunca el proxy naranja.
3. El workflow abre los puertos en Ubuntu y en el firewall de red de Contabo si
   ya está vinculado, e intenta establecer el PTR por API. Contabo puede bloquear
   SMTP saliente por política del proveedor.
4. Cuando `mail.rekov.co` resuelva y Let's Encrypt haya emitido el certificado,
   entra a `https://mail.rekov.co/` para el webmail. Usa `/admin/` para administrar
   el servidor y `/account/` para gestionar una cuenta. Usuario administrador:
   `ops@rekov.co`; contraseña: secreto
   `STALWART_ADMIN_PASSWORD` en Infisical.
5. Crea las demás cuentas/alias desde la interfaz. La recepción del dominio se
   enruta al servidor mediante el MX administrado por Stalwart. Los mensajes
   históricos del buzón anterior no se copian automáticamente.

Las rutas `/`, `/admin/` y `/account/` comparten HTTPS en `mail.rekov.co`. SMTP/IMAP
usan sus puertos de correo; no pasan por el proxy HTTP de Cloudflare.

## Conectar aplicaciones

- **JMAP**: API HTTP moderna para buscar, leer, enviar, gestionar adjuntos y
  sincronizar cambios. Usa una API key/cuenta de servicio con los permisos
  mínimos necesarios.
- **SMTP**: envío de mensajes desde aplicaciones.
- **IMAP**: lectura e ingestión de buzones por clientes compatibles, incluido el
  canal de correo de ChatterMate si la versión desplegada lo ofrece.
- **Webhooks**: Stalwart hace POST de eventos a un endpoint HTTP. Para procesar
  cuerpo y adjuntos, el receptor obtiene el contenido usando JMAP y la identidad
  del buzón correspondiente.

No hay un conector universal que garantice compatibilidad automática con toda
aplicación. El montaje ofrece protocolos y API estándar para evitar depender de
un servicio adicional; cada app se conecta por el protocolo que soporte. Validar
ChatterMate con un correo entrante, respuesta saliente y adjunto antes de usarlo
con clientes.

## Operación

Las operaciones del servidor se vuelven a ejecutar desde GitHub Actions; no es
necesario entrar por SSH para completar o actualizar el despliegue.

La imagen de Stalwart está fijada a `v1.2.2`; cambia el tag deliberadamente al
actualizar. El bundle de Bulwark se mantiene fijado en `1.22.1`; para actualizar,
cambia `lite_version` en `scripts/deploy-stalwart-contabo.sh` y vuelve a ejecutar
el workflow. Luego actualiza la aplicación desde Stalwart.
