## Estrategia Layer Build del planner — 27 de noviembre de 2026

- `layer_build` ahora selecciona una puntuación distinta: prioriza niveles inferiores y, dentro del nivel, posiciones con bordes compartidos con carga ya colocada en ese mismo nivel. Ordena los bultos por huella y usa maximal rectangles para proponer ubicaciones. Los chequeos existentes de rotación, soporte, apilado, carga útil, grupos y obstáculos siguen controlando cada colocación.
- La ayuda explica en los 14 idiomas que es una heurística y que no garantiza el mínimo de huecos ni la carga más segura. Los catálogos tienen 887 claves idénticas. `pnpm --filter @cbm/web build` terminó correctamente con 185 rutas.
- No se ejecutó un benchmark del resultado frente a otras estrategias; la fila permanece `in_progress` en el ledger. No es una certificación de seguridad ni sustituye la revisión de acomodo.

## Búsqueda PRO y prioridad de paradas — 27 de noviembre de 2026

- `pro_optimization` dejó de ser un alias de `deeper_search`: explora cuatro ordenamientos y tres estrategias geométricas, comparando primero cantidad colocada, después volumen empaquetado y, en empate, una distribución de masa estática más centrada. La búsqueda cooperativa verifica un deadline y se limita a 90 segundos; cada candidato devuelve solamente colocaciones completas y válidas al alcanzar el límite.
- Se corrigió además el ordenamiento por semillas: cuando está activa la prioridad estricta de paradas, los intentos aleatorios conservan el orden de descarga en vez de mezclar paradas durante el desempate geométrico.
- La explicación de PRO está localizada en los 14 idiomas. Los catálogos tienen 886 claves idénticas y no vacías. `pnpm --filter @cbm/web build` terminó correctamente y generó 185 rutas.
- Sigue siendo una búsqueda heurística. La distribución centrada es una métrica estática, no certifica estabilidad/transporte; falta benchmark de calidad y latencia sobre cargas reales y comparación con referencias.

## Centro de trabajo y flujo de pallet requerido — 27 de noviembre de 2026

- La portada pasó de dos accesos principales a un centro de trabajo localizado con cuatro etapas enlazadas (volumen → planner 3D → pallet → tarifas), más las herramientas auxiliares, el tablero y las guías. Se comprobaron los 18 destinos del inicio contra las rutas de la app: ninguno falta.
- `pallet_required` desde una fila del planner ahora guarda un snapshot temporal de todas las filas y unidades, abre el calculador con dimensiones, cantidad, peso, medida y tipo de pallet precargados, y devuelve los pallets sustituyendo únicamente la fila seleccionada. Las demás filas y metadatos de grupo/parada/prioridad/notas se preservan. El límite de carga por pallet resta la tara de la capacidad total.
- Las ocho cadenas nuevas están traducidas en los 14 catálogos. Cada catálogo tiene 885 claves, idénticas y no vacías. `pnpm --filter @cbm/web build` completó y generó 185 rutas.
- La página mantiene el aviso de patrón de cuadrícula de una sola orientación: no valida mezclas irregulares, resistencia ni estabilidad del pallet. Este flujo no completa la auditoría de paridad ni hace que las restantes 31 filas `open` y 20 `in_progress` del ledger estén resueltas.

# Auditoría de cobertura de CBM3

## Secuencia animada de carga — 26 de noviembre de 2026

- La reproducción del planner ahora mueve gradualmente cada unidad desde el extremo de acceso del espacio hasta su ubicación calculada, con velocidades de 0,5×, 1× y 2×. El avance del temporizador ya no ejecuta cambios del store dentro de una actualización de estado de React.
- El aviso sobre el alcance de la animación se añadió a los 14 catálogos (859 claves coincidentes): representa el desplazamiento longitudinal y no comprueba colisiones a lo largo de una ruta ni maniobras de montacargas.
- Si el navegador no puede crear WebGL, el error de la escena ahora queda aislado: el planificador mantiene sus resultados y controles, y muestra un mensaje localizado en vez de desmontar la interfaz completa.
- `pnpm --filter @cbm/web build` pasó y generó 184 rutas; los 14 idiomas tienen las mismas 860 claves. Comprobación en Chromium sin WebGL: cálculo de 2 bultos respondió 2/2 colocados, apareció el mensaje alternativo y el control de secuencia avanzó a 1; no hubo errores JavaScript sin capturar.

## Importación CSV/XLSX del planner — 26 de noviembre de 2026

- El parser ya admite filas válidas que omiten la columna opcional `shape` (antes una excepción convertía el archivo completo en error). Además, valida como números finitos dimensiones, masa y límites; exige cantidades y campos enteros como enteros, rechaza rotaciones/tipos desconocidos y no redondea cantidades fraccionarias silenciosamente.
- Los errores de fila y el aviso de encabezados duplicados ahora se muestran traducidos en los 14 idiomas; el diálogo conserva el conteo válido/no válido y solo reemplaza las filas tras pulsar “Aplicar solo válidas”.
- `pnpm --filter @cbm/web build` pasó y generó 184 rutas. En Chromium, un CSV sin `shape` con una fila válida y otra de cantidad fraccionaria mostró 1 válida/1 inválida, presentó el error en español y aplicó solo la fila válida; no hubo errores JavaScript. CSV y XLSX comparten este parser de filas; no se repitió el recorrido manual con un archivo XLSX.

## Comparación de tarifas de transporte — 26 de noviembre de 2026

- `/transport` ahora permite ingresar masa y volumen de una carga y comparar el costo base de cada tarifa guardada para el modo seleccionado. W/M usa `max(m³, kg / 1000)`; kg cobrable usa `max(kg, m³ × 1 000 000 / divisor)`. La tabla conserva la moneda de cada tarifa, presenta su vigencia y marca tarifas futuras o vencidas. El aviso explica que combustible, recargos, mínimos y conversión monetaria no están incluidos; solo se deben comparar importes de la misma moneda.
- Los ocho mensajes nuevos están traducidos en los 14 catálogos, con 858 claves idénticas y sin faltantes ni extras. `pnpm --filter @cbm/web build` pasó y generó 184 rutas; `tsc --noEmit` pasó. Verificación en Chromium con una tarifa W/M de USD 100, envío de 1.000 kg y 2 m³: mostró 2.000 W/M y USD 200, sin errores JavaScript.

## Orden de campos del planner y comprobación en navegador — 26 de noviembre de 2026

- Las tarjetas del planner ahora muestran primero las dimensiones, cantidad y peso por unidad en una fila de cálculo; tipo, categoría, SKU y color quedan en una segunda fila de identificación. La cuadrícula responde en escritorio, tablet y móvil. Los valores y reglas del cálculo no cambiaron.
- Verificación en navegador Chromium: `/`, `/planner`, `/cbm-calculator` y `/dashboard` hidrataron con HTTP 200, sin excepciones JavaScript ni texto de error de servidor. En `/planner` se ingresó una caja de 60 × 40 × 40 cm y 12 kg, se ejecutó el endpoint de carga y el resultado mostró 1 ubicada, 0 sin ubicar, 0.096 m³ y 12 kg; no hubo errores de consola. La advertencia de puerta sin dimensiones siguió visible, como corresponde al perfil sin ese dato.
- `/api/projects` devuelve HTTP 503 `ACCOUNT_STORAGE_UNAVAILABLE` si falta `DATABASE_URL`/`SESSION_SECRET`; es la dependencia de guardado cloud y no impide cargar la aplicación. Estas pruebas no cubren todos los controles ni 14 idiomas en navegador, y no demuestran paridad completa con el catálogo de CBM3.

## Indicadores visuales de capacidad de almacén — 26 de noviembre de 2026

- La herramienta de almacén ahora representa volumen y peso como medidores por ubicación y para la capacidad volumétrica global. Los medidores distinguen exceso (rojo), proximidad al límite (ámbar), ocupación normal, límite sin configurar y dato inválido; exponen valores accesibles a tecnologías de asistencia. Reutilizan etiquetas existentes, por lo que no requieren claves nuevas. Son indicadores de capacidad agregada, no una visualización espacial del almacén ni una evaluación de resistencia o seguridad.
- Verificación: `pnpm exec tsc --noEmit` y `pnpm build` terminaron correctamente; se generaron 184 rutas. Smoke HTTP local: `/`, `/planner`, `/cbm-calculator`, `/dashboard`, `/tools`, `/guides`, `/fba` y `/co2` respondieron 200; `/api/auth`, escenarios, compartir y plantillas respondieron 200. `/api/projects` devolvió 503 `ACCOUNT_STORAGE_UNAVAILABLE`, esperado mientras no existan `DATABASE_URL` y `SESSION_SECRET`. Esto confirma carga de páginas y APIs locales, no persistencia cloud ni renderizado visual en navegador.

## Localización del estado de escenarios de flete — 26 de noviembre de 2026

- Se tradujeron los avisos de `/transport` para carga de escenarios cloud, guardado sincronizado, cuenta sincronizada y modo solo local. Los cuatro mensajes estaban en inglés en 12 catálogos y ahora están localizados para portugués, francés, alemán, italiano, neerlandés, polaco, ruso, turco, árabe, chino, japonés y coreano. Inglés y español ya estaban traducidos.
- Verificación: los 14 catálogos tienen 840 claves alineadas; los cuatro mensajes tienen valor traducido en cada idioma. `pnpm exec tsc --noEmit` y `pnpm build` pasaron con 184 rutas. Se comprobó el uso de esos mensajes en la interfaz de escenarios; no se hizo una prueba visual interactiva para cada locale.

## Historial de cotizaciones de flete — 26 de noviembre de 2026

- `/tools/freight-cost` permite guardar cotizaciones nombradas y recuperar o eliminar sus entradas. Cada registro conserva peso, volumen, tarifa, base W/M o kg cobrable, divisor, combustible, cargos, moneda, tarifa seleccionada e importe calculado. Los importes usan la misma regla que el resultado visible: base por unidad cobrable + recargo porcentual sobre la base + cargos adicionales.
- El historial se guarda en `localStorage` de este navegador, tiene un máximo de 100 entradas y no se presenta como sincronizado ni como cotización vinculante de un transportista. Nueve mensajes están localizados en los 14 idiomas; los catálogos tienen 849 claves alineadas. `pnpm exec tsc --noEmit` y `pnpm build` pasaron, con 184 rutas. La interacción del almacenamiento no se validó en un navegador real.
- El historial ya está conectado a `/transport`: la pantalla de Cotizaciones muestra fecha e importe, abre cada registro en `/tools/freight-cost?quote=…` restaurando sus entradas, y permite borrarlo. Ambas pantallas comparten el mismo parser validado y la misma clave local de almacenamiento. El enlace y las etiquetas están traducidos; 14 catálogos × 850 claves alineadas. TypeScript y build pasaron con 184 rutas. No se comprobó el recorrido con navegador interactivo.

## Jerarquía de navegación adaptable — 26 de noviembre de 2026

- La cabecera presenta nueve accesos directos a CBM, planner, clase de flete, pallets, CO₂, FBA, tablero, cotizaciones y guías. Herramientas auxiliares y páginas informativas quedan en menús nativos cerrados por defecto; ya no se expande automáticamente el menú que contiene la ruta actual. La ruta seleccionada conserva un estado visual activo.
- En anchos intermedios/móviles, los accesos se envuelven en filas bajo la marca y el selector de idioma; los paneles secundarios se abren en flujo y usan una columna. Esto corrige la regla anterior que forzaba una única fila sin control de desbordamiento. `tsc --noEmit` y build de producción pasaron con 184 rutas; no hubo inspección visual en navegador.

## Advertencia de acceso para paradas de entrega — 26 de noviembre de 2026

- `strictStopOrder` ya ordenaba las filas para el algoritmo, pero no contrastaba si la geometría final podía bloquear una descarga. Ahora el resultado agrega `DROP_OFF_ORDER_BLOCKED` cuando un bulto de una parada posterior está más cerca de la puerta que otro de una parada anterior en la misma franja vertical/lateral. El aviso se actualiza al editar posiciones manualmente y se incluye traducido en planner y PDF, en los 14 idiomas.
- La comprobación es una señal de acceso potencial, no un plan de ruta de montacargas ni un bloqueo del acomodo. Solo compara unidades dentro del mismo contenedor y se limita a perfiles marítimos y de carretera, cuya puerta se modela al final del eje longitudinal; omite perfiles ferroviarios, ULD y personalizados porque no hay dirección de puerta normalizada para ellos. Puede requerir revisión operativa en unidades con puertas/descarga por ambos lados.

## Edición directa en la escena 3D — 26 de noviembre de 2026

- La unidad seleccionada ahora muestra un control de arrastre 3D. Al soltarla, Planner aplica la nueva coordenada al elemento seleccionado y ejecuta `verifyPlacementPlan` para todo el plan; movimientos con colisión, fuera del espacio o incompatibles con las reglas se rechazan y la escena vuelve al resultado válido. Los movimientos válidos conservan el historial de deshacer/rehacer existente. La ayuda se actualizó en los 14 idiomas.
- TypeScript y el build de producción pasaron con 184 rutas. No se pudo verificar el gesto con navegador en este entorno; el build acredita integración y tipado, no la interacción visual del gizmo.

