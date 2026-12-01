# Rekov Systems: arquitectura y estado de despliegue

## Componentes

| Dominio o servicio | Uso | Ubicación |
| --- | --- | --- |
| `rekov.co` | Sitio corporativo, servicios y ventas | Cloudflare Workers Static Assets, pendiente de asociar sus rutas |
| `support.rekov.co` | Chat, atención y soporte | ChatterMate en OCI |
| `itsm.rekov.co` | Clientes, proyectos, tareas e incidencias | FreeITSM en OCI, publicado por Caddy con login propio |
| `freeitsm-mcp-server` | Herramientas MCP para FreeITSM | Preparado en Compose; apagado hasta configurar la API key |
| `mail.rekov.co` / Contabo | Correo propio con Stalwart; Bulwark Lite servido por el mismo Stalwart | Preparado en `contabo/stalwart/`; no desplegado |

## Servidor elegido

Se reutiliza **la VM OCI existente de 2 vCPU y 12 GB RAM** como único servidor de
aplicaciones. RMS y los servicios anteriores se retiraron. No se crea ni se usa
ninguna VM adicional. La VM alternativa de 1 vCPU/6 GB y Contabo no forman parte
del stack OCI; Contabo se reserva para el servidor de correo propio y aún no se
ha desplegado.

Contabo conserva su instancia y su sistema operativo. Se limpiaron sus
contenedores y volúmenes antiguos, sin borrar la VPS. El respaldo cifrado previo
al retiro se almacenó fuera de las VPS en R2. El correo nuevo se instalará allí
como un único contenedor Stalwart; Bulwark Lite se servirá como aplicación web
integrada por Stalwart.

## Estado de soporte

`support.rekov.co` y `itsm.rekov.co` apuntan directamente a OCI y Caddy
proporciona HTTPS para ambos. ChatterMate vive en `support.rekov.co`; FreeITSM
vive en `https://itsm.rekov.co/` y conserva su propio inicio de sesión. Su
contenedor queda en la red Docker privada, con un puerto ligado solo a loopback
para túneles SSH; MySQL no publica puertos. Los datos persistentes están en
volúmenes Docker.

FreeITSM presenta el acceso inicial documentado como `admin` / `freeitsm`; cambiar
esa contraseña inmediatamente y crear una cuenta individual de administración.

La configuración del servidor está versionada en `support/freeitsm/` y
`scripts/deploy-support-stack.sh`. La instalación se ejecuta mediante
`.github/workflows/deploy-support-platform.yml`.

## IA, canales y MCP

La instalación base está activa; la configuración funcional del producto queda
pendiente en sus paneles. ChatterMate requiere crear el usuario administrador,
elegir y configurar un proveedor/modelo de IA, cargar conocimiento y habilitar
los canales necesarios. WhatsApp, correo, Instagram y otros canales necesitan
credenciales de sus proveedores. No se han conectado todavía.

El MCP de FreeITSM aún no está conectado al agente. El bridge Compose y un
workflow dedicado están preparados; ambos se mantienen apagados hasta guardar
una API key con alcance limitado en Infisical. Para activarlo:

1. En FreeITSM, abre **System → Analysts** y pulsa **Add analyst**. Crea una
   cuenta normal para la integración (por ejemplo, nombre `Rekov AI`, usuario
   `rekov-ai`, correo de servicio y una contraseña aleatoria que no se use en
   ChatterMate); deja **Administrator** desmarcado. En esa pantalla, desactiva
   el acceso a todas las empresas y deja marcada solo la empresa correspondiente
   (el control aparece cuando hay más de una). No la agregues a un equipo que le
   conceda acceso a otras empresas.
2. Luego abre **System → API → API keys** (no **Software → Settings → API Keys**,
   que corresponde a inventario). Pulsa **Add**. Pon nombre `ChatterMate Rekov`,
   elige `Rekov AI` en **Acts as / Actúa como**, marca **Specific companies only /
   Solo empresas concretas** si aparece y selecciona únicamente esa empresa.
   En **System → Modules / Module Access**, limita `Rekov AI` a Tickets, Tasks
   y Projects. En la matriz de permisos de la clave, da solo lectura al principio. Para habilitar
   escrituras más adelante, los permisos de API son `tickets.read/create/update`,
   `tasks.read/create/update` y `projects.read/create/update`; no marques delete
   ni permisos administrativos. El permiso `mcp.read` es para el MCP nativo de
   solo lectura, no para este bridge REST.
