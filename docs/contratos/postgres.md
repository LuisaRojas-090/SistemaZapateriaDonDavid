# Contrato de implementación PostgreSQL

> **Dueño:** agente `backend/02` Arquitecto · **Versión:** 1.0 · **Fecha:** 14/12/2026 · **Rama:** `backend-pablo`
> **Fuentes:** `src/aplicacion/puertos/` y `pruebas/contratos/` (mandan sobre todo lo demás, DB-01), `docs/contratos/README.md` §5, `docs/contratos/puertos.md`, `docs/plan-backend.md` §2, §5 y §6.
> Cada agente agrega **su sección** (§14) pidiéndoselo a 02; el resto del documento solo lo cambia 02.

---

## 1. Estado

| Pieza | Archivo | Estado |
|---|---|---|
| Pool, `verificarConexion`, `cerrar` | `src/infraestructura/postgres/pool.js` | ✅ probado |
| Unidad de trabajo (anidada, reintento 40001/40P01) | `src/infraestructura/postgres/unidad-de-trabajo.js` | ✅ probado |
| Traducción de errores | `src/infraestructura/postgres/errores.js` | ✅ probado |
| Índice (`crearInfraestructura`) con sustitutos "No implementado" | `src/infraestructura/postgres/index.js` | ✅ pasa `faltantes()` |
| Utilidades y plantilla de repositorio | `src/infraestructura/postgres/repositorios/_comun.js` | ✅ |
| Ejecutor de migraciones | `db/migrar.js` | ✅ idempotente, detecta cambios |
| Contratos contra PostgreSQL | `pruebas/contratos/postgres.test.js` + `pruebas/postgres/infra-de-prueba.js` | ✅ corren: 2/33 pasan (`forma`); el resto dice qué falta |
| Pruebas de la infraestructura | `pruebas/postgres/infraestructura.test.js` | ✅ 35/35 |

## 2. Estructura

```
db/
  migrar.js                      02  ejecutor de migraciones
  migraciones/NNNN_*.sql         03  esquema (0001–0007, 0008 límites)
  sembrar.js · reiniciar.js      03  semilla (§11) y reinicio completo
src/infraestructura/postgres/
  index.js                       02  crearInfraestructura(config) → misma forma que el simulado
  pool.js                        02  pg.Pool, verificarConexion, cerrarPool
  unidad-de-trabajo.js           02  BEGIN/COMMIT/ROLLBACK, anidamiento, reintento
  errores.js                     02  SQLSTATE → errores del dominio
  repositorios/_comun.js         02  consultar, dinero, fechas, camelCase, sustitutos
  repositorios/<puerto>.js       04–08  un archivo por puerto (§13)
  consultas/informes.js          07  implementa repos.informes
  almacen-fotos.js               05  implementa almacenFotos
  almacen-sesiones.js            04  store de express-session (ver §12)
pruebas/
  contratos/postgres.test.js     02  las mismas 33 pruebas del simulado
  postgres/infra-de-prueba.js    02  fábrica: base de pruebas vaciada y sembrada (< 1 s)
  postgres/infraestructura.test.js 02  pool, unidad de trabajo, errores, migraciones, índice
```

**Carga por convención.** `index.js` busca cada archivo de la tabla §13 y su función fábrica. Si el archivo no existe, usa un sustituto cuyos métodos lanzan `Error('No implementado: repos.<puerto>.<método> (backend/NN)')`. La app arranca y `faltantes()` pasa desde la fase 1. **Para entregar tu repositorio solo creas tu archivo; no editas `index.js`.** Si el archivo existe pero no exporta la fábrica con el nombre exacto, el arranque falla con un mensaje que dice cuál falta.

## 3. Convención de nombres (para 03 y para las consultas)

| Elemento | Regla | Ejemplo |
|---|---|---|
| Tablas | `snake_case`, plural | `existencias`, `fotos_producto`, `operaciones` |
| Columnas | `snake_case` | `sucursal_id`, `id_operacion`, `fecha_limite` |
| Dinero | entero en **centavos**, sufijo `_centavos` | `precio_centavos integer`, `total_centavos bigint` |
| Fechas | `timestamptz` (nunca `timestamp`) | `fecha`, `creado_en`, `recibida_en` |
| Llave primaria | `<tabla>_pkey` (lo pone PostgreSQL) | `ventas_pkey` |
| Único simple | `<tabla>_<columna>_key` | `usuarios_usuario_key`, `ventas_id_operacion_key` |
| Único sobre forma normalizada | `<tabla>_<columna>_ci_key` (índice único sobre una expresión) | `sucursales_nombre_ci_key`, `operaciones_id_operacion_ci_key` |
| Check | `<tabla>_<regla>_check` | `existencias_pares_check` |
| Llave foránea | `<tabla>_<columna>_fkey` | `ventas_sucursal_id_fkey` |
| Índice | `<tabla>_<columnas>_idx` | `movimientos_fecha_id_idx` |

- Los nombres de restricción **importan**: `errores.js` los usa para decidir el campo y el mensaje (§9). Si 03 usa otro nombre, la traducción cae en el mensaje genérico y una prueba de contrato fallará.
- Sin extensiones (`citext`, `unaccent`…): DB-13. Para "sin distinguir mayúsculas" usa índices únicos sobre `lower(...)`. Para nombres de sucursal: `lower(regexp_replace(btrim(nombre), '\s+', ' ', 'g'))` (DB-10).
- Los repositorios devuelven **entidades del dominio en `camelCase`** pasadas por `normalizar<Entidad>` (`src/dominio/entidades/`). Nunca devuelven filas crudas.

## 4. Fábrica de repositorio

```js
/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor  pool (fuera de transacción) o
 *        cliente de la unidad de trabajo (dentro). El MISMO código sirve para los dos.
 * @param {{ enTransaccion: boolean, paraActualizar: '' | ' FOR UPDATE' }} contexto
 */
export function crearRepositorioX(ejecutor, contexto) { … return { metodo1, metodo2 }; }
```

- `index.js` crea los 14 repositorios **una vez ligados al pool** (`contenedor.repos`) y **otra vez por cada transacción**, ligados a su cliente (`repos` que recibe `ejecutar`). La fábrica debe ser barata: no consultes la base al crearla.
- Implementa **exactamente** los métodos de `METODOS` del puerto (DB-01). No agregues métodos públicos (`forma` comprueba que `movimientos` no tenga `actualizar` ni `eliminar`).
- Sin reglas de negocio: leer, escribir, bloquear y garantizar unicidad/atomicidad.
- Devuelve objetos congelados vía `normalizar<Entidad>`.

### Plantilla

