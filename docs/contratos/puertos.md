# Contrato de puertos de datos

> Dueño: agente 02 Arquitecto. Código: `src/aplicacion/puertos/` (JSDoc con `@typedef` y `@callback`).
> Verificación: `pruebas/contratos/` (33 pruebas; pasan con el simulado y deben pasar con PostgreSQL).

## 1. Reglas comunes

- **Todo es asíncrono** (devuelve `Promise`), también en el simulado.
- Los repositorios **devuelven entidades normalizadas** con `normalizar<Entidad>` de `src/dominio/entidades/` (objetos congelados, `camelCase`, exactamente los campos de la §5). Nunca devuelven filas crudas.
- **Sin reglas de negocio**: solo leer, escribir, bloquear y garantizar unicidad/atomicidad. Los cálculos viven en el dominio y las decisiones en los casos de uso.
- **Errores**: solo los de `src/dominio/errores.js` (`ErrorConflicto`, `ErrorNoEncontrado`, `ErrorValidacion`). Nunca se propaga el texto de PostgreSQL.
- **Dinero** en pesos con decimales hacia arriba; PostgreSQL guarda centavos y convierte en el repositorio.
- **Fechas** ISO 8601 UTC. Los filtros `desde` son inclusivos y `hasta` exclusivos.
- **Ids**: `sucursales.id`, `usuarios.id`, `anticipos.id`, `movimientos.id` los asigna el repositorio (enteros crecientes).
- Los casos de uso **no importan repositorios**: los reciben del contenedor (`contenedor.repos`) o de la unidad de trabajo (`ejecutar(contenedor, async (repos) => …)`).

## 2. Repositorios (`contenedor.repos`)

| Puerto | Métodos | Garantías que prueban los contratos | Lo usa (frontend) | Implementa en PostgreSQL |
|---|---|---|---|---|
| `sucursales` | `listar({activas})`, `obtener(id)`, `buscarPorNombre(nombre)`, `crear(datos)`, `actualizar(id, cambios)` | Nombre único sin distinguir mayúsculas ni espacios extra → `ErrorConflicto` con `campos.nombre` (M-SU-02); principal primero | 04, 05, 09, todos | backend/05 |
| `usuarios` | `listar({roles, sucursalId, activo})`, `obtener(id)`, `buscarPorUsuario(usuario)`, `crear(datos)`, `actualizar(id, cambios)` | `usuario` único global sin distinguir mayúsculas → `campos.usuario` (M-AUT-03); `actualizar` no cambia `id` ni `usuario` | 04, 09 | backend/04 |
| `clientes` | `listar()`, `obtener(usuarioId)`, `crear(datos)`, `actualizar(usuarioId, cambios)` | Uno por usuario existente | 04, 07, 09 | backend/04 |
| `productos` | `listar({skus})`, `obtener(sku)`, `crear(datos)`, `actualizar(sku, cambios)` | SKU único (mayúsculas) → `campos.sku`; `actualizar` no cambia el SKU | 06, 08, 10 | backend/05 |
| `existencias` | `listar({sku, skus, sucursalId, sucursalIds, conPares})`, `obtener(sku, sucursalId, talla)`, `fijar(…, pares)`, `sumar(…, pares)`, `descontar(…, pares)` | **`descontar` atómico**: si no alcanza lanza `ErrorConflicto` (`datos.disponibles`) y no cambia nada; **dos descuentos simultáneos del último par → uno falla**; nunca negativos; una fila con 0 se conserva | 06, 07, 08, 10, 11 | backend/05 (`UPDATE … WHERE pares >= $n` o `FOR UPDATE`) |
| `ventas` | `crear(venta)`, `obtener(folio)`, `buscarPorIdOperacion(id)`, `listar({desde, hasta, sucursalIds, origen})` | Folio e `idOperacion` únicos; más reciente primero | 07, 10, 12, 13 | backend/06 |
| `anticipos` | `crear(datos)`, `listar({desde, hasta, sucursalIds, apartadoFolio})` | Id asignado | 07, 12 | backend/06 |
| `apartados` | `crear(apartado)`, `obtener(folio)`, `actualizar(folio, cambios)`, `listar({clienteId, sucursalIds, estados})` | Folio único; `historial` se reemplaza completo; más reciente primero | 07, 09, 12 | backend/06 |
| `traspasos` | `crear(traspaso)`, `obtener(folio)`, `actualizar(folio, cambios)`, `listar({sucursalIds, estado})` | `sucursalIds` coincide con origen **o** destino; folio descendente | 11, 12 | backend/06 |
| `movimientos` | `registrar(datos)`, `listar({sucursalId, usuarioId, tipo, desde, hasta, limite, desplazamiento})` → `{elementos, total}`, `listarAutores()` | **Solo inserción** (no existen `actualizar` ni `eliminar`); `sucursalId` coincide con origen o destino; fecha e id descendentes | 07, 08, 10, 11 (bitácora) | backend/06 |
| `operaciones` | `obtener(idOperacion)`, `registrar(operacion)` | `idOperacion` único, sin distinguir mayúsculas; no se sobrescribe | 13 (vía `ejecutarIdempotente`) | backend/08 |
| `folios` | `siguiente('V'\|'AP'\|'T')`, `actual(tipo)` | Consecutivos por tipo, sin repetir con 20 peticiones simultáneas; **se revierten** si la unidad de trabajo falla (sin huecos) | 07, 10, 11 (vía `siguienteFolio`) | backend/06 |
| `informes` | `totalesVentas(f)`, `rankingProductos({limite, …f})`, `corteDeCaja(f)`, `paresEnApartado({sucursalIds, ahora})`, `stockCritico({sucursalIds})` | Mismos resultados que `dominio/reglas-negocio/informes.js`; el corte incluye anticipos con concepto "Anticipo" | 12 | backend/07 |
| `sesiones` | `revocarDeUsuario(usuarioId)` → número | En el simulado devuelve 0 (las sesiones viven en memoria) | 09 | backend/04 |

