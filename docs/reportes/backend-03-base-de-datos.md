# Reporte de entrega — backend/03 Base de datos

> **Agente:** `backend/03` Base de datos · **Fase:** 2 · **Fecha:** 14/12/2026 · **Rama:** `backend-pablo`
> **Contrato publicado:** `docs/contratos/esquema.md` v1.0 (diagrama Mermaid, tablas, restricciones, restricción → error).
> **Contexto:** se retomó una sesión interrumpida que había dejado `0001`–`0004` en el commit `3b96459` (wip). Se revisaron completas (ninguna truncada; `0004` termina en `traspasos`), se hizo una corrección y se completó el resto.

---

## 1. Resumen

| Criterio de aceptación | Estado | Evidencia |
|---|---|---|
| `npm run db:reiniciar` deja la base con la semilla en < 10 s | ✅ | 0,73–1,15 s (incluye bcrypt costo 12) |
| Ninguna restricción crítica depende solo del código | ✅ | Existencias ≥ 0, unicidades (usuario, sucursal normalizada, SKU, folios, idOperacion), principal única, bitácora inmutable (disparador): 41 rechazos probados (§4) |
| Los totales de la semilla coinciden con el modo simulado | ✅ | Registro por registro, leyendo el simulado por sus repositorios (§3) |
| Esquema documentado con diagrama | ✅ | `docs/contratos/esquema.md` |

Otras pruebas, con PostgreSQL 16 en Docker:

| Suite | Resultado |
|---|---|
| `node db/verificar.js` (nueva, de 03) | ✅ Todas las verificaciones pasan (código de salida 0) |
| `npm run test:infra:postgres` (02) | ✅ 35/35 |
| `npm run test:contratos:postgres` | 2/33, igual que antes de esta fase. Las 31 fallas son todas `No implementado: repos.<puerto>.<método> (backend/04–08)`; **ninguna** viene del esquema ni de la semilla. `infra-de-prueba.js` ya vacía la base y siembra con `sembrar` de 03 en cada una de las 33 pruebas (≈ 250 ms por prueba) |
| `npm test` (sin base) | ✅ 414 pasan, 0 fallan (`postgres.test.js` se omite sin `DATABASE_URL_PRUEBAS`) |

## 2. Entregables

| Archivo | Estado |
|---|---|
| `db/migraciones/0001_tipos.sql` | Revisado, sin cambios |
| `db/migraciones/0002_sucursales_usuarios.sql` | Revisado, sin cambios |
| `db/migraciones/0003_productos_existencias.sql` | Revisado, sin cambios |
| `db/migraciones/0004_operaciones.sql` | Revisado. **Corrección:** `apartados_plazo_check` usaba `interval '60 days'`, que depende de la zona horaria de la sesión. Ahora usa `interval '1440 hours'`, igual que `sumarDias` del dominio (días exactos de 24 h). La migración no se había publicado (commit local sin subir) |
| `db/migraciones/0005_bitacora_sincronizacion.sql` | Nuevo: `movimientos` + disparador de solo inserción, `operaciones`, `folios` |
| `db/migraciones/0006_sesiones.sql` | Nuevo: `sesiones` (connect-pg-simple) |
| `db/migraciones/0007_indices.sql` | Nuevo: 17 índices de consulta |
| `db/migraciones/0008_limites_intentos.sql` | Nuevo: `limites_intentos` para el almacén de límites de 04 (DB-17) |
| `db/sembrar.js` | Nuevo: gancho `sembrar(ejecutor, { semilla, hashContrasena })` y la línea de comandos `db:sembrar` (idempotente, `--forzar`) |
| `db/reiniciar.js` | Nuevo: `db:reiniciar` (borra el esquema, migra y siembra; se niega en producción) |
| `db/verificar.js` | Nuevo: verificación reproducible de semilla, nombres DB-20, restricciones y planes |
| `docker-compose.db.yml` + `db/docker/crear-base-pruebas.sql` | Nuevos: PostgreSQL 16 con volumen, healthcheck y la base `<PG_BASE>_pruebas` |
| `docs/contratos/esquema.md` | Nuevo, v1.0 |

