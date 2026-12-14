# Reporte de entrega — backend/05 CRUD

> **Agente:** `backend/05` CRUD · **Fase:** 3 · **Fecha:** 14/12/2026 · **Rama:** `backend-pablo`
> **Contrato publicado:** `docs/contratos/postgres.md` §14.2 (consultas principales de catálogo, inventario, sucursales y fotos).
> **Entorno:** PostgreSQL 16 en Docker (`zapateria-db-postgres-1`, puerto 55433, de backend/03), base de pruebas `zapateria_pruebas`. Node v26.13.1. Equipo: i7-1185G7, **en batería con el CPU limitado a 1,2 GHz de 3,0 GHz** (afecta las mediciones de §4).

---

## 1. Resumen

| Criterio de aceptación | Estado | Evidencia |
|---|---|---|
| Las pruebas de contrato de productos, existencias, sucursales y fotos pasan contra PostgreSQL | ✅ 10/10 | Suite oficial (`npm run test:contratos:postgres`) y `pruebas/postgres/crud.test.js` |
| Escenarios 4, 10, 11 y 16 pasan en modo PostgreSQL (API) | ✅ | Las suites de API del frontend corren **sin cambios** contra PostgreSQL (`crud-api.test.js`): escenarios 4, 5, 10, 11, 15 (parte de productos) y 16 (catálogo y sucursales) |
| Dos descuentos simultáneos del último par: uno se aplica y el otro recibe conflicto; nunca hay existencias negativas | ✅ | Contrato `existencias` y, además, 10 descuentos simultáneos sobre 3 pares, dos unidades de trabajo y bloqueo al editar (§3.1) |
| Los resultados del catálogo (filtros, conteos, orden) coinciden con el modo simulado para la semilla | ✅ | 19 consultas F6, filtros con conteos, 3 detalles y portada: el resultado es **idéntico** en los dos modos, sin contar las fechas de alta (§3.3) |
| Rendimiento con 2 000 productos y 3 sucursales: catálogo filtrado < 300 ms, inventario < 500 ms | ❌ **No se cumple** en este equipo | §4. El costo está en el diseño vigente (DB-02: cada petición carga el catálogo completo), no en las consultas. Se pide un método nuevo (§6, S-05-1) |

| Suite | Antes | Después |
|---|---|---|
| `npm run test:contratos:postgres` (oficial, 33) | 5/33 | **18/33**. Las 15 que faltan son todas `No implementado` de 06 (folios, ventas, anticipos, apartados, traspasos, movimientos y 3 de `unidadDeTrabajo`), 07 (informes) y 08 (operaciones). `usuariosClientes` ya pasa 4/4 sin el sustituto de 04 |
| `pruebas/postgres/crud.test.js` (nueva) | — | ✅ **24/24** |
| `pruebas/postgres/crud-api.test.js` (nueva): suites de API de inventario, catálogo y administración del frontend, sin cambios | — | **22/25**. Las 3 que fallan no son de 05 (§5): 2 necesitan `repos.apartados` (06) y 1 muestra una diferencia de 04 con el simulado. Con `--test-skip-pattern` sobre esas 3: 22/22 |
| `pruebas/postgres/autenticacion.test.js` (04) | 25/25 | ✅ 25/25. Ahora usa el `repos.sucursales` real: el sustituto de 04 se desactivó solo |
| `npm run test:infra:postgres` (02) | 35/35 | ✅ 35/35 |
| `npm test` (sin base) | 414 | ✅ 414/414 (incluida `capas.test.js`) |

## 2. Repositorios implementados