```js
// src/infraestructura/postgres/repositorios/sucursales.js (ejemplo de forma; lo escribe 05)
import { normalizarSucursal } from '../../../dominio/entidades/sucursal.js';
import { ErrorNoEncontrado } from '../../../dominio/errores.js';
import { consultar, consultarUno, filaACamel } from './_comun.js';

const COLUMNAS = 'id, nombre, principal, activa, whatsapp, creada_en';   // → normalizarSucursal
const aEntidad = (fila) => normalizarSucursal(filaACamel(fila));

export function crearRepositorioSucursales(ejecutor, { paraActualizar }) {
  return {
    async listar({ activas } = {}) {
      const filas = await consultar(
        ejecutor,
        `SELECT ${COLUMNAS} FROM sucursales
          WHERE ($1::boolean IS NULL OR activa = $1)
          ORDER BY principal DESC, id`,
        [activas ?? null],
      );
      return filas.map(aEntidad);
    },
    async obtener(id) {
      const fila = await consultarUno(ejecutor, `SELECT ${COLUMNAS} FROM sucursales WHERE id = $1${paraActualizar}`, [id]);
      return fila ? aEntidad(fila) : null;
    },
    async actualizar(id, cambios) {
      const fila = await consultarUno(ejecutor, `UPDATE sucursales SET nombre = coalesce($2, nombre) WHERE id = $1 RETURNING ${COLUMNAS}`, [id, cambios.nombre ?? null]);
      if (!fila) throw new ErrorNoEncontrado('M-GEN-09');
      return aEntidad(fila);   // un 23505 ya llegó traducido como ErrorConflicto campos.nombre (M-SU-02)
    },
    // …
  };
}
```

## 5. Consultas

- **Toda consulta es parametrizada** (`$1, $2…`). Nunca concatenes valores. Solo se interpolan constantes del propio código (`COLUMNAS`, `paraActualizar`).
- Usa los ayudantes de `_comun.js`, que **traducen los errores** de PostgreSQL:
  `consultar(ejecutor, sql, valores, { restricciones? })` → filas · `consultarUno(…)` → fila o `null` · `ejecutarConteo(…)` → `rowCount`.
- Filtros opcionales: `($1::int[] IS NULL OR sucursal_id = ANY($1))` con `listaOpcional(lista)`, que convierte `[]` o `undefined` en `null`. Recuerda que en los puertos `sucursalIds: null` significa **todas**.
- Listas con detalle (ventas con partidas, apartados con historial): una sola consulta con `json_agg` o dos consultas con `= ANY($1)`. Nunca N+1.
- Tipos que entrega el pool: `bigint` (`count(*)`, `sum` de enteros) y `numeric` llegan como **Number**; `timestamptz` como **Date**. No hagas `Number(fila.n)`.

## 6. Dinero y fechas

| Tema | Regla |
|---|---|
| Dinero | El dominio trabaja en **pesos** con 2 decimales. La base guarda **centavos** enteros. Escribe con `aCentavos(pesos)` y lee con `aPesos(centavos)` (mismo redondeo que `redondearDinero` del dominio). Las sumas se hacen en centavos en SQL y se convierten al final. |
| Fechas | Columnas `timestamptz`. La sesión de cada conexión está en **UTC**. Envía `Date` (o usa `aFecha(valor)`, que acepta Date, ISO o milisegundos y rechaza fechas inválidas). |
| Periodos | `desde` **inclusivo**, `hasta` **exclusivo**: `fecha >= $1 AND fecha < $2`. "Hoy", semana y mes los calcula `rangoPeriodo` del dominio (DB-07); el repositorio solo recibe `desde`/`hasta`. |
| "Ahora" | Lo da el caso de uso (`contenedor.reloj.ahora()`) en los datos. **No uses `now()`** para fechas de negocio (las pruebas mueven el reloj). `now()`/`DEFAULT now()` solo para columnas técnicas (`aplicada_en`, `creado_en` de auditoría). |

## 7. Unidad de trabajo, bloqueos y concurrencia

**Uso (casos de uso del frontend, sin cambios):** `ejecutar(contenedor, async (repos) => { … })`. Dentro se usan **solo** los `repos` recibidos (ligados a la transacción).

Lo que garantiza `unidad-de-trabajo.js`:

1. `BEGIN ISOLATION LEVEL READ COMMITTED` en un cliente propio → trabajo → `COMMIT`. Ante cualquier error: `ROLLBACK` y se relanza el error (traducido si viene de PostgreSQL; los errores del dominio pasan tal cual).
2. **Anidamiento:** `ejecutar` dentro de otra unidad reutiliza la transacción externa (AsyncLocalStorage). No hay `SAVEPOINT`: si la externa falla, se revierte todo.
3. **Reintento:** si la transacción falla con `40001` (serialización) o `40P01` (interbloqueo), se revierte y se **vuelve a ejecutar el trabajo completo una vez**. Si vuelve a fallar → error interno (M-GEN-06).
4. Un cliente cuya conexión se rompió a mitad se descarta (no vuelve al pool).

Reglas para los repositorios y para quien escriba trabajos:

| Regla | Por qué |
|---|---|
| **Descontar atómico:** `UPDATE existencias SET pares = pares - $4 WHERE sku=$1 AND sucursal_id=$2 AND talla=$3 AND pares >= $4 RETURNING pares`. Si no regresa fila → lee los pares actuales y lanza `ErrorConflicto('No hay existencia suficiente.', { disponibles })`. | Dos ventas del último par: la segunda espera el bloqueo de fila, reevalúa `pares >= $4` y falla sin dejar negativos. |
| **Bloqueo en la lectura:** `apartados.obtener` y `traspasos.obtener` agregan `${contexto.paraActualizar}` (`' FOR UPDATE'` dentro de la unidad, `''` fuera). | DB-06: los casos de uso leen y luego actualizan; el bloqueo debe tomarse al leer. |
| **Orden fijo de bloqueo:** apartado/traspaso → folios → existencias ordenadas por (sku, sucursal, talla). Si bloqueas varias existencias, hazlo en ese orden. | Evita interbloqueos (el reintento es la red de seguridad, no la estrategia). |
| **Folios** con fila contador por tipo: `UPDATE folios SET ultimo = ultimo + 1 WHERE tipo = $1 RETURNING ultimo`. | Se revierte con la unidad (sin huecos) y serializa a los concurrentes (contrato `folios`). |
| Dentro de una unidad **no atrapes un error de PostgreSQL para seguir consultando**: la transacción queda abortada (`25P02`). Deja que suba. | La unidad completa se revierte. |
| El trabajo puede **ejecutarse dos veces** (reintento): no hagas efectos fuera de la base (archivos, correos) dentro de `ejecutar`, o hazlos idempotentes. | Reintento ante 40001/40P01. |
| No lances trabajo "suelto" (promesas sin `await`) que use `repos` después de que `ejecutar` termine. | El cliente ya volvió al pool. |

