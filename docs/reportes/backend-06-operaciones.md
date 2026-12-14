# Reporte de entrega — backend/06 Operaciones

> **Agente:** `backend/06` Operaciones · **Fecha:** 14/12/2026 · **Rama:** `backend-pablo`
> **Contrato publicado:** `docs/contratos/postgres.md` §14.3 (estrategia de bloqueo, consultas principales y tarea de vencimientos).
> **Entorno:** PostgreSQL 16 en Docker (`zapateria-db-postgres-1`, puerto 55433, de backend/03), base de pruebas `zapateria_pruebas`. Node v26.

---

## 1. Resumen

| Criterio de aceptación | Estado | Evidencia |
|---|---|---|
| Las pruebas de contrato de los seis repositorios pasan contra PostgreSQL | ✅ 10/10 | `folios` 2, `ventasAnticipos` 2, `apartadosTraspasos` 2, `movimientos` 1 y `unidadDeTrabajo` 3 (esta última esperaba a 05 y 06). La suite oficial pasa de 18/33 a **28/33**. Las 5 que faltan son todas `No implementado` de 08 (`operaciones`, 3) y 07 (`informes`, 2) |
| Escenarios 6, 7, 8, 9, 12, 13 y 14 pasan en modo PostgreSQL (API) | ✅ con una salvedad | Las suites de API y de casos de uso del frontend corren **sin cambios** contra PostgreSQL: 75/75 (§3.2). **Salvedad:** la venta y las acciones con `idOperacion` necesitan `repos.operaciones` (08), y el último paso de los escenarios 8 y 12 lee `informes` (07). Para esas dos piezas se usan sustitutos **solo en pruebas** (E06-6) |
| Folios consecutivos sin repetidos bajo concurrencia | ✅ | 20 ventas en paralelo en dos instancias (20 conexiones): V-000001…V-000020 exactos. Una venta rechazada no consume folio |
| Ninguna prueba de concurrencia deja existencias negativas, pares separados dos veces ni traspasos recibidos dos veces | ✅ | 16 pruebas en `operaciones.test.js` (§3.3). Cada defensa se comprobó quitándola: la prueba correspondiente falla (§3.4) |
| La tarea de vencimientos es idempotente y segura con varias instancias | ✅ | Dos instancias a la vez: una corre y la otra omite la vuelta (`pg_try_advisory_lock`). La siguiente vuelta no vence nada. Además, aun sin la tarea, dos revisiones simultáneas devuelven los pares una sola vez |

| Suite | Antes | Después |
|---|---|---|
| `npm run test:contratos:postgres` (oficial, 33) | 18/33 | **28/33** (faltan solo 07 y 08) |
| `pruebas/postgres/operaciones.test.js` (nueva) | — | ✅ **16/16** |
| `pruebas/postgres/operaciones-api.test.js` (nueva): suites del frontend de apartados, punto de venta, traspasos y movimientos, sin cambios | — | ✅ **75/75** |
| `pruebas/postgres/crud-api.test.js` (05) | 22/25 | **24/25**. Las 2 que esperaban `repos.apartados` ya pasan. La que queda es D05-6 (401/403 de 04) |
| `pruebas/postgres/crud.test.js` (05) | 24/24 | ✅ 24/24, ahora con `movimientos` y `ventas` reales (los sustitutos de 05 se apagaron solos) |
| `pruebas/postgres/autenticacion.test.js` (04) | 25/25 | 25/25 en 3 de 6 corridas. En las otras 3 falló una prueba de 04 que no depende de 06 (S-06-5) |
| `npm run test:infra:postgres` (02) | 35/35 | ✅ 35/35 |
| `npm test` (sin base) | 414 | ✅ 414/414 (incluida `capas.test.js`) |

## 2. Repositorios implementados

