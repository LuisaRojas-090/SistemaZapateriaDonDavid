# Reporte de entrega — backend/10 Pruebas del backend

> **Agente:** `backend/10` Pruebas · **Fecha:** 14/12/2026 · **Rama:** `backend-luisa` · **Base:** `a1b6e5d`
> **Entradas leídas:** `agents/backend/10-pruebas-backend.md`, especificación §4, §6, §9–§12, §14 y §15, `docs/contratos/` (`api.md`, `guardias.md`, `CAMBIOS.md`, `postgres.md`), `docs/plan-backend.md` y los reportes `backend-01` a `backend-09`.
> **Entorno:** Node v24.18.0, Windows 11, PostgreSQL en Docker (`zapateria-db-postgres-1`), base de pruebas `zapateria_pruebas` (`DATABASE_URL_PRUEBAS`).
> **No se corrigió código:** no cambié nada en `src/`. Solo escribí pruebas, defectos, el script `test:backend` y este reporte.

## 1. Resumen

- **Contratos** contra PostgreSQL: **33/33**.
- **API por rol:** se probaron 51 endpoints × 5 roles = 255 combinaciones; dieron lo esperado **254/255**. La única diferencia fue un dato de partida mal elegido en la prueba, no un defecto (§3).
- **Peticiones manipuladas:** 10/10.
- **Validación F1–F13:** 15/15.
- **Escenarios ★:** 12/12 (1, 2, 6–15, 19).
- **Concurrencia:** 6/6, con 2 instancias y 5 rondas por caso.
- **Equivalencia simulado ↔ PostgreSQL:** sin diferencias en 40 operaciones y 65 lecturas.
- **Seguridad:** 8 correctas y 6 que fallan por defectos registrados (B-002 a B-005).
- **Recuperación:** nunca queda nada a medias. Pero **el servidor se cae** si se pierde la conexión con una transacción abierta (**B-006, Alta**).
- **Rendimiento: no medido.** La carga se generó (2 009 productos, 50 000 ventas, 100 000 movimientos), pero la medición se detuvo antes de empezar por B-007. Por indicación del equipo, no se volvió a correr (§6).
- **Defectos nuevos:** B-002 a B-008.
  - 2 **Altos**: B-002 (montaje de seguridad de 09 sin aplicar) y B-006 (caída del proceso).
  - 5 **Bajos**: B-003, B-004, B-005, B-007 y B-008.
  - Todos están **abiertos**.
- **Criterio "cero críticos o altos abiertos": no se cumple.** Las pruebas backend **no** quedan sin fallas, así que la fase 6 (despliegue, 11) no debería empezar hasta cerrar B-002 y B-006.

## 2. Resumen por categoría

| # | Categoría | Archivo | Aprobadas / totales | Notas |
|---|---|---|---|---|
| 1 | Contratos (14 puertos) | `npm run test:contratos:postgres` | **33/33** | 24 s |
| — | Suites PostgreSQL de 02–08 (regresión) | `pruebas/postgres/*.test.js` | 225/228 + 1 omitida | Ver la tabla de abajo |
| 2 | API endpoint × rol | `pruebas/api-postgres/matriz-roles.test.js` | 51/52 pruebas (254/255 celdas) | §3 |
| 2 | Peticiones manipuladas | `pruebas/api-postgres/manipulacion.test.js` | **10/10** | §4 |
| 3 | Validación F1–F13 | `pruebas/api-postgres/validacion.test.js` | **15/15** | §5 |
| 4 | Escenarios ★ | `pruebas/api-postgres/escenarios.test.js` | **12/12** | §5 |
| 5 | Concurrencia | `pruebas/carga/concurrencia.test.js` | **6/6** | §7 |
| 6 | Seguridad | `pruebas/api-postgres/seguridad.test.js` | **8/8 + 6 `todo`** | Los `todo` son B-002 (×3), B-003, B-004 y B-005 |
| 7 | Rendimiento | `pruebas/carga/rendimiento.js` | **No medido** | §6 |
| 8 | Equivalencia | `pruebas/api-postgres/equivalencia.test.js` | **2/2** (0 diferencias) | §8 |
| 9 | Recuperación | `pruebas/api-postgres/recuperacion.test.js` | **5/5 + 2 `todo`** (con `RECUPERACION_DOCKER=1`) | Los `todo` son B-006 (§9) |