## 8. Pool y conexión

| Parámetro | Valor |
|---|---|
| Conexiones máximas | 10 |
| `idleTimeoutMillis` | 30 000 |
| `connectionTimeoutMillis` | 5 000 |
| `statement_timeout` | 10 s (una consulta más lenta → error interno) |
| Zona horaria / codificación de la sesión | `UTC` / `UTF8` (enviadas al conectar, sin consulta extra) |
| Conexión inactiva perdida | Se registra en consola y el pool abre otra; el proceso no cae (probado reiniciando PostgreSQL con el servidor arriba) |
| Arranque sin base | La app arranca, avisa en consola y `GET /api/v1/salud` responde 503 `degradado` hasta que la base vuelve |
| Sin `DATABASE_URL` | No arranca: "MODO_DATOS=postgres necesita DATABASE_URL" |
| Apagado | `contenedor.cerrar()` (lo llama `servidor.js` con SIGINT/SIGTERM): cierra el almacén de sesiones y luego `pool.end()`. Se puede llamar dos veces. |

El pool **no** se expone en el contenedor. `infra.pool` existe solo para `db/` y `pruebas/postgres/`.

## 9. Errores

`errores.js → traducirError(error, { restricciones? })`. El texto de PostgreSQL **nunca** llega al cliente: queda en `error.cause` para la consola del servidor.

| SQLSTATE | Error del dominio | Detalle |
|---|---|---|
| `23505` único | `ErrorConflicto` | Por nombre de restricción (tabla abajo); si no está registrada: "El registro ya existe." |
| `23503` llave foránea al insertar/actualizar | `ErrorNoEncontrado('M-GEN-09')` | La referencia no existe |
| `23503` al borrar algo referenciado | `ErrorConflicto` | "El registro está en uso y no se puede eliminar." |
| `23514` check | `ErrorConflicto` | Por nombre (p. ej. `existencias_pares_check` → "No hay existencia suficiente.") o genérico |
| `23502` / `22P02` / `22003` / `22001` | `ErrorValidacion({ <columnaCamel>: … })` | Datos que el dominio no debió dejar pasar |
| `40001` / `40P01` | (reintento) → `ErrorBaseDatos` | Ver §7 |
| Conexión (`08***`, `53***`, `57P0*`, `ECONNREFUSED`…), `57014` tiempo agotado, `42***` SQL inválido, otros | `ErrorBaseDatos` | `tipo: 'interno'`, mensaje M-GEN-06 |

`ErrorBaseDatos` **no** es `ErrorNegocio` a propósito: el manejador responde 500 con M-GEN-06 y `ejecutarIdempotente` **no** lo guarda como "rechazada" (la operación se puede reenviar).

**Restricciones registradas** (`RESTRICCIONES` en `errores.js`, mismos textos que el simulado):

| Restricción | Error |
|---|---|
| `usuarios_usuario_key`, `usuarios_usuario_ci_key` | `ErrorConflicto('M-AUT-03')`, `campos.usuario` |
| `clientes_pkey` | `ErrorConflicto('M-AUT-03')` |
| `sucursales_nombre_key`, `sucursales_nombre_ci_key` | `ErrorConflicto('M-SU-02')`, `campos.nombre` |
| `productos_pkey` | `ErrorConflicto('M-PR-11', { sku })`, `campos.sku` |
| `existencias_pares_check` | `ErrorConflicto('No hay existencia suficiente.')` |
| `ventas_pkey`, `apartados_pkey`, `traspasos_pkey` | `ErrorConflicto('El folio <folio> ya existe.')` |
| `ventas_id_operacion_key`, `operaciones_pkey`, `operaciones_id_operacion_ci_key` | `ErrorConflicto('La operación ya se registró.')` |

Para agregar una, pídela a 02 o pásala localmente: `consultar(ejecutor, sql, valores, { restricciones: { mi_tabla_x_key: () => new ErrorConflicto(…) } })`. Los errores que necesitan datos de negocio (p. ej. `datos.disponibles` al descontar) los arma el repositorio, no la traducción.

## 10. Migraciones (`db/migrar.js`)

```bash
npm run db:migrar                  # aplica las pendientes (DATABASE_URL de .env)
node db/migrar.js --estado         # aplicadas y pendientes, sin aplicar
```

- Archivos `db/migraciones/NNNN_descripcion.sql` (4 dígitos, minúsculas, `_`). Se aplican en orden, **cada archivo en su propia transacción**, y se registran en `migraciones (nombre, aplicada_en, suma_verificacion)`.
- **Idempotente**: lo aplicado se salta. Usa un bloqueo consultivo, así que dos procesos a la vez no se pisan.
- **Se niega a continuar** si un archivo aplicado cambió (SHA-256 distinto), si desapareció, si hay dos con el mismo número o si una migración nueva tiene un número menor que la última aplicada. Las migraciones publicadas **no se editan**: se agrega una nueva. CRLF y LF dan la misma suma.
- Si un archivo falla, no queda nada de él y no se registra. El mensaje dice el archivo y la posición.
- No uses `CREATE INDEX CONCURRENTLY`, `VACUUM` ni `BEGIN`/`COMMIT` dentro de los archivos (ya van en una transacción).

## 11. Semilla y pruebas de contrato

**Gancho que debe exportar 03 en `db/sembrar.js`:**

```js
/** Carga docs/datos-semilla.json en una base ya migrada y vacía. NO abre ni cierra transacción
 *  (la abre quien llama) y tarda < 1 s (DB-09). Folios en 0; cuentas semilla temporales. */
export async function sembrar(ejecutor, { semilla, hashContrasena }) { … }
```

`npm run db:sembrar` y `db:reiniciar` (CLI de 03) usan esa misma función con `bcrypt(CONTRASENA_SEMILLA, 12)`. Las pruebas la usan con `bcrypt('contrato', 4)` precalculado.

**Pruebas de contrato contra PostgreSQL:**

```bash
# .env (o variables del entorno)
DATABASE_URL_PRUEBAS=postgres://usuario:clave@localhost:5432/zapateria_pruebas
npm run test:contratos:postgres    # las mismas 33 pruebas que el simulado
npm run test:infra:postgres        # 35 pruebas de pool, unidad de trabajo, errores, migraciones, índice
```

- `pruebas/postgres/infra-de-prueba.js`: la primera vez por proceso aplica las migraciones. **Antes de cada prueba** hace `TRUNCATE` de todas las tablas de `public` (salvo `migraciones`) `RESTART IDENTITY CASCADE` y llama a `sembrar`, todo en una transacción. Después crea una infraestructura nueva.
- **Protecciones:** la URL de pruebas debe ser distinta de `DATABASE_URL`, el nombre de la base debe contener `prueba` o `test`, y nunca corre con `NODE_ENV=production`.
- Sin `DATABASE_URL_PRUEBAS`, `postgres.test.js` se omite (`npm test` sigue en 414/414 sin base). Las suites corren en serie (`--test-concurrency=1`).
- Mientras falte un repositorio, sus pruebas fallan con `No implementado: repos.<puerto>.<método> (backend/NN)` y al inicio se listan los pendientes.

