# Rekov Systems y soporte: arquitectura nueva

## Componentes y responsabilidades

| Dominio | Servicio | Responsabilidad |
| --- | --- | --- |
| `rekov.co` | Cloudflare Workers Static Assets | Sitio corporativo, servicios, ventas y acceso central a Rekov |
| `support.rekov.co` | ChatterMate en una VM | WhatsApp, correo, chat web, preventa, soporte y traspaso a una persona |
| Interno | FreeITSM en la misma VM | Clientes, proyectos, tareas, tickets y avances |
| Interno | `freeitsm-mcp-server` | Herramientas de lectura/escritura entre ChatterMate y FreeITSM |
| Salida de correo | Cloudflare Email Service | Envío transaccional con el dominio Rekov, cuando el servicio esté habilitado |

Todos los contenedores de soporte compartirán una red Docker privada. Solo el
proxy inverso expondrá HTTPS. PostgreSQL/Redis y el MCP no se publicarán en
Internet. Cada servicio conservará volúmenes separados y backups comprobables.

## Capacidad elegida

Usar **la VM OCI existente de 2 vCPU y 12 GB RAM como único servidor**. La
alternativa de 1 vCPU/6 GB deja poco margen para dos aplicaciones web,
PostgreSQL, MySQL, Redis y proxy. RMS se retira de OCI y no se aprovisiona ninguna
VM adicional. Esta capacidad es una decisión inicial, no un benchmark ni una
garantía de carga de producción; medir CPU/RAM con conversaciones y trabajadores
reales antes de habilitar clientes.

Contabo se conserva como instancia, pero se limpian sus aplicaciones y datos
anteriores después de inventariarlos y guardar un respaldo recuperable. No se
reinstala el sistema operativo ni se elimina la VPS.

Usar un modelo externo o administrado. Ollama local queda fuera de esta VM por
la RAM limitada y la falta de CPU/GPU suficiente para una experiencia fluida.

## Flujo de atención

1. El cliente entra por el widget de `support.rekov.co`, WhatsApp o correo.
2. ChatterMate responde desde la base de conocimiento y deriva a una persona
   cuando no debe ejecutar una acción.
3. Para operaciones de negocio, ChatterMate invoca herramientas MCP de FreeITSM.
4. El servidor MCP llama a la API REST de FreeITSM. Las credenciales se guardan
   como secretos del servicio y no se exponen al navegador ni al modelo.
5. Antes de habilitar consultas de clientes, la API/MCP debe limitar cada
   consulta al cliente autenticado. No confiar en instrucciones conversacionales
   para separar información de tenants.

## Correo de Cloudflare

Cloudflare Email Service ofrece envío por SMTP/API/Workers y requiere usar DNS de
Cloudflare y verificar el dominio con SPF, DKIM y DMARC ([guía oficial](https://developers.cloudflare.com/email-service/get-started/send-emails/)). El plan gratuito limita
el envío a destinos verificados; para responder a clientes externos se requiere
el plan de pago. El producto está en beta según la documentación actual. Validar
la habilitación y los límites de la cuenta antes de diseñar el volumen de envío.

Email Sending resuelve correo saliente. El canal de correo entrante de ChatterMate
requiere verificar aparte qué método soporta la versión elegida (por ejemplo,
IMAP/SMTP o webhook) y cómo se conectará con el servicio de correo existente.
Cloudflare Email Routing no se debe tratar como una bandeja IMAP.

## Compatibilidad MCP pendiente de prueba

ChatterMate documenta transportes stdio, SSE y HTTP ([MCP Tools](https://docs.chattermate.chat/features/mcp-tools)).
FreeITSM incluye un MCP nativo de solo lectura en `/api/mcp/` ([FreeITSM](https://github.com/edmozley/freeitsm)); el servidor
[`freeitsm-mcp-server`](https://github.com/cloudcogsio/freeitsm-mcp-server) ofrece
escritura sobre la API REST pero su documentación describe transporte stdio. Por
eso la compatibilidad del protocolo no confirma todavía el despliegue directo:
hay que comprobar que el cliente MCP HTTP de ChatterMate habla el mismo protocolo
HTTP que expone la versión elegida de FreeITSM, además de probar sus headers de
autenticación. Para el servidor de escritura stdio, también hay que verificar
cómo el proceso backend de ChatterMate ejecutará ese comando dentro de Docker.
Si no puede iniciarlo de forma aislada, se necesita empaquetar el cliente MCP en
el backend o añadir un puente stdio→HTTP. No exponer MCP sin autenticación a
Internet.

La clave API dedicada de FreeITSM debe limitar empresas, módulos y operaciones.
Empezar en solo lectura; habilitar escrituras concretas después de comprobar el
registro de auditoría. El servidor genérico puede ofrecer operaciones POST,
PATCH y DELETE según la clave, así que no entregar una clave administrativa.

## Secuencia de implementación

1. Inventariar OCI y Contabo con comandos de solo lectura; guardar un respaldo
   recuperable antes de retirar las aplicaciones y datos antiguos.
2. Limpiar los workloads anteriores de OCI e instalar Docker y el proxy en la
   misma VM OCI existente. No aprovisionar una VM adicional.
3. Desplegar FreeITSM y verificar su REST API con datos sintéticos.
4. Desplegar ChatterMate y comprobar MCP dentro del entorno Docker. Si no es
   compatible directamente, implementar un puente aislado antes de conectar
   FreeITSM.
5. Probar primero lectura y después escrituras limitadas. Validar autorización
   por cliente con dos cuentas de prueba antes de conectar canales reales.
6. Limpiar las aplicaciones anteriores de Contabo y conservar su instancia.
   Guardar el respaldo fuera de Contabo.
7. Publicar `rekov.co` desde el repo `/home/yei/Documentos/Rekov Systems/rekov`
   en Cloudflare y dirigir `support.rekov.co` a OCI. Configurar Email Sending,
   verificar SPF/DKIM/DMARC y conservar los MX actuales.
8. Configurar correo y canales de mensajería; verificar la restauración antes de
   habilitar usuarios.

## Criterios para abrir a clientes

- Prueba real ChatterMate → MCP → FreeITSM, con operaciones y permisos revisados.
- Pruebas negativas de aislamiento: un cliente no puede leer ni modificar datos
  de otro, incluso si el modelo recibe una instrucción maliciosa.
- Backups automáticos y una restauración comprobada.
- Correo entrante y saliente probado desde una cuenta externa.
- WhatsApp/Meta verificado y costos de mensajería/modelos aceptados.
- Métricas de RAM, CPU, disco, errores y expiración de certificados configuradas.
