# Persistencia de enlaces compartidos y cuentas

El API de enlaces compartidos usa PostgreSQL cuando `DATABASE_URL` está configurada en el entorno del servidor. Se conecta con un pool pequeño, desactiva prepared statements para funcionar con poolers de transacción y crea `cbm_shared_plans`, su índice de expiración y la columna opcional de propietario al primer uso. El valor de conexión es secreto: no debe añadirse al repositorio ni enviarse al navegador.

Ejemplo local (archivo `.env.local`, ignorado por Git):

```dotenv
DATABASE_URL=postgresql://usuario:contraseña@host:5432/base?sslmode=require
```

Reinicia el servidor después de definir la variable. La cuenta necesita permisos para crear la tabla e índice; alternativamente, crea ambos objetos con estos campos:

- `cbm_shared_plans(token TEXT PRIMARY KEY, created_at BIGINT NOT NULL, payload TEXT NOT NULL, expires_at BIGINT, owner_id TEXT)`
- Índice `cbm_shared_plans_expiry_idx` en `expires_at`.

Si `DATABASE_URL` no existe, el desarrollo local utiliza `.data/shares.json`. Esa alternativa usa escritura temporal seguida de renombrado atómico y una cola por proceso; no sirve para varias instancias ni almacenamiento efímero. No hay fallback silencioso a archivo cuando PostgreSQL está configurado pero falla: las rutas devuelven `503 SHARE_STORAGE_UNAVAILABLE`.

## Cuentas y proyectos cloud

El dashboard activa cuentas solo cuando se configuran `DATABASE_URL` y `SESSION_SECRET` (mínimo 32 caracteres). Para desarrollo local, `docker compose up -d db` inicia PostgreSQL en `127.0.0.1:55432`; copia `apps/web/.env.example` a `apps/web/.env.local`, reemplaza el secreto con `openssl rand -base64 48` y reinicia Next.js. La contraseña incluida en Compose es solo para desarrollo local. La misma instancia PostgreSQL puede alojar el almacenamiento de enlaces. Las tablas creadas al primer uso incluyen `cbm_users`, `cbm_sessions`, `cbm_cloud_projects`, `cbm_auth_attempts`, `cbm_tariff_scenarios` y `cbm_freight_quotes`; la tabla de proyectos compartidos es `cbm_shared_plans`. Las contraseñas se derivan con scrypt; la cookie de sesión es HttpOnly, SameSite=Lax y segura en producción. Las sesiones se guardan como hashes y se revocan al cerrar sesión. Los registros cloud están aislados por usuario.

Sin esos ajustes, `/api/auth` responde correctamente con `configured: false`, el dashboard explica que las cuentas no están disponibles y conserva los proyectos en IndexedDB del navegador. Los endpoints de proyectos que requieren sesión responden HTTP 503 `ACCOUNT_STORAGE_UNAVAILABLE` si falta la configuración; esto afecta a la nube, no a la carga de páginas ni al guardado local. Al iniciar sesión, se pueden sincronizar explícitamente los proyectos locales. El planificador guarda primero una copia local y luego intenta sincronizar con la cuenta. Los proyectos locales no se comparten entre dispositivos. Este MVP no incluye verificación de correo, recuperación de contraseña ni administración de cuentas.

La sincronización explícita compara la versión local (`updatedAt`) con la versión cloud. Si la versión cloud es igual o más reciente, se conserva y no se reemplaza con la copia local. La API aplica la misma condición de forma atómica al guardar y responde HTTP 409 `PROJECT_VERSION_CONFLICT` ante una versión obsoleta, para proteger también contra dos sincronizaciones simultáneas. La copia local permanece disponible para recuperación manual.

En producción, el proxy de entrada debe establecer `X-Real-IP` de forma confiable para que la limitación de intentos de inicio de sesión aplique por dirección cliente. No expongas `SESSION_SECRET` ni `DATABASE_URL` al cliente.