## 12. Sesiones (para 04): ubicación del almacén

La regla de capas (`pruebas/unitarias/dominio/capas.test.js`) **no deja** que `infraestructura` importe `seguridad` ni que `seguridad` importe `infraestructura`. El store de `connect-pg-simple` necesita el pool. Por eso:

- **Propuesta de 02 (DB-15, pendiente de decisión de 01):** el almacén vive en `src/infraestructura/postgres/almacen-sesiones.js` (dueño 04), no en `src/seguridad/almacen-sesiones.js`.
- Exporta `crearAlmacenSesiones({ pool, entorno })` → store de `express-session` (`new (connectPgSimple(session))({ pool, tableName: 'sesiones', pruneSessionInterval: 900 })`). `index.js` lo carga solo y lo entrega como `almacenSesiones`. Mientras no exista, `almacenSesiones` es `null` (memoria).
- Si el store tiene `close()`, `cerrar()` lo llama antes de `pool.end()` (detiene la limpieza periódica).
- Lo mismo aplica al almacén del limitador persistente (SC-08): se propone exponerlo desde este índice con el pool.

## 13. Puertos, archivos y agente responsable

| # | Puerto | Archivo (en `src/infraestructura/postgres/`) | Fábrica exportada | Agente | Suite de contrato |
|---|---|---|---|---|---|
| 1 | `sucursales` | `repositorios/sucursales.js` | `crearRepositorioSucursales` | 05 | `sucursales` (3) |
| 2 | `usuarios` | `repositorios/usuarios.js` | `crearRepositorioUsuarios` | 04 | `usuariosClientes` (4) |
| 3 | `clientes` | `repositorios/clientes.js` | `crearRepositorioClientes` | 04 | `usuariosClientes` |
| 4 | `productos` | `repositorios/productos.js` | `crearRepositorioProductos` | 05 | `productos` (2) |
| 5 | `existencias` | `repositorios/existencias.js` | `crearRepositorioExistencias` | 05 | `existencias` (4) |
| 6 | `ventas` | `repositorios/ventas.js` | `crearRepositorioVentas` | 06 | `ventasAnticipos` (2) |
| 7 | `anticipos` | `repositorios/anticipos.js` | `crearRepositorioAnticipos` | 06 | `ventasAnticipos` |
| 8 | `apartados` | `repositorios/apartados.js` | `crearRepositorioApartados` | 06 | `apartadosTraspasos` (2) |
| 9 | `traspasos` | `repositorios/traspasos.js` | `crearRepositorioTraspasos` | 06 | `apartadosTraspasos` |
| 10 | `movimientos` | `repositorios/movimientos.js` | `crearRepositorioMovimientos` | 06 | `movimientos` (1) + `forma` |
| 11 | `operaciones` | `repositorios/operaciones.js` | `crearRepositorioOperaciones` | 08 | `operaciones` (3) |
| 12 | `folios` | `repositorios/folios.js` | `crearRepositorioFolios` | 06 | `folios` (2) |
| 13 | `informes` | `consultas/informes.js` | `crearRepositorioInformes` | 07 | `informes` (2) |
| 14 | `sesiones` | `repositorios/sesiones.js` | `crearRepositorioSesiones` | 04 | `sesionesFotos` (1) |
| — | `almacenFotos` | `almacen-fotos.js` | `crearAlmacenFotos({ ejecutor, rutaFotos })` | 05 | `sesionesFotos` (1) |
| — | `almacenSesiones` | `almacen-sesiones.js` | `crearAlmacenSesiones({ pool, entorno })` | 04 | API (escenarios 1, 20) |
| — | `unidadDeTrabajo` | `unidad-de-trabajo.js` | — | 02 | `unidadDeTrabajo` (4, pasa cuando 05 y 06 entreguen) |
| — | `verificarConexion`, `cerrar` | `pool.js` / `index.js` | — | 02 | `forma` (2) ✅ |

Métodos exactos y garantías: `docs/plan-backend.md` §2.1 y `src/aplicacion/puertos/`.

## 14. Secciones de cada agente

> Cada agente agrega aquí, por pedido a 02, su estrategia y sus consultas principales.

### 14.1 Autenticación (backend/04)

> Escrita por backend/04 el 14/12/2026 (proceso de trabajo, paso 4). Reporte: `docs/reportes/backend-04-autenticacion.md`.

**Piezas**

| Pieza | Archivo | Tabla |
|---|---|---|
| `repos.usuarios` | `repositorios/usuarios.js` | `usuarios` |
| `repos.clientes` | `repositorios/clientes.js` | `clientes`, `incumplimientos` |
| `repos.sesiones` | `repositorios/sesiones.js` | `sesiones` |
| `almacenSesiones` | `almacen-sesiones.js` → `crearAlmacenSesiones({ pool, entorno, registro })` | `sesiones` |
| `almacenLimites` | `almacen-limites.js` → `crearAlmacenLimites({ pool, registro })` | `limites_intentos` |

**Usuarios**
- Devuelven `hashContrasena` en todas las lecturas, porque así lo define el puerto (DB-03). La garantía "el hash nunca sale" se prueba en la API.
- `buscarPorUsuario` busca por `lower(usuario) = $1` (índice `usuarios_usuario_ci_key`).
- `crear` usa `INSERT … SELECT … WHERE NOT EXISTS (… lower(usuario) …)`. Así un usuario repetido da siempre M-AUT-03 con `campos.usuario`, aunque los demás datos violen un `CHECK` (PostgreSQL revisa los CHECK antes que la unicidad). Si dos altas llegan a la vez, el índice único sigue protegiendo.
- `actualizar` es una sola sentencia `UPDATE … RETURNING`, sin leer antes. Solo cambian los campos presentes. Si el rol nuevo es admin o cliente, `sucursal_id` pasa a NULL, igual que `normalizarUsuario`. `id` y `usuario` no cambian.
- `listar` ordena en JS con `localeCompare('es-MX')`, el mismo orden que el simulado, sin importar la intercalación de la base.