| Archivo | Puerto (métodos) | Estrategia |
|---|---|---|
| `repositorios/folios.js` | `RepositorioFolios` (2) | `INSERT … ON CONFLICT (tipo) DO UPDATE SET ultimo = ultimo + 1 RETURNING ultimo`: el `UPDATE` de §7, y crea la fila si faltara. El bloqueo de la fila serializa a los concurrentes y el `ROLLBACK` devuelve el número |
| `repositorios/ventas.js` | `RepositorioVentas` (4) | Venta y partidas en **una** sentencia (CTE + `unnest … WITH ORDINALITY`). Las lecturas usan una consulta con `json_agg`, sin N+1. Más reciente primero con folio numérico. `uuid` en minúsculas |
| `repositorios/anticipos.js` | `RepositorioAnticipos` (2) | `INSERT … RETURNING`. `listar` por periodo (`hasta` exclusivo), sucursales y folio del apartado |
| `repositorios/apartados.js` | `RepositorioApartados` (4) | Dentro de una unidad: **bloquear y después leer** en dos sentencias, `listar` bloquea en orden de folio y toma un bloqueo consultivo por cliente. `actualizar` y `crear` son una sola sentencia con el historial (§4) |
| `repositorios/traspasos.js` | `RepositorioTraspasos` (4) | `obtener` con `FOR UPDATE`. `actualizar` a un estado final solo si sigue `En tránsito`; si no, 409 "Este traspaso ya fue <estado>." |
| `repositorios/movimientos.js` | `RepositorioMovimientos` (3) | Solo `registrar`. Total y página en **una** consulta (`count` + `LATERAL … LIMIT/OFFSET`). Los filtros imposibles (`'abc'`, tipo desconocido) dan lista vacía sin consultar, como el simulado |
| `src/infraestructura/tareas/vencimientos.js` | tarea | `pg_try_advisory_lock` en una conexión propia del pool. Ejecuta el caso de uso inyectado y registra cuántos apartados venció y cuántos clientes bloqueó |

Todas las consultas son parametrizadas y pasan por `_comun.js`, que traduce los errores. Los repositorios devuelven entidades `normalizar*` congeladas y tienen exactamente los métodos de `METODOS` (`forma` pasa). Las sentencias principales están en `postgres.md` §14.3.

## 3. Pruebas

### 3.1 Contrato (`npm run test:contratos:postgres`)

28/33. Pasan las 10 de 06, más las 3 de `unidadDeTrabajo` que esperaban a 05 y 06: confirmar todo, revertir todo (existencias, folios, movimientos y ventas) y dos unidades por el último par.

### 3.2 Escenarios por API (`operaciones-api.test.js`, 75/75)

Igual que hizo 05 con `crud-api.test.js`: `mock.module` cambia `crearContenedorDePrueba` por un contenedor PostgreSQL sobre la base de pruebas. Las suites del frontend corren **sin cambiar una línea**.

| Suite (sin cambios) | Escenarios y contenido |
|---|---|
| `pruebas/api/apartados` (8) | **6, 7, 8** (apartar, duplicado, WhatsApp, confirmar, anticipo bajo rechazado y luego el sugerido con `Salida`, entrega por el saldo en el corte) · **9** (vencer en simulación dos confirmados bloquea al cliente, no puede apartar, el admin desbloquea) · permisos, F4, producción, P4, P5, K4 |
| `pruebas/api/punto-de-venta` (7) | **12** (venta de 2 modelos, folio consecutivo, movimientos, `GET /ventas`) · **13** (dos peticiones HTTP simultáneas por el último par: 201 y 409 M-VE-02, existencia 0) · idempotencia por `idOperacion`, errores, K3 |
| `pruebas/api/traspasos` (6) | **14** (envío, El Inge no recibe 403, Her-Vaz recibe y suma, otro cancelado regresa) · F9, permisos, `GET /movimientos` con filtros y páginas, K5, K6 |
| Casos de uso: `unitarias/apartados`, `punto-de-venta`, `traspasos`, `movimientos` (54) | Lo mismo a nivel de caso de uso, más: 20 ventas sobre 5 pares, dos envíos por los últimos pares, invariante de pares en tránsito, vencimiento con el reloj (31 y 61 días), paginación de 50 |

**Salvedad (E06-6).** La venta y las acciones con `idOperacion` pasan por `ejecutarIdempotente`, que usa `repos.operaciones` (08). La prueba usa un sustituto sobre la tabla real `operaciones`. El paso final de los escenarios 8 y 12 lee `informes.corteDeCaja` y `totalesVentas` (07), que se calculan con **las mismas funciones del dominio que el simulado**, aplicadas a `ventas.listar` y `anticipos.listar` reales de 06. Así se comprueba que los datos de 06 son los correctos, pero **no** el SQL de 07. Los dos sustitutos viven en `pruebas/postgres/apoyo-operaciones.js` y se apagan solos cuando existan los archivos de 08 y 07.

### 3.3 Concurrencia (`operaciones.test.js`, 16/16)

Usan los **casos de uso reales** y, donde importa, **dos instancias**: dos pools distintos sobre la misma base, como dos servidores, así que las transacciones corren en conexiones paralelas de verdad. Se comprueban invariantes, no quién gana.