| Archivo | Puerto (métodos) | Consultas principales |
|---|---|---|
| `src/infraestructura/postgres/repositorios/sucursales.js` | `RepositorioSucursales` (5) | Unicidad por el índice `sucursales_nombre_ci_key` (M-SU-02). `buscarPorNombre` usa la misma expresión normalizada. `actualizar` es un solo `UPDATE` con `coalesce` por campo. `sucursales_principal_check` se traduce a **M-SU-03**, no al mensaje genérico de un check. WhatsApp `''` ↔ `NULL`. Orden igual al simulado (`localeCompare('es-MX')`) |
| `src/infraestructura/postgres/repositorios/productos.js` | `RepositorioProductos` (4) | `tallas` = declaradas ∪ tallas con fila en `existencias` (aun con 0 pares). `fotos` = 4 ranuras desde `fotos_producto`. `crear` inserta el producto y sus fotos en una sentencia (CTE). `actualizar` cambia solo los campos presentes, normalizados como en el simulado, y reemplaza las fotos en la misma sentencia. `obtener` toma `FOR NO KEY UPDATE` dentro de una unidad. Precio en centavos |
| `src/infraestructura/postgres/repositorios/existencias.js` | `RepositorioExistencias` (5) | `descontar` atómico **sin lectura previa** (`UPDATE … AND pares >= $4 RETURNING`). `sumar`/`fijar` con `INSERT … ON CONFLICT DO UPDATE`. `listar({ sku })` dentro de una unidad toma `FOR UPDATE` en orden fijo. Fuera de una unidad, `listar` agrupa por (sku, sucursal) en arreglos y ordena en SQL |
| `src/infraestructura/postgres/almacen-fotos.js` | `AlmacenFotos` (2) | Escribe en un temporal y lo renombra. Revisa el tipo real por los primeros bytes y el límite de 2 MB (M-PR-09). `eliminar` borra el archivo y cualquier fila de `fotos_producto` que aún lo referencie, e ignora URLs ajenas y rutas fuera de la carpeta |

Las consultas son todas parametrizadas y pasan por `_comun.js`, que traduce los errores. Los repositorios devuelven entidades `normalizar*` congeladas y tienen exactamente los métodos de `METODOS` (`forma` pasa). Las sentencias completas están en `postgres.md` §14.2.

## 3. Pruebas

### 3.1 Concurrencia y bloqueos (`crud.test.js`)

| Prueba | Resultado |
|---|---|
| 10 `descontar` simultáneos sobre 3 pares | 3 se aplican (quedan 2, 1 y 0) y 7 reciben `conflicto` con `disponibles: 0`. `min(pares)` de toda la tabla ≥ 0 |
| Dos unidades de trabajo por el último par, cada una con otra escritura antes | Una confirma. La otra recibe `conflicto` y se revierte **entera**: su `sumar` previo no queda |
| `listar({ sku })` dentro de una unidad de edición mientras llega una venta del mismo modelo | La venta espera al `COMMIT` de la edición y se aplica sobre el valor editado (10 → 9). Fuera de una unidad, `listar` no bloquea |
| Ids y cantidades imposibles | Validación o `null`/`[]` sin llegar a la base: no aparece `22P02` |

### 3.2 Productos, sucursales y fotos (`crud.test.js`)

Se probó lo siguiente:
- Tallas: las de existencias se suman a las declaradas, también con 0 pares.
- Fotos: se guardan por ranura en `fotos_producto`, se reemplazan y se quitan. Si la unidad de trabajo falla, se revierten junto con el producto. Un `actualizar` sin `fotos` no las toca.
- Precio en centavos (1299.999 → 130000), material `''` → `NULL` y la misma normalización que el simulado. `creadoEn` y `actualizadoEn` los pone el caso de uso.
- Sucursales: la principal no se desactiva ni directo en la base (M-SU-03). Una sucursal puede renombrarse a sí misma con otras mayúsculas. Una segunda principal se rechaza. El orden es igual al del simulado ("Ábaco" va antes que "Centro").
- Almacén de fotos: acepta JPEG, PNG y WebP por su firma. Rechaza un SVG con tipo JPEG, un PNG declarado como JPEG y un archivo de más de 2 MB. No deja temporales. Ignora `/otra/ruta.jpg`, `/fotos/../…` y `null`.

### 3.3 Catálogo igual al simulado (`crud.test.js`)

En los dos modos, con la semilla y las mismas cuentas extra (sucursal 4 "Cerrada", inactiva), se compararon con `deepEqual`, sin contar `creadoEn`/`actualizadoEn`/`creadaEn` (cada modo usa la hora de su arranque):
- `consultarCatalogo` con 19 consultas F6: sin filtros; sucursal por nombre y por id; sucursal + talla; varias sucursales y tallas; marca; categoría + género; material; precio mínimo y máximo; búsqueda por nombre, SKU y material; "solo con existencia"; "solo más vendidos"; los 4 órdenes; la sucursal inactiva; valores inválidos; paginación.
- `consultarFiltros` (conteos por opción), `consultarDetalle` (DD-1110, dd-1130 y DD-1045) y `consultarPortada`.