**Clientes**
- Las lecturas traen el historial en la misma consulta: `LEFT JOIN incumplimientos` + `array_agg(… ORDER BY registrado_en, apartado_folio)`. No hay N+1.
- `crear` inserta el cliente y su historial en una sentencia (CTE). Si el usuario no existe da 23503 → M-GEN-09. Si el cliente ya existe, `clientes_pkey` → M-AUT-03.
- En `actualizar`, `incumplimientos` es el historial completo, como en el simulado. Se borran los folios que ya no están y se insertan los nuevos con `ON CONFLICT DO NOTHING`: un folio repetido cuenta una sola vez y los que se conservan mantienen su fecha y su orden. Sin `incumplimientos`, el historial no cambia.

**Sesiones (`sesiones`)**
- Usan `connect-pg-simple` sobre el pool de la aplicación, con `tableName: 'sesiones'`, sin `createTableIfMissing` y con limpieza de filas vencidas cada 15 min. `cerrar()` detiene la limpieza y no cierra el pool, que es de la aplicación.
- `expire` es el vencimiento de la cookie (`maxAge` 30 min, `rolling`) y se renueva en cada petición. La regla de inactividad de 30 min la sigue aplicando `contextoSesion` con el reloj inyectable (SC-07).
- `sess` guarda `{ cookie, usuario: { id, usuario, nombre, rol, sucursalId, debeCambiarContrasena }, sucursalTrabajoId, ultimaActividad }`. **Nunca guarda el hash.**

**Cómo revocar sesiones**
```sql
DELETE FROM sesiones WHERE sess -> 'usuario' ->> 'id' = $1   -- $1 = id como texto
```
- Se usa a través del puerto: `repos.sesiones.revocarDeUsuario(usuarioId)` devuelve cuántas filas borró. Dentro de una unidad de trabajo, el borrado se revierte junto con ella.
- Lo llaman `eliminarEmpleado` y `restablecerContrasena` (`administracion/empleados.js`). En el modo simulado no hace nada y devuelve 0.
- No hay índice sobre `sess`: la tabla solo tiene sesiones vigentes, porque las vencidas se limpian cada 15 min. Si llega a crecer, se puede crear un índice de expresión `((sess -> 'usuario' ->> 'id'))` con una migración nueva.
- Aunque una sesión siga en la tabla, `contextoSesion` revisa `activo` en cada petición. Una cuenta desactivada queda fuera en su siguiente petición.

**Límites de intentos (`limites_intentos`)**
- `almacenLimites` es un store de `express-rate-limit` con `localKeys: false`. Llega a `limitadores.js` por inyección: `crearInfraestructura` → `contenedor.almacenLimites` → `limitadorInicioSesion(contenedor)` (SC-08). Si vale `null`, como en el modo simulado, el conteo queda en memoria.
- La clave es `claveIntento(req)` = `"<ip>|<usuario en minúsculas>"`. La ventana es fija: empieza en el primer intento y dura `windowMs` (15 min). Todo el cálculo usa `now()` de la base.
- `increment` es atómico (`INSERT … ON CONFLICT (clave) DO UPDATE`, con reinicio si la ventana ya venció). `decrement` es `greatest(intentos − 1, 0)`. `resetKey` y `resetAll` borran filas. La limpieza de filas vencidas corre cada 15 min y se detiene con `shutdown()`, que llama `cerrar()`.
- Si la base falla, el limitador pasa el error al manejador (500 M-GEN-06): el inicio de sesión no queda abierto sin límite.

**Pruebas:** `node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/autenticacion.test.js` (25 pruebas: contratos, escenarios 1, 2, 3, 17 y 20, y seguridad). Mientras backend/05 no entregue `repos.sucursales`, se usa un sustituto de solo lectura que vive solo en las pruebas (`pruebas/postgres/apoyo-autenticacion.js`).

### 14.2 Consultas principales de catálogo e inventario (backend/05)

> Escrita por backend/05 el 14/12/2026 (proceso de trabajo, paso 4). Reporte: `docs/reportes/backend-05-crud.md`.

**Piezas**

| Pieza | Archivo | Tablas |
|---|---|---|
| `repos.sucursales` | `repositorios/sucursales.js` | `sucursales` |
| `repos.productos` | `repositorios/productos.js` | `productos`, `fotos_producto` (+ lectura de `existencias`) |
| `repos.existencias` | `repositorios/existencias.js` | `existencias` |
| `almacenFotos` | `almacen-fotos.js` → `crearAlmacenFotos({ ejecutor, rutaFotos })` | archivos en `RUTA_FOTOS` (+ limpieza de `fotos_producto`) |

Los filtros del catálogo (F6), sus conteos, el orden y "más vendidos" los siguen calculando los casos de uso con el dominio sobre `productos.listar` + `existencias.listar` + `ventas.listar` (DB-02). Ver la medición de rendimiento en el reporte.

**Existencias**

```sql
-- descontar: atómico, SIN lectura previa. Si no regresa fila → ErrorConflicto('No hay existencia suficiente.',
-- { sku, sucursalId, talla, disponibles }); solo entonces se leen los pares para informar `disponibles`.
UPDATE existencias SET pares = pares - $4
 WHERE sku = $1 AND sucursal_id = $2 AND talla = $3 AND pares >= $4
RETURNING sku, sucursal_id, talla, pares;

-- sumar (crea la fila si no existe)
INSERT INTO existencias (sku, sucursal_id, talla, pares) VALUES ($1, $2, $3, $4)
ON CONFLICT (sku, sucursal_id, talla) DO UPDATE SET pares = existencias.pares + EXCLUDED.pares RETURNING …;
-- fijar: igual con DO UPDATE SET pares = EXCLUDED.pares (0 conserva la fila: la talla sigue en el modelo)

-- listar (sin bloqueo): una fila por (sku, sucursal) con arreglos; ~6 000 filas en vez de ~54 000 con 2 000 modelos
SELECT sku, sucursal_id, array_agg(talla ORDER BY talla) AS tallas, array_agg(pares ORDER BY talla) AS pares
  FROM existencias
 WHERE ($1::text IS NULL OR sku = $1) AND ($2::text[] IS NULL OR sku = ANY($2))
   AND ($3::int IS NULL OR sucursal_id = $3) AND ($4::int[] IS NULL OR sucursal_id = ANY($4))
   AND ($5::boolean IS NOT TRUE OR pares > 0)
 GROUP BY sku, sucursal_id
 ORDER BY sku COLLATE "C", sucursal_id;
```