**Suites PostgreSQL existentes** (corrida de línea base, sin carga en paralelo):

| Suite | Resultado | Nota |
|---|---|---|
| `autenticacion` | 25/25 | |
| `crud` | 24/24 | |
| `crud-api` | 24/25 | Falla D05-6 → **B-008** |
| `operaciones` | 16/16 | |
| `operaciones-api` | **75/75** | Los 2 *timeouts* que vio 09 eran por la carga en paralelo: sin carga no se reproducen |
| `sincronizacion` | 25/25 | |
| `informes-equivalencia` | 2/2 | |
| `infraestructura` | 34/35 + 1 omitida | La omitida es la de "repositorio no implementado" |

Las pruebas `todo` se ejecutan y muestran su falla, pero no detienen la suite. Al cerrar cada defecto, el dueño quita su `todo`.

## 3. Matriz endpoint × rol (modo PostgreSQL)

Para cada celda se verificó el código y, en los errores, el formato de la §11: `{ error: { tipo, mensaje, campos } }`, con `no_autenticado` para 401 y `sin_permiso` para 403. Las peticiones que cambian datos se hicieron sobre una base recién reiniciada para cada rol, con datos de partida en su propia sucursal.

| Endpoint | público | cliente | vendedor | encargado | admin |
|---|:-:|:-:|:-:|:-:|:-:|
| `POST /sesion` | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 |
| `DELETE /sesion` | ✔ 401 | ✔ 204 | ✔ 204 | ✔ 204 | ✔ 204 |
| `GET /sesion` | ✔ 401 | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 |
| `PUT /sesion/contrasena` | ✔ 401 | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 |
| `PUT /sesion/sucursal-trabajo` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 403 |
| `POST /clientes` | ✔ 201 | ✔ 201 | ✔ 201 | ✔ 201 | ✔ 201 |
| `GET /catalogo/productos` | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 |
| `GET /catalogo/productos/:sku` | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 |
| `GET /catalogo/filtros` | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 |
| `GET /productos` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `POST /productos` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 201 | ✔ 201 |
| `PUT /productos/:sku` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `DELETE /productos/:sku/existencias` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `PUT /productos/:sku/fotos/:ranura` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 200 |
| `DELETE /productos/:sku/fotos/:ranura` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 200 |
| `GET /sucursales` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `POST /sucursales` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 201 |
| `PATCH /sucursales/:id` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 200 |
| `GET /empleados` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 200 |
| `GET /empleados?sucursal=:id` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `POST /empleados` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 201 |
| `PATCH /empleados/:usuario` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 200 |
| `DELETE /empleados/:usuario` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✖ 404 (ver nota) |
| `POST /usuarios/:usuario/contrasena-temporal` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 200 |
| `GET /clientes` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 200 |
| `POST /clientes/:usuario/desbloqueo` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 403 | ✔ 200 |
| `GET /punto-de-venta/productos` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `POST /ventas` | ✔ 401 | ✔ 403 | ✔ 201 | ✔ 201 | ✔ 201 |
| `GET /ventas` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `POST /apartados` | ✔ 401 | ✔ 201 | ✔ 403 | ✔ 403 | ✔ 403 |
| `GET /mis-apartados` | ✔ 401 | ✔ 200 | ✔ 403 | ✔ 403 | ✔ 403 |
| `POST /apartados/:folio/whatsapp` | ✔ 401 | ✔ 200 | ✔ 403 | ✔ 403 | ✔ 403 |
| `GET /apartados` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `POST /apartados/:folio/confirmacion` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `POST /apartados/:folio/anticipo` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `POST /apartados/:folio/entrega` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `POST /apartados/:folio/extension` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `POST /apartados/:folio/cancelacion` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `POST /apartados/:folio/vencimiento-simulado` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `GET /traspasos` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `POST /traspasos` | ✔ 401 | ✔ 403 | ✔ 201 | ✔ 201 | ✔ 201 |
| `POST /traspasos/:folio/recepcion` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `POST /traspasos/:folio/cancelacion` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `GET /movimientos` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `GET /informes/resumen` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `GET /informes/reporte` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `GET /informes/reporte.csv` | ✔ 401 | ✔ 403 | ✔ 403 | ✔ 200 | ✔ 200 |
| `POST /sincronizacion` | ✔ 401 | ✔ 403 | ✔ 200 | ✔ 200 | ✔ 200 |
| `GET /salud` | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 |
| `GET /openapi.yaml` (09) | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 |
| `GET /docs` (09) | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 | ✔ 200 |

