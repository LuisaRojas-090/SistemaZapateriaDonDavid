# Reporte de entrega — backend/04 Autenticación

> **Agente:** `backend/04` Autenticación · **Fase:** 3 · **Fecha:** 14/12/2026 · **Rama:** `backend-pablo`
> **Contrato publicado:** `docs/contratos/postgres.md` §14.1 (tablas de sesiones y límites, cómo revocar sesiones).
> **Entorno:** PostgreSQL 16 en Docker (`zapateria-db-postgres-1`, puerto 55433, de backend/03). Base de pruebas `zapateria_pruebas`.

---

## 1. Resumen

| Criterio de aceptación | Estado | Evidencia |
|---|---|---|
| Las pruebas de contrato de usuarios y clientes pasan contra PostgreSQL | ✅ 4/4 (\*) | `pruebas/postgres/autenticacion.test.js` → "Contrato · postgres" |
| Las sesiones sobreviven a un reinicio del servidor y caducan a los 30 min sin actividad | ✅ | "la sesión sobrevive a un reinicio", "escenario 20", "una fila vencida ya no autentica" |
| El límite de intentos sobrevive a un reinicio | ✅ | "escenario 2 tras reiniciar el servidor: el límite sigue vigente" |
| Desactivar un empleado invalida su sesión abierta | ✅ | `eliminarEmpleado` revoca 2 sesiones de 2; las dos responden 401 en la siguiente petición |
| Ninguna respuesta de la API contiene hashes ni datos de otras cuentas | ✅ | Se revisaron 6 respuestas (incluidos los errores) y el JSON guardado en `sesiones` |

(\*) Con la suite oficial (`npm run test:contratos:postgres`), 2 de las 4 pruebas de `usuariosClientes` todavía fallan con `No implementado: repos.sucursales.listar (backend/05)`. Esas pruebas llaman a `idsSemilla(repos)` antes de tocar mis repositorios. Corren completas, 4/4, cuando se sustituye `sucursales` por un repositorio de solo lectura que vive solo en las pruebas (§5, E04-7). En cuanto 05 entregue su archivo, la suite oficial pasa sin cambios.

| Suite | Antes | Después |
|---|---|---|
| `pruebas/postgres/autenticacion.test.js` (nueva) | — | ✅ **25/25** |
| `npm run test:contratos:postgres` | 2/33 | **5/33** (+ `usuariosClientes` 2, `sesionesFotos` 1). Las 28 que faltan son todas `No implementado` de 05–08 |
| `npm run test:infra:postgres` | 35/35 | ✅ 35/35 |
| `npm test` (sin base) | 414 pasan | ✅ 414 pasan, 0 fallan (incluida `capas.test.js`) |

## 2. Repositorios implementados

| Archivo | Puerto | Notas |
|---|---|---|
| `src/infraestructura/postgres/repositorios/usuarios.js` | `RepositorioUsuarios` (5 métodos) | Búsqueda sin distinguir mayúsculas por `lower(usuario)` (índice `usuarios_usuario_ci_key`). `crear` con `WHERE NOT EXISTS`, así el duplicado da siempre M-AUT-03 con `campos.usuario` (aviso de 03 resuelto; tiene su propia prueba). `actualizar` en una sola sentencia, sin leer y luego escribir |
| `src/infraestructura/postgres/repositorios/clientes.js` | `RepositorioClientes` (4) | Historial de incumplimientos en la misma consulta (`array_agg`, sin N+1). Un folio cuenta una sola vez gracias a `incumplimientos_pkey` + `ON CONFLICT DO NOTHING`. Alta de cliente e historial en una sola sentencia |
| `src/infraestructura/postgres/repositorios/sesiones.js` | `RepositorioSesiones` (1) | `DELETE FROM sesiones WHERE sess->'usuario'->>'id' = $1` y devuelve cuántas filas borró |

Todas las consultas son parametrizadas, pasan por `_comun.js` (con traducción de errores) y devuelven entidades `normalizar*` congeladas.

## 3. Sesiones, revocación y límites

**Almacén de sesiones** (`src/infraestructura/postgres/almacen-sesiones.js`, DB-17)
- Usa `connect-pg-simple` sobre el pool de la aplicación, con `tableName: 'sesiones'`, sin `createTableIfMissing`, y limpia las filas vencidas cada 15 min.
- `index.js` lo carga por convención y `sesion.js` lo usa **sin cambios**. `cerrar()` detiene la limpieza antes de `pool.end()`.
- Cookie `dd.sid`: `HttpOnly`, `SameSite=Lax`, `Secure` en producción y `maxAge` de 30 min con `rolling`. `expire` se renueva en cada petición.
- La inactividad la sigue decidiendo `contextoSesion` con el reloj inyectable (SC-07, sin cambios).

**Revocación**
- `repos.sesiones.revocarDeUsuario(usuarioId)` ya lo llamaban `eliminarEmpleado` y `restablecerContrasena`. No hizo falta tocar ningún caso de uso.
- En el modo simulado el método no hace nada y devuelve 0, como antes.