| Prueba | Resultado |
|---|---|
| 2 ventas del último par (dos instancias) | 1 venta y 1 M-VE-02. Existencia 0, `min(pares) ≥ 0`. Solo existe V-000001, el contador queda en 1 y hay un solo movimiento `Venta` |
| 20 ventas en paralelo (10 por instancia) | V-000001…V-000020 sin huecos ni repetidos. El contador queda en 20, salen 20 pares y hay 20 movimientos. Las fechas quedan en el orden de los folios |
| 2 tickets con las mismas partidas en orden inverso (6 rondas) | Los 12 se aplican, sin negativos (ver §4.3) |
| Venta de 2 partidas donde la segunda no alcanza | No queda nada: ni la primera partida, ni folio, ni venta, ni movimiento |
| Anticipo y cancelación del mismo apartado a la vez (8 rondas) | La existencia vuelve siempre a la inicial. Si ganó el anticipo: 1 `Salida`, 1 `Entrada`, 1 anticipo y **el historial tiene las dos acciones**. Si ganó la cancelación: el anticipo recibe M-AP-07 y no queda nada. En una corrida ganó el anticipo 7 veces y la cancelación 1 |
| La misma solicitud enviada 5 veces a la vez (dos instancias) | Un solo folio (AP-000001). Las otras 4 responden `duplicado: true` |
| 3 revisiones de vencimientos a la vez con el reloj +31 días, **sin** el bloqueo de la tarea | Solo una vence el apartado. Los pares regresan una vez, hay 1 `Entrada` "Apartado vencido", 1 incumplimiento y 1 entrada de historial |
| `obtener` espera el bloqueo de otra unidad (secuencia controlada) | Espera de verdad y después ve el historial confirmado. La segunda escritura conserva la entrada de la primera |
| `listar` de vivos espera a una unidad que cancela | Devuelve `[]`: reevalúa el estado después de esperar |
| 2 recepciones del mismo traspaso | 1 exitosa y 1 con 409 "Este traspaso ya fue recibido.". Suma una vez y hay 1 movimiento de recepción |
| Recepción y cancelación a la vez (4 rondas) | Gana una sola y queda una sola firma final. Los pares totales (sucursales + en tránsito) no cambian |
| Segundo cambio a estado final directo en el repositorio | 409 sin tocar la fila. Un folio inexistente da `no_encontrado` |
| Movimientos | `UPDATE` y `DELETE` rechazados por la base. Una página fuera de rango conserva `total`. `sucursalId: 'abc'` y `tipo: 'Robo'` dan lista vacía |

### 3.4 Las pruebas detectan los errores que buscan

Se quitó cada defensa por separado y se volvió a correr su prueba:

| Defensa quitada | Prueba que falla |
|---|---|
| `obtener` en una sola sentencia `… FOR UPDATE` (sin el paso de bloqueo previo) | "quien espera ve el historial confirmado" |
| Sin el bloqueo consultivo por cliente | "la misma solicitud 5 veces" (crea más de un folio) |
| `listar` sin bloquear dentro de la unidad | "dos revisiones de vencimientos" y "listar reevalúa el filtro" (3 de 3 corridas) |
| Sin la condición `AND estado = 'En tránsito'` | "segundo cambio a estado final" |
| `registrarVenta` sin ordenar los descuentos | Sigue pasando gracias al reintento, pero PostgreSQL registró **17 interbloqueos en 18 rondas**. Con el orden: **0** (§4.3) |

Se restauraron los archivos y la suite volvió a 16/16.

### 3.5 Tarea de vencimientos con el reloj del contenedor adelantado

| Prueba | Resultado |
|---|---|
| Dos instancias ejecutan la tarea a la vez. La revisión tarda 300 ms para que coincidan; reloj +31 días; dos apartados confirmados de `cliente1` | Una tiene `ejecutada: true` y la otra `false`. Vence los 2 apartados y bloquea al cliente. Registra `[vencimientos] 2 apartado(s) vencido(s) (AP-000001, AP-000002), 1 cliente(s) bloqueado(s).` y `… otra instancia está revisando …` |
| Siguiente vuelta | `vencidos: []` y `bloqueados: []`. Siguen siendo 2 incumplimientos (idempotente). No queda ningún bloqueo consultivo en `pg_locks` |
| La revisión lanza un error | El bloqueo se suelta y la siguiente vuelta corre |
| `presentacion/modulos/apartados/tareas.js` | `alIniciar: true`, cada hora. Ejecuta por medio de `contenedor.tareas.vencimientos` |
| Servidor real (`MODO_DATOS=postgres`, sobre la base de pruebas) | Al arrancar escribe `[vencimientos] 0 apartado(s) vencido(s), 0 cliente(s) bloqueado(s).` y `Tareas programadas: apartados:revisar-vencimientos` |

