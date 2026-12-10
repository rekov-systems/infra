# Estado del motor de carga

## Comportamiento disponible

- Rotación horizontal, fija y 3D; las cajas usan solo orientaciones permitidas y los cilindros conservan su sección circular para colisiones.
- Espacios resueltos con puertas, obstáculos, pasos de rueda, payload, apilado, soporte rígido PRO, grupos y reglas de parada.
- Métodos visibles en `SHIPPED_PACKING_METHODS`: Max Volume, Best Balance, Easy Loading, Stability First, Route First, Deeper Search, PRO Optimization y Layer Build.
- Max Volume v2 explora estrategias de colocación y desempates con prioridad por volumen. Sequence Feasible ordena las paradas y prefiere los candidatos sin el conflicto detectado en el mismo carril. Ambos continúan ocultos hasta demostrar más paridad con resultados de referencia.
- La colocación pasa por el verificador independiente; las tareas principales, búsqueda FCL y comparación de métodos se pueden cancelar mediante workers.
- Best Fit marítimo considera volumen, payload y compatibilidad dimensional individual, pero no comprueba por sí mismo que el pedido completo quepa junto.

## Límites que no se deben presentar como validación

- El modelo opcional `axle_aware` permite dos apoyos longitudinales, cargas base medidas y límites por grupo. Calcula reacciones estáticas y muestra carga/límite; evalúa cada contenedor por separado. Si no hay modelo o faltan pesos, devuelve Max Volume con advertencia. Es una aproximación estática: no modela fuerzas de transporte, distribución lateral, suspensión, resistencia del embalaje ni límites legales; si ninguna alternativa cumple, informa el conflicto y conserva la alternativa con menos violaciones, no certifica una carga válida.
- Sequence Feasible detecta conflictos de descarga en el mismo carril para perfiles de carretera y mar. No valida una trayectoria 3D libre, maniobras de montacargas ni acceso operacional.
- Ningún resultado certifica resistencia de embalaje, sujeción, fuerzas de transporte, VGM ni cumplimiento legal. Los perfiles de equipo y límites configurados deben contrastarse con el equipo real.
- Max Volume v2, Sequence Feasible y Best Fit marítimo aún carecen de suficientes resultados CBM3 verificados para mostrarse como métodos equivalentes.

## Evidencia reciente

- `pnpm --filter @cbm/packing-engine test`: 4 archivos y 10 pruebas; incluye 40 fixtures revisados por el verificador independiente, además de checks de búsqueda y descarga.
- `pnpm --filter @cbm/web build`: compilación, tipos y 188 rutas generadas.
- Revisión del inventario completo y límites: `docs/cbm3-audit.md` y `docs/parity/ledger.csv`.