## Coherencia de idioma en artículos — 26 de noviembre de 2026

- `/articles` ya muestra títulos y rutas de artículos del idioma activo. Antes mezclaba en un único listado títulos originales de 14 idiomas, aunque los encabezados y la navegación sí cambiaban de idioma. Cuando el catálogo no tiene artículos para el idioma seleccionado (actualmente polaco), se muestra el catálogo inglés con un aviso localizado.
- Se agregó `article.archiveFallback` a los 14 catálogos. Verificación: 829 claves por idioma, sin claves ausentes ni extras; el build de Next/TypeScript pasó y generó 184 rutas. Esta corrección resuelve la mezcla del archivo, no traduce el contenido editorial de artículos publicados en otro idioma ni valida todas las cadenas visuales de cada pantalla.

## Validación de solicitudes de carga — 26 de noviembre de 2026

- `POST /api/pack` limita el cuerpo a 2 MiB y valida carga (hasta el máximo técnico), espacio, perfil, reglas, método, presupuesto y obstáculos con esquemas compartidos del dominio. Las solicitudes inválidas devuelven 400 con rutas de campos; cuerpos demasiado grandes devuelven 413; fallos internos quedan como 500 genérico y se registran en el servidor. Los errores 4xx ya no se repiten con el mismo contenido en worker y main thread; planner muestra mensajes localizados para datos no válidos y tamaño excedido.
- Verificación de producción: build TypeScript/Next completó y generó 184 rutas. Solicitud de una caja al endpoint local produjo 200 y una unidad colocada; solicitud con filas/espacio inválidos produjo 400 `INVALID_PACK_REQUEST` y detalles de validación. Los 14 catálogos tienen 828 claves idénticas; las 630 llamadas literales de traducción revisadas no tienen claves faltantes. La autenticación y sincronización en nube siguen dependiendo de la configuración de base de datos indicada abajo.

## Seguimiento de fiabilidad y localización — 25 de noviembre de 2026

- El inventario de almacén ya separa límite explícito cero de campo sin límite. Entradas de artículo inválidas quedan fuera de volúmenes y ocupación, se señalan en la fila/resumen y bloquean la comprobación de ubicación y movimientos cuando corresponda. Una capacidad global incompleta o inválida ya no se presenta como 0 m³ disponible. Se verificó compilación de producción y tipos.
- La tabla de comparación del calculador CBM usaba `calculator.totalWeight`, clave ausente en todos los idiomas. Se añadió a los 14 catálogos. Auditoría estática: 826 claves iguales en cada catálogo y ninguna de las 628 llamadas literales `t("...")` queda sin clave. Esta comprobación no demuestra calidad editorial de las traducciones ni cubre claves construidas dinámicamente.
- Los importadores CSV/XLSX del planner ahora controlan errores de lectura/corrupción y el límite de tamaño del motor; muestran un error localizado en la vista previa y no reemplazan las filas actuales. El aviso está en los 14 idiomas. TypeScript y build de producción pasaron y generaron 184 rutas.
- Estado de endpoints observado localmente: páginas principales y plantillas devolvieron 200; `/api/auth` respondió `configured:false`; `/api/projects` respondió 503 `ACCOUNT_STORAGE_UNAVAILABLE`; `/api/transport/scenarios` y `/api/share` respondieron 200. Por ello, las rutas públicas y el modo local sí cargan, pero las funciones de cuenta/guardado en nube requieren configurar `DATABASE_URL` y `SESSION_SECRET`; el 503 no es evidencia de un fallo en las páginas ni debe ocultarse como si la nube estuviera activa.

## Integración de cálculo logístico — 25 de noviembre de 2026

- El enlace del resultado del planner a costos de flete y CO₂ ahora transmite masa y volumen realmente colocados, no los totales originales que pueden incluir unidades pendientes. La calculadora de CO₂ muestra la masa y el volumen recibidos; el volumen nuevo está traducido en los 14 catálogos. TypeScript y la igualdad del conjunto de claves de traducción se comprobaron. Los factores y distancias por tramo siguen siendo datos que debe confirmar el usuario; pasar el volumen contextualiza la ruta, no lo convierte en una variable de la fórmula de emisiones.
- CBM Calculator ahora puede transferir al planner filas completas y sistema de unidades mediante almacenamiento temporal de la misma pestaña. El planner muestra una previsualización con filas y piezas y requiere confirmación antes de reemplazar sus datos; cancelar deja intactas las filas actuales. Las entradas sin dimensiones o cantidad válida no se transfieren. Los cinco rótulos nuevos están traducidos en los 14 catálogos. La compilación de producción generó las 74 páginas sin errores.

## Avances de implementación — 21 de noviembre de 2026

- El índice de guías ahora enlaza a fichas generadas para los 34 perfiles tipados del catálogo. Cada ficha separa dimensiones, volumen geométrico, volumen útil configurado, carga útil y abertura de puerta solo cuando ese dato existe; advierte que son valores de planificación locales y ofrece abrir el planner con ese perfil ya seleccionado. El selector de espacio enlaza a la misma ficha. Las nuevas etiquetas están en los 14 idiomas (734 claves alineadas). Estas fichas documentan el catálogo local; no sustituyen todas las guías públicas ni atribuyen valores a perfiles sin datos.
- Los enlaces compartidos creados sin cuenta ahora quedan administrables desde el tablero del mismo navegador: una clave aleatoria de 256 bits permanece en `localStorage`, la API persiste solo su huella como propietario y lista/revoca únicamente enlaces asociados. La clave viaja en cabecera y no forma parte de la URL compartida. Al borrar los datos del navegador se pierde la gestión de esos enlaces, pero conservan su vencimiento de 30 días. Esto no incorpora recuperación de clave entre dispositivos. Las 14 traducciones tienen ahora 721 claves alineadas.
- Se añadieron rutas compatibles para 40 URLs conocidas de calculadoras, guías y entradas localizadas, conectándolas con los flujos internos equivalentes. Los accesos localizados transfieren el idioma al selector y lo guardan; se verificaron redirecciones HTTP 308 y carga HTTP 200 para herramientas y rutas en portugués/alemán. No se trata de una réplica de las 90 páginas ni de los 98 artículos del sitio de referencia.
- La comprobación de ajuste de CBM usa ahora el perfil seleccionado y sus dimensiones internas editables, permite rotación ortogonal de una pieza y deja explícito que no valida puerta ni carga completa. La tabla compara volumen y carga útil para cada perfil; el orden de recomendación usa holguras relativas sin sumar unidades incompatibles. Los nuevos textos están en los 14 idiomas, con 721 claves alineadas.

- Revisión adicional de localización: se añadió `tool.palletPositions`, usado por la calculadora de pallets, y se conectaron Términos y Privacidad al catálogo de mensajes. Los 14 archivos JSON tienen ahora 721 claves idénticas; una comprobación de las 545 claves literales `t("...")` no encontró ausencias. El selector sincroniza `lang` y `dir` del documento, aplica RTL para árabe y tolera almacenamiento local deshabilitado. Esto no verifica la calidad editorial de cada traducción ni traduce contenido remoto de terceros.
- La calculadora CBM ahora conserva las filas actuales durante la importación XLSX: primero muestra cantidad, piezas y CBM del archivo, permite aplicar o cancelar, valida dimensiones/cantidad/peso con número de fila, avisa el límite de 1.000 filas y traduce errores de lectura y formato. La previsualización y las etiquetas están en los 14 idiomas.

- Desde el resultado del planner, el acceso a costos de flete ahora transfiere el peso y volumen del pedido; el calculador de costos valida y carga esos parámetros de URL sin reemplazar escenarios/tarifas locales. Interfaz localizada en los 14 idiomas.
- La calculadora CO₂ permite modelar una ruta multimodal con varios tramos, cambiar modo/distancia/masa y editar el factor por tramo; muestra parciales, total en kg y toneladas, y fórmula. Los valores iniciales siguen siendo ilustrativos (no factores certificados): el marco GLEC v3.3 actualizó factores y orientación por categorías de operación, así que el usuario debe usar datos del transportista/ruta cuando estén disponibles. Interfaz y advertencias traducidas en los 14 idiomas. Compilación de producción completada correctamente.

- La navegación superior ahora se organiza en grupos desplegables de Planificación, Herramientas y Gestión, incluye los accesos a las calculadoras secundarias y funciona en pantallas pequeñas sin una cinta horizontal de enlaces. Los rótulos, incluidos el selector de idioma y la navegación accesible, están traducidos. Los 14 catálogos comparten 721 claves.
- La vista 3D del planner tiene modos Operativo, Realista (iluminación y sombras) y Rayos X (carga translúcida); el modo se incluye en snapshots de guardado y compartir, y los snapshots antiguos abren en modo Operativo.
- El planner puede repartir en secuencia una orden entre hasta 50 espacios iguales del perfil elegido. Conserva índice de espacio por posición, verifica cada carga por separado y presenta cantidades, volumen y masa por espacio en la vista 3D y el PDF. El selector está deshabilitado en Equal Quantity FCL; el reparto secuencial no garantiza el mínimo global de espacios. Los 14 idiomas incluyen los controles y avisos.
- La capacidad de almacén acepta CSV y XLSX con vista previa, validación de filas y aplicación de registros válidos. Se añadió plantilla y exportación XLSX propias, con SKU, nombre, dimensiones, cantidad, peso unitario y ubicación; conserva límite de 5 MB y de 1.000 registros. No es el esquema XLSX del calculador CBM ni el CSV/XLSX de 26 columnas del planificador. Los 14 catálogos comparten 721 claves y los mensajes de importación de ubicación están traducidos en todos.
- Las ubicaciones aceptan largo, ancho y altura libre. Si se configuran las tres medidas, la vista compara cada tamaño de artículo asignado con el hueco vacío, admitiendo cualquier orientación ortogonal y listando las referencias que no caben. Es una comprobación individual de dimensiones: no calcula el acomodo de múltiples bultos ni considera orientación obligatoria, carga de rack, accesos o maniobras. La persistencia local conserva dimensiones antiguas vacías durante la migración.
- Cerrado el ciclo de intercambio de ubicaciones: XLSX conserva el inventario en `Inventory` y las ubicaciones en `Locations`; el CSV de plantilla/exportación incluye límites y dimensiones de ubicación en columnas repetidas por fila, más `record_type=location` para ubicaciones sin artículos. La importación admite CSV anterior y XLSX, previsualiza filas y ubicaciones y fusiona ubicaciones por nombre preservando IDs locales existentes. Esto sigue siendo un formato de inventario, distinto del XLSX de CBM y del CSV/XLSX del planificador.
- La bodega ahora registra recepción, despacho y traslado por fila de inventario, con referencia y fecha, actualiza los saldos, impide cantidades negativas y valida límites de volumen, peso y dimensiones unitarias en el destino. Los movimientos se conservan en el snapshot local v3; snapshots v1/v2 migran con historial vacío. El historial se exporta como CSV con timestamp ISO y claves de movimiento estables para conciliación externa. El registro es manual/local, limitado a 1.000 eventos y no es un libro mayor multiusuario ni un sistema de órdenes/escaneo.
- La herramienta de capacidad de almacén ahora permite contrastar volumen de inventario por SKU con capacidad general y por ubicación (límites CBM y peso), señalar filas sin ubicación y excesos, editar filas y previsualizar importaciones CSV (con validación y aplicación de filas válidas), y guardar/cargar/eliminar un snapshot local del inventario. Permite descargar plantilla y exportar el inventario. El guardado local no se comparte ni sincroniza. La ocupación por ubicación compara límites CBM/peso configurados, pero no valida geometría física del rack, pasillos ni límites estructurales. Localizada en 14 idiomas.

- El planificador permite comparar las ocho estrategias disponibles con los mismos bultos, equipo, restricciones y reglas. Muestra ubicados/sin ubicar, volumen y duración, ordena primero por unidades colocadas e indica si los datos cambiaron desde la comparación. La comparación solo se habilita en modo de cantidades ingresadas; no afirma optimalidad.
- El resultado de una ejecución del planner pasa ahora por `@cbm/plan-verifier`; sus fallos de espacio, intersección, orientación, apilado, soporte, separación y payload se agregan como advertencias de error traducidas y también aparecen en el PDF. La verificación ahora también detecta carga apilada sobre unidades frágiles y excesos de capas o masa de apilado. El verificador comprueba restricciones declaradas y no certifica resistencia del embalaje ni seguridad de transporte.