- **Dos descuentos del último par:** el segundo `UPDATE` espera el bloqueo de fila del primero, vuelve a evaluar `pares >= $4` con el valor confirmado y no actualiza nada → conflicto. Probado con 10 descuentos simultáneos sobre 3 pares (3 se aplican y 7 reciben conflicto) y con dos unidades de trabajo (la que pierde se revierte entera).
- **Bloqueo al editar:** dentro de una unidad de trabajo, `listar({ sku })` es la consulta por filas con `ORDER BY sku COLLATE "C", sucursal_id, talla FOR UPDATE` (orden fijo de §7). `editarProducto` y `darDeBajaExistencias` leen y luego reemplazan, así que una venta concurrente del mismo modelo espera al `COMMIT` y se aplica sobre lo editado. Sin `sku`, o fuera de una unidad, no se bloquea.
- **Ids imposibles** (`sucursalId: 'abc'`, talla no entera): no se mandan a la base. `obtener` → `null`, `listar` → `[]`, `descontar` → conflicto con `disponibles: 0`, `fijar`/`sumar` → validación. Igual que el simulado y sin `22P02`.
- **Orden:** `COLLATE "C"` da el mismo orden que `localeCompare` del simulado porque el alfabeto del SKU está fijado por `productos_sku_check` (`[A-Z0-9-]`: '-' < dígitos < mayúsculas en los dos). Ordenar 46 000 filas en JS con `Intl.Collator` costaba ≈ 340 ms.

**Productos**

```sql
SELECT p.sku, p.nombre, p.marca, p.categoria, p.genero, p.material, p.precio_centavos, p.descripcion,
       ARRAY(SELECT unnest(p.tallas) UNION SELECT e.talla FROM existencias e WHERE e.sku = p.sku ORDER BY 1) AS tallas,
       ARRAY(SELECT f.ruta FROM generate_series(0, 3) AS r(ranura)
               LEFT JOIN fotos_producto f ON f.sku = p.sku AND f.ranura = r.ranura ORDER BY r.ranura) AS fotos,
       p.mas_vendido_semilla, p.creado_en, p.actualizado_en
  FROM productos p
 WHERE ($1::text[] IS NULL OR p.sku = ANY($1))
 ORDER BY p.sku COLLATE "C";
```

- `tallas` = declaradas ∪ las que tienen fila en `existencias` (aun con 0 pares). `fotos` = 4 ranuras desde `fotos_producto` (sin fila = `null`).
- `crear`: `WITH nuevo AS (INSERT INTO productos … RETURNING sku) INSERT INTO fotos_producto … FROM nuevo, unnest($ranuras, $rutas)`. Se normaliza antes (SKU en mayúsculas), así un duplicado llega como `productos_pkey` → M-PR-11 con `campos.sku`.
- `actualizar`: un solo `UPDATE` con solo los campos presentes (lista fija de columnas; los valores van como parámetros) y normalizados como en el simulado. Si trae `fotos`, en la misma sentencia: `DELETE` de las ranuras que quedan vacías y `INSERT … ON CONFLICT (sku, ranura) DO UPDATE` de las ocupadas. La foto y el producto se confirman o revierten juntos. `actualizado_en` lo manda el caso de uso; sin valor se conserva.
- Dentro de una unidad de trabajo, `obtener` toma `FOR NO KEY UPDATE OF p`. Los casos de uso de fotos leen las 4 ranuras y escriben el arreglo completo, y dos subidas simultáneas a ranuras distintas no se pisan. Se usa NO KEY para no bloquear las altas de existencias del modelo (su llave foránea toma KEY SHARE).
- Precio: `aCentavos`/`aPesos`. Material `''` ↔ `NULL`.

**Sucursales**

- Unicidad: índice `sucursales_nombre_ci_key` (DB-10) → M-SU-02 en `campos.nombre`. `buscarPorNombre` compara con la misma expresión: `lower(regexp_replace(btrim(nombre), '\s+', ' ', 'g')) = lower(regexp_replace(btrim($1), '\s+', ' ', 'g'))`.
- `actualizar`: un `UPDATE` con `coalesce` por campo; `whatsapp` con bandera de presencia (`''` → `NULL`). `sucursales_principal_check` se traduce **aquí** a M-SU-03 (`campos.activa`), no al mensaje genérico de un check.
- `listar`: `WHERE ($1 IS NOT TRUE OR activa)` y orden en JS con `localeCompare('es-MX')`, el mismo que el simulado ("Ábaco" antes que "Centro"). Son pocas filas.
- Los conteos de modelos y pares por sucursal y "También en" los arma `resumirSucursales` del caso de uso con `existencias.listar({ conPares: true })` (DB-01: el puerto no tiene ese método).

**Fotos (`almacenFotos`)**