Resultado: **idénticos**.

### 3.4 API por rol en modo PostgreSQL

`crud-api.test.js` usa `mock.module` (Node con `--experimental-test-module-mocks`) para cambiar `crearContenedorDePrueba` por un contenedor PostgreSQL y el almacén de fotos simulado por el de 05. Las suites del frontend `pruebas/api/inventario`, `catalogo` y `administracion` corren así **sin cambiar ni una línea**:

| Rol | Comprobado en PostgreSQL |
|---|---|
| Vendedor (y cliente) | 403 en `GET/POST/PUT /productos`, `DELETE /productos/:sku/existencias` y `DELETE /productos/:sku/fotos/:ranura`. "Acceso denegado" en `/panel/inventario` |
| Encargado | 403 `sin_permiso` al dar de alta existencias en otra sucursal (escenario 11) y al subir fotos. Solo ve y maneja su sucursal |
| Admin | Alta en 2 sucursales, suma con confirmación, edición que desmarca una sucursal, baja (escenario 10). Fotos: subir, reemplazar, quitar, tipo falso → 400, ranura 7 → 404. Sucursales: crear, duplicado → 409, WhatsApp, principal → 409 M-SU-03, desactivar (escenario 16) |
| Público | Solo `/catalogo/*`: filtro por Her-Vaz resaltado (escenario 4), detalle, filtros, portada. `crud.test.js` agrega que, aun con pares en la sucursal inactiva "Cerrada", no aparece en ninguna respuesta pública, no salen hashes ni columnas crudas (`precio_centavos`, `sucursal_id`), y los 8 endpoints internos de productos y sucursales responden 401 |

## 4. Rendimiento (2 000 modelos × 3 sucursales)

`pruebas/carga/catalogo-inventario.js` genera 1 991 modelos más los 9 de la semilla, con existencias en las 3 sucursales activas y tallas 22–30 (53 806 filas, ≈ 1 de cada 7 con 0 pares). Levanta la app real y mide por HTTP con supertest: 3 peticiones de calentamiento y 20 muestras en serie. Mide la misma app con los mismos datos en el modo simulado para separar el costo de la base del costo de los casos de uso.

RESULTADOS_RENDIMIENTO

**Dónde se va el tiempo** (medido dentro del proceso, sin HTTP, en los primeros segundos antes de que el CPU baje de frecuencia):

| Pieza | Mediana |
|---|---|
| `existencias.listar({ conPares: true })` (46 230 filas) | 70–80 ms (antes de optimizar: 390 ms) |
| `existencias.listar()` (53 806 filas, inventario) | 65–75 ms (antes: 740 ms) |
| `productos.listar()` (2 000, con tallas y fotos) | 100–110 ms (de ellos ≈ 55 ms son la unión con las tallas de existencias) |
| Las 4 lecturas de `cargarDatosPublicos` en paralelo | 130–150 ms |
| `consultarCatalogo` completo con los repositorios de PostgreSQL | 145–175 ms |
| `consultarCatalogo` con los mismos datos ya en memoria | 10–16 ms |

**Optimizaciones aplicadas:**
- Orden en SQL con `COLLATE "C"` en lugar de `Intl.Collator` en JS (−340 ms). Para el alfabeto del SKU (`[A-Z0-9-]`) da el mismo orden, y la paridad con el simulado lo confirma.
- `existencias.listar` trae una fila por (sku, sucursal) con arreglos de tallas y pares: unas 6 000 filas en lugar de 54 000.

**Conclusión:**
- Las consultas no son el problema: los repositorios dan los datos del catálogo completo en ≈ 150 ms.
- Lo que no cabe en 300 ms, en este equipo y con el CPU limitado, es el **diseño vigente (DB-02)**: en cada petición, incluso para mostrar 24 tarjetas, se leen y convierten **todos** los modelos y **todas** las existencias, y después se filtra en JS. El modo simulado no paga ese costo porque ya tiene los datos en memoria.
- Como prevé DB-02, se documenta y se pide al orquestador un método nuevo (S-05-1).
- Las páginas P2 y K2 (todas las tarjetas en un solo HTML de 4–10 MB) son lentas en los dos modos. Eso es de la presentación (frontend/06 y 08) y se reporta aparte (S-05-2).

