# MCP interno de Rekov Ops

Este MCP forma parte de Rekov Ops. No se instala ni se publica por separado. El único montaje soportado es el Compose raíz [`../compose.yml`](../compose.yml), que inicia ITFlow, la base de datos, el programador y este MCP en una misma aplicación.

## Uso

- ChatterMate se conecta al servicio privado `http://rekov-ops-mcp:8700/mcp` mediante la red interna compartida.
- El MCP llama a la API de la copia integrada de ITFlow. Las credenciales API y su contraseña de descifrado se montan como secretos de Docker.
- `MCP_API_KEY` autentica a ChatterMate; no es la clave de ITFlow.
- La verificación de identidad por correo usa el canal interno de correo de ChatterMate. Las operaciones privadas toman el cliente del contacto verificado, nunca de un ID elegido por el modelo.
- Para un contacto verificado, el perfil público puede consultar sus cotizaciones, contratos, cobros administrativos, pagos y facturas/notas externas registradas manualmente. La herramienta de documentos externos devuelve sólo datos comerciales permitidos; no comparte adjuntos ni notas internas y aclara que Rekov Ops no los ha validado.
- El MCP no emite ni valida documentos fiscales. Los datos de facturas externas se registran manualmente en ITFlow.

## Desarrollo local

Desde la raíz del repositorio, configura los archivos de secretos que espera [`compose.yml`](../compose.yml) y ejecuta el Compose raíz. No uses un Compose independiente para el MCP. El contrato y los casos de prueba están en `tests/`; las herramientas y límites de autorización están implementados en `itflow_mcp_server/`.

## Licencia y procedencia

El código del servidor MCP conserva su licencia original MIT. La procedencia y revisiones copiadas se documentan en [`../SOURCE_PROVENANCE.md`](../SOURCE_PROVENANCE.md).