- Los PDF de CBM y del planificador ya usan el idioma seleccionado, incluyen unidades explícitas, nombres de fila y advertencias traducidas. El botón informa progreso y errores de generación.
- Se tradujeron la creación/copia de enlaces compartidos, el resumen de la vista compartida y el tablero local. Los fallos HTTP de compartir se convierten en mensajes accionables; el panel evita mostrar “vacío” antes de terminar la carga. `useLocale` conserva referencias estables para no repetir efectos de red/almacenamiento en cada render.
- Las pantallas de clase de carga, CO₂, FBA, pallet y escenarios de tarifas usan ahora el selector de idioma. Añadidos avisos de alcance para factores y umbrales simplificados; el bloc de tarifas valida nombre y tarifa, conserva datos locales de forma controlada e informa errores de almacenamiento. Los PDF y flujos de compartir/tablero también están localizados. Los 14 catálogos contienen las mismas 721 claves.
- Se añadieron las rutas `/tools/pallet-container`, `/tools/warehouse-storage-cost` y `/tools/pallet-storage-cost`, con estimaciones de cuadrícula de piso, costo por m²/mes y costo por pallet/semana. Tienen límites visibles y traducción en los 14 catálogos; las rutas aparecen en Inicio y Herramientas. Build de producción y respuesta HTTP 200 local verificados.
- La calculadora de cantidad de contenedores ahora identifica en los 14 idiomas que su resultado es solo una estimación por CBM, redondeada hacia arriba, sin comprobar payload, geometría, reglas de manipulación ni acceso por puertas, y enlaza al planificador 3D para validar la carga.
- Guardar y reabrir planes locales desde el planificador ahora presenta el botón, el prompt de nombre y los estados/error en el idioma seleccionado en los 14 catálogos. El guardado captura errores de IndexedDB y aclara que el registro reside en el navegador actual; no lo presenta como sincronización de cuenta o nube.
- El PDF de posiciones ya incluye todas las unidades colocadas del resultado; se eliminó el corte silencioso de 80 posiciones que podía omitir parte de una carga grande. El informe mantiene el resumen de colocadas y pendientes y el desglose de manejo por fila.
- La libreta local de tarifas permite editar base, divisor, moneda y valor, y eliminar un escenario; al editar reutiliza el mismo registro y al cancelar limpia el formulario sin cambiar el guardado. Estas acciones y etiquetas están traducidas en los 14 catálogos.
- Los escenarios de tarifas ahora guardan base W/M o kg cobrable y divisor; los escenarios antiguos conservan la base W/M que tenían; los escenarios nuevos de modo aéreo parten con kg cobrable y divisor 6.000. El estimador lee esa base, calcula el máximo entre peso real y peso volumétrico cuando cobra por kg, y muestra la unidad efectiva en resultado y selector. Las 14 traducciones incluyen el selector de base.
- Se creó el índice `/guides` y se localizaron las seis guías locales dinámicas en los 14 idiomas. La guía 40DC ahora coincide con el límite configurado de 28.600 kg y avisa que la unidad real puede diferir. Los catálogos tienen 721 claves alineadas; el contenido editorial remoto y la mayoría de las guías de equipos externas siguen fuera del alcance local.
- El selector de idioma ahora cubre las tarjetas y tabla de carga, reglas por fila y globales, estrategias, resultados, avisos del motor, importación, biblioteca de productos y restricciones de equipo; los 14 catálogos comparten 721 claves.
- El planner compara cada orientación permitida con ancho y alto de puerta configurados, incluyendo FCL de cantidad igual, y muestra una advertencia por fila si ninguna pasa. El mensaje aclara que no se simula la trayectoria de entrada. El panel permite editar posición y dimensiones de obstáculos, y los cuatro parámetros del arco de rueda.
- El dominio acepta `DOOR_CARGO_NO_ORIENTATION_FITS`, el código de aviso que devuelve la verificación de apertura de puerta.
- El PDF de detalle de almacén ahora incluye por fila el SKU, grupo, parada, unidades colocadas/sin colocar e instrucciones para el equipo. El informe de resumen mantiene una vista compacta. Los campos son etiquetas/instrucciones; sus nombres no imponen separación u orden si no se habilitan las reglas globales correspondientes.
- Los escenarios de tarifa guardados incluyen moneda y enlazan directamente con el cálculo de flete. La calculadora permite elegir un escenario del navegador, conserva su tarifa/moneda, recibe peso/volumen desde el resultado del planner y calcula W/M como máximo entre CBM y toneladas métricas, más combustible y cargos ingresados. Los escenarios antiguos sin moneda se leen como USD. No hay conversión cambiaria, validez de tarifa ni cotización del transportista.
- La herramienta de pallet conecta el cálculo con el planner: estima cajas por capa mediante las dos orientaciones de cuadrícula, limita cajas por pallet con la altura máxima y la carga útil del perfil, representa la última unidad parcial con su altura y masa propias, incluye tara y añade las líneas al historial reversible del planner. Los 14 idiomas tienen las etiquetas nuevas; no es un solucionador de patrones irregulares ni un chequeo de resistencia.
- El guardado de enlaces compartidos ahora usa PostgreSQL si `DATABASE_URL` está configurada, con índice/tabla auto-inicializados, consultas parametrizadas y expiración de 30 días; ante fallo de la BD no cae silenciosamente al archivo. Sin BD, el fallback local serializa operaciones en proceso y usa rename atómico. La UI informa que cualquier poseedor del enlace puede ver el snapshot y que vence a los 30 días. La ruta pública sigue siendo por token, sin cuenta ni administración de revocación.
- Se separó la salida de Next.js para desarrollo (`.next-dev`) y producción (`.next`) tras reproducir el HTTP 500 por colisión de manifiestos React entre `next dev` y `next build`. Después de compilar producción, `/`, `/tools`, `/tools/warehouse-capacity` y `/planner` respondieron HTTP 200 en el servidor de desarrollo.
- Diagnóstico local del error HTTP 500: el proceso anterior en el puerto 3000 devolvía 500 en todas las páginas. Una instancia limpia en 3001 respondió 200 en `/` y `/planner`; se cerró la instancia antigua del mismo proyecto y se reinició la aplicación en 3000. La compilación de producción aislada generó correctamente las 38 rutas/páginas actuales.
- El tablero muestra cuentas cuando `DATABASE_URL` y `SESSION_SECRET` existen; sin ellas mantiene el flujo local y explica la configuración faltante. Auth y proyectos usan PostgreSQL. El flujo de cálculo muestra un error localizado si falla el plan y `/api/pack` responde con error JSON controlado.

- Los planes se pueden guardar localmente, abrir desde el tablero y compartir con una vista que reconstruye el plan. Al iniciar sesión, es posible sincronizar proyectos locales con el almacenamiento PostgreSQL de la cuenta. El planificador admite mover manualmente una unidad colocada por sus coordenadas y reasignarla entre espacios; se valida de nuevo la geometría y reglas antes de aceptar, ofrece deshacer/rehacer local de esos ajustes y deja de mostrar la carga por eje como evaluada tras el movimiento.
- El motor ahora permite colocar una unidad no apilable en el piso, impide cargar sobre unidades frágiles o no apilables y aplica límites configurados de capas y masa de apilado de forma conservadora.
- La calculadora CBM inicia con cinco filas, permite cargar/restablecer un ejemplo y exporta XLSX con las unidades seleccionadas.
- Se añadieron las rutas `/tools/freight-density`, `/tools/chargeable-weight`, `/tools/freight-cost` y `/tools/stowage-factor`, con fórmulas visibles y entrada de datos local.
- Las páginas de inicio y Herramientas ahora se traducen con el selector y enlazan las herramientas disponibles. Los 14 catálogos tienen el mismo conjunto de claves; las calculadoras nuevas de ajuste de cajas, cantidad de contenedores, conversión CBM/ft³ y capacidad de almacén muestran sus supuestos.
- 21 nov 2026: se añadió registro/inicio/cierre de sesión y proyectos cloud aislados por cuenta, condicionados a `DATABASE_URL` y `SESSION_SECRET`; el dashboard explica su indisponibilidad cuando faltan. Los proyectos locales se conservan y se pueden sincronizar manualmente; el planner guarda una copia local y sincroniza al iniciar sesión. Ver `docs/persistence.md`.
- Los enlaces compartidos creados con sesión ahora guardan su propietario y se pueden listar/revocar desde el dashboard. La columna se incorpora con `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` para instalaciones que ya tenían la tabla. Los enlaces de invitado siguen sin gestión de propietario.
- Las instantáneas de proyecto y de share incluyen el resultado colocado para conservar coordenadas y contenedores manuales. La lectura comprueba totales, filas, instancias únicas y orden, vuelve a ejecutar el verificador geométrico/reglas, reemplaza masa y métricas por valores derivados de las filas y no conserva resultados con infracciones.
- La secuencia de carga tiene reproducción y pausa con velocidades 0,5×/1×/2×, avanza por las unidades del espacio seleccionado y el centro de gravedad de la escena se limita a ese espacio.

**Fecha de revisión:** 20 de noviembre de 2026  
**Alcance:** sitio público `cbm3.net`, mapa XML de páginas y posts, enlaces internos encontrados en esas URLs, código de `/home/yei/Documentos/Rekov Systems/cbm`.  
**Método:** se enumeraron los dos sitemaps XML (90 páginas y 98 artículos), se solicitó cada URL y se comparó la oferta pública con rutas/componentes/APIs/dependencias del repositorio. Las 188 URLs de sitemap respondieron HTTP 200. Se verificaron 223 destinos internos únicos: el rastreador recibió 403 en `/register` y `/wp-login.php`, y 400 en `/wp-admin/admin-ajax.php`; los dos últimos son endpoints de administración y el resultado de `/register` puede depender de protección anti-bot.

## Resumen ejecutivo

Este repositorio es un prototipo de calculadora CBM y planificador de carga. **No equivale al sitio completo ni a todas sus rutas y herramientas.** CBM3 tiene un catálogo editorial y de herramientas mucho más amplio, una interfaz de planificación más profunda y flujos de cuenta/guardar/compartir.

### Hallazgos prioritarios

1. **Cobertura de rutas:** la web rastreada contiene 90 páginas y 98 artículos; la app genera 16 patrones de pantalla (con rutas de guías y herramientas por slug) y 6 rutas API. Hay seis perfiles de guía local y dos documentos legales locales. No existe paridad de rutas/contenido con las páginas de herramientas, idiomas y guías de equipos del sitio.
2. **Cuenta y persistencia:** cuentas y proyectos cloud están implementados con PostgreSQL, condicionados a `DATABASE_URL` y `SESSION_SECRET`; IndexedDB sigue siendo la copia local y existe sincronización manual. No se han verificado contra un servidor PostgreSQL real ni incluyen verificación de correo o recuperación de contraseña.
3. **Compartir:** `/api/share` usa PostgreSQL con `DATABASE_URL`; sin configuración usa JSON local con cola por proceso. La página compartida reconstruye los datos y abre el planner. Los enlaces expiran en 30 días y son públicos para quien posea el token. Los enlaces creados con sesión iniciada aparecen en el dashboard y el propietario puede revocarlos; los enlaces invitados no se asocian a una cuenta.
4. **El 3D está más avanzado que las herramientas periféricas:** el planificador tiene motor de empaquetado, perfiles, cálculo de métricas, advertencias, restricciones geométricas, escena Three.js, exportación, edición manual de coordenadas/reasignación validada, arrastre 3D con validación del plan y reproducción de secuencia. Aún faltan flujos presentes en el sitio: editar/guardar escenarios completos de plan, animación espacial de movimiento y reporte de almacén con visualizaciones.
5. **Reglas anunciadas frente a reglas validadas:** fragilidad, límites de apilado/capas y prioridad ya intervienen en las decisiones del motor; el límite de masa y capas es intencionalmente conservador. Las restricciones de resistencia del embalaje, fuerzas de transporte y seguridad física siguen fuera de lo que la simulación puede certificar.
6. **Calculadoras secundarias son demos simplificadas:** freight class usa bandas estáticas de densidad; CO₂ ahora admite varios tramos y factores editables, con valores iniciales ilustrativos; FBA usa pocos umbrales hard-coded; pallet calcula patrones regulares para cajas idénticas y transfiere unidades al planner, pero no resuelve patrones mixtos/irregulares; Quotes guarda tarifas locales sin cotizar; CBM calcula volumen/peso y compara cubo/payload, pero no verifica si el envío completo cabe geométricamente. Las tres nuevas rutas de pallet/almacenamiento son estimaciones independientes, no sustituyen una planificación completa del almacén o contenedor.
7. **Traducción parcial:** existe selector de 14 idiomas y catálogos alineados; planner, herramientas de freight/almacén, clase, CO₂, FBA, pallet, tarifas, reportes PDF, compartir, tablero local, índice y seis guías locales usan mensajes traducidos. El contenido editorial remoto y la mayoría de las guías de equipos del sitio todavía no están replicados/localizados.
8. **Centro de trabajo:** `/` ahora presenta el flujo de volumen, planificación 3D, pallets y tarifas, además de accesos a herramientas, tablero y guías. Sigue sin existir paridad completa de contenido y rutas con el sitio de referencia.

## Inventario del repositorio

### Pantallas web