**Nota sobre la celda ✖.** La prueba desactivaba a `inactivo`, una cuenta que ya estaba desactivada; responder 404 en ese caso es razonable. Cambié el dato de partida a `vendedor` (activo), pero **no repetí la corrida** después del cambio. Ese 204 queda cubierto en otras pruebas: `seguridad.test.js` (cuenta desactivada) y `equivalencia.test.js` (`DELETE /empleados/rosa.eq` → 204 en los dos modos).

## 4. Peticiones manipuladas (10/10)

- **Encargado que manda otra sucursal.**
  - Alta en Her-Vaz → 403.
  - Edición con filas de El Inge → El Inge no cambia.
  - La baja solo afecta a Don David.
- **Vendedor que pide productos o vende en Don David** → 403, sin descontar nada.
- **"Trabajando en" a una sucursal inactiva, inexistente o `"1 OR 1=1"`** → 400.
- **Apartados de otra sucursal:**
  - vendedor o encargado confirmando, cancelando o venciendo → 403;
  - las listas solo traen su sucursal.
- **Cliente sobre el apartado de otro** (WhatsApp o confirmación) → 403. `mis-apartados` no muestra apartados ajenos.
- **Precios del navegador ignorados.** El servidor usa los precios del catálogo aunque se envíen `precio`, `precioUnitario`, `subtotal`, `total`, `saldo`, `estado` o `clienteId`:
  - venta: $2 598;
  - apartado: $1 299, en estado `Registrada` y con su dueño real;
  - entrega: cobra el saldo real, $1 099.
- **Traspaso con origen ajeno (vendedor):** Her-Vaz no pierde pares.
- **Recepción o cancelación de traspasos ajenos** → 403.
- **Encargado que filtra datos de otra sucursal:** ventas de El Inge, inventario e informes solo muestran su sucursal.
- **Escalada de privilegios:**
  - el encargado no puede crear empleados, restablecer la contraseña del admin ni desactivar sucursales;
  - el admin no puede crear otro admin (400);
  - un registro con `rol: "admin"` queda como cliente.

## 5. Validación (15/15) y escenarios ★ (12/12)

**Validación.** Con valores límite (mínimo − 1, mínimo, máximo, máximo + 1) se comprobó:
- todos los errores de campo vuelven a la vez en `campos`;
- `mensaje` es uno de ellos;
- los textos coinciden **exactamente** con la §10.

Por formulario:
- F1: 3–30 y 1–72; se recorta y pasa a minúsculas; JSON mal formado → 400.
- F2: M-AUT-03…07; el teléfono acepta guiones; usuario único sin distinguir mayúsculas.
- F3: M-AUT-01 en `actual`, M-AUT-06 y M-AUT-08.
- F4: pares 1–5 enteros; M-AP-04; sucursal inactiva.
- F5: todos los campos y la matriz de tallas (M-PR-01…08); límites válidos 18/35, 999, 1/99 999 y SKU en mayúsculas.
- F6: valores inválidos se ignoran; mínimo > máximo se intercambia.
- F7: M-AP-03 con $130; máximo igual al total; 2 decimales.
- F8: forma de pago.
- F9: M-TR-01…05, nota de 120, destino inactivo.
- F10: M-SU-01, M-SU-02 (sin mayúsculas ni espacios), WhatsApp.
- F11: M-EM-02, M-AUT-04, rol inválido, duplicado, Vendedor por omisión y contraseña temporal de 8 caracteres.
- F12: filtros inválidos sin 500.
- F13: M-VE-01, pares enteros > 0, `idOperacion` UUID.

Sobre F9: cuando la talla no tiene existencia en el origen, M-TR-03 aparece en `campos.sku`. Es correcto, porque el mensaje habla de modelo y talla.

**Escenarios ★.** Pasan todos (1, 2, 6–15 y 19) y cada uno se revisó también con SQL directo:

