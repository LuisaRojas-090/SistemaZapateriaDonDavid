# Reporte de entrega — backend/02 Arquitecto

> **Fecha:** 14/12/2026 · **Rama:** `backend-pablo` · **Fase:** 1 (plan-backend §3)
> **Entradas:** `agents/backend/02-arquitecto-backend.md`, `docs/plan-backend.md`, `docs/contratos/**` (README §4–5, puertos.md), `src/configuracion/contenedor.js`, `src/aplicacion/puertos/**`, `pruebas/contratos/**`, `src/dominio/errores.js`, `src/dominio/mensajes.js`, `src/infraestructura/simulado/**`.
> **Contrato publicado:** [`docs/contratos/postgres.md`](../contratos/postgres.md) v1.0

---

## 1. Resumen

Queda lista la capa `src/infraestructura/postgres/`. Con `MODO_DATOS=postgres` el contenedor recibe **la misma forma** que el simulado (`repos` con 14 puertos, `unidadDeTrabajo`, `almacenFotos`, `almacenSesiones`, `modo`, `verificarConexion`, `cerrar`) y la app arranca. Los repositorios que aún no existen responden `No implementado: repos.<puerto>.<método> (backend/NN)`.

Los agentes 04–08 **solo crean su archivo**: `index.js` lo carga por convención y no hay que editarlo (postgres.md §2 y §13).

No se modificó nada de `src/dominio`, `src/aplicacion` ni `src/presentacion`.

## 2. Estructura creada

| Archivo | Qué hace |
|---|---|
| `src/infraestructura/postgres/pool.js` | `crearPool(url)`: máx. 10, inactividad 30 s, conexión 5 s, `statement_timeout` 10 s, sesión en `UTC`/`UTF8` (por `options`, sin consulta extra); `bigint`/`numeric` → Number en un `types` propio del pool (no se toca el global de `pg`); manejador de `error` de clientes inactivos. `verificarConexion(pool)` (nunca lanza). `cerrarPool(pool)` (idempotente). |
| `src/infraestructura/postgres/unidad-de-trabajo.js` | `ejecutar(trabajo)`: cliente propio, `BEGIN ISOLATION LEVEL READ COMMITTED`, repos ligados a ese cliente, `COMMIT`; `ROLLBACK` y relanza ante error. Anidamiento con AsyncLocalStorage (reutiliza la externa). Un reintento ante `40001`/`40P01`. Descarta clientes con la conexión rota. |
| `src/infraestructura/postgres/errores.js` | `traducirError`: 23505 por nombre de restricción (M-AUT-03, M-SU-02, M-PR-11, folios, idOperacion), 23503 → no encontrado (o conflicto al borrar algo en uso), 23514 → conflicto, 23502/22P02/22003/22001 → validación, el resto → `ErrorBaseDatos` (interno, M-GEN-06, **no** es `ErrorNegocio`). El texto original solo queda en `cause`. |
| `src/infraestructura/postgres/index.js` | `crearInfraestructura(config)`: carga por convención las 14 fábricas, `almacen-fotos.js` y `almacen-sesiones.js`; si falta alguna usa un sustituto; avisa de los pendientes; arranca aunque la base no responda (salud 503). `cerrar()` idempotente. |
| `src/infraestructura/postgres/repositorios/_comun.js` | `consultar` / `consultarUno` / `ejecutarConteo` (traducen errores), `aCentavos` / `aPesos`, `aFecha`, `filaACamel`, `listaOpcional`, `crearNoImplementado`. |
| `db/migrar.js` | Ejecutor de migraciones (CLI y función `migrar`). Ver §5. |
| `pruebas/postgres/infra-de-prueba.js` | Fábrica de las pruebas de contrato. Migra una vez; antes de cada prueba hace `TRUNCATE … RESTART IDENTITY CASCADE` y `sembrar` de 03 en una transacción. Incluye protecciones de URL. |
| `pruebas/contratos/postgres.test.js` | Las mismas 33 pruebas contra PostgreSQL; `test.skip` sin `DATABASE_URL_PRUEBAS`. |
| `pruebas/postgres/infraestructura.test.js` | 35 pruebas propias: pool, unidad de trabajo, errores reales, migraciones e índice/contenedor. |
| `docs/contratos/postgres.md` | Contrato de implementación v1.0. |
| `package.json` | `pg` ^8.23.1, `connect-pg-simple` ^10.0.0; scripts `db:migrar`, `db:sembrar`, `db:reiniciar`, `test:contratos:postgres`, `test:infra:postgres` (ver §7, SC-01). |