## 4. Hallazgos y cómo se resolvieron

### 4.1 Historial perdido entre dos acciones simultáneas sobre el mismo apartado

En READ COMMITTED, un `SELECT … FOR UPDATE` que esperó un bloqueo devuelve la fila nueva de `apartados`, pero **la subconsulta del historial conserva la foto de antes de esperar**. Los casos de uso escriben `historial: [...apartado.historial, nueva]`, así que la segunda acción (por ejemplo, cancelar después de un anticipo) borraba la entrada de la primera. **Resolución:** dentro de una unidad, primero se bloquea (`SELECT folio … FOR UPDATE`) y después se lee en una sentencia nueva. Lo prueban "quien espera lee lo confirmado" y las 8 rondas de anticipo contra cancelación.

### 4.2 Vencimientos y solicitudes duplicadas sin bloqueo

`vencerPendientes` lee los vivos con `apartados.listar` y los actualiza sin volver a leer cada uno con bloqueo. La revisión corre también "antes de leer apartados o clientes", así que dos peticiones a la vez podían devolver los pares de un mismo apartado **dos veces**. `solicitarApartado` revisa el duplicado (6.8) con `listar({ clienteId })`, y dos envíos a la vez podían crear dos folios. **Resolución en el repositorio, sin cambiar los casos de uso:**
- `listar` dentro de una unidad bloquea las filas en orden de folio y PostgreSQL reevalúa el filtro.
- Con `clienteId`, toma además `pg_advisory_xact_lock(0x4150, clienteId)`.

### 4.3 Interbloqueo entre tickets con partidas en distinto orden

`registrarVenta` descontaba en el orden del ticket. Dos tickets [A, B] y [B, A] se interbloqueaban (40P01) en 17 de 18 rondas. Solo el reintento único de la unidad de trabajo las salvaba; un segundo interbloqueo en el reintento habría dado un 500. **Resolución:** el caso de uso descuenta en orden (sku, talla) y la venta conserva el orden del ticket. Es una línea en `registrar-venta.js`, de frontend/10 (E06-8). Ahora hay 0 interbloqueos.

### 4.4 Orden de bloqueo documentado en §7

`postgres.md` §7 dice "apartado/traspaso → folios → existencias". Los casos de uso hacen **existencias → folio** (venta, entrega, envío), y lo hacen de forma consistente, así que no hay ciclo. §14.3 documenta el orden real. Se pide a 02 corregir §7 (S-06-1).

## 5. Decisiones y desviaciones

| # | Decisión | Por qué |
|---|---|---|
| E06-1 | Sin `listarPorVencer` ni `FOR UPDATE SKIP LOCKED` | DB-01: el puerto no tiene ese método y `revisarVencimientos` usa `listar({ estados })`. Se cumple el mismo objetivo (que dos procesos no venzan el mismo apartado) con el bloqueo y la reevaluación de `listar` (§4.2) y con el bloqueo consultivo de la tarea. `SKIP LOCKED` en un `listar` genérico escondería apartados vivos a la revisión de duplicados. La consulta usa `estado = ANY(…)`, que puede usar el índice `(estado, fecha_limite)` |
| E06-2 | Movimientos paginados con `limite`/`desplazamiento`, no con cursor `(fecha, id)` | Lo define el puerto y lo usa K6 (página N de 50, con `total` y `hayMas`). El orden sí usa `movimientos_fecha_id_idx`. Si se necesitara cursor, hace falta cambiar el puerto |
| E06-3 | `movimientos.registrar` inserta uno por llamada | Es el método del puerto. `registrarMovimientos` del servicio común los inserta en la misma unidad |
| E06-4 | "Buscar duplicado vivo" y "conteo en tránsito" no son métodos del repositorio | Los calculan el dominio (`buscarDuplicado`) y el caso de uso (`listarTraspasos`) sobre `listar`. El repositorio garantiza la unicidad con el bloqueo por cliente |
| E06-5 | La tarea recibe el caso de uso como función y llega por `contenedor.tareas.vencimientos` | `capas.test.js` no deja que la infraestructura importe casos de uso ni que la presentación importe la infraestructura. La regla no se reescribe: se llama a `revisarVencimientos` |
| E06-6 | Sustitutos **solo en pruebas** de `repos.operaciones` (08) y de `informes.totalesVentas`/`corteDeCaja` (07) | Mismo criterio que E04-7 y E05-6. Sin ellos no se pueden ejecutar los escenarios 8, 12 y 13 ni las acciones idempotentes. Se apagan solos |
| E06-7 | `id_operacion` es `uuid` (DB-08). `ventas.crear` con un texto que no es UUID da error de validación (22P02); el simulado lo acepta | Los casos de uso validan el UUID antes (`ejecutarIdempotente`). `buscarPorIdOperacion` devuelve `null` sin consultar. La columna `anticipos.id_operacion` no se usa porque la entidad no la tiene |
| E06-8 | **Cambios fuera de los archivos de 06**, mínimos y señalados en el código | `src/infraestructura/postgres/index.js` (02): `tareas` en lo que devuelve. `src/configuracion/contenedor.js`: `tareas` en el contenedor; el simulado recibe el ejecutor sin bloqueo. `src/presentacion/modulos/apartados/tareas.js` (frontend/07): usa `contenedor.tareas.vencimientos` y, si no existe, se comporta como antes. `src/aplicacion/casos-uso/punto-de-venta/registrar-venta.js` (frontend/10): descuentos en orden (sku, talla) (§4.3). `npm test` sigue en 414/414 |
| E06-9 | Archivos de pruebas en `pruebas/postgres/` (territorio de 10) | Igual que 04 y 05 (E05-7). Se pide a 10 que los adopte |