- `/` — home mínimo con enlaces a calculadora y planificador.
- `/cbm-calculator` — volumen, peso, selector de unidades, tabla editable de equipo, recomendación simplificada, W/M, import/export XLSX, PDF y warnings.
- `/planner` — carga por filas, perfiles, opciones de plan y empaquetado 3D; import/export CSV/XLSX, reglas, restricciones de equipo, PDF y compartir.
- `/freight-class` — estimación de clase por densidad con tabla fija.
- `/pallet` — biblioteca de pallets y estimación de capas/altura/peso.
- `/co2` — estimación multimodal por tramos con factores editables e inicialmente ilustrativos.
- `/fba` — clasificación simplificada de tamaño.
- `/dashboard` — cuentas/proyectos cloud con PostgreSQL, sincronización de proyectos locales y gestión de enlaces compartidos propios; sin configuración opera con proyectos locales.
- `/transport` — escenarios W/M o kg cobrable, guardados localmente y sincronizables por cuenta; usados directamente por el estimador de flete.
- `/tools` — listado reducido de herramientas internas.
- `/guides` — índice localizado de seis guías locales.
- `/guides/[slug]` — seis guías locales traducidas y `/guides/equipment/[id]` para los 34 perfiles tipados; las fichas usan datos del catálogo local y no equivalen al directorio editorial completo del sitio.
- `/legal/[slug]` — términos y privacidad solamente.
- `/planner/share/[token]` — vista reconstruida desde el payload compartido, permite abrir el plan en el planner; el almacenamiento usa PostgreSQL o archivo local según configuración.

### APIs

- `POST /api/pack` — ejecuta el motor de empaquetado y limita el presupuesto de búsqueda; validación de entrada básica.
- `GET/POST /api/auth` — estado, registro, inicio y cierre de sesión; exige PostgreSQL y `SESSION_SECRET` para cuenta.
- `GET/POST /api/projects`, `GET /api/projects/[id]` — lista, guarda y recupera proyectos privados por usuario.
- `GET/POST /api/share`, `GET/DELETE /api/share/[token]` — lista enlaces propios, crea, consulta públicamente y revoca enlaces asociados a una cuenta.
- `GET /api/templates/cbm-volume` — plantilla XLSX del calculador CBM.
- `GET /api/templates/planner-26` — plantilla XLSX del planificador.

### Dependencias y flujo de datos

```text
Next.js / React (web)
 ├─ @cbm/domain: esquemas, unidades, cargo, permisos, presets, límites
 ├─ @cbm/catalog: perfiles de contenedores, carretera, ULD y ferrocarril
 ├─ @cbm/volume-engine: CBM, peso, W/M, costo, recomendaciones volumétricas
 ├─ @cbm/packing-engine: geometría 3D, colocación, estrategias, búsqueda, métricas
 ├─ @cbm/rules-engine: visibilidad y warnings; las reglas de fila descritas se validan de forma conservadora
 ├─ @cbm/plan-verifier: verificación posterior de geometría y reglas declaradas; los fallos llegan a UI/PDF como avisos traducidos
 ├─ @cbm/pallets: catálogo y construcción de pallets
 ├─ @cbm/import-export: XLSX/CSV y exportaciones del plan
 └─ @cbm/3d-scenes + Three.js / React Three Fiber: escena 3D
```

Persistencia: Zustand para estado del planner; IndexedDB para proyectos locales; localStorage para idioma y copia local de escenarios de tarifa; IndexedDB para proyectos; PostgreSQL para cuentas, proyectos, tarifas y enlaces cuando está configurado; `.data/shares.json` como alternativa local de enlaces. PostgreSQL requiere `DATABASE_URL`; las cuentas también requieren `SESSION_SECRET`.

## Comparación con la oferta pública de CBM3

| Área pública | Referencia del sitio | Estado local | Brecha principal |
|---|---|---|---|
| Navegación / páginas | Tools, Warehouse Calculators, Guides, idiomas, blog, pricing, contacto | 13 pantallas simples | faltan la mayoría de las rutas y relaciones entre herramientas/contenido |
| CBM calculator | múltiples filas, unidad, ejemplo/reset, pasos, capacidad, fit, Excel, PDF | volumen/W-M, XLSX/PDF, previsualización de importación, comparación de volumen y carga útil por equipo, y comprobación dimensional de una pieza con dimensiones interiores editables | la comparación sigue siendo un filtro de capacidad, no un plan de carga; falta flujo guiado y mejorar UX del reporte |
| 3D planner | carga compleja, modos de vista, escenarios, reproducción, múltiples espacios y carga de bultos | motor y 3D básicos conectados | falta edición de escenarios/multiunidad y varias visualizaciones; ya se pueden comparar las ocho estrategias con entradas idénticas |
| Reglas de carga | orientación, upright, frágil, apilado, grupos, stops, prioridades, notas, paletizado | campos disponibles; parte solo informativa | se deben implementar validadores/cálculos reales o marcar claramente lo que no aplica |
| Equipos | guías para dry/HC/reefer/open-top/flat-rack/palletwide, trailers, swap body, camión, ULD y rail | catálogo tipado local con ficha por perfil; 34 registros contando custom | comparar con disponibilidad pública y completar fuentes/metadatos por equipo; faltan especificaciones para algunos perfiles |
| Pallets | calcular capas, patrones, palletización y carga de contenedor | biblioteca y constructor de dominio; la ruta calcula patrón en cuadrícula para cajas idénticas, limita por altura/payload, genera pallets completos y parciales y los pasa al planner con undo | faltan patrones mixtos/irregulares y visualización 3D del patrón en el pallet |
| Flete | costo, peso cobrable, densidad, clase, LDM, stowage y otros | calculadora W/M o kg cobrable conectada a escenarios locales/sincronizados con moneda y enlace directo; densidad, peso cobrable, clase aproximada | faltan perfiles tarifarios con fechas/validez, moneda convertida y cotización en vivo |
| Warehouse | capacidad, costes, ocupación, importación CSV/XLSX | capacidad volumétrica, peso y chequeo unitario de dimensiones por ubicación; importación/exportación de inventario y ubicaciones; recepción/despacho/traslado con historial local; costo por superficie/mes; costo por pallet/semana | faltan acomodo multiunidad 3D, límites estructurales, pasillos/manipulación, flujo multiusuario y reportes operativos |
| FBA / CO₂ | calculadoras específicas con reglas y factores fuente | FBA simplificado; CO₂ multimodal por tramos con factores editables e ilustrativos | falta configuración versionada y actualización/carga asistida de factores aplicables al país, vehículo, combustible, ocupación y alcance |
| Cuenta / guardar / compartir | guest local, cuenta, dashboard, códigos, share y gestión | auth/proyectos cloud; sync local; enlaces de cuenta listables y revocables | falta verificación de correo/recuperación; enlaces guest sin gestión de cuenta |
| Idiomas | rutas de contenido localizadas | selector y 14 catálogos UI alineados (734 claves cada uno); todas las claves literales de UI comprobadas | falta traducir/migrar contenido editorial remoto y verificar la calidad completa de todas las guías y rutas localizadas |
| Guías / blog | guías de equipos y 98 posts en el sitemap | fichas de equipos, 97 páginas de artículo por tema con enlaces contextuales y archivo local; interfaz y orientación traducidas en 14 idiomas | falta revisar títulos reconstruidos desde slugs y desarrollar contenido editorial específico por artículo |

## Rutas públicas auditadas

Las URLs siguientes proceden del sitemap XML de CBM3 y devolvieron HTTP 200 en esta auditoría.

### Páginas públicas (90)