**Límite persistente** (`src/infraestructura/postgres/almacen-limites.js`, DB-17/SC-08)
- Es un store de `express-rate-limit` sobre `limites_intentos`, con `localKeys: false`.
- `increment` es atómico (`INSERT … ON CONFLICT DO UPDATE`) y reinicia el conteo cuando vence la ventana. `decrement` se usa para no contar los inicios correctos. También implementa `resetKey`, `resetAll`, `get`, limpieza cada 15 min y `shutdown`.
- El tiempo sale de `now()` de la base, así que todos los procesos comparten el mismo reloj.
- Llega al limitador por inyección: `crearInfraestructura` → `infra.almacenLimites` → `contenedor.almacenLimites` → `limitadorInicioSesion(contenedor)`. Si vale `null` (modo simulado), el conteo queda en memoria, igual que antes.
- Si la base falla, la respuesta es 500 M-GEN-06: el límite no se salta.

## 4. Verificaciones de seguridad (supertest, modo PostgreSQL)

| Verificación | Resultado |
|---|---|
| bcrypt costo 12 | ✅ Con `NODE_ENV=production`, un cliente registrado por la API queda con `$2b$12$` en la base |
| El hash nunca sale de la base | ✅ Revisado en inicio correcto, inicio fallido, usuario inexistente, `GET /sesion`, registro y página. Tampoco aparece en el JSON de `sesiones` |
| Tiempo similar para usuario inexistente y contraseña incorrecta | ✅ Medianas de **88,2 ms y 91,7 ms** (bcrypt costo 10 en la prueba, 8 muestras de cada caso; umbral < 35 %) |
| Regeneración del id al iniciar sesión | ✅ El id cambia, el id viejo da 401 y su fila se borra (queda 1 fila) |
| Regeneración del id al cambiar la contraseña | ✅ |
| Cookie `dd.sid` | ✅ `HttpOnly` y `SameSite=Lax`, expira a los 30 min. Sin `Secure` en desarrollo; con `Secure` en producción detrás del proxy (`X-Forwarded-Proto: https`) |
| Expiración a los 30 min con renovación (escenario 20) | ✅ Responde 200 a los 29 + 29 min. A los 31 min sin actividad, 401 `sesion_expirada` una sola vez; después, `no_autenticado` |
| Cuenta desactivada (M-AUT-10) | ✅ 403 M-AUT-10 solo con la contraseña correcta; con una incorrecta, 401. Las sesiones abiertas se revocan con `eliminarEmpleado` o caen en la siguiente petición si se desactiva directo en la base |
| Contraseña temporal | ✅ Cualquier otro endpoint da 403 y cualquier página redirige con 303 a `/cambiar-contrasena` hasta cambiarla. `restablecerContrasena` revoca las sesiones abiertas. `generarContrasenaTemporal` guarda solo el hash |
| Cerrar sesión | ✅ 204 y la fila de `sesiones` se borra |

Escenarios de la especificación cubiertos: **1** (inicio por rol y redirección), **2** (5 fallidos → 429 M-AUT-02; página y API comparten el conteo; otro usuario no queda bloqueado; sobrevive al reinicio), **17** (empleado con contraseña temporal) y **20** (expiración). También el **3** (registro de cliente: usuario y cliente en una transacción, duplicado → 409). **No se ejecutó el 9** (vencimiento → incumplimiento → bloqueo): necesita los repositorios de apartados de 06. La parte que me toca (historial e `incumplimientosBase`) está cubierta por las pruebas de `clientes`.

## 5. Decisiones y desviaciones

| # | Decisión | Por qué |
|---|---|---|
| E04-1 | `usuarios` devuelve `hashContrasena` en todas las lecturas, no solo en un "método de verificación" como pedía la definición | DB-03 y DB-01: el puerto no tiene ese método y el contrato lo exige en `buscarPorUsuario`. La garantía se prueba en la API (§4) |
| E04-2 | Los almacenes viven en `src/infraestructura/postgres/`, no en `src/seguridad/almacen-sesiones.js` | DB-17 (regla de capas) |
| E04-3 | `clientes.listar` no devuelve "número de apartados e incumplimientos activos" | La entidad `Cliente` del puerto no tiene esos campos (`normalizarCliente` los descartaría). Los calcula el caso de uso. Lo que sí está es el historial en una sola consulta, sin N+1 |
| E04-4 | "Registrar incumplimiento", "bloquear" y "desbloquear" se hacen con `clientes.actualizar` | El puerto tiene solo 4 métodos (DB-01). La idempotencia por folio la da la llave primaria |
| E04-5 | Cambios mínimos **fuera de mi territorio** para cerrar SC-08 / E-02-1, con aviso a sus dueños: `src/infraestructura/postgres/index.js` (02: entrada `almacenLimites` en `OTRAS_PIEZAS`, devolverlo y apagarlo en `cerrar()`; también pasa `registro` a los almacenes), `src/configuracion/contenedor.js` (frontend: `almacenLimites: infra.almacenLimites ?? null`) y una línea de JSDoc en `src/aplicacion/puertos/index.js` (frontend) | Sin estos cambios el límite persistente no llega al limitador. Son exactamente los cambios que describen SC-08 y E-02-1 §2. **Se pide a 02 y al orquestador del frontend que los ratifiquen.** La prueba de forma de 02 sigue pasando; 02 puede agregar `almacenLimites` a su lista de claves |
| E04-6 | Sin índice sobre `sess -> 'usuario' ->> 'id'` | La tabla solo guarda sesiones vigentes y se limpia cada 15 min. Si crece, se agrega con una migración nueva (`postgres.md` §14.1) |
| E04-7 | Sustituto de `repos.sucursales` de solo lectura **solo en pruebas** (`pruebas/postgres/apoyo-autenticacion.js`) | `contextoSesion` e `idsSemilla` leen sucursales y el repositorio de 05 aún no existe. Se desactiva solo cuando aparezca `repositorios/sucursales.js`. No se tocó el territorio de 05 |
| E04-8 | `limitadores.js` (pasa a 04 por D-09): `limitadorInicioSesion(contenedor)` usa `contenedor.almacenLimites` | SC-08: inyección por el contenedor, sin importar infraestructura desde seguridad |