Tablas (19): `sucursales`, `usuarios`, `clientes`, `incumplimientos`, `productos`, `fotos_producto`, `existencias`, `ventas`, `partidas_venta`, `apartados`, `historial_apartado`, `anticipos`, `traspasos`, `movimientos`, `operaciones`, `folios`, `sesiones`, `limites_intentos` y `migraciones` (de 02).

Proceso seguido:
1. Migraciones aplicadas desde cero (8 de 8).
2. Segunda ejecución sobre la base ya migrada: "Nada que aplicar". `--estado` dice 8 aplicadas y 0 pendientes.
3. `db:sembrar` dos veces: la segunda no duplica nada.
4. `--forzar` vuelve a sembrar.
5. `db:reiniciar` y `db:sembrar --forzar` con `NODE_ENV=production`: se niegan.
6. `db:reiniciar` sin `CONTRASENA_SEMILLA`: termina con el mensaje del simulado y antes de borrar nada.

## 3. Semilla vs modo simulado

`sembrar` arma el estado con **la misma función del simulado** (`estadoDesdeSemilla`) y solo lo traduce a filas. Por eso la comparación de `verificar.js` lee el simulado por otro camino, sus **repositorios**, y compara registro por registro:

| Dato | PostgreSQL | Simulado | Igual |
|---|---|---|---|
| Sucursales (id, nombre, principal, activa, whatsapp) | 3 | 3 | ✅ |
| Usuarios (id, usuario, rol, sucursal, temporal, activo) | 3, bcrypt costo 12, temporales | 3 | ✅ |
| Productos (todos los campos, precio, tallas declaradas, masVendidoSemilla) | 9 | 9 | ✅ |
| Existencias, fila por fila | 49 | 49 | ✅ |
| Don David | 22 filas · 99 pares | 22 · 99 | ✅ |
| El Inge | 13 filas · 71 pares | 13 · 71 | ✅ |
| Her-Vaz | 14 filas · 75 pares | 14 · 75 | ✅ |
| Pares totales | 245 | 245 | ✅ |
| Folios V / AP / T | 0 / 0 / 0 | 0 / 0 / 0 | ✅ |

Los ids de sucursales y usuarios se insertan explícitos (1..n, como el simulado) y las secuencias se ajustan: el siguiente id es 4 (verificado).

## 4. Pruebas de restricciones

Cada caso intenta el dato inválido dentro de un `SAVEPOINT` y exige tres cosas: el SQLSTATE, el **nombre** de la restricción y la traducción de `errores.js`. Todo se revierte. Resultado: **41/41 rechazados como se esperaba y 6/6 casos válidos aceptados.**

Casos que pide la definición del agente:

| Caso | Resultado |
|---|---|
| Existencia negativa (directa, y descontando 999) | 23514 `existencias_pares_check` → conflicto "No hay existencia suficiente." |
| Segunda sucursal principal | 23505 `sucursales_principal_key` |
| Usuario duplicado con otra capitalización | Normalizado (`admin`): 23505 `usuarios_usuario_ci_key` → "Ese usuario ya existe. Elige otro.". Sin normalizar (`Admin`): 23514 `usuarios_usuario_check` |
| Sucursal duplicada sin distinguir mayúsculas / con espacios extra | 23505 `sucursales_nombre_ci_key` → "Esa sucursal ya existe." |
| Apartado de 6 pares | 23514 `apartados_pares_check` |
| Borrar un movimiento / modificarlo | 42501 (disparador) → error interno |