- Archivo `RUTA_FOTOS/<SKU>-<ranura>-<ms>-<azar>.<ext>` y URL `/fotos/<archivo>`. Es el formato que exige el contrato `sesionesFotos`, en lugar de `<sku>/<ranura>.jpg`. Un nombre nuevo por subida evita que el navegador muestre la foto vieja guardada en caché.
- Se escribe en `.<archivo>.tmp` con `flag: 'wx'` y luego se hace `rename`, así nunca queda una foto a medias. Revisa el tipo real por los primeros bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF….WEBP`), que debe coincidir con el declarado, y que no pase de 2 MB → M-PR-09. Es una defensa adicional: el caso de uso ya valida.
- La ruta **no** la registra el almacén: la guarda `productos.actualizar({ fotos })` dentro de la unidad de trabajo del caso de uso. Si la registrara el almacén, fuera de la transacción, un fallo dejaría la ranura apuntando a un archivo que el caso de uso ya borró. `eliminar(url)` borra además cualquier fila de `fotos_producto` que todavía apunte a esa URL. Ignora URLs ajenas, nombres que no tengan el formato propio y rutas fuera de `RUTA_FOTOS`.

**Pruebas**

```bash
node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/crud.test.js                 # 24: contratos de 05, concurrencia, bloqueos, fotos, paridad con el simulado, público
node --experimental-test-module-mocks --import dotenv/config --test --test-concurrency=1 pruebas/postgres/crud-api.test.js   # suites de API del frontend sin cambios, en modo PostgreSQL
node --import dotenv/config pruebas/carga/catalogo-inventario.js                                        # 2 000 modelos × 3 sucursales
```

Mientras 06 no entregue `repositorios/movimientos.js` y `repositorios/ventas.js`, `pruebas/postgres/apoyo-crud.js` usa sustitutos que viven **solo en las pruebas** y escriben y leen las tablas reales (`movimientos.registrar`/`listar`/`listarAutores` y `ventas.listar`). Se desactivan solos cuando aparecen los archivos de 06.

**Para 06:** `existencias.descontar` ya da el conflicto con `datos.disponibles` que esperan M-VE-02, M-AP-04, M-AP-05 y M-TR-05: el caso de uso elige el mensaje. Si una unidad descuenta varias existencias, hágalo en orden (sku, sucursal, talla), como pide §7. `existencias.listar({ sku })` dentro de una unidad bloquea **todas** las filas del modelo; úselo solo cuando vaya a reemplazarlas.

### 14.3 Estrategia de bloqueo de operaciones (backend/06)

> Escrita por backend/06 el 14/12/2026. Reporte: `docs/reportes/backend-06-operaciones.md`.

**Piezas**

| Pieza | Archivo | Tablas |
|---|---|---|
| `repos.folios` | `repositorios/folios.js` | `folios` |
| `repos.ventas` | `repositorios/ventas.js` | `ventas`, `partidas_venta` |
| `repos.anticipos` | `repositorios/anticipos.js` | `anticipos` |
| `repos.apartados` | `repositorios/apartados.js` | `apartados`, `historial_apartado` |
| `repos.traspasos` | `repositorios/traspasos.js` | `traspasos` |
| `repos.movimientos` | `repositorios/movimientos.js` | `movimientos` (solo inserción) |
| Tarea de vencimientos | `src/infraestructura/tareas/vencimientos.js` → `crearTareaVencimientos({ pool, registro })` | bloqueo consultivo |

**Orden de bloqueo real** (todos los casos de uso lo siguen; corrige el orden escrito en §7):

```
apartado o traspaso (FOR UPDATE)  →  existencias, en orden (sku, sucursal, talla)  →  contador de folios
```

Los casos de uso descuentan o suman existencias **antes** de pedir el folio (venta, entrega, envío), así que el contador es siempre lo último que se bloquea y nunca hay un ciclo existencia ↔ folio. `registrarVenta` descuenta sus partidas en orden (sku, talla) (cambio de 06, E06-8). Varias filas de apartados se bloquean en orden de folio.

**Folios**

```sql
INSERT INTO folios (tipo, ultimo) VALUES ($1, 1)
ON CONFLICT (tipo) DO UPDATE SET ultimo = folios.ultimo + 1 RETURNING ultimo;
```
- Es el `UPDATE … RETURNING` de §7. El `INSERT` solo actúa si falta la fila del tipo. El bloqueo de la fila serializa a los concurrentes. Dentro de la unidad, un `ROLLBACK` devuelve el número, así que no quedan huecos. Como el bloqueo dura hasta el `COMMIT`, las ventas se confirman en el orden de sus folios.

**Ventas y anticipos**
- `ventas.crear` guarda la venta y sus partidas en **una** sentencia: `WITH v AS (INSERT INTO ventas … RETURNING folio) INSERT INTO partidas_venta … FROM v, unnest(…) WITH ORDINALITY`. Las dos quedan o ninguna, aun fuera de una unidad.
- Las lecturas usan una consulta con `json_agg(… ORDER BY renglon)` y `GROUP BY v.folio`, sin N+1. El orden es más reciente primero: `fecha DESC, length(folio) DESC, folio DESC` (el folio se compara por número, como el simulado).
- `id_operacion` es `uuid`. `buscarPorIdOperacion` con un texto que no es UUID devuelve `null` sin consultar.
- Anticipos: `INSERT … RETURNING` (id serial). Se listan por fecha, sucursales y folio del apartado.

**Apartados: bloqueo en dos pasos**

```sql
-- dentro de una unidad de trabajo
SELECT folio FROM apartados WHERE folio = $1 FOR UPDATE;               -- 1) bloquear
SELECT a.…, (SELECT json_agg(… ORDER BY renglon) FROM historial_apartado h WHERE h.folio = a.folio) AS historial
  FROM apartados a WHERE a.folio = $1;                                 -- 2) leer (sentencia nueva)