## 3. Criterios de aceptación

| Criterio | Resultado | Evidencia |
|---|---|---|
| `MODO_DATOS=postgres npm run dev` arranca y `verificarConexion()` responde | ✅ | Con PostgreSQL 16: `GET /api/v1/salud` → 200 `{"estado":"ok","baseDatos":"ok"}`. Con la base detenida → 503 `degradado`. Al volver la base → 200 otra vez, sin reiniciar. El proceso sobrevive a un reinicio de PostgreSQL (`57P01` registrado, sin caída). La prueba "MODO_DATOS=postgres: el contenedor arranca…" usa `crearContenedor` real. |
| Una prueba demuestra que la unidad de trabajo revierte todo si falla la última operación | ✅ | `infraestructura.test.js` › "si falla la ÚLTIMA operación se revierte todo (folio, existencia, bitácora)". Además: error que no es de negocio, error de PostgreSQL a mitad, anidada, último par concurrente (folio sin huecos), reintento 40001, rendición tras 40P01 doble, sin conexión. |
| `npm run db:migrar` es idempotente y detecta migraciones modificadas | ✅ | Pruebas "es idempotente…", "se niega a continuar si una migración aplicada cambió", "una migración que falla no deja nada…", "rechaza nombres inválidos, números repetidos y archivos que desaparecen", CRLF = LF. CLI ejecutado dos veces sobre la base de desarrollo: "Nada que aplicar". |
| `npm run test:contratos:postgres` se ejecuta (falla en lo no implementado, con mensaje claro) | ✅ | 33 pruebas: **2 pasan** (`forma`) y 31 fallan con `Error: No implementado: repos.sucursales.listar (backend/05)` (es lo primero que llama la semilla de ids), etc. Al inicio se listan los 15 pendientes. |
| `npm test` (simulado) sigue en verde | ✅ | **414 pasan, 1 omitida** (`Contrato de puertos · postgres (falta DATABASE_URL_PRUEBAS)`), 0 fallas. Incluye `capas.test.js`: la infraestructura solo importa `dominio/`, `aplicacion/puertos/` e `infraestructura/`. |
| `npm run test:infra:postgres` | ✅ | **35/35** en 1.3 s. |

Entorno de verificación: Docker `postgres:16-alpine` (contenedor local `dd-pg-arquitecto`, puerto 55432, bases `zapateria` y `zapateria_pruebas`), Node v26, Windows 11.

## 4. Tabla de puertos y agente responsable

| Puerto | Archivo (en `src/infraestructura/postgres/`) | Fábrica | Agente | Estado |
|---|---|---|---|---|
| `sucursales` | `repositorios/sucursales.js` | `crearRepositorioSucursales` | 05 | ⬜ sustituto |
| `usuarios` | `repositorios/usuarios.js` | `crearRepositorioUsuarios` | 04 | ⬜ sustituto |
| `clientes` | `repositorios/clientes.js` | `crearRepositorioClientes` | 04 | ⬜ sustituto |
| `productos` | `repositorios/productos.js` | `crearRepositorioProductos` | 05 | ⬜ sustituto |
| `existencias` | `repositorios/existencias.js` | `crearRepositorioExistencias` | 05 | ⬜ sustituto |
| `ventas` | `repositorios/ventas.js` | `crearRepositorioVentas` | 06 | ⬜ sustituto |
| `anticipos` | `repositorios/anticipos.js` | `crearRepositorioAnticipos` | 06 | ⬜ sustituto |
| `apartados` | `repositorios/apartados.js` | `crearRepositorioApartados` | 06 | ⬜ sustituto |
| `traspasos` | `repositorios/traspasos.js` | `crearRepositorioTraspasos` | 06 | ⬜ sustituto |
| `movimientos` | `repositorios/movimientos.js` | `crearRepositorioMovimientos` | 06 | ⬜ sustituto |
| `operaciones` | `repositorios/operaciones.js` | `crearRepositorioOperaciones` | 08 | ⬜ sustituto |
| `folios` | `repositorios/folios.js` | `crearRepositorioFolios` | 06 | ⬜ sustituto |
| `informes` | `consultas/informes.js` | `crearRepositorioInformes` | 07 | ⬜ sustituto |
| `sesiones` | `repositorios/sesiones.js` | `crearRepositorioSesiones` | 04 | ⬜ sustituto |
| `almacenFotos` | `almacen-fotos.js` | `crearAlmacenFotos({ ejecutor, rutaFotos })` | 05 | ⬜ sustituto |
| `almacenSesiones` | `almacen-sesiones.js` | `crearAlmacenSesiones({ pool, entorno })` | 04 | ⬜ `null` (memoria) |
| `unidadDeTrabajo` | `unidad-de-trabajo.js` | — | 02 | ✅ implementada (su suite de contrato pasa cuando 05 y 06 entreguen) |
| `verificarConexion` / `cerrar` / `crearInfraestructura` | `pool.js` / `index.js` | — | 02 | ✅ (`forma` 2/2) |