**Riesgo conocido (bajo):** si el usuario revocado tiene una petición en curso justo al revocar, `connect-pg-simple` puede volver a escribir su sesión al terminar esa petición (`INSERT … ON CONFLICT`). No tiene efecto práctico:
- Una cuenta desactivada se rechaza en la siguiente petición, porque `contextoSesion` revisa `activo`.
- Tras un restablecimiento, la sesión refresca `debeCambiarContrasena = true` desde la base y solo puede cambiar la contraseña, para lo cual hay que conocer la temporal.

## 6. Archivos

| Archivo | Estado |
|---|---|
| `src/infraestructura/postgres/repositorios/usuarios.js` | Nuevo |
| `src/infraestructura/postgres/repositorios/clientes.js` | Nuevo |
| `src/infraestructura/postgres/repositorios/sesiones.js` | Nuevo |
| `src/infraestructura/postgres/almacen-sesiones.js` | Nuevo |
| `src/infraestructura/postgres/almacen-limites.js` | Nuevo |
| `src/seguridad/limitadores.js` | Cambiado (almacén inyectado) |
| `src/infraestructura/postgres/index.js` · `src/configuracion/contenedor.js` · `src/aplicacion/puertos/index.js` | Cambio mínimo, ver E04-5 |
| `pruebas/postgres/autenticacion.test.js` · `pruebas/postgres/apoyo-autenticacion.js` | Nuevos |
| `docs/contratos/postgres.md` §14.1 | Escrita |

## 7. Solicitudes y avisos

- **frontend/02 (dueño de `package.json`):** agregar el script `"test:autenticacion:postgres": "node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/autenticacion.test.js"`. Mientras tanto se corre con ese mismo comando.
- **02:** ratificar E04-5. En `postgres.md` v1.1, marcar ✅ las filas de 04 en §1 y §13 y agregar `almacenLimites` a la tabla §13 y a §12.
- **05:** cuando exista `repos.sucursales`, la suite oficial `usuariosClientes` pasa 4/4 sin cambios y el sustituto de pruebas deja de usarse solo.
- **06:** el escenario 9 (incumplimiento → bloqueo) queda para cuando existan apartados. `clientes.actualizar({ incumplimientos })` acepta el historial completo y es idempotente por folio.
- **10/11:** `.env` no existe en el repositorio. Las pruebas se corrieron con `DATABASE_URL=…:55433/zapateria` y `DATABASE_URL_PRUEBAS=…:55433/zapateria_pruebas` en la terminal.
- **Orquestador:** el código y este reporte se publicaron en el commit `351b94f`, cuyo mensaje dice "backend-03". El contenido es de 04 (13 archivos, §6). No se reescribió el historial.

## 8. Segunda verificación (14/12/2026)

Se volvieron a correr las pruebas sobre el mismo contenedor (`zapateria-db-postgres-1`, puerto 55433), sin cambiar código:

| Suite | Resultado |
|---|---|
| `pruebas/postgres/autenticacion.test.js` | ✅ 25/25. Tiempos: mediana de 113,4 ms con usuario inexistente y de 108,5 ms con contraseña incorrecta |
| `npm run test:contratos:postgres` | 5/33. Las 28 fallas son `No implementado` de otros agentes: `sucursales.listar` (21), `sucursales.crear`, `productos.crear`, `productos.listar` (05), `folios.siguiente`, `folios.actual` (06) y `operaciones.registrar` (08). Ninguna sale de un repositorio de 04 |
| `npm run test:infra:postgres` | ✅ 35/35 |
| `npm test` (sin base) | ✅ 414 pasan, 0 fallan (la suite de PostgreSQL se omite) |