| Escenario | Qué se comprobó |
|---|---|
| ★1 | Pantalla inicial de cada rol; con contraseña temporal no hay acceso hasta cambiarla |
| ★2 | El límite de intentos vive en `limites_intentos` |
| ★6 | Duplicado y WhatsApp |
| ★7/★8 | Anticipo de $129 rechazado; el sugerido separa un par; entrega por el saldo; corte con anticipo y venta |
| ★9 | Bloqueo con el motivo exacto, M-AP-06 y desbloqueo con historial |
| ★10/★11 | Alta, edición y baja por sucursal con movimientos; el encargado queda limitado a su sucursal y no sube fotos |
| ★12 | Folios V-000001 y V-000002, informes y movimientos (uno por partida) |
| ★13 | Dos instancias por el último par: 201/409 con el texto exacto de M-VE-02 |
| ★14 | Traspasos con motivos exactos en la bitácora |
| ★15 | Página 403 y API 403 |
| ★19 | Lote reenviado en paralelo; rechazo en conflicto |

## 6. Rendimiento — no medido

- **Qué se generó** (base de pruebas): 2 009 productos, 54 049 existencias, 50 000 ventas, 100 001 partidas, 6 000 anticipos, 3 000 apartados y 100 000 movimientos. Tardó 58,7 s.
- **Qué falló.** El script preparaba 20 sesiones de admin **en paralelo** y la número 15 recibió 429. De ahí salió el defecto **B-007**.
- **Qué se cambió.** El script ahora inicia las sesiones en serie.
- **Qué falta.** El segundo intento (con `--sin-generar`) también recibió 429, porque el contador de la corrida anterior sigue guardado en `limites_intentos`. Por indicación del equipo, la prueba de carga **no se volvió a correr**.

**No hay p50 ni p95** para catálogo (< 300 ms), inventario (< 500 ms), movimientos (< 200 ms), resumen (< 300 ms) ni venta (< 150 ms). Este criterio queda **pendiente**.

Para medirlo: `node --import dotenv/config pruebas/carga/rendimiento.js`. Esa forma regenera la carga y reinicia la base, así que también limpia el contador. La opción `--sin-generar` sigue fallando mientras haya intentos guardados en `limites_intentos`. El script escribe la tabla de resultados y `pruebas/api-postgres/.resultados/rendimiento.json`, y sale con 1 si algún p95 no cumple.

Antecedentes de otros agentes, medidos con supertest en serie (no con 20 usuarios): 05 midió catálogo e inventario, y 07 midió informes.

## 7. Concurrencia (6/6, 2 instancias de la app, 5 rondas)

| Caso | Resultado |
|---|---|
| Último par vendido dos veces a la vez | 5/5 rondas: exactamente un 201 y un 409; existencia 0, nunca negativa |
| 10 cajas por 3 pares | 3 aplicadas y 7 × 409; 0 existencias negativas |
| 20 ventas en paralelo | Folios V-000001…V-000020, sin huecos ni repetidos |
| 20 más con 5 sin existencia | 15 aplicadas con V-000021…V-000035; el rechazo no consume folio |
| Anticipo y cancelación simultáneos | 5/5 coherentes: el apartado queda `Cancelado` y los pares regresan. Hubo los dos órdenes: "cancelación primero; anticipo 409" y "anticipo y luego cancelación" (con su movimiento `Entrada`) |
| Dos recepciones del mismo traspaso | 5/5: 200/409; suma una sola vez y deja un solo movimiento |
| Recepción contra cancelación | 5/5: gana una de las dos. En las 5 rondas quedó `Recibido`; el invariante de pares se comprobó para los dos estados |
| Lote de sincronización enviado 3 veces a la vez a 2 instancias | 5/5: respuestas idénticas, 3 ventas, 1 rechazo y 4 registros; folios 1, 2 y 3 en el orden del lote |

## 8. Equivalencia simulado ↔ PostgreSQL (0 diferencias)

**La secuencia.** 40 operaciones por la API, con los mismos cuerpos y los mismos `idOperacion` en los dos modos. Cubre:
- sucursales, alta y suma de productos, edición del encargado;
- empleados (alta, cambio de sucursal, baja);
- ventas, incluida una repetida (200) y otra sin existencia (409);
- apartados: duplicado, WhatsApp, anticipo, entrega, extensión, cancelación, dos vencimientos que bloquean, intento bloqueado (403) y desbloqueo;
- traspasos recibido y cancelado;
- un lote de sincronización con rechazo y una venta ya aplicada;
- baja de producto y desactivación de una sucursal.

Los códigos coincidieron en todas (2xx, 409 y 403).