Para la tabla de avance de plan-backend §9: `unidadDeTrabajo` e infraestructura → **Implementado ✅**; contrato: `forma` ✅ (2/33).

## 5. Cómo ejecutar

```bash
# Base local de ejemplo (cualquier PostgreSQL 16 sirve)
docker run -d --name dd-pg -e POSTGRES_USER=dd -e POSTGRES_PASSWORD=dd -e POSTGRES_DB=zapateria -p 5432:5432 postgres:16-alpine
docker exec dd-pg psql -U dd -d zapateria -c "create database zapateria_pruebas"

# .env
MODO_DATOS=postgres
DATABASE_URL=postgres://dd:dd@localhost:5432/zapateria
DATABASE_URL_PRUEBAS=postgres://dd:dd@localhost:5432/zapateria_pruebas

npm run db:migrar                 # aplica db/migraciones/*.sql pendientes (idempotente)
node db/migrar.js --estado        # aplicadas / pendientes sin aplicar
npm run dev                       # GET /api/v1/salud → {"estado":"ok","baseDatos":"ok"}
npm run test:infra:postgres       # 35 pruebas de la infraestructura
npm run test:contratos:postgres   # las 33 pruebas de contrato contra PostgreSQL
npm test                          # simulado: 414 (+1 omitida sin DATABASE_URL_PRUEBAS en el entorno)
```

`db:sembrar` y `db:reiniciar` ya están en `package.json` y apuntan a `db/sembrar.js` y `db/reiniciar.js`, que crea 03.

## 6. Decisiones de diseño (dentro del territorio de 02)

1. **Carga de repositorios por convención** en lugar de importaciones fijas en `index.js`. Así cada agente entrega sin tocar un archivo ajeno y la app arranca desde la fase 1. Un archivo presente sin la fábrica correcta detiene el arranque con un mensaje claro (no se sustituye en silencio).
2. **Firma de fábrica `crearRepositorioX(ejecutor, contexto)`**, con `contexto = { enTransaccion, paraActualizar }`. Amplía la definición del agente (`(ejecutor)`) para que DB-06 (`FOR UPDATE` solo dentro de la unidad) no obligue a cada repositorio a adivinar si está en una transacción.
3. **`ErrorBaseDatos` no es `ErrorNegocio`.** Así un corte de conexión o un `statement_timeout` no se guarda como operación "rechazada" en `ejecutarIdempotente`, cuyo comentario dice que un error técnico no se guarda. Para el cliente el resultado es el mismo: 500 con M-GEN-06.
4. **Sin SAVEPOINT en la anidada**, porque el contrato dice que la anidada "se revierte con la externa".
5. **El arranque no falla si la base no responde** (sí falla si falta `DATABASE_URL`): el pool reconecta solo y la salud responde 503. Así funciona bien con `docker compose`, donde la app puede subir antes que la base.
6. **La migración de ejemplo vive en la prueba** (carpeta temporal con `0001_ejemplo.sql`, `0002_…`). No la puse en `db/migraciones/`, que es de 03, para no ocupar la numeración `0001–0007`. `db:migrar` sobre la carpeta vacía crea la tabla `migraciones` y responde "Nada que aplicar".
7. **Migraciones fuera de orden se rechazan**: un número menor que la última aplicada obliga a renumerar. Así un merge no aplica esquemas en distinto orden en cada máquina.
8. **Protecciones de la base de pruebas** (distinta de `DATABASE_URL`, nombre con "prueba"/"test", nunca en producción), porque la fábrica la vacía en cada prueba.
9. **Gancho de semilla para 03:** `db/sembrar.js` exporta `sembrar(ejecutor, { semilla, hashContrasena })`, sin abrir transacción y en menos de 1 s (DB-09). Lo usan las pruebas y los CLI de 03.

