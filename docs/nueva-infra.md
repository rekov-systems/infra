# Rekov Systems: arquitectura y estado de despliegue

## Componentes

| Dominio o servicio | Uso | Ubicación |
| --- | --- | --- |
| `rekov.co` | Sitio corporativo, servicios y ventas | Cloudflare Workers Static Assets, pendiente de asociar sus rutas |
| `support.rekov.co` | Chat, atención y soporte | ChatterMate en OCI |
| FreeITSM | Clientes, proyectos, tareas e incidencias | OCI, red Docker privada; administración en localhost |
| `freeitsm-mcp-server` | Herramientas MCP para FreeITSM | Preparado en Compose; apagado hasta configurar la API key |
| Contabo | Ninguna aplicación Rekov | VPS conservada, aplicaciones anteriores retiradas |

## Servidor elegido

Se reutiliza **la VM OCI existente de 2 vCPU y 12 GB RAM** como único servidor de
aplicaciones. RMS y los servicios anteriores se retiraron. No se crea ni se usa
ninguna VM adicional. La VM alternativa de 1 vCPU/6 GB y Contabo no forman parte
de este despliegue.

Contabo conserva su instancia y su sistema operativo. Se limpiaron sus
contenedores y volúmenes antiguos, sin borrar la VPS. El respaldo cifrado previo
al retiro se almacenó fuera de las VPS en R2.

## Estado de soporte

`support.rekov.co` apunta directamente a OCI y Caddy proporciona HTTPS. El
endpoint público respondió HTTP 200 tras el despliegue. ChatterMate y sus
servicios PostgreSQL, Redis, workers y Caddy están activos. FreeITSM 5.14.0 y
MySQL 8.0 están activos en la misma VM.

FreeITSM escucha solo en `127.0.0.1:8080`. MySQL no publica puertos. Los datos
persistentes están en volúmenes Docker. Se puede abrir temporalmente el panel
administrativo por túnel SSH:

```sh
ssh -L 8080:127.0.0.1:8080 ubuntu@<IP-OCI>
```

Después se visita `http://localhost:8080` desde el equipo local. FreeITSM presenta
el acceso inicial documentado como `admin` / `freeitsm`; cambiar la contraseña
inmediatamente y crear una cuenta individual de administración.

La configuración del servidor está versionada en `support/freeitsm/` y
`scripts/deploy-support-stack.sh`. La instalación se ejecuta mediante
`.github/workflows/deploy-support-platform.yml`.

## IA, canales y MCP

La instalación base está activa; la configuración funcional del producto queda
pendiente en sus paneles. ChatterMate requiere crear el usuario administrador,
elegir y configurar un proveedor/modelo de IA, cargar conocimiento y habilitar
los canales necesarios. WhatsApp, correo, Instagram y otros canales necesitan
credenciales de sus proveedores. No se han conectado todavía.

El MCP de FreeITSM no se ha habilitado. Su contenedor está definido en un perfil
Compose separado y requiere una API key de FreeITSM. Antes de conectarlo:

1. Crear una API key de prueba con acceso de solo lectura y limitada a una
   empresa concreta.
2. Guardarla como secreto en `/opt/rekov/freeitsm/.env.mcp`; no pegarla en el
   repositorio ni en la conversación.
3. Arrancar el perfil `mcp` y registrar en ChatterMate el endpoint SSE privado
   `http://freeitsm-mcp:8765/sse`.
4. Probar lecturas con datos sintéticos y validar que una empresa no pueda ver
   los datos de otra.
5. Habilitar solo las escrituras necesarias después de revisar los permisos y
   el registro de auditoría.

El servidor MCP se basa en [`cloudcogsio/freeitsm-mcp-server`](https://github.com/cloudcogsio/freeitsm-mcp-server)
y se puentea de stdio a SSE mediante Supergateway. El endpoint solo se conecta a
través de la red Docker privada; no tiene puerto público. La compatibilidad
operativa con ChatterMate y el aislamiento entre clientes aún requieren pruebas.

Cloudflare Email Sending resuelve correo saliente y requiere configuración de
DNS y del servicio. La recepción requiere un buzón o integración entrante
compatible. Email Sending no reemplaza un buzón IMAP. Véase la
[documentación oficial](https://developers.cloudflare.com/email-service/get-started/send-emails/).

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
4. Configurar canales, cuentas externas y correo entrante/saliente.
5. Añadir alertas de disco, RAM, CPU, errores y certificados; probar restauración
   de los respaldos antes de abrir el servicio a clientes.