## 5. Diferencias encontradas con el simulado y cómo se resolvieron

| # | Diferencia | Resolución |
|---|---|---|
| D05-1 | Orden por SKU: la base ordena por su intercalación y el simulado con `localeCompare` | `ORDER BY sku COLLATE "C"`, que da el mismo orden para el alfabeto del SKU. Comprobado por la paridad del catálogo y por el contrato `productos` |
| D05-2 | Ids que no son números (`'abc'`) daban `22P02` → error de validación. El simulado devuelve `null` o `[]` | Se descartan antes de consultar (`idEntero`). Mismo resultado que el simulado |
| D05-3 | `tallas`: el simulado guarda la lista del modelo. En la base hay tallas declaradas (`productos.tallas`) y filas de `existencias` | Se devuelve la unión ordenada, como piden la definición del agente y `esquema.md`. Con la semilla y con los casos de uso actuales coincide con el simulado (paridad ✅). Solo difiere si alguien crea una existencia de una talla nueva **sin** pasar por el caso de uso. En ese caso PostgreSQL la muestra, que es lo correcto según §5 de la especificación |
| D05-4 | Principal desactivada directo en la base: daba el mensaje genérico de un check | Restricción local `sucursales_principal_check` → M-SU-03 con `campos.activa` |
| D05-5 | Dos subidas de foto simultáneas a ranuras distintas del mismo modelo podían pisarse (leer 4 ranuras y escribir las 4) | `obtener` toma `FOR NO KEY UPDATE` dentro de la unidad |
| D05-6 (de 04, no de 05) | `PATCH /empleados/…` + contraseña temporal: la suite del frontend espera **403** en la sesión abierta del vendedor y PostgreSQL da **401**, porque `restablecerContrasena` revoca las sesiones (`revocarDeUsuario`, de 04) y en el simulado no hace nada | **No se cambió.** Es un comportamiento más estricto y documentado por 04. Se avisa a 04, 09 y 10 (§6): o se acepta 401 en modo PostgreSQL o se ajusta la prueba del frontend |
| — | `crud-api` · escenario 9 y páginas K7/K8/K9 | Fallan con `No implementado: repos.apartados.listar (backend/06)`. Pasarán cuando entregue 06 |

## 6. Decisiones, desviaciones y solicitudes

| # | Decisión | Por qué |
|---|---|---|
| E05-1 | Sin `reemplazar`, `ponerEnCero`, filtros del catálogo en SQL, conteos por opción, "más vendidos" en SQL, marcas/materiales, ni conteos por sucursal / "También en" en el repositorio | DB-01 y DB-02: el puerto manda. Esos cálculos los hacen hoy los casos de uso (`filtrarCatalogo`, `opcionesDeFiltro`, `masVendidos`, `resumirSucursales`) y dan lo mismo que el simulado (§3.3) |
| E05-2 | `descontar` lanza `'No hay existencia suficiente.'` con `datos.disponibles`, no M-VE-02/M-AP-04/M-TR-05 | Contrato `existencias` y simulado. El mensaje por contexto lo elige el caso de uso |
| E05-3 | El almacén de fotos **no** inserta en `fotos_producto`. Lo hace `productos.actualizar({ fotos })` dentro de la unidad de trabajo | El almacén se crea ligado al pool, fuera de la transacción. Si registrara la ruta y la unidad fallara, el caso de uso borraría el archivo y la ranura quedaría apuntando a la nada, o perdería la foto anterior. `eliminar` limpia cualquier fila huérfana |
| E05-4 | Nombre del archivo `<SKU>-<ranura>-<ms>-<azar>.<ext>` en `RUTA_FOTOS`, no `<sku>/<ranura>.jpg` | El contrato `sesionesFotos` exige `/fotos/DD-1110-0-….jpg`, y `/fotos` se sirve plano con `express.static`. Además evita la foto vieja en la caché del navegador |
| E05-5 | Validación de tipo y tamaño también en el almacén, aunque el puerto dice que la hace el caso de uso | Lo pide la definición del agente. Es una defensa adicional que no cambia el comportamiento: el caso de uso ya rechaza antes con el mismo M-PR-09 |
| E05-6 | Sustitutos de `repos.movimientos` y `repos.ventas.listar` **solo en pruebas** (`pruebas/postgres/apoyo-crud.js`), sobre las tablas reales | Alta, edición y baja escriben bitácora (6.21) y el catálogo lee ventas (6.13), ambas de 06. Mismo criterio que E04-7. Se desactivan solos cuando existan los archivos de 06 |
| E05-7 | Archivos de pruebas en `pruebas/postgres/` y `pruebas/carga/` (territorio de 10) | La definición del agente pide el script en `pruebas/carga/` (coordinado con 10), y 04 ya puso sus pruebas en `pruebas/postgres/`. **Se pide a 10 que los adopte** |