También se rechazan:
- Sucursales y usuarios: desactivar la principal, WhatsApp inválido, vendedor sin sucursal, admin con sucursal, empleado con teléfono, cliente registrado dos veces, incumplimiento contado dos veces.
- Productos y existencias: SKU duplicado (M-PR-11), SKU en minúsculas, precio 0, categoría fuera del catálogo, foto en la ranura 4, talla 36, existencia de un SKU inexistente (FK → M-GEN-09).
- Ventas: folio de venta repetido, folio `V-PEND-1`, `idOperacion` repetido en mayúsculas (venta y operación), venta de apartado sin folio, forma de pago inexistente, partida con 0 pares.
- Apartados y anticipos: anticipo pagado mayor que el total, plazo de más de 60 días, incumplimiento en un apartado no vencido, anticipo de $0.
- Traspasos: origen igual al destino, `Recibido` sin firma.
- Otros: `idOperacion` que no es UUID, tipo de folio inexistente, borrar una sucursal en uso (sin cascada → "El registro está en uso…").

Casos válidos aceptados: apartado de 5 pares con exactamente 60 días; "Vencer (simulación)" con la fecha límite en el pasado; existencia en 0; cliente sin teléfono (contrato); movimiento del autor Sistema (`usuario_id` NULL); `TRUNCATE` de movimientos.

Concurrencia y atomicidad:
- **Descuento atómico:** dos descuentos del último par: el primero deja 0 y el segundo no encuentra fila.
- **Folios:** un folio tomado y revertido se vuelve a asignar (sin huecos).

DB-20: existen todos los nombres que traduce `errores.js`. Los tres alias que no se crean (`usuarios_usuario_key`, `sucursales_nombre_key`, `operaciones_id_operacion_ci_key`) están cubiertos por la forma normalizada o por el tipo `uuid`, y están documentados.

## 5. Planes de ejecución

Volumen sintético dentro de una transacción que se revierte, con `ANALYZE`: 3 009 modelos, 45 049 existencias, 30 000 ventas con partidas, 10 000 anticipos, 10 000 apartados y 100 000 movimientos. PostgreSQL 16 en Docker sobre Windows.

| Consulta | Plan | Tiempo |
|---|---|---|
| Catálogo: 24 modelos por nombre con disponibilidad | Index Scan `productos_nombre_idx` + subplan con hash sobre existencias | 18–28 ms |
| Inventario de una sucursal (pares > 0) | Bitmap `existencias_sucursal_id_idx` (parcial) | 2,7–4,4 ms |
| Stock crítico (2 sucursales) | Bitmap `existencias_sucursal_id_idx` + HashAggregate | 6,7–23 ms |
| Movimientos, página 1 | Index Scan `movimientos_fecha_id_idx` + Limit | 0,05–0,12 ms |
| Movimientos de una sucursal (origen o destino) | Index Scan `movimientos_fecha_id_idx` con filtro | 0,06–0,30 ms |
| Movimientos por tipo en un mes (conteo) | Bitmap `movimientos_fecha_id_idx` | 1,2–3,1 ms |
| Ventas del día por sucursal | Index Scan `ventas_fecha_idx` (el planificador lo prefiere a `ventas_sucursal_id_fecha_idx` para un solo día) | 0,07–0,18 ms |
| Ranking de modelos del mes | `ventas_fecha_idx` + Hash Join con `partidas_venta` | 6,6–20 ms |
| Corte de caja: anticipos del día | Index Scan `anticipos_fecha_idx` | 0,06–0,18 ms |
| Vencimientos (estados vivos y fecha límite pasada) | Bitmap `apartados_estado_fecha_limite_idx` | 0,09–0,25 ms |
| Apartados de un cliente | Bitmap `apartados_cliente_id_idx` | 0,07–0,21 ms |

Los planes completos se ven con `node db/verificar.js --planes`.

Observación para 05 (RB-9): el catálogo con 3 000 modelos tarda unos 25 ms porque la disponibilidad se calcula con un subplan sobre todas las existencias. Con los 9 modelos reales es despreciable. Si crece mucho, conviene un `LEFT JOIN` agregado por SKU.

## 6. Decisiones y desviaciones