```
- **Por qué en dos pasos.** En READ COMMITTED, una sentencia `SELECT … FOR UPDATE` que esperó un bloqueo devuelve la fila **nueva** de `apartados`, pero la subconsulta del historial conserva la foto **de antes** de esperar. Así, la segunda acción escribiría su historial sobre el viejo y borraría la entrada de la primera. Con la lectura en una sentencia nueva se ve lo confirmado. Lo prueba `operaciones.test.js` (si se quita, falla).
- `listar` dentro de una unidad sigue el mismo patrón. Primero `SELECT folio … WHERE <filtros> ORDER BY folio FOR UPDATE` y después la lectura. Mientras espera, PostgreSQL **reevalúa el filtro** con la fila confirmada: un apartado que otra transacción ya venció o canceló deja de estar "vivo" y no se procesa. Por eso dos `vencerPendientes` simultáneos devuelven los pares **una** vez, aun sin la tarea. No se usa `SKIP LOCKED`: `listar` es genérico, también se usa para buscar duplicados, y saltar filas bloqueadas escondería apartados vivos.
- `listar({ clienteId })` dentro de una unidad toma antes `pg_advisory_xact_lock(0x4150, clienteId)`. Así se serializan las solicitudes del mismo cliente: dos envíos simultáneos de la misma solicitud no crean dos folios (6.8). El bloqueo se libera al terminar la transacción.
- `actualizar` es una sola sentencia: `UPDATE apartados SET <solo campos presentes> … RETURNING`, más el reemplazo del historial (upsert de los renglones 1..n y `DELETE` de los mayores que n) en CTE. Falla con `ErrorNoEncontrado` si el folio no existe.
- `crear` inserta el apartado y su historial en una sentencia con `WHERE NOT EXISTS (folio)`. Un folio repetido da siempre "El folio AP-x ya existe.", aunque otros datos violen un CHECK.

**Traspasos**
- `obtener` toma `FOR UPDATE` dentro de la unidad, en una sola sentencia: no hay tablas hijas, así que la fila que devuelve tras esperar ya es la confirmada.
- `actualizar` a un estado final (`Recibido`, `Cancelado`) agrega `AND estado = 'En tránsito'`. Si no actualiza nada, responde 409 "Este traspaso ya fue <estado>.". Es una segunda defensa: aunque un caso de uso no leyera con bloqueo, nadie recibe dos veces ni recibe y cancela.
- `crear` usa `WHERE NOT EXISTS (folio)`, igual que apartados. `listar` filtra por origen o destino y ordena por folio de mayor a menor.

**Movimientos**
- Solo `registrar` (`INSERT … RETURNING`). La base rechaza `UPDATE` y `DELETE` con el trigger de 0005.
- `listar` cuenta el total y trae la página en **una** consulta: `SELECT t.total, m.* FROM (SELECT count(*) …) t LEFT JOIN LATERAL (… ORDER BY fecha DESC, id DESC LIMIT $n OFFSET $m) m ON true`. El total y la página salen del mismo instante. Se pagina con `limite`/`desplazamiento`, como define el puerto (K6 pide 50).
- `listarAutores`: `DISTINCT ON (usuario_id)` con los datos del primer movimiento de cada autor (incluye a "Sistema"), ordenado por nombre en JS.

**Tarea de vencimientos**
- `crearTareaVencimientos({ pool, registro })(revisar)`. Toma `pg_try_advisory_lock(6060606)` en una conexión propia del pool y ejecuta `revisar` (el caso de uso `revisarVencimientos`, inyectado porque la infraestructura no puede importar casos de uso). Después suelta el bloqueo.
  - Si otra instancia lo tiene, **no espera**: omite la vuelta y lo registra.
  - Si el proceso muere, PostgreSQL suelta el bloqueo al cerrar la conexión.
- El índice la expone como `infra.tareas.vencimientos` y `contenedor.js` como `contenedor.tareas.vencimientos`. En el simulado solo ejecuta y registra. La programa `presentacion/modulos/apartados/tareas.js`: al iniciar y cada hora.
- Cada vuelta registra `[vencimientos] N apartado(s) vencido(s) (AP-…), M cliente(s) bloqueado(s).`.
- Es idempotente: un apartado vencido ya no está vivo y cada folio cuenta una vez como incumplimiento.

**Pruebas**

```bash
node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/operaciones.test.js                                   # 16: concurrencia, bloqueos y tarea
node --experimental-test-module-mocks --import dotenv/config --test --test-concurrency=1 pruebas/postgres/operaciones-api.test.js  # 75: suites del frontend sin cambios
```

Mientras 08 y 07 no entreguen, `pruebas/postgres/apoyo-operaciones.js` usa sustitutos que viven **solo en las pruebas**:
- `repos.operaciones`, sobre la tabla real.
- `informes.totalesVentas` y `corteDeCaja`, con las funciones del dominio aplicadas a las ventas y los anticipos reales.

Los dos se desactivan solos en cuanto existen los archivos de 08 y 07.

### 14.4 Consultas de informes (backend/07)
_Pendiente._

### 14.5 Estrategia de idempotencia (backend/08)

> Escrita por backend/08 el 14/12/2026. Reporte: `docs/reportes/backend-08-sincronizacion.md`.

**Piezas**

| Pieza | Archivo | Tablas |
|---|---|---|
| `repos.operaciones` | `repositorios/operaciones.js` → `crearRepositorioOperaciones` | `operaciones` (+ lectura de `ventas`, `anticipos`) |
| Tarea de limpieza | `src/infraestructura/tareas/limpieza-operaciones.js` → `crearTareaLimpiezaOperaciones({ pool, registro })` | bloqueo consultivo `8080808` |
| Programación | `src/presentacion/modulos/sincronizacion/tareas.js` (al iniciar y cada 24 h) | — |
| Límite de 200 KB | `src/presentacion/modulos/sincronizacion/api.js` → 413 | — |

**Bloqueo por `idOperacion`.** `ejecutarIdempotente` (sin cambios) hace `obtener → trabajo → registrar` en una unidad. Dentro de una unidad, `obtener` hace primero:

```sql
SELECT pg_advisory_xact_lock(20304 /* 0x4F50 'OP' */, hashtext($1));  -- $1 = id en minúsculas
SELECT * FROM operaciones WHERE id_operacion = $1;                    -- sentencia nueva: ve lo confirmado
```

- La segunda petición con el mismo id espera al `COMMIT`/`ROLLBACK` de la primera y devuelve lo guardado: no vuelve a descontar existencias ni a pedir folio. Esto vale para la cola, para `POST /ventas` y para las acciones de apartado con `idOperacion`, porque todos pasan por `ejecutarIdempotente`.
- **Orden de bloqueo completo:** `idOperacion (consultivo) → apartado/traspaso → existencias (sku, sucursal, talla) → folios`. El consultivo es siempre el primero y cada unidad toma uno solo. Una colisión de `hashtext` solo hace que dos ids distintos esperen uno al otro.
- Fuera de una unidad (paso 3 de `aplicarOperaciones`, que solo verifica al dueño) **no** se bloquea.
- Sin este bloqueo, dos envíos simultáneos de una operación nueva ejecutaban los dos el trabajo. El segundo respondía un conflicto falso ("La operación ya se registró." o M-VE-02) en vez del resultado guardado. Las 4 pruebas de concurrencia de `sincronizacion.test.js` fallan si se quita.
- **Rechazos:** la unidad se revierte (y suelta el bloqueo) y el rechazo se guarda en otra unidad, que vuelve a tomar el bloqueo y comprueba que no exista. Dos envíos simultáneos sin existencia dejan **un** registro `rechazada` y responden lo mismo.

**Segunda barrera.** Si el id no está en `operaciones`, `obtener` lo busca en `ventas.id_operacion` y en `anticipos.id_operacion` (los dos son únicos) y lo devuelve como `aplicada`, con el mismo `detalle` que guardan los casos de uso:
- venta → `{ folio }`;
- entrega → `{ folio: AP, ventaFolio }`;
- anticipo → `{ folio: AP, anticipoId }`.

Así, una operación cuyo registro ya se limpió y se reenvía tarde no se duplica ni responde un conflicto.

**`registrar`.** `INSERT … VALUES (…, COALESCE($4, now()), …)` sin `ON CONFLICT`. Un id repetido da `operaciones_pkey` → `ErrorConflicto('La operación ya se registró.')`, como pide el contrato. No sobrescribe.

**Limpieza.** `limpiarAntiguas(dias = 90, ahora?)`: `DELETE FROM operaciones WHERE recibida_en < coalesce($2, now()) - make_interval(days => $1)`, sobre el índice `operaciones_recibida_en_idx`. No es parte del puerto. La tarea la corre con `pg_try_advisory_lock(8080808)` en una conexión propia (`conBloqueoConsultivo` de 06). Si otra instancia la tiene, se omite la vuelta. En el simulado no hace nada.

**Límites de `POST /sincronizacion`.** Hasta 50 operaciones; con 51 → 400 `campos.operaciones` (frontend/13). Hasta 200 KB; si pasa → **413**: "La petición de sincronización es demasiado grande (máximo 200 KB). Envía menos operaciones por petición." Más de 1 MB lo corta antes el analizador global de `app.js` (400 "La petición es demasiado grande.").

**Pruebas**

```bash
node --experimental-test-module-mocks --import dotenv/config --test --test-concurrency=1 pruebas/postgres/sincronizacion.test.js   # 25: suites de 13 sin cambios + 12 de 08
```

## 15. Variables de entorno del modo PostgreSQL

| Variable | Uso |
|---|---|
| `MODO_DATOS=postgres` | Activa este índice (contenedor.js) |
| `DATABASE_URL` | Base de la aplicación y de `db:migrar` / `db:sembrar` / `db:reiniciar` |
| `DATABASE_URL_PRUEBAS` | Solo pruebas de contrato e infraestructura; **otra** base, con "prueba" o "test" en el nombre |
| `RUTA_FOTOS` | Igual que en el simulado |

`.env.example` (dueño 11, D-09) debe agregar `DATABASE_URL_PRUEBAS=` (solicitud en el reporte de 02).
