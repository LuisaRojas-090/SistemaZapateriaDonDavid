# Plan del backend — Zapatería Don David (etapa B: PostgreSQL)

> **Dueño:** agente `backend/01` Orquestador · **Fecha:** 14/12/2026 · **Rama:** `backend-pablo` · **Base:** `c4d4cc8` (PR #7, entrega del frontend)
> **Entradas leídas:** `docs/reportes/entrega-a-backend.md`, `docs/contratos/**` (README, puertos, api, openapi, guardias, CAMBIOS), `pruebas/contratos/**` (13 suites, 33 pruebas), `src/configuracion/contenedor.js`, `src/aplicacion/puertos/**`, `docs/especificacion-funcional.md` (§1–3, 5, 6, 11, 12, 14, 15), `docs/plan.md` (§3, §5, §5.1, §8, §9), `agents/backend/01` a `11`.
> **Regla de oro:** las mismas 33 pruebas de contrato pasan con el simulado y con PostgreSQL. Si la definición de un agente y el puerto no coinciden, **gana el puerto** (`src/aplicacion/puertos/` + `pruebas/contratos/`); ver §6.

---

## 1. Objetivo y alcance

Que `MODO_DATOS=postgres` arranque la aplicación con el **mismo objeto** que entrega el modo simulado y que todo lo validado por QA del frontend (23/23 escenarios, 414 pruebas) siga funcionando sobre PostgreSQL 16, con sesiones persistentes, seguridad endurecida, sincronización idempotente, pruebas de backend y despliegue con un solo comando.

**No se edita** `src/dominio`, `src/aplicacion`, `src/presentacion` (salvo los archivos asignados abajo), vistas, pantallas ni pruebas del frontend. Cualquier cambio a esos archivos se pide al orquestador del frontend (§7) y se anota en `docs/contratos/CAMBIOS.md`.

Stack (especificación §2 y `agents/backend/01`): Node 20 + Express 4 (mismo proceso), PostgreSQL 16 con `pg` sin ORM, `bcrypt` costo 12, `express-session` + `connect-pg-simple`, `helmet`, `express-rate-limit`, `multer`, `dotenv`, migraciones SQL con ejecutor propio, Docker y Docker Compose. Dependencias nuevas: solo `pg` y `connect-pg-simple` (aprobadas, D-10/D-14); cualquier otra requiere decisión en `docs/decisiones.md` § Backend.

---

## 2. Inventario: puertos y métodos a implementar

Fuente: `METODOS` de cada archivo de `src/aplicacion/puertos/` y `faltantes()` de `puertos/index.js`. El contenedor **no arranca** si falta uno solo de estos métodos.

**Total: 14 repositorios con 50 métodos + `almacenFotos` (2) + `unidadDeTrabajo` (1) = 53 métodos**, más 3 piezas de infraestructura (`almacenSesiones`, `verificarConexion`, `cerrar`).

### 2.1 Repositorios (`repos`)

| # | Puerto | Métodos (firma del puerto) | Garantías que exige el contrato | Archivo PostgreSQL | Agente |
|---|---|---|---|---|---|
| 1 | `sucursales` | `listar({activas})`, `obtener(id)`, `buscarPorNombre(nombre)`, `crear(datos)`, `actualizar(id, cambios)` | Nombre único sin distinguir mayúsculas **ni espacios extra** → `ErrorConflicto` `campos.nombre` (M-SU-02), también al renombrar; principal primero; inexistente → `ErrorNoEncontrado` | `repositorios/sucursales.js` | **05** |
| 2 | `usuarios` | `listar({roles, sucursalId, activo})`, `obtener(id)`, `buscarPorUsuario(usuario)`, `crear(datos)`, `actualizar(id, cambios)` | `usuario` único global sin distinguir mayúsculas → `campos.usuario` (M-AUT-03); `actualizar` no cambia `id` ni `usuario`; orden por nombre; **devuelve `hashContrasena`** (lo quita el caso de uso con `usuarioPublico`) | `repositorios/usuarios.js` | **04** |
| 3 | `clientes` | `listar()`, `obtener(usuarioId)`, `crear(datos)`, `actualizar(usuarioId, cambios)` | Uno por usuario existente; `incumplimientos` como lista de folios; `incumplimientosBase` | `repositorios/clientes.js` | **04** |
| 4 | `productos` | `listar({skus})`, `obtener(sku)`, `crear(datos)`, `actualizar(sku, cambios)` | SKU único (mayúsculas) → `campos.sku`; `actualizar` no cambia el SKU; orden por SKU; `tallas` y `fotos` (4 ranuras) armadas desde `existencias` y `fotos_producto` | `repositorios/productos.js` | **05** |
| 5 | `existencias` | `listar({sku, skus, sucursalId, sucursalIds, conPares})`, `obtener(sku, sucursalId, talla)`, `fijar(sku, sucursalId, talla, pares)`, `sumar(…, pares)`, `descontar(…, pares)` | **`descontar` atómico** (`UPDATE … WHERE pares >= $n RETURNING`); si no alcanza → `ErrorConflicto` con `datos.disponibles` y no cambia nada; dos descuentos simultáneos del último par → uno falla; nunca negativos; `fijar(…, 0)` conserva la fila; orden sku, sucursal, talla | `repositorios/existencias.js` | **05** |
| 6 | `ventas` | `crear(venta)`, `obtener(folio)`, `buscarPorIdOperacion(id)`, `listar({desde, hasta, sucursalIds, origen})` | Folio e `idOperacion` únicos; partidas en la misma escritura; más reciente primero; `listar` sin N+1 (`json_agg`) | `repositorios/ventas.js` | **06** |
| 7 | `anticipos` | `crear(datos)`, `listar({desde, hasta, sucursalIds, apartadoFolio})` | Id asignado por la base; `desde` inclusivo, `hasta` exclusivo | `repositorios/anticipos.js` | **06** |
| 8 | `apartados` | `crear(apartado)`, `obtener(folio)`, `actualizar(folio, cambios)`, `listar({clienteId, sucursalIds, estados})` | Folio único; `historial` se **reemplaza completo** en `actualizar`; más reciente primero; dentro de la unidad de trabajo `obtener` bloquea la fila (§6, DB-06) | `repositorios/apartados.js` | **06** |
| 9 | `traspasos` | `crear(traspaso)`, `obtener(folio)`, `actualizar(folio, cambios)`, `listar({sucursalIds, estado})` | `sucursalIds` coincide con origen **o** destino; folio descendente; `obtener` bloquea dentro de la unidad de trabajo | `repositorios/traspasos.js` | **06** |
| 10 | `movimientos` | `registrar(datos)`, `listar({sucursalId, usuarioId, tipo, desde, hasta, limite, desplazamiento})` → `{elementos, total}`, `listarAutores()` | **Solo inserción** (no existen `actualizar` ni `eliminar`; disparador en la base); `sucursalId` coincide con origen o destino; fecha e id descendentes | `repositorios/movimientos.js` | **06** |
| 11 | `operaciones` | `obtener(idOperacion)`, `registrar(operacion)` | `idOperacion` único **sin distinguir mayúsculas**; no se sobrescribe; misma operación dos veces → se aplica una; rechazada se guarda y no deja cambios | `repositorios/operaciones.js` | **08** |
| 12 | `folios` | `siguiente('V'\|'AP'\|'T')`, `actual(tipo)` | Consecutivos por tipo; 20 peticiones simultáneas sin repetir ni saltar; **se revierten** si la unidad de trabajo falla | `repositorios/folios.js` | **06** |
| 13 | `informes` | `totalesVentas(f)`, `rankingProductos({limite, …f})`, `corteDeCaja(f)`, `paresEnApartado({sucursalIds, ahora})`, `stockCritico({sucursalIds})` | Mismos resultados que `dominio/reglas-negocio/informes.js`; corte con concepto `Venta`/`Anticipo`; ranking pares desc, importe desc, sku; stock crítico 1–3 pares por modelo-sucursal; `sucursalIds` nulo = todas | `consultas/informes.js` | **07** |
| 14 | `sesiones` | `revocarDeUsuario(usuarioId)` → número | Devuelve cuántas sesiones borró (simulado: 0) | `repositorios/sesiones.js` | **04** |

### 2.2 Otros puertos e infraestructura del contenedor

| Pieza | Forma | Garantías | Archivo | Agente |
|---|---|---|---|---|
| `unidadDeTrabajo` | `ejecutar(async (repos) => resultado)` | Todo o nada (existencias, folios, movimientos…); dos unidades concurrentes no ven cambios a medias; **una unidad anidada reutiliza la externa** y se revierte con ella; reintento único ante `40001`/`40P01` | `src/infraestructura/postgres/unidad-de-trabajo.js` | **02** |
| `almacenFotos` | `guardar({sku, ranura, contenido, tipoMime})` → URL `/fotos/<archivo>`; `eliminar(url)` | Ignora URLs ajenas; no sale de `RUTA_FOTOS`; registra la ruta en `fotos_producto` | `src/infraestructura/postgres/almacen-fotos.js` | **05** |
| `almacenSesiones` | store de `express-session` | `connect-pg-simple` sobre el pool, tabla `sesiones`, limpieza cada 15 min | `src/infraestructura/postgres/almacen-sesiones.js` (lo carga `index.js` por convención; DB-17) | **04** |
| `almacenLimites` | store de `express-rate-limit` | Contadores de intentos en PostgreSQL (`0008_limites_intentos.sql`); sobrevive reinicios | `src/infraestructura/postgres/almacen-limites.js` (lo expone `index.js`; el contenedor lo pasa a `limitadores.js` por inyección; DB-17, SC-08) | **04** |
| `verificarConexion()` | `Promise<boolean>` | `SELECT 1`; lo usa `GET /api/v1/salud` | `pool.js` | **02** |
| `cerrar()` | `Promise<void>` | `pool.end()`; detiene la limpieza de sesiones | `pool.js` / `index.js` | **02** |
| `crearInfraestructura(config)` | `{ repos (14), unidadDeTrabajo, almacenFotos, almacenSesiones, modo: 'postgres', verificarConexion, cerrar }` | Recibe `{ databaseUrl, rutaFotos, rutaSemilla, contrasenaSemilla, entorno }` (contenedor.js) | `src/infraestructura/postgres/index.js` | **02** |

### 2.3 Pruebas de contrato → agente que las hace pasar

`pruebas/contratos/ejecutar-contrato.js` ejecuta 13 suites (33 pruebas). Cada prueba crea una infraestructura **nueva con la semilla** → el reinicio de la base de pruebas debe tardar < 1 s (DB-09).

| Suite | Pruebas | Qué demuestra | Agente |
|---|---|---|---|
| `forma` | 2 | Implementa todos los métodos · bitácora solo inserción | 02 (pasa al final de la fase 3) · 06 (bitácora) |
| `sucursales` | 3 | Semilla de 3, nombre único, actualizar/filtrar/no encontrado | 05 |
| `usuariosClientes` | 4 | Cuentas semilla temporales, usuario único, listar por rol, clientes | 04 |
| `productos` | 2 | 9 modelos ordenados por SKU, SKU único | 05 |
| `existencias` | 4 | Semilla por (sku, sucursal, talla), descontar atómico, simultáneo, `fijar` 0 | 05 |
| `unidadDeTrabajo` | 4 | Confirma, revierte todo, concurrencia del último par, anidada | 02 (depende de 05 y 06) |
| `folios` | 2 | Consecutivos por tipo, 20 simultáneos | 06 |
| `ventasAnticipos` | 2 | Crear/obtener/listar ventas, anticipos con id y filtros | 06 |
| `apartadosTraspasos` | 2 | Crear/actualizar/listar apartados y traspasos | 06 |
| `movimientos` | 1 | Registrar, orden, filtros y paginación | 06 |
| `operaciones` | 3 | Idempotencia, una sola aplicación, rechazada sin cambios | 08 |
| `informes` | 2 | Totales/ranking/corte, stock crítico y pares en apartado | 07 |
| `sesionesFotos` | 2 | `revocarDeUsuario`, guardar/eliminar foto | 04 (sesiones) · 05 (fotos) |
| **Total** | **33** | | |

---

## 3. Fases

| Fase | Agentes | Condición para iniciar | Cierra cuando |
|---|---|---|---|
| 0 | 01 Orquestador | Entrega del frontend (D-47) | Este plan y el reporte `backend-01` publicados; solicitudes SC-01 a SC-03 enviadas al frontend (§7) |
| 1 | 02 Arquitecto | Fase 0 cerrada; SC-01 (dependencias y scripts) aplicada por frontend/02 | `MODO_DATOS=postgres npm run dev` arranca (repos vacíos que dicen "no implementado" — ver nota); `db:migrar` idempotente; `test:contratos:postgres` corre; `docs/contratos/postgres.md` v1.0 publicado |
| 2 | 03 Base de datos | `postgres.md` publicado | `db:reiniciar` < 10 s con la semilla; totales iguales al simulado; restricciones probadas; `esquema.md` v1.0 con diagrama; `docker-compose.db.yml` |
| 3 | 04 → 05 → 06 → 07 → 08 (en orden; cada uno se revisa antes del siguiente) | Migraciones y semilla aplicadas | Las 33 pruebas de contrato pasan contra PostgreSQL (incluidas `forma` y `unidadDeTrabajo`) |
| 4 | 09 Integración | Todos los repositorios pasan su contrato; API v1.1 registrada (SC-05 / P-02) | App en modo `postgres` con seguridad, CSRF, límites, registro, salud, OpenAPI y apagado ordenado; suite de API completa en modo `postgres` |
| 5 | 10 Pruebas backend | Aplicación ensamblada en modo `postgres` | Contratos + API por rol + escenarios ★ + concurrencia + seguridad + rendimiento + equivalencia; 0 defectos críticos o altos (`B-*.md`) |
| 6 | 11 Despliegue | Pruebas backend sin fallas | `npm run levantar` desde clon limpio < 3 min; respaldo/restauración probados; e2e del frontend (escenarios 1, 10, 12, 19) contra el entorno levantado |
| — | Entrega a `frontend/15` | Comando único funcionando | Reporte final de backend/01 (tabla de agentes, tabla de puertos, contratos, pruebas, comandos y variables) |

**Nota fase 1:** mientras un repositorio no esté implementado, el contenedor real no arranca (`faltantes()` lo detecta). 02 deja stubs que **existen** (pasan `faltantes()`) y lanzan `Error('No implementado: repos.x.y (backend/NN)')`, para que la app arranque y las pruebas de contrato fallen con un mensaje claro.

**Criterios generales para pasar de fase** (agents/backend/01): la aplicación arranca en modo `postgres` sin errores; las pruebas de contrato de los puertos de la fase pasan contra PostgreSQL; `npm test` (modo simulado, 414) sigue en verde; cada agente entregó su reporte `docs/reportes/backend-NN-<nombre>.md`.

### 3.1 Escenarios §15 por agente (nivel API en modo `postgres`)

| Agente | Escenarios | Además |
|---|---|---|
| 04 | 1, 2, 17, 20 | Sesión sobrevive reinicio; límite sobrevive reinicio; desactivar invalida sesión |
| 05 | 4, 10, 11, 16 (API) | Último par simultáneo; catálogo igual al simulado; rendimiento con 2 000 productos |
| 06 | 6, 7, 8, 9, 12, 13, 14 | Concurrencia (último par, anticipo + cancelación, dos recepciones, 20 ventas); tarea de vencimientos |
| 07 | 8 (corte), 18 (CSV con BOM y acentos) | Equivalencia de 300 operaciones; 50 000 ventas |
| 08 | 19 | Reenvío, lote simultáneo, rechazo no detiene el lote |
| 09 | Suite de API completa | CSRF, cabeceras, CSP sin violaciones, salud, apagado |
| 10 | ★ 1, 2, 6–15, 19 | Matriz endpoint × rol, seguridad, rendimiento, equivalencia, recuperación |
| 11 | e2e 1, 10, 12, 19 contra el entorno levantado | Clon limpio, respaldo y restauración |

---

## 4. Encargos por agente

Cada encargo remite a su definición en `agents/backend/NN-*.md`; aquí va solo lo que el orquestador precisa o corrige (las correcciones se justifican en §6).

| Agente | Construye | Consume | Publica | Se verifica con |
|---|---|---|---|---|
| 02 Arquitecto | Pool, unidad de trabajo (anidada y con reintento), traducción de errores, `index.js` con stubs, `db/migrar.js`, `pruebas/contratos/postgres.test.js` (con `test.skip` sin `DATABASE_URL_PRUEBAS`), fábrica de infraestructura de prueba con reinicio rápido | Contenedor, puertos, `dominio/errores.js`, README §5 | `docs/contratos/postgres.md` v1.0 (convenciones, dinero, fechas, bloqueo, plantilla de repositorio, **tabla de puertos de §2 de este plan**) | Sus 4 criterios; prueba de reversión; `npm test` sigue 414/414 |
| 03 Base de datos | Migraciones `0001`–`0007` (+ `0008_limites_intentos.sql` para 04), semilla idéntica, `db/sembrar.js`, `db/reiniciar.js`, `docker-compose.db.yml` | `postgres.md`, §5–7 y §14, `datos-semilla.json` | `docs/contratos/esquema.md` v1.0 (Mermaid) | Sus 4 criterios; conteos iguales al simulado; restricciones que rechazan datos inválidos |
| 04 Autenticación | Repos `usuarios`, `clientes`, `sesiones`; `src/infraestructura/postgres/almacen-sesiones.js` y `almacen-limites.js` (DB-17); `limitadores.js` persistente con el almacén inyectado | Puertos, `guardias.md`, `sesion.js`, esquema | Sección "Autenticación" de `postgres.md` | Suites `usuariosClientes` y `sesiones`; escenarios 1, 2, 17, 20; verificaciones de seguridad |
| 05 CRUD | Repos `sucursales`, `productos`, `existencias`; `almacen-fotos.js`; script de carga en `pruebas/carga/` (coordinado con 10) | Puertos, casos de uso de frontend/06, 08 y 09, esquema | Consultas principales en `postgres.md` | Suites `sucursales`, `productos`, `existencias`, `fotos`; escenarios 4, 10, 11, 16 |
| 06 Operaciones | Repos `folios`, `movimientos`, `ventas`, `anticipos`, `apartados`, `traspasos`; `src/infraestructura/tareas/vencimientos.js` (según SC-03) | Puertos, casos de uso de frontend/07, 10 y 11, existencias de 05 | Estrategia de bloqueo en `postgres.md` | Suites `folios`, `ventasAnticipos`, `apartadosTraspasos`, `movimientos`, `forma` (bitácora); escenarios 6–9, 12–14; concurrencia |
| 07 Dashboard | `consultas/informes.js` (5 métodos del puerto) | Puerto, `frontend-12-dashboard.md`, `rangoPeriodo` del dominio | Consultas en `postgres.md` | Suite `informes`; equivalencia sin diferencias; escenarios 8 y 18; tiempos |
| 08 Sincronización | Repo `operaciones`; limpieza de registros > 90 días (`src/infraestructura/tareas/limpieza-operaciones.js`) | Puerto, `ejecutarIdempotente`, caso de uso de frontend/13 | Estrategia de idempotencia en `postgres.md` | Suite `operaciones`; escenario 19; reenvío y lote simultáneo |
| 09 Integración | `middlewares/seguridad.js`, `registro-peticiones.js`, salud (según SC-04), documentación OpenAPI, apagado ordenado, validación de entorno | `app.js`, `errores.js`, `api.md` v1.1, `openapi.yaml` | `GET /api/v1/openapi.yaml`, `GET /api/v1/docs` | Suite de API en modo `postgres`; CSRF 403; cabeceras; CSP sin violaciones (no repetir D-002) |
| 10 Pruebas | `pruebas/postgres/**`, `pruebas/api-postgres/**`, `pruebas/carga/**`, `npm run test:backend` | Todo lo anterior | `docs/qa/defectos/B-*.md` | Sus 4 criterios; cubre también los huecos P-08 del frontend |
| 11 Despliegue | `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `scripts/**`, `.env.example` completo | Reportes 02–10, `docker-compose.db.yml` | `docs/despliegue.md` | Sus 5 criterios; e2e 1, 10, 12, 19 contra el entorno |

---

## 5. Territorios de archivos

Un archivo tiene un solo dueño. Esta tabla **reemplaza** la de `agents/backend/01-orquestador-backend.md` con los ajustes marcados con ➕ (justificados en §6).

| Agente | Dueño de |
|---|---|
| 01 Orquestador | `docs/plan-backend.md`, sección **Backend** de `docs/decisiones.md` (D-10), `docs/reportes/backend-01-orquestador.md` |
| 02 Arquitecto | `src/infraestructura/postgres/index.js`, `pool.js`, `unidad-de-trabajo.js`, `errores.js`, ➕`src/infraestructura/postgres/repositorios/_comun.js` (plantilla y conversiones centavos/fechas), `db/migrar.js`, ➕`pruebas/contratos/postgres.test.js` (autorizado por README §5), ➕`pruebas/postgres/infra-de-prueba.js` (fábrica que usan los contratos), ➕`pruebas/postgres/infraestructura.test.js` (DB-18), `docs/contratos/postgres.md` (cada agente agrega su sección por pedido a 02). Por autorización puntual: scripts y dependencias de `package.json` (DB-16, ya aplicados) y la línea `DATABASE_URL_PRUEBAS` de `.env.example` (DB-19) |
| 03 Base de datos | `db/migraciones/**`, `db/semillas/**`, `db/sembrar.js`, `db/reiniciar.js`, ➕`docker-compose.db.yml`, `docs/contratos/esquema.md` |
| 04 Autenticación | `src/infraestructura/postgres/repositorios/usuarios.js`, `clientes.js`, ➕`sesiones.js`, ➕`src/infraestructura/postgres/almacen-sesiones.js` (DB-17; **no** `src/seguridad/almacen-sesiones.js`), ➕`src/infraestructura/postgres/almacen-limites.js` (DB-17), `src/seguridad/limitadores.js` (cambio de dueño D-09) |
| 05 CRUD | `src/infraestructura/postgres/repositorios/productos.js`, `existencias.js`, `sucursales.js`, `src/infraestructura/postgres/almacen-fotos.js` |
| 06 Operaciones | `src/infraestructura/postgres/repositorios/ventas.js`, `anticipos.js`, `apartados.js`, `traspasos.js`, `movimientos.js`, `folios.js`, `src/infraestructura/tareas/vencimientos.js` |
| 07 Dashboard | `src/infraestructura/postgres/consultas/informes.js` (implementa `repos.informes`; el puerto ya existe y es de frontend/02) |
| 08 Sincronización | `src/infraestructura/postgres/repositorios/operaciones.js`, ➕`src/infraestructura/tareas/limpieza-operaciones.js` |
| 09 Integración | `src/presentacion/middlewares/seguridad.js`, `registro-peticiones.js`, `src/presentacion/modulos/salud/**` (según SC-04), `src/presentacion/modulos/documentacion/**`; montaje en `src/app.js` **solo con autorización** (D-09) |
| 10 Pruebas | `pruebas/postgres/**` (**excepto** `infra-de-prueba.js` e `infraestructura.test.js`, de 02 por DB-18), `pruebas/api-postgres/**`, `pruebas/carga/**`, `docs/qa/defectos/B-*.md` (D-09) |
| 11 Despliegue | `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `scripts/**`, `docs/despliegue.md`, ➕`.env.example` (cambio de dueño D-09; la línea `DATABASE_URL_PRUEBAS` la agrega 02 por DB-19) |

Cada agente es dueño de su reporte `docs/reportes/backend-NN-<nombre>.md`.

**Archivos del frontend que el backend necesita cambiar** (los aplica su dueño a pedido; §7): `package.json` (dependencias y scripts, frontend/02), `src/app.js` (montaje, frontend/02 o autorización a 09), `src/presentacion/rutas/index.js` (salud y tareas, frontend/02), `src/presentacion/modulos/apartados/tareas.js` (frontend/07), `docs/contratos/api.md` y `openapi.yaml` (v1.1, frontend/02).

---

## 6. Decisiones del orquestador (registradas en `docs/decisiones.md` § Backend)

| ID | Decisión | Motivo |
|---|---|---|
| DB-01 | **El puerto gana** sobre la definición del agente. Los repositorios implementan exactamente los métodos de `METODOS`; no se agregan métodos públicos que el puerto no tiene. | Regla de oro y `faltantes()`; los casos de uso del frontend solo llaman a esos métodos. |
| DB-02 | backend/05: no hay `reemplazar` ni `ponerEnCero`; se implementa **`fijar(sku, sucursalId, talla, pares)`** (crea o actualiza, 0 conserva la fila). Los filtros del catálogo (F6), conteos y "más vendidos" los calculan hoy los casos de uso con el dominio sobre `productos.listar` + `existencias.listar`; 05 **no** los pasa a SQL en esta etapa. Si la medición de rendimiento (< 300 ms con 2 000 productos) falla, 05 lo documenta y el orquestador pide un método nuevo al frontend. | El puerto es `listar/obtener/fijar/sumar/descontar`; mover filtros a SQL cambiaría el contrato. |
| DB-03 | backend/04: `usuarios` **devuelve `hashContrasena`** en todas las lecturas (así lo define el puerto); la garantía "el hash nunca sale en respuestas" se prueba a nivel de API (los casos de uso usan `usuarioPublico`). | El puerto no tiene un método separado de verificación. |
| DB-04 | backend/06: `movimientos.listar` pagina con **`limite` + `desplazamiento`** (devuelve `{elementos, total}`), no por cursor. El índice `(fecha desc, id desc)` sigue siendo obligatorio. | Firma del puerto y de la API (`pagina`, `total`, `hayMas`). |
| DB-05 | backend/06: no hay `listarPorVencer` ni "buscar duplicado vivo"; los casos de uso usan `apartados.listar({ estados, clienteId, sucursalIds })`. El índice `(estado, fecha_limite)` se mantiene. | Puerto de 4 métodos. |
| DB-06 | **Bloqueo:** un repositorio ligado a la transacción (creado por `unidadDeTrabajo.ejecutar`) hace `SELECT … FOR UPDATE` en `apartados.obtener` y `traspasos.obtener`; ligado al pool, lee sin bloquear. `traspasos.actualizar` y `apartados.actualizar` no reescriben reglas de estado. Orden fijo de bloqueo: apartado/traspaso → existencias ordenadas por (sku, sucursal, talla). | Los casos de uso leen y luego actualizan dentro de la unidad de trabajo; el bloqueo debe estar en la lectura. |
| DB-07 | backend/07: el puerto tiene **5 métodos** (`totalesVentas`, `rankingProductos`, `corteDeCaja`, `paresEnApartado`, `stockCritico`). `indicadoresDelDia`, `ventasDelDia`, `accesosDirectos`, `reporteVentas` y el CSV los arman los casos de uso de frontend/12 con esos métodos y con `ventas.listar`. "Hoy" y los periodos salen de `rangoPeriodo` del dominio (D-41, A12-6). | Puerto real; evitar dos definiciones de periodo. |
| DB-08 | backend/08: `limpiarAntiguas(dias)` es función interna de la infraestructura (no del puerto), ejecutada por `src/infraestructura/tareas/limpieza-operaciones.js` con bloqueo consultivo. Unicidad de `idOperacion` sin distinguir mayúsculas: se guarda en minúsculas (`uuid` normalizado) o índice único sobre `lower()`. | El contrato exige insensibilidad a mayúsculas. |
| DB-09 | **Reinicio rápido para contratos:** la fábrica de prueba deja la base con la semilla en < 1 s (p. ej. `TRUNCATE … RESTART IDENTITY CASCADE` + inserción de la semilla precalculada con bcrypt costo 4, como `simulado.test.js`). Las suites corren con una base de pruebas propia (`DATABASE_URL_PRUEBAS`) y sin paralelismo entre archivos. | Cada una de las 33 pruebas crea su infraestructura; `db:reiniciar` (< 10 s) es demasiado lento para eso. |
| DB-10 | Nombres de sucursal: unicidad "sin mayúsculas **ni espacios extra**" con índice único sobre la forma normalizada (`lower(regexp_replace(btrim(nombre), '\s+', ' ', 'g'))`), además de la traducción a M-SU-02. | Contrato `sucursales` (prueba 2). |
| DB-11 | backend/09: la CSP de partida es la **vigente en `src/app.js`** (README §9 + D-43: `style-src` con `'unsafe-inline'`, `connect-src` con Google Fonts). No se aplica la lista de la definición del agente si quita algo de eso. | Evitar regresar D-002 (Alta, ya verificada). |
| DB-12 | Límites de cuerpo: se mantiene 1 MB para JSON y formularios (contrato README §9) y 2 MB para fotos; el límite de 200 KB y 50 operaciones aplica solo a `POST /sincronizacion` (413/400). Cambiar el global a 200 KB requiere decisión con el frontend. | No romper el contrato publicado. |
| DB-13 | Dependencias aprobadas para la etapa B: `pg` y `connect-pg-simple`. Ninguna otra (incluida la extensión `unaccent` o `citext`) sin decisión nueva. | D-10, D-14; §2 de la especificación. |
| DB-14 | Pendientes del equipo humano que afectan al backend se implementan con el valor provisional vigente: **H-2** 3 sucursales (semilla), **H-3** clave IP + usuario, **H-4** días calendario (`rangoPeriodo`). Si cambian, el impacto se limita a semilla (03), limitador (04) o dominio (frontend/02). | Entrega §5.2. |
| DB-15 | Fase 1 (02) **aprobada con observaciones**. Se aceptan las decisiones de diseño §6 del reporte de 02, entre ellas la firma `crearRepositorioX(ejecutor, contexto)`. | §11. |
| DB-16 | Se autoriza a posteriori el cambio de 02 a `package.json` y `package-lock.json` (SC-01 más `test:infra:postgres`). El archivo sigue siendo de frontend/02 y los cambios futuros se piden antes de aplicarlos. | Cambio aditivo; `docs/plan.md` §5.1 permite la autorización del orquestador. |
| DB-17 | Los almacenes que necesitan el pool viven en `src/infraestructura/postgres/`: `almacen-sesiones.js` y `almacen-limites.js` (los dos de 04). `limitadores.js` recibe su almacén por inyección (SC-08). | Regla de capas (`capas.test.js`). |
| DB-18 | `pruebas/postgres/infraestructura.test.js` es de 02. | El dueño del código es el dueño de su prueba. |
| DB-19 | 02 agrega `DATABASE_URL_PRUEBAS=` (comentada y sin valor) a `.env.example`. Durante las fases 2–5 la variable va solo en `.env`; no se exporta en la terminal ni en CI. | 03–08 la necesitan antes de que entre 11. |
| DB-20 | Los nombres de restricción de `postgres.md` §3/§9 son obligatorios para 03, con una prueba que los comprueba y la tabla "restricción → error" en `esquema.md`. | `errores.js` traduce por nombre. |

---

## 7. Solicitudes al orquestador del frontend

| # | Solicitud | Dueño (frontend) | Bloquea | Estado |
|---|---|---|---|---|
| SC-01 | Agregar `pg` y `connect-pg-simple` a `package.json` y los scripts `db:migrar`, `db:sembrar`, `db:reiniciar`, `test:contratos:postgres` (después `test:backend`, `levantar`, `detener`, `logs`, `db:respaldar`, `db:restaurar` a pedido de 10 y 11) | 02 | Fase 1 | **Aplicada por backend/02 y autorizada por DB-16** (más `test:infra:postgres`). Por enviar al frontend: registro en `CAMBIOS.md` y visto bueno de frontend/02. Los scripts siguientes se piden antes de aplicarlos |
| SC-02 | Confirmar que backend/02 crea `pruebas/contratos/postgres.test.js` (README §5 lo indica) dentro de `pruebas/contratos/**`, territorio de frontend/02 | 02 | Fase 1 | **Creado por backend/02** (territorio en §5). Por enviar: confirmación del frontend |
| SC-03 | **Tarea de vencimientos:** hoy la ejecuta `modulos/apartados/tareas.js` (07) y el plan §5.1 la pasa a backend/06. Propuesta: el contenedor expone opcionalmente `ejecutarExclusivo(nombre, trabajo)` (en PostgreSQL: `pg_try_advisory_lock`; en simulado: ejecuta directo) y la tarea de 07 la usa; así no hay dos programadores. Mientras tanto, la tarea de 07 sigue siendo la única y la idempotencia la garantiza DB-06. | 02 y 07 | Fase 3 (06) | Por enviar |
| SC-04 | **Salud:** `GET /api/v1/salud` hoy lo da el cargador (`rutas/index.js`). Para que tenga un solo dueño, 02 retira la ruta del cargador cuando exista `modulos/salud/` de backend/09, o 09 no crea el módulo y 02 agrega `modo` a la respuesta. | 02 | Fase 4 | Por enviar |
| SC-05 | Registrar la API v1.1 (P-02: D-35, D-37, D-41d, D-44a) y M-TR-06 / M-TR-05 (P-03, D-39) en `api.md`, `openapi.yaml` y `CAMBIOS.md` | 02 | Fase 4 (09, 10) | Ya asignada en la entrega |
| SC-06 | Autorizar a backend/09 a montar `seguridad.js` y `registro-peticiones.js` en `src/app.js` y a backend/08 el límite de 200 KB en `POST /sincronizacion` | 02 | Fase 4 | Por enviar |
| SC-07 | **E20 (sesión de 30 min):** confirmar que la inactividad la sigue decidiendo `sesion.js` con el reloj inyectable; backend/04 deja que `connect-pg-simple` solo guarde y expire filas (TTL ≥ 30 min), sin cambiar la regla | 04 | Fase 3 (04) | Por enviar |
| SC-08 | **Límite persistente (concretada por DB-17):** `src/configuracion/contenedor.js` expone `almacenLimites: infra.almacenLimites ?? null` (hoy el contenedor arma el objeto campo por campo y descarta lo que no conoce), y el arranque se lo pasa a `src/seguridad/limitadores.js` por inyección; con `null` se usa memoria. backend/02 lo agrega a `index.js` (E-02-1) y backend/04 crea `src/infraestructura/postgres/almacen-limites.js` | 02 y 04 | Fase 3 (04) | Por enviar (propuesta cerrada) |

---

## 8. Riesgos

| # | Riesgo | Mitigación | Dueño |
|---|---|---|---|
| RB-1 | Diferencias entre definiciones de agentes y puertos (DB-02 a DB-07) | §6; cada encargo cita el puerto; el orquestador revisa contra `METODOS` | 01 |
| RB-2 | Las 33 pruebas crean infraestructura nueva cada una: lentitud o interferencia | DB-09; base de pruebas aparte; sin paralelismo entre archivos | 02, 03 |
| RB-3 | E2E por archivo con `RUTA_DATOS` (entrega §2.1) | `db:reiniciar` + `workers: 1` o una base/esquema por archivo; folios reiniciados por archivo (entrega §2.5) | 03, 11 |
| RB-4 | Concurrencia real (E13, E19) solo se prueba con PostgreSQL | Pruebas con varias conexiones en paralelo (06, 08, 10) | 06, 08, 10 |
| RB-5 | CSV con BOM y acentos (E18) | Conexión con `client_encoding=UTF8`; prueba de bytes del CSV | 07 |
| RB-6 | Regresión de la CSP (D-002) al endurecer cabeceras | DB-11; e2e `e23` y recorrido visual en modo `postgres` | 09, 10 |
| RB-7 | Dos programadores de la tarea de vencimientos | SC-03; idempotencia por bloqueo de fila mientras tanto | 06 |
| RB-8 | API v1.1 sin registrar (P-02) | SC-05 antes de la fase 4; mientras, la fuente es el código y los reportes 09, 10, 12, 13 del frontend | frontend/02 |
| RB-9 | Rendimiento del catálogo sin filtros en SQL (DB-02) | Medición de 05 y 10; si falla, solicitud de método nuevo | 05, 10 |
| RB-10 | Secretos en el repositorio | `.env` ignorado; `.env.example` sin valores; revisión antes de cada commit | 11, 01 |

---

## 9. Tabla de avance de puertos

Estados: ⬜ pendiente · 🟡 en curso · ✅ hecho · ❌ falla. "Contrato" = pruebas de su suite contra PostgreSQL.

| Puerto | Métodos | Agente | Fase | Implementado | Pasa contrato | Suite (pruebas) |
|---|---|---|---|---|---|---|
| `unidadDeTrabajo` | 1 | 02 | 1 / 3 | ✅ | 🟡 35/35 de infraestructura; contrato depende de 05 y 06 | `unidadDeTrabajo` (4) |
| `crearInfraestructura` + `verificarConexion` + `cerrar` | 3 | 02 | 1 | ✅ | ✅ | `forma` (2/2 con sustitutos; se repite al cerrar la fase 3) |
| `usuarios` | 5 | 04 | 3 | ⬜ | ⬜ | `usuariosClientes` (4, compartida) |
| `clientes` | 4 | 04 | 3 | ⬜ | ⬜ | `usuariosClientes` |
| `sesiones` | 1 | 04 | 3 | ⬜ | ⬜ | `sesionesFotos` (1 de 2) |
| `almacenSesiones` | — | 04 | 3 | ⬜ | n/a (API) | Escenarios 1, 20 |
| `almacenLimites` (DB-17) | — | 04 | 3 | ⬜ | n/a (API) | Escenario 2 (límite sobrevive reinicio) |
| `sucursales` | 5 | 05 | 3 | ⬜ | ⬜ | `sucursales` (3) |
| `productos` | 4 | 05 | 3 | ⬜ | ⬜ | `productos` (2) |
| `existencias` | 5 | 05 | 3 | ⬜ | ⬜ | `existencias` (4) |
| `almacenFotos` | 2 | 05 | 3 | ⬜ | ⬜ | `sesionesFotos` (1 de 2) |
| `folios` | 2 | 06 | 3 | ⬜ | ⬜ | `folios` (2) |
| `movimientos` | 3 | 06 | 3 | ⬜ | ⬜ | `movimientos` (1) + `forma` (1 de 2) |
| `ventas` | 4 | 06 | 3 | ⬜ | ⬜ | `ventasAnticipos` (2, compartida) |
| `anticipos` | 2 | 06 | 3 | ⬜ | ⬜ | `ventasAnticipos` |
| `apartados` | 4 | 06 | 3 | ⬜ | ⬜ | `apartadosTraspasos` (2, compartida) |
| `traspasos` | 4 | 06 | 3 | ⬜ | ⬜ | `apartadosTraspasos` |
| `informes` | 5 | 07 | 3 | ⬜ | ⬜ | `informes` (2) |
| `operaciones` | 2 | 08 | 3 | ⬜ | ⬜ | `operaciones` (3) |
| **Total** | **56** | | | **2 / 19** | **2 / 33 pruebas** (14/12/2026: 31 fallan con "No implementado", como se espera) | |

---

## 10. Estado de las fases

| Fase | Agente | Estado | Fecha | Decisión | Observaciones |
|---|---|---|---|---|---|
| 0 | 01 Orquestador | **Cerrada** | 14/12/2026 | DB-01 a DB-14 | Plan publicado; reporte `docs/reportes/backend-01-orquestador.md`; solicitudes SC-01 a SC-08 por enviar al frontend |
| 1 | 02 Arquitecto | **Cerrada: APROBADO con observaciones** | 14/12/2026 | DB-15 a DB-20 | 4/4 criterios del agente y 4/4 de fase. `postgres.md` v1.0 vigente. Revisión en §11. Encargo menor **E-02-1** (no bloquea la fase 2): `postgres.md` v1.1, `almacenLimites` en `index.js` y `DATABASE_URL_PRUEBAS` en `.env.example` |
| 2 | 03 Base de datos | **Habilitada** | 14/12/2026 | DB-20 | Condición cumplida: `postgres.md` publicado. Debe usar los nombres de restricción de DB-20, el gancho `sembrar(ejecutor, { semilla, hashContrasena })` (postgres.md §11) y la migración `0008_limites_intentos.sql` para el almacén de límites (DB-17). Base de desarrollo disponible: `dd-pg-arquitecto` (puerto 55432) |
| 3 | 04 → 05 → 06 → 07 → 08 | Pendiente | — | — | — |
| 4 | 09 Integración | Pendiente | — | — | — |
| 5 | 10 Pruebas | Pendiente | — | — | — |
| 6 | 11 Despliegue | Pendiente | — | — | — |
| — | Entrega a `frontend/15` | Pendiente | — | — | — |

---

## 11. Revisión de 02 Arquitecto (14/12/2026): APROBADO con observaciones

**Verificación propia del orquestador.** Rama `backend-pablo` sin commit. PostgreSQL 16.16 en el contenedor `dd-pg-arquitecto` (puerto 55432), Node v26.13.1 y Windows 11.

| Comando | Resultado |
|---|---|
| `npm test` (simulado) | 415 pruebas: **414 pasan, 1 omitida** (`Contrato de puertos · postgres`, sin `DATABASE_URL_PRUEBAS`) y 0 fallas. Incluye `capas.test.js` |
| `npm run test:infra:postgres` | **35/35** en 1.3 s |
| `npm run test:contratos:postgres` | 33 pruebas: **2 pasan** (`forma`) y 31 fallan con `No implementado: repos.<puerto>.<método> (backend/NN)`. Al inicio lista los 14 pendientes |
| `npm run db:migrar` (dos veces) y `node db/migrar.js --estado` | "Nada que aplicar: la base está al día (0 migraciones)" las dos veces; estado 0/0. `db/migraciones/` todavía no existe (es de 03) |
| `MODO_DATOS=postgres npm run dev` (puerto 3917) | Arranca: "datos: postgres". `GET /api/v1/salud` → **200** `{"estado":"ok","baseDatos":"ok","version":"0.1.0"}`. Avisa los 15 pendientes. La tarea de vencimientos registra "No implementado: repos.apartados.listar (backend/06)" y la app sigue arriba, como se espera en la fase 1 |

Revisé el código de `pool.js`, `unidad-de-trabajo.js`, `errores.js`, `index.js`, `repositorios/_comun.js`, `db/migrar.js`, `infra-de-prueba.js` y `postgres.test.js`. Todas las consultas son parametrizadas; solo se interpolan constantes del código (`paraActualizar`, nombres de tabla leídos de `pg_tables` con `format('%I.%I')`). No hay cambios en `src/dominio`, `src/aplicacion` ni `src/presentacion`. El lockfile solo agrega `pg`, `connect-pg-simple` y sus dependencias transitivas.

**Criterios de `agents/backend/02-arquitecto-backend.md`:**

| Criterio | Estado | Evidencia |
|---|---|---|
| `MODO_DATOS=postgres npm run dev` arranca y `verificarConexion()` responde | ✅ | Salud 200 con `baseDatos: ok` (verificado por el orquestador). Las pruebas cubren `false` sin lanzar error cuando no hay base |
| Una prueba demuestra que la unidad de trabajo revierte todo si falla la última operación | ✅ | `infraestructura.test.js` › "si falla la ÚLTIMA operación se revierte todo (folio, existencia, bitácora)", más error ajeno al negocio, error de PostgreSQL a mitad, anidada, concurrencia del último par y reintento 40001/40P01 |
| `npm run db:migrar` es idempotente y detecta migraciones modificadas | ✅ | El CLI dos veces sin cambios. Pruebas de idempotencia, suma distinta, archivo desaparecido, número repetido, fuera de orden, fallo sin residuos y CRLF = LF |
| `npm run test:contratos:postgres` se ejecuta y falla en lo no implementado con mensaje claro | ✅ | 33 pruebas; las fallas dicen el puerto, el método y el agente responsable |

**Responsabilidades del agente (1–9):** todas cumplidas. Hay tres diferencias con la definición, todas aceptadas (DB-15): (a) la fábrica recibe `(ejecutor, contexto)` y no solo `(ejecutor)`; (b) el índice no exporta `reloj`, pero el contenedor usa el reloj del sistema, igual que en el simulado; (c) la migración de ejemplo vive en una carpeta temporal de la prueba y no en `db/migraciones/`, para no ocupar la numeración de 03. El reinicio de la base de pruebas es **por prueba** (DB-09), más estricto que el "por suite" de la definición.

**Especificación (§2, §3, §11):** usa el stack aprobado (`pg` sin ORM, `connect-pg-simple`), la arquitectura limpia (infraestructura solo importa dominio, puertos e infraestructura) y respeta el formato de error de la API (§11: errores técnicos → 500 con M-GEN-06, sin texto de PostgreSQL).

**Criterios de fase (agents/backend/01):** la app arranca en modo `postgres` ✅ · los contratos de la fase pasan (`forma` 2/2; `unidadDeTrabajo` se cierra en la fase 3, según el plan) ✅ · reporte entregado ✅ · `npm test` en verde ✅.

**Observaciones (no bloquean):**
- **O-1 (proceso):** 02 editó `package.json`, `package-lock.json` y creó `pruebas/postgres/infraestructura.test.js` fuera de su territorio y sin autorización previa. Se regulariza con DB-16 y DB-18. Para los siguientes agentes: un archivo ajeno se pide **antes** de editarlo.
- **O-2:** `npm test` incluye `pruebas/contratos/postgres.test.js`. Si `DATABASE_URL_PRUEBAS` está exportada en la terminal o en CI, `npm test` ejecuta los contratos de PostgreSQL y falla hasta que cierre la fase 3. Mitigación: DB-19 (la variable va solo en `.env`). 10 decide en la fase 5 si `npm test` y `test:backend` se separan.
- **O-3:** la verificación se hizo con Node 26. El stack pide Node 20 (`engines: >=20`). 11 verifica con la imagen `node:20` en la fase 6. `--import dotenv/config` necesita Node ≥ 20.6.
- **O-4:** `postgres.md` §12 y §15 todavía dicen "propuesta pendiente de decisión" y no mencionan `almacenLimites`. Se corrige con E-02-1.
- **O-5:** el contenedor `dd-pg-arquitecto` (usuario `dd`, puerto 55432) quedó encendido para 03–08. Es solo de desarrollo local; 03 publica `docker-compose.db.yml` y 11 lo reemplaza en la fase 6.

**Encargo menor E-02-1 para backend/02** (paralelo a la fase 2, no la bloquea; sin revisión completa, solo la comprobación del orquestador):
1. `docs/contratos/postgres.md` → **v1.1**. §12: reemplazar "propuesta" por la decisión DB-17 (sesiones y límites en `src/infraestructura/postgres/`) y documentar `crearAlmacenLimites({ pool })` → store de `express-rate-limit`, `almacenLimites` y su paso por el contenedor (SC-08). §3/§9: remitir a DB-20 y marcar `usuarios_usuario_ci_key` como el nombre que crea 03. §15: agregar la regla de DB-19. Agregar una tabla de cambios de versión.
2. `src/infraestructura/postgres/index.js`: agregar `almacenLimites: { archivo: './almacen-limites.js', fabrica: 'crearAlmacenLimites', agente: 'backend/04' }` a `OTRAS_PIEZAS` y devolver `almacenLimites` (`null` si falta el archivo). Ajustar la prueba de forma en `infraestructura.test.js`.
3. `.env.example`: las dos líneas de DB-19, sin valor.
4. Verificación: `npm test` sigue con 414 pasan y 1 omitida; `npm run test:infra:postgres` en verde; `MODO_DATOS=postgres npm run dev` arranca. Agregar una sección "Encargo E-02-1" al final de `docs/reportes/backend-02-arquitecto.md`.

**Avisos del reporte §7:** A-01 → DB-16 · A-02 → DB-17 · A-03 → DB-18 · A-04 → DB-19 · A-05 → DB-20 · A-06 → se incluye en el encargo de 06 (fila contador de folios y `contexto.paraActualizar` en `apartados.obtener`/`traspasos.obtener`, postgres.md §7 y DB-06) · A-07 → este plan (§9, §10).

**Siguiente paso:**
1. Iniciar **backend/03** (fase 2) con `postgres.md` v1.0 y DB-20. En paralelo, 02 atiende E-02-1.
2. Enviar al orquestador del frontend SC-01 (registro en `CAMBIOS.md`), SC-02 y SC-08 (cambio a `contenedor.js`), junto con las demás SC pendientes.