## 7. Solicitudes y avisos

| # | Para | Solicitud | Motivo |
|---|---|---|---|
| A-01 | 01 → frontend/02 | **SC-01 aplicada por 02** en `package.json` (dependencias `pg`, `connect-pg-simple` y los 4 scripts pedidos, más `test:infra:postgres`). Falta el visto bueno del dueño del archivo (frontend/02) y su registro en `CAMBIOS.md`. | La fase 1 no podía verificarse sin `pg`. Es un cambio aditivo: `npm test` no cambia. |
| A-02 | 01 | **DB-15 (propuesta):** el almacén de sesiones de 04 va en `src/infraestructura/postgres/almacen-sesiones.js`, no en `src/seguridad/`. Lo mismo para el almacén del limitador (SC-08). Hay que actualizar la tabla de territorios (§5) del plan. | `capas.test.js` prohíbe `infraestructura → seguridad` y `seguridad → infraestructura`, y el store necesita el pool. |
| A-03 | 01 | Registrar `pruebas/postgres/infraestructura.test.js` como territorio de 02 (junto a `infra-de-prueba.js`). | Hoy `pruebas/postgres/**` es de 10. |
| A-04 | 11 (dueño de `.env.example`) | Agregar `DATABASE_URL_PRUEBAS=` con un comentario ("otra base; el nombre debe contener prueba o test"). | Variable nueva de las pruebas de contrato. |
| A-05 | 03 | Usar los **nombres de restricción** de postgres.md §3/§9 (`usuarios_usuario_ci_key`, `sucursales_nombre_ci_key`, `existencias_pares_check`, `ventas_id_operacion_key`, `operaciones_id_operacion_ci_key`…), dinero en `*_centavos`, `timestamptz`, y exportar `sembrar()` con la firma de §11. | La traducción de errores y la fábrica de pruebas dependen de eso. |
| A-06 | 06 | Folios con fila contador (`UPDATE … RETURNING`) y bloqueo en `apartados.obtener` / `traspasos.obtener` con `contexto.paraActualizar` (postgres.md §7). | Contratos `folios` y `unidadDeTrabajo`; DB-06. |
| A-07 | 01 | Actualizar plan-backend §9 y §10: fase 1 **cerrada** por 02 (pendiente solo el visto bueno de A-01). | El plan es de 01. |

## 8. Riesgos y notas

- **El reintento vuelve a ejecutar el trabajo completo.** El único efecto externo en los casos de uso, `almacenFotos.guardar`/`eliminar` (`casos-uso/inventario/fotos.js`), ya ocurre **fuera** de `ejecutar` (revisado). Si alguien agrega efectos externos dentro (fotos, avisos), tienen que ser idempotentes (postgres.md §7).
- **Tarea de vencimientos en modo postgres:** mientras 06 no entregue `apartados`, `apartados:revisar-vencimientos` registra en consola `No implementado: repos.apartados.listar (backend/06)` al arrancar. Es el comportamiento esperado de la fase 1 y no detiene la app.
- **33 infraestructuras por corrida de contratos:** cada prueba abre un pool nuevo (perezoso, hasta 10 conexiones) y lo cierra. Con la base vacía la corrida completa tarda unos 0.9 s. La meta < 1 s por reinicio depende de `sembrar` (03).
- El contenedor Docker `dd-pg-arquitecto` (puerto 55432) quedó encendido en la máquina de desarrollo para los siguientes agentes. Se borra con `docker rm -f dd-pg-arquitecto`.