- [/](https://www.cbm3.net/)
- [/ai/](https://www.cbm3.net/ai/)
- [/tools/cubic-feet-calculator/](https://www.cbm3.net/tools/cubic-feet-calculator/)
- [/tools/](https://www.cbm3.net/tools/)
- [/tools/cubic-inches-to-cubic-feet/](https://www.cbm3.net/tools/cubic-inches-to-cubic-feet/)
- [/guides/standard-pallet-dimensions/](https://www.cbm3.net/guides/standard-pallet-dimensions/)
- [/pallet-container-calculator/](https://www.cbm3.net/pallet-container-calculator/)
- [/pallet-calculator/](https://www.cbm3.net/pallet-calculator/)
- [/free-logistics-co2-carbon-footprint-calculator/](https://www.cbm3.net/free-logistics-co2-carbon-footprint-calculator/)
- [/warehouse-capacity-excel-csv-import/](https://www.cbm3.net/warehouse-capacity-excel-csv-import/)
- [/warehouse-capacity-calculator/](https://www.cbm3.net/warehouse-capacity-calculator/)
- [/warehouse-storage-cost-calculator/](https://www.cbm3.net/warehouse-storage-cost-calculator/)
- [/pallet-storage-cost-calculator/](https://www.cbm3.net/pallet-storage-cost-calculator/)
- [/freight-cost-calculator/](https://www.cbm3.net/freight-cost-calculator/)
- [/chargeable-weight-calculator/](https://www.cbm3.net/chargeable-weight-calculator/)
- [/freight-density-calculator/](https://www.cbm3.net/freight-density-calculator/)
- [/stowage-factor-calculator/](https://www.cbm3.net/stowage-factor-calculator/)
- [/tools/liters-to-cubic-meters-cubic-meters-to-liters/](https://www.cbm3.net/tools/liters-to-cubic-meters-cubic-meters-to-liters/)
- [/tools/cubic-meter-calculator/](https://www.cbm3.net/tools/cubic-meter-calculator/)
- [/cbm-calculator/](https://www.cbm3.net/cbm-calculator/)
- [/freight-class-calculator/](https://www.cbm3.net/freight-class-calculator/)
- [/contact/](https://www.cbm3.net/contact/)
- [/disclaimer/](https://www.cbm3.net/disclaimer/)
- [/privacy-policy/](https://www.cbm3.net/privacy-policy/)
- [/load-planning-software/](https://www.cbm3.net/load-planning-software/)
- [/terms-and-conditions/](https://www.cbm3.net/terms-and-conditions/)
- [/logistics/](https://www.cbm3.net/logistics/)
- [/calcolatore-cbm-e-carico-container-3d-calcolo-volume-spedizioni/](https://www.cbm3.net/calcolatore-cbm-e-carico-container-3d-calcolo-volume-spedizioni/)
- [/india-hindi-cbm-calculator-m3-ft3-container-loading/](https://www.cbm3.net/india-hindi-cbm-calculator-m3-ft3-container-loading/)
- [/china-chinese-cbm-calculator-m3-ft3-container-loading/](https://www.cbm3.net/china-chinese-cbm-calculator-m3-ft3-container-loading/)
- [/japan-japanese-cbm-calculator-m3-ft3-container-loading/](https://www.cbm3.net/japan-japanese-cbm-calculator-m3-ft3-container-loading/)
- [/cbm-rechner-fur-versandvolumen-container-beladung-3d-simulation/](https://www.cbm3.net/cbm-rechner-fur-versandvolumen-container-beladung-3d-simulation/)
- [/guides/loading-space-guides/53-dry-van-trailer/](https://www.cbm3.net/guides/loading-space-guides/53-dry-van-trailer/)
- [/guides/loading-space-guides/](https://www.cbm3.net/guides/loading-space-guides/)
- [/calculadora-de-volume-de-carga-cbm-para-logistica/](https://www.cbm3.net/calculadora-de-volume-de-carga-cbm-para-logistica/)
- [/tools/inches-to-decimal/](https://www.cbm3.net/tools/inches-to-decimal/)
- [/xep-do-hang-hoa-3d-va-tinh-toan-the-tich/](https://www.cbm3.net/xep-do-hang-hoa-3d-va-tinh-toan-the-tich/)
- [/tools/liters-to-cubic-feet/](https://www.cbm3.net/tools/liters-to-cubic-feet/)
- [/about-us/](https://www.cbm3.net/about-us/)
- [/guides/loading-space-guides/40%e2%80%b2-dry-container-40dc-loading-guide/](https://www.cbm3.net/guides/loading-space-guides/40%e2%80%b2-dry-container-40dc-loading-guide/)
- [/korea-korean-cbm-calculator-m3-ft3-container-loading/](https://www.cbm3.net/korea-korean-cbm-calculator-m3-ft3-container-loading/)
- [/arabic-arabia-uae-cbm-calculator-m3-ft3-container-loading/](https://www.cbm3.net/arabic-arabia-uae-cbm-calculator-m3-ft3-container-loading/)
- [/russian-russia-cbm-calculator-m3-ft3-container-loading/](https://www.cbm3.net/russian-russia-cbm-calculator-m3-ft3-container-loading/)
- [/cbm-calculator-met-3d-simulatie/](https://www.cbm3.net/cbm-calculator-met-3d-simulatie/)
- [/calculadora-de-metros-cubicos-cbm-para-logistica-y-exportacion-carga-3d/](https://www.cbm3.net/calculadora-de-metros-cubicos-cbm-para-logistica-y-exportacion-carga-3d/)
- [/calcul-du-volume-dexpedition-cbm-simulation-3d-de-chargement-conteneur/](https://www.cbm3.net/calcul-du-volume-dexpedition-cbm-simulation-3d-de-chargement-conteneur/)
- [/cbm-hesaplama-ve-3d-konteyner-yukleme-metrekup-hesaplama-araci/](https://www.cbm3.net/cbm-hesaplama-ve-3d-konteyner-yukleme-metrekup-hesaplama-araci/)
- [/guides/loading-space-guides/trinity-66ft-mill-gondola/](https://www.cbm3.net/guides/loading-space-guides/trinity-66ft-mill-gondola/)
- [/guides/loading-space-guides/bnsf-60ft-plate-f-boxcar/](https://www.cbm3.net/guides/loading-space-guides/bnsf-60ft-plate-f-boxcar/)
- [/guides/loading-space-guides/custom-loading-space/](https://www.cbm3.net/guides/loading-space-guides/custom-loading-space/)
- [/guides/loading-space-guides/uld-pmc-96-inch-pallet/](https://www.cbm3.net/guides/loading-space-guides/uld-pmc-96-inch-pallet/)
- [/guides/loading-space-guides/uld-ld3-container-ake/](https://www.cbm3.net/guides/loading-space-guides/uld-ld3-container-ake/)
- [/guides/loading-space-guides/ana-cargo-dqf-ld8/](https://www.cbm3.net/guides/loading-space-guides/ana-cargo-dqf-ld8/)
- [/guides/loading-space-guides/lufthansa-cargo-dpe-ld2/](https://www.cbm3.net/guides/loading-space-guides/lufthansa-cargo-dpe-ld2/)
- [/guides/loading-space-guides/swiss-worldcargo-ld11-pallet/](https://www.cbm3.net/guides/loading-space-guides/swiss-worldcargo-ld11-pallet/)
- [/guides/loading-space-guides/uld-ld7-88-inch-pallet/](https://www.cbm3.net/guides/loading-space-guides/uld-ld7-88-inch-pallet/)
- [/guides/loading-space-guides/ana-cargo-akh-ld3-45wf/](https://www.cbm3.net/guides/loading-space-guides/ana-cargo-akh-ld3-45wf/)
- [/guides/](https://www.cbm3.net/guides/)
- [/guides/loading-space-guides/13-6m-european-reefer-trailer/](https://www.cbm3.net/guides/loading-space-guides/13-6m-european-reefer-trailer/)
- [/guides/loading-space-guides/53-refrigerated-trailer/](https://www.cbm3.net/guides/loading-space-guides/53-refrigerated-trailer/)
- [/guides/loading-space-guides/standard-curtainside-trailer/](https://www.cbm3.net/guides/loading-space-guides/standard-curtainside-trailer/)
- [/guides/loading-space-guides/mega-trailer/](https://www.cbm3.net/guides/loading-space-guides/mega-trailer/)
- [/guides/loading-space-guides/26-dry-freight-body/](https://www.cbm3.net/guides/loading-space-guides/26-dry-freight-body/)
- [/guides/loading-space-guides/53-domestic-high-cube-container/](https://www.cbm3.net/guides/loading-space-guides/53-domestic-high-cube-container/)
- [/guides/loading-space-guides/40-flat-rack-container/](https://www.cbm3.net/guides/loading-space-guides/40-flat-rack-container/)
- [/guides/loading-space-guides/20-flat-rack-container/](https://www.cbm3.net/guides/loading-space-guides/20-flat-rack-container/)
- [/guides/loading-space-guides/40-open-top-high-cube-container/](https://www.cbm3.net/guides/loading-space-guides/40-open-top-high-cube-container/)
- [/guides/loading-space-guides/40-open-top-container/](https://www.cbm3.net/guides/loading-space-guides/40-open-top-container/)
- [/guides/loading-space-guides/20-open-top-high-cube-container/](https://www.cbm3.net/guides/loading-space-guides/20-open-top-high-cube-container/)
- [/guides/loading-space-guides/20-open-top-container/](https://www.cbm3.net/guides/loading-space-guides/20-open-top-container/)
- [/guides/loading-space-guides/40-high-cube-reefer-container/](https://www.cbm3.net/guides/loading-space-guides/40-high-cube-reefer-container/)
- [/guides/loading-space-guides/40-reefer-container/](https://www.cbm3.net/guides/loading-space-guides/40-reefer-container/)
- [/guides/loading-space-guides/20-reefer-container/](https://www.cbm3.net/guides/loading-space-guides/20-reefer-container/)
- [/guides/loading-space-guides/45-high-cube-palletwide-container/](https://www.cbm3.net/guides/loading-space-guides/45-high-cube-palletwide-container/)
- [/guides/loading-space-guides/40-high-cube-palletwide-container/](https://www.cbm3.net/guides/loading-space-guides/40-high-cube-palletwide-container/)
- [/guides/loading-space-guides/45-high-cube-45hc-loading-guide/](https://www.cbm3.net/guides/loading-space-guides/45-high-cube-45hc-loading-guide/)
- [/guides/loading-space-guides/20-high-cube-palletwide-container/](https://www.cbm3.net/guides/loading-space-guides/20-high-cube-palletwide-container/)
- [/guides/loading-space-guides/48-step-deck-trailer/](https://www.cbm3.net/guides/loading-space-guides/48-step-deck-trailer/)
- [/guides/loading-space-guides/48-flatbed-trailer/](https://www.cbm3.net/guides/loading-space-guides/48-flatbed-trailer/)
- [/guides/loading-space-guides/7-82m-swap-body-c782/](https://www.cbm3.net/guides/loading-space-guides/7-82m-swap-body-c782/)
- [/guides/loading-space-guides/7-45m-swap-body-c745/](https://www.cbm3.net/guides/loading-space-guides/7-45m-swap-body-c745/)
- [/guides/loading-space-guides/40-foot-high-cube-container/](https://www.cbm3.net/guides/loading-space-guides/40-foot-high-cube-container/)
- [/guides/loading-space-guides/20-dry-container-20dc-loading-guide/](https://www.cbm3.net/guides/loading-space-guides/20-dry-container-20dc-loading-guide/)
- [/sales/](https://www.cbm3.net/sales/)
- [/languages/](https://www.cbm3.net/languages/)
- [/calculateur-gratuit-de-categorie-de-taille-et-poids-dim-amazon-fba/](https://www.cbm3.net/calculateur-gratuit-de-categorie-de-taille-et-poids-dim-amazon-fba/)
- [/kostenloser-amazon-fba-grosenklassen-dim-gewicht-rechner/](https://www.cbm3.net/kostenloser-amazon-fba-grosenklassen-dim-gewicht-rechner/)
- [/calculadora-gratuita-de-nivel-de-tamano-fba-y-peso-dim-de-amazon/](https://www.cbm3.net/calculadora-gratuita-de-nivel-de-tamano-fba-y-peso-dim-de-amazon/)
- [/ucretsiz-amazon-fba-boyut-sinifi-ve-dim-agirlik-hesaplayici/](https://www.cbm3.net/ucretsiz-amazon-fba-boyut-sinifi-ve-dim-agirlik-hesaplayici/)
- [/free-amazon-fba-size-tier-dim-weight-calculator-2026/](https://www.cbm3.net/free-amazon-fba-size-tier-dim-weight-calculator-2026/)

### Artículos y blog (98)

- [/logistics-blog/](https://www.cbm3.net/logistics-blog/)
- [/ar-blog/%d9%85%d8%a7-%d9%87%d9%88-cbm/](https://www.cbm3.net/ar-blog/%d9%85%d8%a7-%d9%87%d9%88-cbm/)
- [/ar-blog/maqasat-hawiya-20-40-qadam/](https://www.cbm3.net/ar-blog/maqasat-hawiya-20-40-qadam/)
- [/ja-blog/20ft-40ft-t11-pallet-vanning/](https://www.cbm3.net/ja-blog/20ft-40ft-t11-pallet-vanning/)
- [/nl-blog/20ft-40ft-container-afmetingen-pallets-en-laadmeter/](https://www.cbm3.net/nl-blog/20ft-40ft-container-afmetingen-pallets-en-laadmeter/)
- [/pt-blog/medidas-container-20-40-pes-quantos-paletes-pbr-cabem/](https://www.cbm3.net/pt-blog/medidas-container-20-40-pes-quantos-paletes-pbr-cabem/)
- [/ja-blog/cbm-%e8%a8%88%e7%ae%97/](https://www.cbm3.net/ja-blog/cbm-%e8%a8%88%e7%ae%97/)
- [/it-blog/cbm-2/](https://www.cbm3.net/it-blog/cbm-2/)
- [/it-blog/dimensioni-container-20-40-piedi-quanti-bancali-europallet/](https://www.cbm3.net/it-blog/dimensioni-container-20-40-piedi-quanti-bancali-europallet/)
- [/nl-blog/cbm-berekenen/](https://www.cbm3.net/nl-blog/cbm-berekenen/)
- [/pt-blog/peso-cubado-calculo-cbm/](https://www.cbm3.net/pt-blog/peso-cubado-calculo-cbm/)
- [/es-blog/fcl-vs-lcl/](https://www.cbm3.net/es-blog/fcl-vs-lcl/)
- [/es-blog/peso-volumetrico/](https://www.cbm3.net/es-blog/peso-volumetrico/)
- [/ru-blog/razmery-evropalleta-i-zagruzka-20-40-futovogo-konteynera/](https://www.cbm3.net/ru-blog/razmery-evropalleta-i-zagruzka-20-40-futovogo-konteynera/)
- [/ru-blog/cbm-%d1%87%d1%82%d0%be-%d1%8d%d1%82%d0%be/](https://www.cbm3.net/ru-blog/cbm-%d1%87%d1%82%d0%be-%d1%8d%d1%82%d0%be/)
- [/es-blog/contenedor-20-pies-contenedor-40-pies/](https://www.cbm3.net/es-blog/contenedor-20-pies-contenedor-40-pies/)
- [/es-blog/caja-seca-53-pies-mexico-tarimas/](https://www.cbm3.net/es-blog/caja-seca-53-pies-mexico-tarimas/)
- [/kr-blog/20ft-%ec%bb%a8%ed%85%8c%ec%9d%b4%eb%84%88/](https://www.cbm3.net/kr-blog/20ft-%ec%bb%a8%ed%85%8c%ec%9d%b4%eb%84%88/)
- [/kr-blog/cbm-%ea%b3%84%ec%82%b0/](https://www.cbm3.net/kr-blog/cbm-%ea%b3%84%ec%82%b0/)
- [/kr-blog/t11-pallet-container-loading-simulation/](https://www.cbm3.net/kr-blog/t11-pallet-container-loading-simulation/)
- [/ja-blog/10ton-truck-nidai-sunpou-t11-pallet-lcl-fcl/](https://www.cbm3.net/ja-blog/10ton-truck-nidai-sunpou-t11-pallet-lcl-fcl/)
- [/vi-blog/kich-thuoc-xe-container-dau-keo-va-hang-fcl-lcl/](https://www.cbm3.net/vi-blog/kich-thuoc-xe-container-dau-keo-va-hang-fcl-lcl/)
- [/vi-blog/kich-thuoc-container-20-feet-40-feet-40hc/](https://www.cbm3.net/vi-blog/kich-thuoc-container-20-feet-40-feet-40hc/)
- [/vi-blog/cbm-la-gi/](https://www.cbm3.net/vi-blog/cbm-la-gi/)
- [/chinese-article/20ft-40ft-40hc-container-dimensions/](https://www.cbm3.net/chinese-article/20ft-40ft-40hc-container-dimensions/)
- [/chinese-article/cbm%e4%bd%93%e7%a7%af%e8%ae%a1%e7%ae%97/](https://www.cbm3.net/chinese-article/cbm%e4%bd%93%e7%a7%af%e8%ae%a1%e7%ae%97/)
- [/de-blog/europalette-masse-industriepalette-vergleich/](https://www.cbm3.net/de-blog/europalette-masse-industriepalette-vergleich/)
- [/de-blog/20-fuss-40-fuss-hc-container-masse-paletten/](https://www.cbm3.net/de-blog/20-fuss-40-fuss-hc-container-masse-paletten/)
- [/tr-blog/yukleme-metresi-ldm-hesaplama/](https://www.cbm3.net/tr-blog/yukleme-metresi-ldm-hesaplama/)
- [/tr-blog/desi-hesaplama-cbm-hacimsel-agirlik/](https://www.cbm3.net/tr-blog/desi-hesaplama-cbm-hacimsel-agirlik/)
- [/fr-blog/dimensions-semi-remorque-combien-de-palettes/](https://www.cbm3.net/fr-blog/dimensions-semi-remorque-combien-de-palettes/)
- [/fr-blog/cbm/](https://www.cbm3.net/fr-blog/cbm/)
- [/fr-blog/palettes-europe-conteneurs-20-40-pieds-metre-plancher/](https://www.cbm3.net/fr-blog/palettes-europe-conteneurs-20-40-pieds-metre-plancher/)
- [/de-blog/lademeter-berechnen-europaletten/](https://www.cbm3.net/de-blog/lademeter-berechnen-europaletten/)
- [/tr-blog/tir-dorse-olculeri-13-60-kac-palet-alir/](https://www.cbm3.net/tr-blog/tir-dorse-olculeri-13-60-kac-palet-alir/)
- [/english-articles/cubic-feet-to-cubic-meters-the-essential-conversion-guide/](https://www.cbm3.net/english-articles/cubic-feet-to-cubic-meters-the-essential-conversion-guide/)
- [/english-articles/multi-stop-container-truck-loading-plan-lifo-guide/](https://www.cbm3.net/english-articles/multi-stop-container-truck-loading-plan-lifo-guide/)
- [/hi-blog/export-pallet-packing-ti-hi-gross-weight-guide/](https://www.cbm3.net/hi-blog/export-pallet-packing-ti-hi-gross-weight-guide/)
- [/ar-blog/tartib-tabali-al-shahn-fi-al-hawiya-wazn-al-tabaliya/](https://www.cbm3.net/ar-blog/tartib-tabali-al-shahn-fi-al-hawiya-wazn-al-tabaliya/)
- [/nl-blog/palletbelading-berekenen-ti-hi-stapelhoogte/](https://www.cbm3.net/nl-blog/palletbelading-berekenen-ti-hi-stapelhoogte/)
- [/it-blog/dimensioni-pallet-europallet-pallet-industriale-carico-container/](https://www.cbm3.net/it-blog/dimensioni-pallet-europallet-pallet-industriale-carico-container/)
- [/hi-blog/20ft-40ft-40hc-container-dimensions-pallet-box-capacity/](https://www.cbm3.net/hi-blog/20ft-40ft-40hc-container-dimensions-pallet-box-capacity/)
- [/ar-blog/hisab-al-wazn-al-hajmi-wal-shahn-al-juzi-lcl-fcl/](https://www.cbm3.net/ar-blog/hisab-al-wazn-al-hajmi-wal-shahn-al-juzi-lcl-fcl/)
- [/nl-blog/laadmeter-en-volumegewicht-berekenen-vrachtwagen-luchtvracht/](https://www.cbm3.net/nl-blog/laadmeter-en-volumegewicht-berekenen-vrachtwagen-luchtvracht/)
- [/it-blog/megatrailer-metri-lineari-e-calcolo-peso-volumetrico/](https://www.cbm3.net/it-blog/megatrailer-metri-lineari-e-calcolo-peso-volumetrico/)
- [/pt-blog/fcl-vs-lcl-e-calculo-de-frete-maritimo-rodoviario/](https://www.cbm3.net/pt-blog/fcl-vs-lcl-e-calculo-de-frete-maritimo-rodoviario/)
- [/pt-blog/quantos-paletes-pbr-cabem-em-uma-carreta-bau-sider/](https://www.cbm3.net/pt-blog/quantos-paletes-pbr-cabem-em-uma-carreta-bau-sider/)
- [/es-blog/peso-cargable-aereo-maritimo-terrestre-fcl-vs-lcl/](https://www.cbm3.net/es-blog/peso-cargable-aereo-maritimo-terrestre-fcl-vs-lcl/)
- [/es-blog/medidas-camion-trailer-13-60-cuantos-palets-caben/](https://www.cbm3.net/es-blog/medidas-camion-trailer-13-60-cuantos-palets-caben/)
- [/ru-blog/obyomnyj-ves-i-sbornyj-gruz-raschet-cbm/](https://www.cbm3.net/ru-blog/obyomnyj-ves-i-sbornyj-gruz-raschet-cbm/)
- [/ru-blog/evrofura-13-6-razmery-skolko-pallet-nagruzka-na-os/](https://www.cbm3.net/ru-blog/evrofura-13-6-razmery-skolko-pallet-nagruzka-na-os/)
- [/vi-blog/kich-thuoc-pallet-tieu-chuan-va-trong-luong-the-tich/](https://www.cbm3.net/vi-blog/kich-thuoc-pallet-tieu-chuan-va-trong-luong-the-tich/)
- [/kr-blog/bupijungnyang-gyesan-lcl-hanggong-hwamul/](https://www.cbm3.net/kr-blog/bupijungnyang-gyesan-lcl-hanggong-hwamul/)
- [/de-blog/sattelauflieger-wechselbruecke-masse-paletten/](https://www.cbm3.net/de-blog/sattelauflieger-wechselbruecke-masse-paletten/)
- [/chinese-article/caiji-jisuan-tijizhong-kongyun-haiyun-lcl-fcl/](https://www.cbm3.net/chinese-article/caiji-jisuan-tijizhong-kongyun-haiyun-lcl-fcl/)
- [/fr-blog/poids-volumetrique-et-groupage-maritime-lcl-fcl/](https://www.cbm3.net/fr-blog/poids-volumetrique-et-groupage-maritime-lcl-fcl/)
- [/tr-blog/parsiyel-tasimacilik-lcl-navlun-hesaplama/](https://www.cbm3.net/tr-blog/parsiyel-tasimacilik-lcl-navlun-hesaplama/)
- [/es-blog/plan-de-carga-3d/](https://www.cbm3.net/es-blog/plan-de-carga-3d/)
- [/english-articles/40ft-high-cube-container-dimensions/](https://www.cbm3.net/english-articles/40ft-high-cube-container-dimensions/)
- [/ja-blog/saisuu-keisan-ryuube-cbm-youseki-juuryou/](https://www.cbm3.net/ja-blog/saisuu-keisan-ryuube-cbm-youseki-juuryou/)
- [/hi-blog/cft-to-cbm-volumetric-weight-container-guide/](https://www.cbm3.net/hi-blog/cft-to-cbm-volumetric-weight-container-guide/)
- [/de-blog/volumengewicht-und-frachtkosten-berechnen/](https://www.cbm3.net/de-blog/volumengewicht-und-frachtkosten-berechnen/)
- [/english-articles/air-cargo-uld-containers-pallets-loading-guide/](https://www.cbm3.net/english-articles/air-cargo-uld-containers-pallets-loading-guide/)
- [/english-articles/uld-dimensions-operator-comparison/](https://www.cbm3.net/english-articles/uld-dimensions-operator-comparison/)
- [/english-articles/how-to-convert-litres-into-cubic-meters/](https://www.cbm3.net/english-articles/how-to-convert-litres-into-cubic-meters/)
- [/english-articles/how-to-convert-gallons-into-cubic-meters/](https://www.cbm3.net/english-articles/how-to-convert-gallons-into-cubic-meters/)
- [/tr-blog/40-hc-konteyner-icin-palet-yerlesim-plani-nasil-optimize-edilir/](https://www.cbm3.net/tr-blog/40-hc-konteyner-icin-palet-yerlesim-plani-nasil-optimize-edilir/)
- [/english-articles/pallet-loading-patterns-column-interlocking-pinwheel/](https://www.cbm3.net/english-articles/pallet-loading-patterns-column-interlocking-pinwheel/)
- [/english-articles/container-loading-for-beginners/](https://www.cbm3.net/english-articles/container-loading-for-beginners/)
- [/english-articles/how-to-calculate-cbm-for-sea-shipment/](https://www.cbm3.net/english-articles/how-to-calculate-cbm-for-sea-shipment/)
- [/english-articles/freight-class-explained-nmfc-guide/](https://www.cbm3.net/english-articles/freight-class-explained-nmfc-guide/)
- [/english-articles/cbm-meaning/](https://www.cbm3.net/english-articles/cbm-meaning/)
- [/tr-blog/20-lik-konteyner/](https://www.cbm3.net/tr-blog/20-lik-konteyner/)
- [/tr-blog/konteyner-secimi/](https://www.cbm3.net/tr-blog/konteyner-secimi/)
- [/tr-blog/cbm-nedir/](https://www.cbm3.net/tr-blog/cbm-nedir/)
- [/tr-blog/paletli-ve-paletsiz-yuk-karsilastirmasi/](https://www.cbm3.net/tr-blog/paletli-ve-paletsiz-yuk-karsilastirmasi/)
- [/tr-blog/konteynere-kac-palet-sigar/](https://www.cbm3.net/tr-blog/konteynere-kac-palet-sigar/)
- [/hi-blog/cbm-india/](https://www.cbm3.net/hi-blog/cbm-india/)
- [/pt-blog/o-que-e-cbm/](https://www.cbm3.net/pt-blog/o-que-e-cbm/)
- [/de-blog/cbm-berechnen/](https://www.cbm3.net/de-blog/cbm-berechnen/)
- [/es-blog/que-es-cbm/](https://www.cbm3.net/es-blog/que-es-cbm/)
- [/chinese-article/3d%e9%9b%86%e8%a3%85%e7%ae%b1%e6%a8%a1%e6%8b%9f/](https://www.cbm3.net/chinese-article/3d%e9%9b%86%e8%a3%85%e7%ae%b1%e6%a8%a1%e6%8b%9f/)
- [/es-blog/carga-paletizada/](https://www.cbm3.net/es-blog/carga-paletizada/)
- [/english-articles/container-loading-calculator-excel/](https://www.cbm3.net/english-articles/container-loading-calculator-excel/)
- [/english-articles/20ft-vs-40ft-container/](https://www.cbm3.net/english-articles/20ft-vs-40ft-container/)
- [/english-articles/how-many-boxes-fit-in-a-container/](https://www.cbm3.net/english-articles/how-many-boxes-fit-in-a-container/)
- [/tr-blog/konteynere-kac-koli-sigar/](https://www.cbm3.net/tr-blog/konteynere-kac-koli-sigar/)
- [/english-articles/3d-container-loading-essential-guide-to-maximize-space/](https://www.cbm3.net/english-articles/3d-container-loading-essential-guide-to-maximize-space/)
- [/english-articles/volumetric-weight-air-vs-sea-freight/](https://www.cbm3.net/english-articles/volumetric-weight-air-vs-sea-freight/)
- [/es-blog/tipos-de-contenedor/](https://www.cbm3.net/es-blog/tipos-de-contenedor/)
- [/es-blog/optimizar-carga/](https://www.cbm3.net/es-blog/optimizar-carga/)
- [/english-articles/how-many-containers-do-i-need/](https://www.cbm3.net/english-articles/how-many-containers-do-i-need/)
- [/english-articles/how-to-optimize-container-loading/](https://www.cbm3.net/english-articles/how-to-optimize-container-loading/)
- [/english-articles/container-loading-calculator/](https://www.cbm3.net/english-articles/container-loading-calculator/)
- [/english-articles/convert-200-liters-to-gallons-easy-guide/](https://www.cbm3.net/english-articles/convert-200-liters-to-gallons-easy-guide/)
- [/english-articles/top-10-container-loading-mistakes/](https://www.cbm3.net/english-articles/top-10-container-loading-mistakes/)
- [/english-articles/amazon-fba-shipment-cbm-planning/](https://www.cbm3.net/english-articles/amazon-fba-shipment-cbm-planning/)
- [/english-articles/lcl-vs-fcl-which-is-right-for-you/](https://www.cbm3.net/english-articles/lcl-vs-fcl-which-is-right-for-you/)

## Enlaces internos

Se recogieron 223 destinos internos únicos enlazados desde las páginas del sitemap. El crawler vio 403 para `/register` y `/wp-login.php` y 400 para `/wp-admin/admin-ajax.php`; estos códigos no demuestran por sí solos que el flujo interactivo falle, porque el sitio puede aplicar protección por navegador/sesión. `/register` merece comprobación manual en navegador.

## Secuencia sugerida para cerrar brechas

1. Estabilizar y traducir todas las rutas internas; asegurar que la app indique qué opciones son activas y cuáles aún son solo informativas.
2. Completar CBM calculator según flujo visible: preset de filas, ejemplo/reset, import preview, dimensiones/equipo, recomendaciones completas, resumen, costos y PDF. Revisar especialmente que la exportación XLSX preserve las unidades seleccionadas.
3. Conectar en UI los flags y warnings del motor; implementar o retirar las reglas que hoy no tienen efecto (fragile, max stack/layers, prioridad, drop-off).
4. Convertir compartir/guardar en un flujo recuperable: auth, persistencia compartida, load-by-code, reconstrucción del resultado y reportes; dejar claro qué es local y qué es compartido.
5. Expandir navegación y herramientas por dominios, luego importar las guías/equipos y traducirlas. Mantener enlaces cruzados calculadora↔planner↔pallet↔flete↔guías.
6. Hacer validaciones de fuente/versionado para reglas cambiantes (NMFC, Amazon FBA, factores de emisiones, tarifas, límites de equipos) y diferenciar estimación de confirmación operativa.

## Fuentes públicas principales

- [CBM3 home y descripción de funciones](https://www.cbm3.net/)
- [CBM3 product facts y límites declarados](https://www.cbm3.net/ai/)
- [Loading Space Guides](https://www.cbm3.net/guides/loading-space-guides/)
- [CBM Calculator](https://www.cbm3.net/cbm-calculator/)
- [Load Planning Software](https://www.cbm3.net/load-planning-software/)
- [Sitemap de páginas](https://www.cbm3.net/page-sitemap.xml) y [sitemap de artículos](https://www.cbm3.net/post-sitemap.xml)

- 21 nov 2026: escenarios de tarifas se sincronizan con cuenta vía `cbm_tariff_scenarios`; altas, cambios y bajas remotas están aisladas por usuario. `/tools/freight-cost` recupera los escenarios cloud al abrir, manteniendo tarifa local si la API no está disponible. La nube requiere `DATABASE_URL` y `SESSION_SECRET`;

- El resultado del planner también abre la calculadora CO₂ pasando la masa en kg; la calculadora convierte a toneladas para el cálculo por tramo, identifica la masa recibida y sanitiza entradas inválidas. Las etiquetas nuevas están traducidas en los 14 idiomas. Esto no sustituye datos reales de distancia/factor del transportista.

- La calculadora de clase LTL ahora admite unidades métricas/imperiales y usa la escala completa de densidad publicada por NMFTA como estimación orientativa. Muestra densidad en lb/ft³ y kg/m³, volumen y enlace a la calculadora/fuente oficial; el aviso aclara que el artículo NMFC, su tarifa y los factores de manipulación, estibabilidad y responsabilidad determinan la clasificación aplicable. 14 idiomas.

- El panel de espacio del planner ahora muestra dimensiones y carga útil del perfil con las unidades seleccionadas. Las opciones exhiben código y dimensiones; los grupos y campos de perfil personalizado están traducidos en todos los idiomas. El perfil personalizado convierte cm/in y kg/lb a las unidades internas y descarta valores no finitos o no positivos.

- La capacidad del almacén ahora ejecuta una prueba heurística de empaquetado 3D por ubicación para hasta 200 unidades asignadas, además de revisar tamaño individual, volumen y peso. Presenta cantidad colocada/restante; por encima del umbral o con datos incompletos indica que no evaluó. Permite rotación 3D y apilado como supuesto, por lo que no es una prueba de imposibilidad ni valida resistencia, acceso, incendios o diseño de racks. Advertencia traducida en los 14 idiomas.

- El inventario ahora exporta un CSV de informe operativo combinado con resumen de ocupación, límites y estado por ubicación, detalle de SKU/unidades y movimientos con fecha/referencia. Incluye el resultado heurístico de colocación 3D y su caveat, junto con la evaluación de dimensión unitaria; es un informe local de análisis, no una aprobación estructural. Etiqueta localizada en los 14 idiomas.

- 25 nov 2026: se implementaron rutas locales para `/about-us`, `/logistics`, `/ai`, `/sales`, `/contact`, `/disclaimer` y `/languages`, antes ausentes. Las páginas enlazan los flujos existentes; contacto advierte que esta instalación aún no tiene buzón de soporte y permite copiar un borrador, y la página de precios no promete planes inexistentes. Los 30 mensajes nuevos están presentes en los 14 catálogos y traducidos al idioma correspondiente. TypeScript y build de producción verificados; se generaron 84 páginas estáticas y las 90 URLs públicas del sitemap tienen ruta local o redirección explícita. Contacto aún no envía correo porque no hay buzón configurado.
- 25 nov 2026: se corrigió el orden de paradas en el packing engine. `strictStopOrder` ahora ordena por stop al construir candidatos en estrategias greedy, max-volume, best-balance, facilidad de carga, estabilidad y capa/secuencia; la estrategia `route_first` también prioriza el stop cuando la regla global está apagada. El stop numérico gobierna la secuencia; el nombre del stop sigue siendo una etiqueta informativa.
- 25 nov 2026: `supportProfilePro` dejó de ser un campo de esquema sin efecto. El perfil PRO ahora comprueba, para una caja apilada, que el centro de gravedad centrado quede dentro de la envolvente convexa de las caras rígidas que la soportan. El motor lo aplica antes de colocar; el verificador independiente vuelve a comprobarlo y el aviso llega a la UI/PDF. El selector y sus advertencias están traducidos en los 14 idiomas. Se documenta que este chequeo estático no verifica fuerzas de transporte ni resistencia al aplastamiento; se desactiva para cilindros.
- El formato XLSX del planificador ahora ofrece 30 columnas y `/api/templates/planner-30`; conserva los formatos heredados de 26 y 27 columnas. Incluye perfil de apoyo rígido, máximo de capas, etiquetas de grupo y parada. La exportación CSV usa encabezados completos, escapa comillas/comas/saltos de línea y la importación admite esos campos. Build de producción y TypeScript verificados tras los cambios; queda pendiente una revisión integral de la paridad con CBM3.
- 25 nov 2026: los informes PDF de resumen y almacén del planificador incluyen volumen y masa realmente colocados, cantidad no colocada, método, número de espacios y advertencias del verificador. Ambos PDF incluyen un aviso de límites: confirmar equipo, puerta, carga útil, embalaje, sujeción y reglas de transporte; la masa excluye tara/materiales adicionales, no es VGM y el informe no es diseño de sujeción ni certificación. Cuatro etiquetas nuevas están traducidas en los 14 idiomas. `pnpm exec tsc --noEmit`, comprobación de claves y `pnpm build` completados; 86 páginas estáticas generadas. No se verificó renderizado visual del PDF en navegador.
- 25 nov 2026: el estimador FBA valida que dimensiones y masa sean finitas y mayores que cero antes de mostrar una categoría; también muestra lados exteriores ordenados, volumen y perímetro dimensional (lado mayor + dos veces los otros lados). Las cuatro etiquetas nuevas están traducidas en los 14 idiomas. Se intentó consultar la guía oficial de Seller Central, pero la resolución DNS del entorno agotó el tiempo; los umbrales actuales permanecen simplificados y no se presentan como reglas FBA verificadas ni tarifas. TypeScript, igualdad de los catálogos y build de producción pasaron; se generaron 86 páginas.
- 25 nov 2026: la calculadora de pallets ahora visualiza en SVG, a escala respecto de la base, la cuadrícula de orientación uniforme que usa el cálculo por capa. El algoritmo expone explícitamente columnas/filas y elige la mejor de dos orientaciones planas; no se presenta como patrón mixto ni valida estabilidad, voladizo o resistencia. Dos rótulos traducidos en los 14 catálogos. TypeScript pasó; igualdad de catálogos comprobada y build de producción pasó con 86 páginas estáticas.
- 25 nov 2026: los escenarios de tarifa admiten fechas opcionales de inicio/fin en edición local, almacenamiento cloud y API. Se validan fechas calendario y que el fin no preceda al inicio; el calculador alerta si se usa una tarifa futura o vencida sin impedir consultar una estimación histórica. La base de datos añade columnas nullable compatibles con escenarios anteriores, aplicadas secuencialmente después de crear la tabla. Cinco mensajes localizados en 14 catálogos; TypeScript, alineación de mensajes y build de producción pasaron; se generaron 86 páginas. No se verificó la migración contra una instancia PostgreSQL real.
- 25 nov 2026: el editor manual del planner permite elegir una orientación entre las autorizadas por la fila seleccionada y moverla a coordenadas/espacio indicados. La rotación respeta la política horizontal/3D, el requisito upright, pallets ya cargados y cilindros; cada cambio se valida con el verificador completo antes de alterar el resultado, y conserva undo/redo. El control tiene etiqueta en los 14 idiomas. TypeScript pasó y el build pasó con 86 páginas; se generó después de incorporar las etiquetas localizadas.
- 25 nov 2026: recorrido HTTP local de las 90 rutas de página del sitemap, siguiendo redirecciones: 90/90 terminaron en 200. Se encontró y corrigió la ruta `40′ Dry Container`, cuyo carácter prima llegaba codificado como `%E2%80%B2` y antes terminaba en 404; ahora redirige a `/guides/40dc`. El servidor de desarrollo compiló y respondió 200 en `/`, `/planner`, `/cbm-calculator` y `/fba`. No se pudo verificar interacción real en navegador: Playwright está instalado, pero Chromium no está instalado en este entorno. La familia de 98 artículos aún requiere inventario/contenido; 90/90 rutas no equivale a completar todo el sitio.
- 25 nov 2026: se incorporó un archivo de artículos en `/articles` y redirección desde `/logistics-blog`; las otras 97 rutas del inventario ahora generan páginas estáticas con título derivado del slug, orientación práctica por tema (volumen, equipo, pallet, flete o carga) y enlaces a calculadoras/guías relacionadas. Los mensajes del archivo, temas, comprobaciones y límites operativos están traducidos en 14 idiomas. Se corrigió la comparación de slugs percent-encoded en árabe, chino, japonés y coreano. `tsc` y build de producción pasaron con 184 rutas estáticas; comprobación HTTP de las 97 páginas, archivo y alias: 99/99 terminaron en 200. Estos resúmenes no constituyen una migración del contenido editorial individual; sus títulos deben revisarse y cada artículo necesita contenido propio antes de considerar completa la biblioteca.
- 25 nov 2026: validación de entrada en herramientas de densidad, peso cobrable, costo de flete, factor de estiba, cajas por contenedor, cantidad de equipos, conversiones, posiciones de pallet y costos de almacenamiento. Los campos vacíos, no finitos, negativos donde no aplican, dimensiones cero, divisor inválido y cantidades/períodos fraccionarios ya no se convierten silenciosamente en cero ni producen resultados engañosos. La tarifa W/M no requiere divisor volumétrico; sí lo requiere el cálculo aéreo por kg cobrable. Mensaje localizado en los 14 catálogos. `pnpm exec tsc --noEmit` y `pnpm build` pasaron; se generaron 184 páginas estáticas.
- 26 nov 2026: el planner incorpora “Cargar plan compartido por código/enlace”. Busca el recurso en `/api/share/[token]`, valida el snapshot, muestra cantidad de filas y piezas, y solo reemplaza el plan actual tras acción explícita; después solicita recálculo. Los estados de token vencido, servidor no disponible y snapshot inválido están localizados en 14 idiomas. `tsc --noEmit`, build de producción (184 rutas) y paridad de catálogos (837 claves × 14 idiomas) pasaron. Falta verificación de interacción en navegador; la recuperación depende de que el backend de compartir esté configurado y tenga ese token.
- 26 nov 2026: el PDF de CBM ahora representa dimensiones y peso agregado de cada línea en las unidades de entrada seleccionadas (cm/kg o in/lb), añade CBM por línea y conserva totales de volumen y masa en unidades métricas estándar. Antes las dimensiones se etiquetaban siempre como cm, incluso con pulgadas activas. Tres mensajes nuevos se localizaron en los 14 catálogos, ahora con 840 claves alineadas. `pnpm exec tsc --noEmit` y `pnpm build` pasaron (184 rutas); el renderizado visual del PDF no se ha validado en navegador.

- 26 nov 2026: el intercambio CSV/XLSX del planner pasa a 33 columnas para que las filas “already on pallet” conserven base, tara y altura cargada. Se mantiene lectura de los formatos anteriores de 26/27/30 columnas. CSV y XLSX de salida comparten ahora el esquema de 33 columnas; valores booleanos, categoría, política de pallet/compartición y perfil de soporte desconocidos producen errores por fila en lugar de convertirse silenciosamente. Chromium: importación de una fila de pallet en `/planner?locale=es`, aplicación de la fila y exportación XLSX de vuelta conservaron peso unitario cero, tara 25 kg y alturas 14/154 cm en 33 columnas; cero errores de página. `/api/templates/planner-33` devolvió 200. Build de producción pasó y generó 185 rutas. Smoke HTTP local: `/`, `/planner`, `/cbm-calculator`, `/pallet`, `/co2`, `/fba`, `/dashboard` y plantilla respondieron 200. La verificación local no completa la paridad integral con CBM3.
- 26 nov 2026: el XLSX 33 ahora incluye además una hoja `Plan` con las reglas globales serializadas y validadas. Importar el libro aplica las reglas globales junto con las filas, y exportar conserva el estado actual; Chromium confirmó la restauración de “Mantener grupos separados” y “Respetar orden de paradas”, y la hoja de salida contenía los valores originales. CSV conserva la configuración por fila, pero no lleva aún metadatos globales.
- 26 nov 2026: revisión del editor de carga detectó que un peso unitario cero se mostraba vacío y que borrar el campo lo convertía en cero. Tarjetas y tabla ahora distinguen `0` de “sin dato”; Chromium confirmó `0` → “0.0 kg” y campo borrado → subtotal “—”, sin errores de página. El control para añadir filas múltiples respeta el máximo técnico restante (1.000 filas). Build de producción pasó con 185 rutas.
- 26 nov 2026: la tabla clásica acepta pegado de bloques TSV/copias de hojas de cálculo para nombre, categoría, tipo, dimensiones, cantidad, peso unitario y SKU; crea las filas necesarias dentro del límite de 1.000. La ayuda del flujo está traducida en los 14 idiomas (869 claves alineadas). Chromium pegó dos filas, incluida una masa cero, y confirmó ambos registros sin errores de página; la vista de tabla muestra la ayuda en español. Build de producción pasó con 185 rutas.
- 26 nov 2026: el idioma persistido ahora también se lee en el layout del servidor desde la cookie validada `cbm-locale`, para que el documento inicial ya incluya `lang`/`dir` correctos y la interfaz no dependa solo del efecto de hidratación. El selector y las rutas con `?locale=` escriben cookie y `localStorage`; árabe usa RTL. Build de producción pasó. Smoke de producción con cookie francesa confirmó HTML `lang="fr"`, texto francés y HTTP 200 en 33 rutas principales. Esto confirma la preferencia y las etiquetas de interfaz cubiertas por catálogos; no prueba la traducción completa de cada página editorial o todos los resultados numéricos.
- 26 nov 2026: `/tools/pallet-container` ahora evalúa combinaciones de filas rectas en ambas direcciones del piso y mezcla filas con pallets girados cuando caben, en vez de comparar solo dos cuadrículas uniformes. Añade la cantidad solicitada y calcula cuántos contenedores se estiman para esa cantidad. Los avisos están actualizados en 14 idiomas. Build de producción pasó; Chromium probó 589 × 235 cm con pallets de 120 × 100 cm y 40 unidades: 9 posiciones de piso por unidad y 5 contenedores estimados, sin errores de página. Sigue siendo una heurística de piso de una sola medida: no valida puerta, acceso de carga, altura, payload, mezcla de tamaños ni sujeción; no es el optimizador 3D del planner.
- 26 nov 2026: “Fácil descarga” aplica orden inverso de paradas y prioriza huella amplia; “Ruta primero” aplica el mismo orden de paradas con orden geométrico por volumen; “Estabilidad primero” coloca unidades más pesadas antes y puntúa ubicaciones por centro de gravedad horizontal y proporción de soporte. Las definiciones visibles se tradujeron en 14 idiomas. Build de producción pasó. `/api/pack` produjo 200 para las tres opciones; un caso diferenciador ordenó `wide → tall` en Fácil descarga y `tall → wide` en Ruta primero; un caso con masas distintas puso la carga más pesada primero en Estabilidad. Estas heurísticas no prueban estabilidad durante transporte ni garantizan acceso de descarga o un óptimo.
## Exportación PDF de cotizaciones de flete — 27 de noviembre de 2026

Las cotizaciones guardadas ahora se pueden exportar a PDF desde la calculadora de flete y desde el tablero de transporte. El documento contiene el nombre, fecha, peso y volumen de la carga, base cobrable, tarifa, divisor cuando aplica, combustible, otros cargos y total en la moneda seleccionada. Las etiquetas y la fecha siguen el idioma activo del usuario en los 14 catálogos.

La exportación conserva la cotización guardada como una instantánea y usa la fórmula W/M o peso cobrable por kg correspondiente. La nota del PDF explica los límites de la estimación; no es una tarifa confirmada por un transportista. La restauración desde el tablero mantiene el flujo previo hacia la calculadora. Verificación: `pnpm --filter @cbm/web build` completó correctamente y generó 185 rutas el 27 de noviembre de 2026.

## Obstáculos del equipo en la vista 3D — 27 de noviembre de 2026

La escena ahora recibe los volúmenes bloqueados que resuelve el motor para el perfil y las reglas activas. Dibuja obstáculos configurados y arcos de rueda como sólidos translúcidos naranjas con bordes, y muestra debajo de la escena el número de volúmenes que se están representando. Los perfiles ULD siguen las mismas exclusiones que el motor: no reciben arcos de rueda cuando esa regla no aplica.

La vista representa las restricciones que participan en el cálculo; no añade nuevas reglas geométricas ni constituye una inspección del equipo real. Verificación de compilación: `pnpm --filter @cbm/web build` completó correctamente y generó 185 rutas.

## Traspaso de pallets del cálculo de piso al plan 3D — 27 de noviembre de 2026

La herramienta de posiciones de pallets permite introducir la altura total de la unidad cargada y ahora envía dimensiones, cantidad y orientación vertical fija al planificador mediante el borrador local de sesión existente. Así el usuario puede revisar la cantidad en el piso y luego probar el envío como unidades completas en un espacio de carga 3D. La altura nueva está traducida en los 14 catálogos.

El cálculo de posiciones sigue siendo una estimación de filas sobre el piso. La transferencia no adivina peso, carga útil ni acceso por puerta, y requiere que se elija/revise el perfil de equipo en el planificador. Por eso `PAL-CONTAINER-CALC` permanece parcial.

## Visualización de la abertura de puerta en 3D — 27 de noviembre de 2026

El visor recibe la abertura configurada por el resolvedor del espacio de carga y dibuja en el extremo de acceso un panel translúcido con el contorno exacto del ancho y alto libres. El dato es el mismo que usan los chequeos de entrada; si falta una de las dos dimensiones, no se muestra una abertura inventada.

## Vistas predefinidas de cámara del plan 3D — 27 de noviembre de 2026

El planificador incluye ahora tres encuadres de cámara: operativo en perspectiva, superior para revisar huellas y lateral para comparar alturas. Cada encuadre centra la cámara en el mismo espacio y conserva los controles de órbita para ajustes manuales. Las etiquetas nuevas están traducidas en los 14 catálogos.

## Resaltado e identificación de carga al pasar el cursor — 27 de noviembre de 2026

Al señalar una unidad en la escena, esta se ilumina en amarillo (también en modo X-ray) y la interfaz anuncia el nombre y SKU de la fila asociada en una región de estado accesible. Al retirar el cursor o cambiar la secuencia/contenedor, se limpia la selección temporal. Las etiquetas de identificación y ayuda están en los 14 idiomas.

## Exportar captura del plan 3D — 27 de noviembre de 2026

Desde el resultado del planificador se puede descargar como PNG la escena visible, con la carga del contenedor seleccionado, cámara y estilo actuales. La captura se toma del lienzo WebGL con búfer preservado. La interfaz muestra confirmación o un error de captura, y las etiquetas están traducidas en los 14 idiomas. Incluye únicamente la vista 3D; no sustituye el PDF de resumen ni el informe de bodega.

- 27 nov 2026: el modo «requiere pallet» ya no puede llegar al planificador como carga suelta: la regla lo presenta como error por fila, la interfaz guía a convertir la fila en `/pallet`, y `runPacking`/worker/API responde cero ubicaciones con `PALLETIZATION_REQUIRED` y `UNPLACED_ITEMS` si recibe una fila completa todavía sin convertir. El flujo de retorno sustituye solo la fila elegida por unidades palletizadas. Mensajes presentes en los 14 catálogos. `pnpm --filter @cbm/web build` pasó (185 rutas, compilación y tipos); no se ejecutaron pruebas runtime específicas.
- 27 nov 2026: se agregó `/guides/planner-import` al índice de guías y junto a la importación/exportación del planner. Explica el esquema de 33 columnas, unidades activas antes de importar, vista previa y reemplazo de filas, reglas globales XLSX frente a CSV, límites de 10 MiB/1.000 filas y la diferencia con el libro de CBM. Nueva guía traducida en los 14 idiomas.
- 27 nov 2026: se agregó `/guides/pallet-planning` al índice y desde `/pallet`. La guía explica dimensiones físicas, altura con base, tara descontada de carga útil, patrón heurístico sin salientes y límite de 500 ubicaciones, reglas de apilado y traspaso al planner, además de las verificaciones operativas que siguen en manos del equipo de carga. Textos en los 14 idiomas. Los 942 mensajes están alineados y `pnpm --filter @cbm/web build` pasó (187 rutas generadas).
- 27 nov 2026: se añadió `/guides/planner-faq` al índice y a los controles de importación/exportación. Cinco preguntas localizadas explican CBM frente a ajuste físico, significado de «colocado», causas de carga pendiente, distribución entre varios equipos y verificaciones antes de uso. Los 955 mensajes están alineados en los 14 idiomas; `pnpm --filter @cbm/web build` pasó y generó 188 rutas.
- 27 nov 2026: se localizaron en los 14 idiomas los cinco nombres del preset industrial (antes `Custom rules`, `Paper rolls`, `Barrels`, `Furniture` y `Mixed warehouse picks` aparecían en inglés dentro de otros idiomas). En Chromium, la lista de presets del planificador en español muestra las cinco etiquetas traducidas.
- 27 nov 2026: se completó la captura 3D en los PDF de resumen y bodega. La captura espera hasta 5 s a que el lienzo WebGL esté listo; si falla, el informe indica que la vista no estaba disponible. Chromium generó ambos PDF desde un plan 2× caja de 60×40×40 cm; `pdfimages` confirmó imagen 767×510 en los dos archivos, `pdftotext` confirmó la sección de vista 3D y el informe de bodega incluyó conteos, notas, advertencias y límites. Sin errores de página. El servidor local también respondió 200 en las rutas principales consultadas; `/api/pack` rechazó GET con 405, como corresponde a la ruta POST.
- 27 nov 2026: el texto de límites/no certificación del PDF se verificó en los 14 idiomas y dentro de los PDF españoles generados en Chromium. Las etiquetas, reglas, advertencias y manejo del PDF también se sirven desde el catálogo localizado; se cerraron `PDF-DISCLAIMER` e `I18N-PDF-LANG` en el ledger.
- 27 nov 2026: el build de producción posterior a los cambios de localización y captura PDF pasó y generó 188 rutas.
- 27 nov 2026: se corrigió el volumen CBM que el planner recalculaba al reabrir un plan guardado o mover manualmente una pieza. Antes ambos flujos sumaban la caja envolvente incluso para cilindros; ahora asignan a cada placement el volumen cilíndrico exacto de su fila y reconstruyen con ese valor el total y los resúmenes por contenedor. `pnpm --filter @cbm/web build` compiló, pasó la verificación de tipos y generó 188 rutas. No implica que las reglas de colocación cilíndrica o los métodos heurísticos estén completos.
- 27 nov 2026: «Best Fit marítimo» ahora descarta perfiles donde alguna fila completa no cabe individualmente en el interior y, si existe abertura declarada, en su ancho/alto libre; usa las orientaciones permitidas y mantiene los límites de CBM y payload como criterios. La selección se comparte entre el estado visible del planner y la rehidratación de planes. Build de producción y tipos pasaron, 188 rutas generadas. Es un filtro dimensional individual: no asegura que todas las piezas quepan juntas, que el orden de carga funcione ni que la heurística encuentre el plan; por ello `PKG-BEST-FIT-SEA` sigue abierto.
- 27 nov 2026: `max_volume_v2` ya no comparte la búsqueda variable de `deeper_search`: conserva orden primario por volumen y explora estrategias de colocación y desempates sembrados; Deeper Search conserva la variación de modos de orden. Prueba del 20DC de referencia conserva al menos 48/55 y confirma iteraciones de búsqueda. La búsqueda «sequence feasible» ahora fuerza el orden inverso de paradas (última descarga al fondo), compara tres estrategias y prefiere las que no generan el conflicto conocido de acceso en el mismo carril. La prueba REF-005 confirma unidades colocadas sin ese aviso. Suite del motor: 4 archivos y 9 pruebas aprobadas, incluyendo los 40 casos del verificador; build de producción pasó y generó 188 rutas. Estas pruebas no acreditan coincidencia con CBM3, optimalidad, ruta 3D libre ni acceso real de montacargas; `PKG-MAX-V2` y `PKG-SEQ-FEAS` siguen en progreso.
- 27 nov 2026: se eliminó el cálculo de «cuatro ejes» que en realidad asignaba carga por cuatro segmentos geométricos arbitrarios del piso. Los perfiles de vehículo no contienen posiciones de ejes, límites de grupo ni tara para ese cálculo. Hasta configurar y validar un modelo explícito, solicitar `axle_aware` devuelve un plan Max Volume, no una carga por eje, y una advertencia localizada; se añadió una regresión con REF-038. Los 14 catálogos siguen alineados con 963 claves; suite del motor: 4 archivos y 10 pruebas. `PKG-AXLE-AWARE` continúa en progreso.
- 27 nov 2026: se conectó una configuración explícita de dos apoyos longitudinales con posiciones, cargas base medidas y límites por grupo al método Axle Aware. El motor calcula reacciones estáticas, compara estrategias por contenedor y emite avisos si un centro de carga sale del tramo, faltan pesos o se excede un límite. La UI acepta cm/in y kg/lb; resultado y PDF muestran carga frente a límite. Guardar/reabrir y mover manualmente una pieza recalculan métricas. Los avisos, campos y método se localizan en 14 catálogos con 978 claves alineadas. Suite del motor: 4 archivos, 11 pruebas aprobadas; build web de producción actualizado genera 188 rutas. El modelo es configurable y no un dato certificado del vehículo: no modela fuerzas de transporte, reparto lateral, suspensión, resistencia de embalaje ni límites legales; el método puede devolver la alternativa de menos violaciones cuando no hay una alternativa sin ellas. `PKG-AXLE-AWARE` sigue en progreso hasta validar entradas/resultados de usuario y documentar límites por perfil real.
- 27 nov 2026: el benchmark del motor ya recorre los 40 casos `REF-*`; antes `.slice(0, 12)` omitía los 28 restantes, incluidos los fixtures de Max Volume v2 y Axle Aware. Los 40 planes pasaron el verificador independiente; `pnpm --filter @cbm/packing-engine test` terminó con 4 archivos y 7 pruebas aprobadas. Esto comprueba geometría/verificación de los fixtures, pero no demuestra optimalidad de Max Volume v2 ni balance de ejes porque esos casos no registran resultado de CBM3 ni límites certificados de eje.
- 27 nov 2026: comprobación HTTP en el build de producción de 176 rutas de producto enumeradas desde artículos, guías, equipos, herramientas y páginas principales: 176/176 respondieron 200 tras seguir redirecciones. El rastreo desde la portada recorrió 87 rutas enlazadas sin destinos rotos. Las plantillas XLSX/CSV, compartir, auth, escenarios de transporte y escenarios de tarifas respondieron 200; `/api/pack` rechaza GET con 405 porque admite POST. `/api/projects` devolvió 503 porque este entorno no tiene `DATABASE_URL` y `SESSION_SECRET`; el dashboard reconoce `configured:false` y conserva proyectos locales, pero sincronización/autenticación en nube requiere esas variables.