**Las lecturas.** Después se compararon **65 lecturas**: todos los endpoints `GET` con los roles que los usan, incluidos filtros, paginación, el detalle de 11 SKU y el CSV. Solo se normalizaron las fechas ISO y las contraseñas temporales. Resultado: **0 diferencias**.

La única diferencia de comportamiento entre los dos modos que se conoce es B-008 (revocar sesiones), que esta secuencia no ejercita.

## 9. Seguridad y recuperación

**Seguridad — lo que funciona:**
- **Inyección SQL:** 8 cargas (comillas, `;`, `DROP`, `pg_sleep`, `UNION`) en 14 rutas con buscadores y filtros, en el inicio de sesión y en altas. Sin 500, sin demoras, sin resultados de más, y la base sigue intacta. El nombre `O'Higgins; DROP TABLE x` se guarda tal cual.
- **Sesión robada:** después de `DELETE /sesion`, la cookie ya no sirve y la fila de `sesiones` se borra. El id cambia al iniciar sesión (sin fijación) y una cookie inventada no da acceso.
- **Cuenta desactivada:** la sesión se corta y no puede volver a entrar (M-AUT-10). La contraseña temporal revoca las sesiones.
- **Límite de intentos:** 5 fallos dan 429 M-AUT-02, también con la contraseña correcta y también **en otra instancia** (vive en PostgreSQL). Otro usuario no queda bloqueado.
- **Cabeceras:**
  - CSP sin `unsafe-eval` ni `unsafe-inline` en scripts, con `frame-ancestors 'none'`;
  - `nosniff`, `X-Frame-Options` y `Referrer-Policy`;
  - sin `X-Powered-By`.
- **Fugas:** ninguna respuesta (17 casos, incluidos errores provocados) trae hashes, pilas ni textos de PostgreSQL.
- **Fotos:** texto con extensión `.jpg`, SVG con `.png`, un ejecutable con `.webp` y un archivo de más de 2 MB → 400 M-PR-09, y no se guarda nada. Una foto válida se sirve como `image/*` con `nosniff`.

**Seguridad — lo que falla:**
- **B-002:** CSRF por origen, 413 y límite general de la API. Hoy solo protege `SameSite=Lax`.
- **B-003:** la cuenta desactivada recibe `sesion_expirada`.
- **B-004:** un byte nulo en el cuerpo da 500.
- **B-005:** el `idOperacion` de otro usuario devuelve su venta en `POST /ventas`.

**Informativo:** `GET /api/v1/sesion` no lleva `Cache-Control: no-store`; las demás respuestas de la API con datos personales sí lo llevan. La §11 no lo exige y no se registró como defecto.

**Recuperación** (servidor real en un proceso hijo):

| Caso | Base de datos | Proceso |
|---|---|---|
| `pg_terminate_backend` a una venta en curso | ✔ nada a medias (ventas, partidas, movimientos, folio y existencias iguales) | ✖ termina con código 1 (**B-006**) |
| `docker stop` durante una venta + `docker start` | ✔ nada a medias | ✖ termina con código 1 (**B-006**) |
| `docker stop` sin operaciones en curso + `docker start` | — | ✔ sigue vivo. Sin base: salud 503, API y página 500 sin detalles. Con la base de vuelta: salud 200 en 32 ms, la sesión sigue y la venta entra (201) |

El apagado ordenado con `SIGTERM` (pendiente de 09) no se pudo probar en Windows.

## 10. Defectos

| ID | Severidad | Título corto | Dueño | Estado |
|---|---|---|---|---|
| B-001 | Baja | E06 intermitente (de 09, e2e) | frontend/07 y 14 | Abierto (no se revisó: e2e fuera de este alcance) |
| **B-002** | **Alta** | Montaje de seguridad de 09 sin aplicar: sin CSRF por origen, sin 413 y sin límite de la API | backend/01 con frontend/02 | Abierto |
| B-003 | Baja | La cuenta desactivada recibe `sesion_expirada` en lugar de `no_autenticado` | backend/04 | Abierto |
| B-004 | Baja | Un `\u0000` en el texto del cuerpo da 500 | backend/02 | Abierto |
| B-005 | Baja | `POST /ventas` con el `idOperacion` de otro usuario devuelve su venta | backend/08 | Abierto |
| **B-006** | **Alta** | Una conexión perdida durante una transacción tumba el proceso | backend/02 (y 06; aviso a 11) | Abierto |
| B-007 | Baja | Inicios de sesión correctos y simultáneos cuentan como intentos (429) | backend/04 | Abierto |
| B-008 | Baja | Revocar sesiones: el simulado no lo hace (D05-6); falla 1 prueba de `crud-api` | frontend/09 y el dueño del simulado | Abierto |