## 6. Solicitudes y avisos

- **S-06-1 (02):**
  - En `postgres.md` v1.1, marcar ✅ las filas de 06 en §1 y §13.
  - Corregir el orden de §7 a "apartado/traspaso → existencias (sku, sucursal, talla) → folios" (§4.4).
  - Agregar `tareas` a la forma de `crearInfraestructura` (§2 y comentario de `index.js`) y al typedef `Contenedor` de `puertos/index.js`.
  - Se escribió §14.3 directamente, como 04 y 05.
- **S-06-2 (frontend/10):** revisar el cambio de una línea en `registrar-venta.js` (§4.3). Si la sincronización llegara a descontar en otro camino, que use el mismo orden.
- **S-06-3 (frontend/07):** revisar el cambio en `apartados/tareas.js`. Observación: `revisarVencimientos` corre antes de cada lectura de apartados o clientes y lee **todos** los vivos con su historial. Con muchos apartados convendría un método del puerto que traiga solo los vencidos (`fecha_limite < ahora`, índice `(estado, fecha_limite)`). 06 lo implementa en cuanto exista en el puerto.
- **S-06-4 (frontend/02, dueño de `package.json`):** agregar los scripts:
  - `"test:operaciones:postgres": "node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/operaciones.test.js"`
  - `"test:operaciones-api:postgres": "node --experimental-test-module-mocks --import dotenv/config --test --test-concurrency=1 pruebas/postgres/operaciones-api.test.js"`
- **S-06-5 (04):** "los inicios correctos no cuentan (decrement)…" de `autenticacion.test.js` falló en 3 de 6 corridas (24/25). Consulta `limites_intentos` justo después de la respuesta, y `express-rate-limit` hace el `decrement` de `skipSuccessfulRequests` después de responder. Es una carrera de la prueba, no de 06. Sugerencia: esperar a que la fila llegue a 0 (sondeo corto) antes de afirmar.
- **07 / 08:** al entregar `consultas/informes.js` y `repositorios/operaciones.js`, `apoyo-operaciones.js` usa los reales sin cambios. Volver a correr `operaciones-api.test.js`.
- **05:** `docs/reportes/backend-05-crud.md` §4 conserva el marcador `RESULTADOS_RENDIMIENTO` sin reemplazar.
- **10 / 11:** no existe `.env`. Las pruebas se corrieron con `DATABASE_URL_PRUEBAS=postgres://zapateria:…@localhost:55433/zapateria_pruebas` en la terminal.

## 7. Archivos

| Archivo | Estado |
|---|---|
| `src/infraestructura/postgres/repositorios/folios.js` · `ventas.js` · `anticipos.js` · `apartados.js` · `traspasos.js` · `movimientos.js` | Nuevos |
| `src/infraestructura/tareas/vencimientos.js` | Nuevo |
| `src/infraestructura/postgres/index.js` · `src/configuracion/contenedor.js` · `src/presentacion/modulos/apartados/tareas.js` · `src/aplicacion/casos-uso/punto-de-venta/registrar-venta.js` | Cambios mínimos (E06-8) |
| `pruebas/postgres/operaciones.test.js` · `operaciones-api.test.js` · `apoyo-operaciones.js` | Nuevos |
| `docs/contratos/postgres.md` §14.3 | Escrita |
| `docs/reportes/backend-06-operaciones.md` | Este reporte |