## 3. Otros puertos del contenedor

| Puerto | Forma | Garantías |
|---|---|---|
| `unidadDeTrabajo` | `ejecutar(async (repos) => resultado)` | Todo o nada (revierte existencias, folios, movimientos…); dos unidades concurrentes no ven cambios a medias; una unidad anidada reutiliza la externa. Dentro, usa **solo** los `repos` que recibe. |
| `almacenFotos` | `guardar({ sku, ranura, contenido, tipoMime })` → URL `/fotos/<archivo>`; `eliminar(url)` | Ignora URLs ajenas; no sale de `RUTA_FOTOS`. La validación (M-PR-09) la hace el caso de uso con `validarFoto`. |
| `reloj` | `ahora()` → `Date` | Inyectable: las pruebas usan `fijarAhora`, `avanzarDias` de `aplicacion/comun/reloj.js`. |
| `almacenSesiones` | store de `express-session` o `null` | `null` en el simulado (memoria). En PostgreSQL lo crea backend/04 con `connect-pg-simple`. |
| `modo` | `'simulado'` \| `'postgres'` | — |
| `verificarConexion()` / `cerrar()` | `Promise<boolean>` / `Promise<void>` | Los usa `GET /salud` y el apagado ordenado. |

## 4. Servicios comunes (`src/aplicacion/comun/`)

| Archivo | Exporta | Úsalo para |
|---|---|---|
| `unidad-de-trabajo.js` | `ejecutar(contenedor, trabajo)` | Todo caso de uso que cambie más de un dato. |
| | `ejecutarIdempotente(contenedor, { idOperacion, tipo, usuarioId }, trabajo)` → `{ repetida, resultado, detalle?, error? }` | Venta, confirmación, anticipo, entrega, extensión y cancelación (§12). Si el id ya existe devuelve lo guardado sin volver a ejecutar; un error de negocio se guarda como "rechazada" y se relanza. **No lo anides** dentro de otra unidad. `detalle` debe ser JSON serializable (p. ej. `{ folio }`). |
| `folios.js` | `siguienteFolio(repos, 'V'\|'AP'\|'T')` → `'V-000001'`; `folioProvisional(n)`, `esFolioProvisional(f)` | Dentro de la unidad de trabajo (el número se revierte si falla). |
| `bitacora.js` | `registrarMovimiento(repos, contexto.usuario, datos)`, `registrarMovimientos(…, lista)` | Regla 6.21. Agrega usuario, nombre, rol, sucursal base ("Todas" para admin) y fecha del reloj. Motivos fijos en `MOTIVOS` de `dominio/entidades/movimiento.js`. |
| `contexto.js` | `armarContexto(sesion, sucursales)`, `crearContexto(repos, sesion)` | Lo usa el middleware de sesión (04) para dejar `req.contexto`. |
| `reloj.js` | `reloj`, `ahora()`, `fijarAhora`, `avanzar`, `avanzarDias`, `restablecerReloj` | Nunca uses `new Date()` en un caso de uso: usa `contenedor.reloj.ahora()`. |

### Plantilla de caso de uso

`src/aplicacion/casos-uso/_ejemplo/` (`LEEME.md` + `ajustar-existencia.js`, probado en `pruebas/unitarias/comun/`):

```js
export async function accion(contenedor, contexto, datos) {
  exigir(contexto.rol, 'productos.gestionar', { sucursalId: datos.sucursalId, sucursalTrabajoId: contexto.sucursalTrabajo?.id }); // 1. permiso
  const { valido, campos, valores } = F5.validar(datos, { sucursales: … });                                                      // 2. campos
  if (!valido) throw new ErrorValidacion(campos);
  return ejecutar(contenedor, async (repos) => {                                                                                  // 3. unidad de trabajo
    // 4. reglas del dominio · 5. registrarMovimiento(repos, contexto.usuario, {...})
    return { … };                                                                                                                  // 6. resultado serializable
  });
}
```

## 5. Pruebas de contrato

- `pruebas/contratos/ejecutar-contrato.js` exporta `ejecutarContrato(nombre, crearInfra, { solo? })` y `SUITES`.
- `crearInfra()` devuelve una infraestructura **nueva con la semilla cargada** (`{ repos, unidadDeTrabajo, almacenFotos, cerrar? }`); cada prueba crea la suya y la cierra.
- Suites: forma, sucursales, usuarios y clientes, productos, existencias (incluido el descuento simultáneo), unidad de trabajo (reversión y concurrencia), folios (consecutivos y concurrentes), ventas y anticipos, apartados y traspasos, movimientos, operaciones (idempotencia), informes, sesiones y fotos.
- Simulado: `pruebas/contratos/simulado.test.js`. PostgreSQL (backend/02): crear `pruebas/contratos/postgres.test.js` con su fábrica sobre `DATABASE_URL_PRUEBAS` y **omitir** (`test.skip`) si la variable no existe, para que `npm test` siga pasando sin base de datos.