Por severidad: 0 críticos · **2 altos** · 0 medios · 6 bajos (incluido B-001). No se pudo verificar ninguna corrección porque no hubo correcciones en esta fase.

**Decisión pedida a 10 (D05-6):** se acepta el **401** después de restablecer la contraseña (las sesiones se revocan). Se ajusta la prueba del frontend y el simulado (B-008).

## 11. Criterios de aceptación

| Criterio | Estado |
|---|---|
| Todas las pruebas de contrato y de API pasan contra PostgreSQL | ⚠️ Contratos 33/33. API: lo que no pasa son los defectos registrados (pruebas `todo`) y B-008 |
| Cero defectos críticos o altos abiertos | ❌ B-002 y B-006 |
| Concurrencia sin inconsistencias y rendimiento dentro de los límites | ✅ concurrencia · ⏸ rendimiento no medido (§6) |
| Equivalencia simulado–PostgreSQL sin diferencias | ✅ (fuera de B-008, conocida) |

## 12. Comando único

```bash
npm run test:backend
```

**Qué ejecuta.** En serie, con `.env`:
- `pruebas/contratos/postgres.test.js`;
- `pruebas/postgres/*.test.js`;
- `pruebas/api-postgres/*.test.js`;
- `pruebas/carga/concurrencia.test.js`.

**Antes de correrlo:**
- Necesita `DATABASE_URL_PRUEBAS` y la base de Docker arriba.
- Cada prueba deja la base de pruebas con la semilla (`TRUNCATE` + semilla, DB-09).
- `npm run db:reiniciar` trabaja sobre `DATABASE_URL` (la base de desarrollo), no sobre la de pruebas.

**Comandos aparte:**
- Rendimiento: `node --import dotenv/config pruebas/carga/rendimiento.js` (genera la carga y mide).
- Apagado real de PostgreSQL: `RECUPERACION_DOCKER=1` (detiene unos segundos el contenedor `zapateria-db-postgres-1`).

**Mientras B-002 a B-007 sigan abiertos**, la corrida termina con pruebas `todo` y con 1 falla en `crud-api` (B-008).

**No se ejecutó de punta a punta.** Las piezas se corrieron una por una (§2) y, por indicación del equipo, no se repitió la regresión completa. Los ajustes posteriores a la última corrida de cada archivo (el dato de partida de la matriz, §3) quedan sin verificar.

**Sobre O-2.** `npm test` se queda como está (sin la base); `test:backend` va aparte. El script se agregó al `package.json` (de frontend/02), tal como estaba previsto en SC-01. Falta registrarlo en `CAMBIOS.md` (orquestador).

## 13. Archivos

| Archivo | Qué es |
|---|---|
| `pruebas/api-postgres/_apoyo.js` | App real en modo PostgreSQL (`crearContenedor` + `crearApp` con todos los módulos), sesiones, SQL directo, formato de error |
| `pruebas/api-postgres/matriz-roles.test.js` | Matriz endpoint × rol (escribe `.resultados/matriz.md`) |
| `pruebas/api-postgres/manipulacion.test.js` | Peticiones manipuladas |
| `pruebas/api-postgres/validacion.test.js` | F1–F13 con valores límite |
| `pruebas/api-postgres/escenarios.test.js` | Escenarios ★ |
| `pruebas/api-postgres/seguridad.test.js` | Seguridad (con `todo` de B-002 a B-005) |
| `pruebas/api-postgres/equivalencia.test.js` | Simulado ↔ PostgreSQL |
| `pruebas/api-postgres/recuperacion.test.js` | Recuperación con el servidor real (opción Docker) |
| `pruebas/api-postgres/.gitignore` | Ignora `.resultados/` |
| `pruebas/carga/concurrencia.test.js` | Concurrencia con 2 instancias |
| `pruebas/carga/rendimiento.js` | Carga de 2 000 / 50 000 / 100 000 y medición con 20 usuarios |
| `package.json` | Script `test:backend` |
| `docs/qa/defectos/B-002.md` … `B-008.md` | Defectos |