3. Guarda la key en el proyecto/entorno de producción de Infisical con el nombre
   `FREEITSM_API_KEY`. Déjalo en solo lectura al principio; el workflow usa
   `FREEITSM_READ_ONLY=true` cuando esa variable no existe. No pegues la key en
   Git ni en esta conversación.
4. Ejecuta manualmente **Deploy private FreeITSM MCP bridge** en GitHub Actions.
   Ese workflow solo instala y arranca el bridge privado; no reinicia
   ChatterMate, Caddy ni `support.rekov.co`.
5. En ChatterMate, abre las herramientas MCP, crea una herramienta de transporte
   **SSE** llamada `FreeITSM` y usa `http://freeitsm-mcp:8765/sse`. No configures
   un header de autorización ahí: el bridge usa la key almacenada en OCI y no
   publica ningún puerto en Internet. Guarda la herramienta y asígnala al agente
   de soporte.
6. Prueba consultas usando una cuenta interna y confirma que solo ve la empresa
   asignada. La seguridad de clientes distintos depende de esa identidad y del
   alcance de la key; no conectes el agente público a una key que vea todas las
   empresas.
7. Para escrituras, otorga a esa key solo los permisos de crear/actualizar
   tickets, tareas y proyectos necesarios, cambia `FREEITSM_READ_ONLY` a
   `false` en Infisical y vuelve a ejecutar el workflow. Revisa una prueba y el
   registro de auditoría antes de habilitarlo para conversaciones públicas.

El servidor MCP se basa en [`cloudcogsio/freeitsm-mcp-server`](https://github.com/cloudcogsio/freeitsm-mcp-server)
y se puentea de stdio a SSE mediante Supergateway. El endpoint solo se conecta a
través de la red Docker privada; no tiene puerto público. ChatterMate admite
herramientas MCP SSE y guarda sus credenciales cifradas; aun así, la conexión
real y el aislamiento entre clientes deben verificarse antes de uso público.

El correo corporativo se alojará en Contabo con Stalwart y Bulwark Lite integrado;
los pasos de DNS, setup inicial, migración de buzones e integración con ChatterMate
están en [stalwart-contabo.md](stalwart-contabo.md).

## Sitio `rekov.co`

El repositorio `/home/yei/Documentos/Rekov Systems/rekov` ya compila los assets y
se desplegó como Worker de Cloudflare. Las rutas `rekov.co/*` y `www.rekov.co/*`
apuntan a `rekov-site`; ambos dominios responden HTTP 200. Se crearon los
registros A/CNAME web proxied necesarios y se conservaron los MX/TXT existentes.

El remoto de GitHub `stiven-pm/rekov` ya no está disponible. La copia local del
repositorio sigue en `/home/yei/Documentos/Rekov Systems/rekov`, y el Worker
publicado sirve sus assets. Para desplegar futuras modificaciones desde CI, hay
que restaurar el remoto o actualizar el workflow a la ubicación del repositorio
fuente actual.

## Siguientes pasos

1. Completar la cuenta administradora y proveedor de IA de ChatterMate.
2. Restaurar/actualizar la fuente Git para futuras publicaciones del sitio.
3. Crear y limitar la API key de FreeITSM, habilitar MCP y validar aislamiento
   antes de conectar clientes reales.
4. Preparar el correo propio: agregar `STALWART_ADMIN_PASSWORD` a Infisical y
   ejecutar **Deploy Stalwart mail on Contabo**. El workflow completa el setup
   y deja Bulwark Lite instalado, sin SSH manual. Luego copiar los DNS records
   del resumen de Actions; el workflow configura UFW, firewall de Contabo si
   existe y PTR por API. Verificar el correo antes de cambiar el MX. Ver
   [stalwart-contabo.md](stalwart-contabo.md).
5. Configurar el resto de canales y cuentas externas.
6. Añadir alertas de disco, RAM, CPU, errores y certificados; probar restauración
   de los respaldos antes de abrir el servicio a clientes.
