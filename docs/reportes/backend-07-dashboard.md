# Reporte del agente backend/07 · Dashboard (Informes K1)

> Fecha: 14/12/2026 · Rama `backend-luisa`. La entrega no está en commit.

## 1. Qué se entregó

| Pieza | Archivo |
|---|---|
| `RepositorioInformes` en PostgreSQL | `src/infraestructura/postgres/consultas/informes.js` (nuevo) |
| Prueba de equivalencia con el simulado | `pruebas/postgres/informes-equivalencia.test.js` (nueva) |
| Prueba de rendimiento | `pruebas/carga/informes.js` (nueva) |
| Desempate del stock crítico | `src/dominio/reglas-negocio/informes.js` (una línea, ver D07-1) |

## 2. Consultas (los 5 métodos del puerto)

Todas usan consultas parametrizadas. Reglas comunes:

- **Periodo:** `fecha >= desde AND fecha < hasta`. El caso de uso ya calcula `desde` y `hasta` con `rangoPeriodo`, en la medianoche de `America/Mexico_City`. No se usa `AT TIME ZONE` en el `WHERE` porque eso impediría usar el índice.
- **Sucursales:** `sucursalIds` nulo = todas; una lista = solo esas; una lista vacía = ninguna.
- **Dinero:** se suman centavos y se convierten a pesos al final.
- **Orden:** el texto se ordena con `COLLATE "C"`, que da el mismo orden que `localeCompare`.

| Método | SQL | Plan (con 50 000 ventas) |
|---|---|---|
| `totalesVentas` | Vendido y tickets en una subconsulta; los pares en otra (`ventas ⨝ partidas_venta`). | Hoy: `Bitmap Index Scan` en `ventas_fecha_idx` + `partidas_venta_pkey`, ≈ 1 ms. |
| `rankingProductos` | Agrupa partidas por SKU y une con `productos` para nombre y marca. Orden: `pares DESC, importe DESC, sku`. `row_number()` da la posición y `LIMIT $4`. Sin periodo ni sucursal (top 3 del admin), lee solo `partidas_venta`. | Hash join y hash aggregate sobre todo el historial, ≈ 130–430 ms. |
| `corteDeCaja` | `UNION ALL` de las ventas (`Venta`) y los anticipos (`Anticipo`) del periodo, agrupado por (sucursal, concepto, forma de pago). `totalGeneral` y `ticketsTotales` se calculan en centavos. | `ventas_fecha_idx` o `ventas_sucursal_id_fecha_idx` + `anticipos_fecha_idx`, ≈ 1 ms. |
| `paresEnApartado` | `Σ pares` de los apartados en `Confirmada` o `Apartado` con `fecha_limite >= ahora`. | `apartados_estado_fecha_limite_idx`, ≈ 1 ms. |
| `stockCritico` | `Σ pares` por (sku, sucursal) con `pares > 0` y `HAVING` entre 1 y 3; después se une con `productos`. Orden: pares, sku, sucursal. | Recorre `existencias` completa (≈ 54 000 filas), ≈ 75–157 ms. |

"Ventas del día", "apartados pendientes", "traspasos por recibir" y las filas del CSV no son de este puerto: salen de `ventas.listar`, `apartados.listar` y `traspasos.listar` (06), como define frontend/12 §5.

## 3. Resultados

- **Contrato de informes contra PostgreSQL:** 2/2 ✔. Del contrato completo solo fallan las 3 pruebas de `repos.operaciones`, que son de backend/08.
- **Equivalencia** (`node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/informes-equivalencia.test.js`):
  - Se aplicaron 300 operaciones reproducibles (semilla 20261214), con los casos de uso, en los dos modos y con el mismo reloj. Fueron ventas, apartados de punta a punta, anticipos, traspasos, ajustes de existencia (incluida la sucursal inactiva) y avances del reloj hasta 1 ms antes de la medianoche local. El reloj cubre 53 días.
  - Se compararon, para admin y para el encargado en cada sucursal: resumen, reporte de los 4 periodos (top 10 y completo), CSV y los 5 métodos del puerto con 7 filtros de sucursal.
  - **1 885 comparaciones campo por campo, 0 diferencias.**
  - También se comprobaron dos cosas en cada corte de caja: que cuadra con las ventas más los anticipos, y que el encargado solo ve su sucursal.
  - Hay además una prueba de bordes: una venta a las 23:59:59.999 del día anterior queda fuera de "hoy", y los empates del ranking se resuelven por importe y luego por SKU.
  - Pasó 2 veces seguidas.