Los enlaces contienen un snapshot de carga accesible a quien tenga el token aleatorio y expiran en 30 días. Al compartir con sesión iniciada se asocian a la cuenta; el dashboard lista, abre y revoca esos enlaces. Los enlaces invitados no se asocian a una cuenta y no se pueden administrar tras perder su URL. Cualquier poseedor del enlace puede ver el snapshot. La limpieza oportunista elimina registros expirados al crear otro enlace; la lectura también los trata como vencidos aunque la fila siga en la base.

## Escenarios de tarifas

`GET /api/transport/scenarios` devuelve los escenarios de la cuenta autenticada; sin sesión devuelve una lista vacía y `authenticated: false`. `POST` crea o actualiza un escenario por ID y `DELETE /api/transport/scenarios/[id]` elimina solo el registro del usuario actual. La tabla `cbm_tariff_scenarios` se crea al primer uso junto con las tablas de cuenta. Se requiere `DATABASE_URL` y `SESSION_SECRET`.

La pantalla `/transport` mantiene una copia local en `localStorage` y, con sesión, sincroniza altas, cambios y borrados. Al cargar combina registros cloud y locales por ID, priorizando cloud. Las tarifas locales que no se subieron permanecen locales. El estimador de flete recupera la lista cloud y acepta enlaces con `scenario`, `weightKg` y `volumeM3`; conserva la tarifa local disponible si la API no responde.

## Cotizaciones guardadas de flete

`GET /api/transport/quotes` lista hasta 100 cotizaciones del usuario autenticado; sin sesión devuelve `quotes: []` y `authenticated: false`. `POST` crea o actualiza una cotización de ese usuario y limita el registro a 200 KB; `DELETE /api/transport/quotes?id=...` elimina solo el ID del usuario actual. La tabla `cbm_freight_quotes` guarda el documento completo, incluido el borrador de filas de carga cuando la cotización provino del calculador CBM.

La calculadora y `/transport` combinan registros cloud y locales por ID, priorizan cloud y mantienen una copia en `localStorage`. Una cotización creada sin sesión queda local; al entrar en una cuenta, el dispositivo puede cargar la copia cloud y seguir enlazándola al planificador. La sincronización entre dispositivos requiere `DATABASE_URL`, `SESSION_SECRET` y una sesión autenticada.


## Verificación local de sincronización

Con PostgreSQL local saludable y `DATABASE_URL`/`SESSION_SECRET` configurados en `apps/web/.env.local`, se registró una cuenta temporal, se inició sesión desde dos almacenes de cookies independientes y se comprobó que proyecto, escenario de tarifa y cotización creados en la primera sesión aparecen en la segunda. También se recorrieron lectura, edición de etiquetas y borrado; los enlaces compartidos se crearon, leyeron y revocaron. La cuenta y los registros asociados de prueba se eliminaron al finalizar. Esto prueba persistencia multisesión en el PostgreSQL local.

Cloud projects can be deleted from the dashboard with `DELETE /api/projects/{id}`. The API requires the authenticated owner; deleting the cloud copy does not remove an IndexedDB copy on another device. The dashboard has separate actions for cloud and this-device records.

La interacción de borrado cloud también se verificó en Chromium: la acción y la confirmación en español aparecieron, se aceptó la confirmación y el proyecto desapareció del tablero con un mensaje de éxito. En desarrollo, usa el mismo host `localhost` para la página y el servidor de pruebas: mezclar `127.0.0.1` con `localhost` dispara el control de origen de Next.js.

## Límites configurables del servidor

El servidor lee `CBM_MAX_CARGO_LINES` y `CBM_MAX_IMPORT_BYTES` en cada ejecución. Por defecto usan los topes técnicos (1.000 filas y 10 MiB); valores inválidos se ignoran y ningún valor puede elevar esos máximos. Configura estas variables en el entorno del servidor y reinicia la aplicación. `GET /api/config` publica los topes efectivos para que la importación CSV/XLSX los aplique antes de mostrar la vista previa; si se supera el límite de filas, se rechaza el archivo entero. Las rutas de cálculo, guardado de proyectos y creación de enlaces compartidos validan los mismos límites. Los límites de payload de cada ruta pueden ser más estrictos que `CBM_MAX_IMPORT_BYTES`.
