# Plantilla de caso de uso

Cada acción del usuario es un archivo en `src/aplicacion/casos-uso/<modulo>/<accion>.js` que exporta
una función `async function <accion>(contenedor, contexto, datos)`:

| Parámetro | Qué es |
|---|---|
| `contenedor` | El de `obtenerContenedor()`: `{ repos, unidadDeTrabajo, almacenFotos, reloj, modo }`. Nunca importes repositorios. |
| `contexto` | `req.contexto` (ver `aplicacion/comun/contexto.js`): usuario, rol, sucursal de trabajo, sucursales visibles. |
| `datos` | Lo que capturó el usuario (cuerpo de la petición o del formulario), sin validar. |

Pasos, en este orden:

1. **Permiso** con `exigir(rol, accion, contexto)` de `dominio/permisos.js` (lanza `ErrorSinPermiso`).
2. **Validación de campos** con el archivo de `dominio/reglas-campos/` del formulario (lanza `ErrorValidacion` con `campos`).
3. **Unidad de trabajo** (`ejecutar` o `ejecutarIdempotente` de `aplicacion/comun/unidad-de-trabajo.js`) si cambia más de un dato.
4. **Reglas de negocio** del dominio (nunca recalcules en la vista ni en la ruta).
5. **Bitácora** con `registrarMovimiento` si cambian existencias, apartados o traspasos.
6. Devuelve un objeto serializable (lo usa la página EJS y la API por igual).

`ajustar-existencia.js` es un ejemplo completo y probado (`pruebas/unitarias/comun/servicios-comunes.test.js`).
No lo uses en producción: es solo la plantilla.