- **`npm test`:** 415 pruebas, 414 correctas, 0 fallidas (la de contratos PostgreSQL se omite sin base de datos).
- **Rendimiento** (`node --import dotenv/config pruebas/carga/informes.js [--planes]`): se midió con 50 000 ventas, 100 001 partidas, 6 000 anticipos, 3 000 apartados y 2 009 modelos, en Docker con 2 CPU sobre Windows. Esta medición se hizo **antes** de los últimos ajustes de SQL (`totalesVentas` sin `LATERAL`, ranking sin filtro y stock crítico) y no se volvió a correr.

| Medición (p95) | Resultado | Límite |
|---|---|---|
| API resumen, encargado | 239 ms | < 300 ✔ |
| API resumen, admin | 784 ms | < 300 ✖ |
| API reporte "todo", admin | 5 410 ms (22 MB de JSON) | < 800 ✖ |
| API reporte "todo", encargado | 1 744 ms | < 800 ✖ |
| API CSV "todo" | 500: se agota el `statement_timeout` de 10 s | — |

## 4. Criterios de aceptación

- [x] La prueba de contrato de informes pasa contra PostgreSQL.
- [x] La prueba de equivalencia con el simulado no tiene diferencias.
- [x] El corte de caja suma ventas y anticipos del día y cuadra con su total.
- [x] El encargado solo obtiene datos de su sucursal.
- [ ] **Tiempos dentro de los límites: no se cumple.** Las causas:
  1. **El reporte devuelve todas las ventas del periodo.** `api.md` §4.8 exige `ventas: Venta[]`. El caso de uso `consultarReporte` (frontend/12) llama a `ventas.listar` (06), que tarda ≈ 3,5 s con 50 000 ventas, y la respuesta pesa 22 MB. La pantalla K1 no usa esa lista; solo la usa el CSV. **Propuesta para 02 y frontend/12:** quitar `ventas` del JSON del reporte y cargarla solo en el CSV. Así el reporte "todo" queda en totales + top 10. Esto cambia el contrato y una prueba de API, así que no lo hice.
  2. **El resumen del admin calcula el top 3 sobre todo el historial (D-06) y el stock crítico sobre todas las existencias en cada visita.** Si después de volver a medir no baja de 300 ms, harían falta tablas de resumen o índices nuevos (03).

## 5. Decisiones

| # | Decisión | Motivo |
|---|---|---|
| D07-1 | En `stockCriticoDetallado` (dominio) agregué el desempate `sucursalId` después de `pares` y `sku`. | Sin él, el orden del simulado entre dos sucursales empatadas dependía del orden de inserción en memoria y PostgreSQL no podía reproducirlo. Es lo que encontró la prueba de equivalencia. **Pido a 02 que lo apruebe.** |
| D07-2 | El stock crítico **incluye las sucursales inactivas** que sean visibles. | Así lo hacen el simulado y la definición de frontend/12 §5. La definición del agente decía "solo sucursales activas". |
| D07-3 | La prueba de equivalencia y la de carga devuelven el pool a `idleTimeoutMillis = 30 000`. | `apoyo-operaciones.js` lo baja a 250 ms y, en Docker sobre Windows, reconectar en cada ráfaga superaba los 5 s de espera de conexión. |

## 6. Limitación conocida y pendientes

- **Rendimiento no verificado con el SQL final.** El único resultado es el del §3, medido antes de los últimos ajustes de SQL. No se repitió porque la prueba de carga tarda demasiado en esta máquina (≈ 1 min para generar los datos y varios minutos para medir). Con ese resultado, el criterio de tiempos **no se cumple**.
- Decidir la propuesta del §4.1 (contrato del reporte).
- Escribir la sección `docs/contratos/postgres.md` §14.4 (su dueño es 02; este reporte tiene el contenido).
- `npm test` final: 415 pruebas, 414 correctas, 0 fallidas.