**Solicitudes y avisos**

- **S-05-1 (orquestador → frontend/02 y 06):** el catálogo no cumple < 300 ms con 2 000 modelos en este equipo (§4). Propuesta, por orden de impacto:
  - (a) Un método nuevo de catálogo, por ejemplo `productos.buscarCatalogo(filtros, { orden, pagina, porPagina })` → `{ productos, total, conteos }`, que resuelva F6 en SQL. Con el `EXISTS` sobre sucursales activas con `pares > 0` y la búsqueda con `lower(translate(…))` (DB-13, sin `unaccent`), devuelve solo la página.
  - (b) Mientras tanto, una caché corta (por ejemplo, 30 s) de `cargarDatosPublicos`, invalidada al escribir. La respuesta ya lleva `Cache-Control: public, max-age=60`.
  - Para el inventario, el mismo patrón con `listarInventario`.
  - 05 implementa la parte de SQL en cuanto exista el método en el puerto.
- **S-05-2 (frontend/06 y 08):** `/catalogo` y `/panel/inventario` renderizan **todas** las tarjetas en un HTML de 9,6 MB y 3,9 MB, que tarda segundos en los dos modos. Conviene paginar o cargar por partes.
- **S-05-3 (frontend/02, dueño de `package.json`):** agregar los scripts:
  - `"test:crud:postgres": "node --import dotenv/config --test --test-concurrency=1 pruebas/postgres/crud.test.js"`
  - `"test:crud-api:postgres": "node --experimental-test-module-mocks --import dotenv/config --test --test-concurrency=1 pruebas/postgres/crud-api.test.js"`
  - `"carga:catalogo": "node --import dotenv/config pruebas/carga/catalogo-inventario.js"`
- **04 / 09 / 10:** decidir D05-6 (401 contra 403 tras restablecer la contraseña con la sesión abierta).
- **06:** `existencias.descontar` ya da el conflicto con `datos.disponibles`. Si una unidad descuenta varias existencias, hágalo en orden (sku, sucursal, talla). `existencias.listar({ sku })` dentro de una unidad bloquea todas las filas del modelo (`postgres.md` §14.2). Al entregar `movimientos.js` y `ventas.js`, `crud-api.test.js` usará los reales sin cambios.
- **02:** en `postgres.md` v1.1, marcar ✅ las filas de 05 en §1 y §13. Se escribió §14.2 directamente, como hizo 04 con §14.1.
- **10 / 11:** no existe `.env`. Las pruebas se corrieron con `DATABASE_URL_PRUEBAS=postgres://zapateria:…@localhost:55433/zapateria_pruebas` en la terminal.

## 7. Archivos

| Archivo | Estado |
|---|---|
| `src/infraestructura/postgres/repositorios/sucursales.js` | Nuevo |
| `src/infraestructura/postgres/repositorios/productos.js` | Nuevo |
| `src/infraestructura/postgres/repositorios/existencias.js` | Nuevo |
| `src/infraestructura/postgres/almacen-fotos.js` | Nuevo |
| `pruebas/postgres/crud.test.js` · `pruebas/postgres/crud-api.test.js` · `pruebas/postgres/apoyo-crud.js` | Nuevos |
| `pruebas/carga/catalogo-inventario.js` | Nuevo |
| `docs/contratos/postgres.md` §14.2 | Escrita |
| `docs/reportes/backend-05-crud.md` | Este reporte |

No se modificó ningún archivo fuera del territorio de 05, salvo `postgres.md` §14.2 (sección propia) y las pruebas nuevas (E05-7). No se tocaron los índices, los puertos, los casos de uso ni las pruebas del frontend.