| # | Decisión | Por qué |
|---|---|---|
| E03-1 | La tabla se llama `operaciones` y no `operaciones_sincronizadas` (definición del agente) | DB-20: `errores.js` traduce `operaciones_pkey` |
| E03-2 | `id_operacion` es `uuid` (ventas, anticipos, operaciones) | DB-08: no distingue mayúsculas sin índice `lower()`. Un valor que no es UUID → 22P02 → validación |
| E03-3 | `movimientos.usuario_id` admite NULL y `rol` es `text` | El autor "Sistema" de los vencimientos (`AUTOR_SISTEMA`) tiene `id: null` y `rol: 'sistema'` |
| E03-4 | `productos.tallas smallint[]` (no estaba en la definición) | §5 "todas las tallas registradas": la semilla declara tallas sin existencia y el contrato las espera (decisión de la sesión anterior, confirmada) |
| E03-5 | Sin FK en `apartados.cliente_id`, `ventas.apartado_folio`, `anticipos.apartado_folio`, `incumplimientos.apartado_folio` | DB-01: las suites usan ids y folios inexistentes |
| E03-6 | Sin check de "cliente con teléfono"; categoría y género admiten `''` | DB-01: suites `usuariosClientes` y `productos` |
| E03-7 | `folios.tipo varchar(2)` en lugar de `char(2)` | `char(2)` guarda `'V '` con relleno y complica comparar con el dominio |
| E03-8 | `sesiones.expire timestamptz` (connect-pg-simple usa `timestamp`) | `postgres.md` §3. connect-pg-simple escribe con `to_timestamp()` (timestamptz): compatible |
| E03-9 | `docker-compose.db.yml` publica en `${PG_PUERTO:-5432}` | En esta máquina ya hay contenedores en 5432 y 55432; se probó en 55433 |
| E03-10 | El script de la base de pruebas es `.sql` (con `\gexec`) y no `.sh` | Un checkout de Windows con CRLF rompe un `.sh` en `docker-entrypoint-initdb.d` |

## 7. Avisos para otros agentes

- **04 (usuarios):** PostgreSQL revisa los `CHECK` **antes** que la unicidad. Normaliza el usuario a minúsculas antes de insertar. En el contrato, `crear({ usuario: 'ANA.LOPEZ', rol: 'vendedor' })` sin sucursal llega como `usuarios_sucursal_check` (conflicto genérico), no como `usuarios_usuario_ci_key`. La prueba pasa porque solo pide `conflicto`, pero el mensaje no es M-AUT-03.
- **04 (sesiones y límites):** usa `tableName: 'sesiones'` sin `createTableIfMissing`. Las sentencias sugeridas para `limites_intentos` están en el encabezado de `0008`.
- **06:** las firmas de traspaso son 4 columnas cada una. `historial_apartado` se reemplaza completo (`renglon` 1..n). Los folios usan la fila contador de `folios` (la siembra 03).
- **08:** escribe `recibida_en` con `COALESCE($n, now())` (ver `esquema.md` §4).
- **02 (sugerencias para `errores.js`, no bloquean):**
  - Registrar `sucursales_principal_key` con un mensaje propio (hoy da "El registro ya existe.").
  - El 22P02 de un enumerado o un uuid inválido da "Escribe un número válido.", que no es el mensaje adecuado.
  - El disparador de `movimientos` usa SQLSTATE 42501, que se traduce a error interno (correcto: solo un error de programación lo dispara).
- **10 y 11:** `node db/verificar.js` sirve como prueba de humo del esquema. Para tener `npm run db:verificar` hace falta pedir el script a frontend/02, dueño de `package.json` (no se editó). 11 integra `docker-compose.db.yml` en el compose final.

## 8. Pendientes y entorno

- `.env` no existe en el repositorio de trabajo y no se creó. Las pruebas se corrieron con variables en la terminal: `DATABASE_URL=…:55433/zapateria`, `DATABASE_URL_PRUEBAS=…:55433/zapateria_pruebas`, `PG_CONTRASENA` solo local.
- El contenedor `zapateria-db-postgres-1` queda arriba en el puerto 55433, con la base de desarrollo sembrada. Se detiene con `docker compose -f docker-compose.db.yml down` (más `-v` para borrar los datos).
- `postgres.md` §1 y §2 (de 02) siguen diciendo que la semilla y `reiniciar.js` están pendientes. Se pide a 02 que los marque ✅ en su v1.1.
