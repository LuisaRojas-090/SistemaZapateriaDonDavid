# Reporte del agente 12 · Dashboard (K1 Informes y corte de caja)

> Fecha: 13/12/2026 · Rama `frontend-maricruz` · Trabajé en modo autónomo; las decisiones ambiguas están en §9.

## 1. Qué se entregó

| Pieza | Archivo(s) |
|---|---|
| Casos de uso | `src/aplicacion/casos-uso/informes/` (`_comun.js`, `consultar-resumen.js`, `consultar-reporte.js`, `generar-csv-reporte.js`, `index.js`) |
| API `/api/v1` | `src/presentacion/modulos/informes/api.js` |
| Página K1 | `src/presentacion/modulos/informes/{rutas,modelos-vista}.js` · `vistas/paginas/informes/informes.ejs` · `publico/js/informes/informes.js` |
| Pruebas | `pruebas/unitarias/informes/{casos-uso,vistas}.test.js` · `pruebas/api/informes/{_app.js,informes.test.js}` |
| Capturas | `docs/reportes/capturas/frontend-12/` (12 imágenes) |

Solo creé archivos nuevos dentro del territorio `informes`, además de este reporte y sus capturas. No modifiqué ningún archivo existente ni agregué dependencias (tampoco librerías de gráficas). El puerto `RepositorioInformes` y su implementación simulada ya tenían los cinco métodos que necesito, así que no hubo que completarlos. K1 ya estaba en `PANTALLAS`, por eso aparece en el menú de admin y encargado y es su pantalla inicial.

## 2. Pantalla K1 — `/panel/informes` (admin y encargado)

El servidor arma la página completa con los parciales de 03, así que funciona sin JavaScript: el periodo es un formulario `GET ?periodo=`. Encima, `/js/informes/informes.js` hace tres cosas:

1. Cambia el periodo **sin recargar**. Mientras carga muestra un esqueleto; si falla, un estado de error con "Reintentar". También actualiza la URL y el enlace del CSV.
2. Conecta el botón "PDF" con `window.print()`.
3. En escritorio, limita "Ventas realizadas hoy" a 20 filas visibles con desplazamiento interno.

**No hay gráficas:** todo son tablas y listas.

| Bloque | Contenido |
|---|---|
| Encabezado | "Informes" · "Resumen de hoy · <alcance> · dd/mm/aaaa" |
| Accesos directos | "Nueva venta" → `/panel/punto-de-venta` · "Apartados pendientes (n)" → `/panel/apartados` · "Traspasos por recibir (n)" → `/panel/traspasos` · "Agregar producto" → `/panel/inventario?nuevo=1` (los destinos de `rutas.md` §1.2). Se filtran con `puedeVerPantalla` del rol. |
| Indicadores | Tres tarjetas en fila, una columna en celular: "Dinero vendido hoy" ($), "Productos en apartado" ("n pzas") y "Alertas stock crítico" (la cifra va en rojo si es > 0). |
| Top 3 más vendidos | Posición en un círculo azul marino · SKU · nombre · "n pzas". Vacío: el texto literal de la definición. |
| Corte de caja del día | Sucursal · Concepto / Forma de pago ("Venta · Efectivo", "Anticipo · Transferencia") · Tickets · Total recaudado, con el pie "Total del día". Vacío: "Sin ventas hoy." |
| Ventas realizadas hoy | Folio · Sucursal · Artículo / Talla · Cant. · Subtotal, una fila por partida. En escritorio se ven 20 filas con desplazamiento interno (navegable con teclado); en celular son tarjetas sin límite. |
| Stock crítico (≤ 3 pares) | SKU · Modelo / Marca · Sucursal · Stock total (insignia roja "n pares"). Vacío: "Sin alertas de stock crítico." |
| Reporte de ventas y más vendidos | Selector de periodo (F12) · "Ver reporte" · "Excel (CSV)" (`download`) · "PDF" (`picture_as_pdf`) · línea informativa · Vendido · Tickets · Pares · ranking top 10 (# · SKU · Modelo / Marca · Pares · Importe) · nota de exportación literal. |

**Impresión (PDF).** Solo se imprime la tarjeta del reporte. Lo demás lleva `.dd-no-imprimir`; los botones, el formulario y la barra del panel se ocultan; aparece el encabezado "Zapatería Don David — Reporte de ventas" con la línea informativa; las tablas son tablas completas y las filas no se cortan (estilos de impresión de 03).

### Verificación en navegador (Chrome con Playwright, servidor real con la semilla en un archivo temporal)

Pasaron **34 de 34 comprobaciones**. Los datos se crearon por la API: un apartado entregado con anticipo, otro con anticipo vigente, uno registrado, ventas en Don David y Her-Vaz con 24 partidas en total y un traspaso hacia Don David.

- **Indicadores y accesos:** 2 alertas de stock crítico (en rojo); "2 pzas" en apartado; "Apartados pendientes (1)"; "Traspasos por recibir (1)".
- **Corte de caja:** tiene filas "Anticipo", y el pie "Total del día 7 $27,900" es igual a $27,435 de ventas más $465 de anticipos.
- **Ventas del día:** 24 filas, con 20 visibles y desplazamiento interno.
- **Cambio de periodo:** pasa a 30 días sin recargar, con la URL `?periodo=30` y el CSV del mismo periodo.
- **CSV:** se descarga `reporte-ventas-2026-12-13.csv` con BOM, "Fútbol", "Botín" y las secciones.
- **PDF:** el botón llama a `window.print()`. En modo impresión se ocultan la barra, los botones, los filtros y los indicadores, y se ve el encabezado. El PDF generado por Chrome sale bien.
- **Estados de la pantalla:** sin red aparece el error M-GEN-05 y "Reintentar" recupera el reporte; con una respuesta lenta se ve el esqueleto.
- **Diseño:** sin desplazamiento horizontal a 360, 360 con el texto al 130 %, 768 y 1440 px. A 360 px las tablas son tarjetas.
- **Encargado:** en Don David no aparece nada de Her-Vaz. Al cambiar "Trabajando en" a El Inge (que no tiene ventas) se ven todos los estados vacíos.
- **Consola sin errores.** Solo aparece el `net::ERR_FAILED` del corte de red que provoqué a propósito.

### Capturas (`docs/reportes/capturas/frontend-12/`)

- **Escritorio:** `k1-admin-1280` · `k1-admin-768` · `k1-encargado-1280` · `k1-vacio-1280` (encargado en El Inge) · `k1-reporte-30-1280` · `k1-cargando-1280` · `k1-error-1280`
- **Celular:** `k1-admin-360` · `k1-admin-360-130` · `k1-corte-360` · `k1-reporte-360`
- **Impresión:** `k1-impresion` (solo el reporte, con el encabezado y sin barra ni controles)

## 3. Casos de uso (`src/aplicacion/casos-uso/informes/`)

Todos exigen la pantalla `informes` (`exigirPantalla`): vendedor, cliente o sin contexto → `ErrorSinPermiso` (403). Todos reciben `ahora` (por omisión `contenedor.reloj.ahora()`) y filtran por `contexto.sucursalIdsVisibles` (`null` = todas para el admin; la sucursal de trabajo para el encargado). Obtienen los agregados del puerto `RepositorioInformes` y **la vista no calcula nada**.

| Caso de uso | Devuelve |
|---|---|
| `consultarResumen(c, ctx, ahora?)` | Primero ejecuta `revisarVencimientos` (07, regla 6.6). Devuelve `{ alcance, generado, accesos: { apartadosPendientes, traspasosPorRecibir }, indicadores: { dineroVendidoHoy, paresEnApartado, alertasStockCritico }, top3, corteDeCaja: { filas: [{ sucursalId, sucursal, concepto, formaPago, tickets, total }], totalGeneral, ticketsTotales }, ventasHoy: [{ folio, fecha, sucursal, sku, articulo, talla, pares, subtotal }], stockCritico: [{ sku, nombre, marca, sucursalId, sucursal, pares }] }` |
| `consultarReporte(c, ctx, periodo, ahora?, { limite = 10 })` | `{ periodo, etiqueta, alcance, generado, linea, desde, hasta, totales: { vendido, tickets, pares }, ranking, ventas: Venta[] }`. Un periodo inválido se toma como `hoy` (`leerPeriodo` de F12: los filtros no fallan). |
| `generarCsvReporte(c, ctx, periodo, ahora?)` | `{ nombreArchivo: 'reporte-ventas-AAAA-MM-DD.csv', contenido (con BOM), periodo }`. Incluye el **ranking completo** (`limite = SIN_LIMITE`), no solo el top 10. |

## 4. Endpoints (`api.md` §4.8)

| Ruta | Guardia | Respuesta |
|---|---|---|
| `GET /informes/resumen` | `requierePantalla('informes')` | `200` con el resumen (§3) |
| `GET /informes/reporte?periodo=hoy\|7\|30\|todo` | igual | `200` con el reporte (§3) |
| `GET /informes/reporte.csv?periodo=…` | igual | `200 text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="reporte-ventas-AAAA-MM-DD.csv"` |

- Sin sesión responden 401; vendedor y cliente reciben 403 `sin_permiso`.
- Todas llevan `Cache-Control: no-store`.
- La página `/panel/informes` usa los mismos casos de uso; el vendedor recibe "Acceso denegado" (403) y sin sesión se muestra "Solo personal" (401).

### Ejemplo de CSV (periodo de 30 días, admin)

Todas las líneas terminan en `\r\n` y el archivo empieza con el BOM `EF BB BF`.

```csv
"Zapatería Don David — Reporte de ventas"
"Periodo","Últimos 30 días"
"Sucursal","Todas las sucursales"
"Generado","13/12/2026 15:23"
"Vendido",27435
"Tickets",5
"Pares",28

"MÁS VENDIDOS"
"Posición","SKU","Modelo","Marca","Pares","Importe"
1,"DD-1301","Tenis de Fútbol Rápido","El Cubilete",7,5243
2,"DD-1067","Bota Industrial Piel Nubuck","Duran",4,4796
…
"VENTAS DEL PERIODO"
"Folio","Fecha","Sucursal","SKU","Artículo","Talla","Cantidad","Subtotal","Forma de pago","Registró"
"V-000005","13/12/2026 15:23","Don David","DD-1201","Guarache Tradicional Bordado",23,1,650,"Efectivo","Administrador"
…
```

- **Números:** sin comillas y con punto decimal, para que Excel los sume.
- **Textos:** entre comillas dobles; una `"` dentro del texto se escribe `""`.
- **Inyección de fórmulas:** un texto que empieza con `= + - @` lleva un `'` delante, para que Excel no lo ejecute como fórmula (los nombres de modelo los escribe el personal).

## 5. Definición exacta de cada indicador (para backend/07)

Reglas comunes:

- **"Hoy":** el día calendario en `America/Mexico_City`. `desde` = medianoche local de `ahora` (`inicioDelDia`) e `hasta` = `ahora + 1 ms` (exclusivo), igual que `rangoPeriodo('hoy', ahora)` de `dominio/reglas-negocio/fechas.js`.
- **Sucursales visibles:** admin = todas, incluidas las inactivas; encargado = solo su sucursal de trabajo (`sucursalIds = [id]`).
- **Dinero:** en pesos con dos decimales y redondeo a centavos (`redondearDinero`). En SQL conviene sumar centavos enteros y dividir entre 100 al final.

| Indicador | Definición | Consulta del puerto |
|---|---|---|
| **Dinero vendido hoy** | `Σ venta.total` de las ventas con `fecha ∈ [desde, hasta)` y `sucursalId` visible. Cuenta las de mostrador y las de `origen = 'Apartado'` (solo el saldo cobrado al entregar). **No** incluye anticipos. | `totalesVentas(hoy).vendido` |
| **Productos en apartado** | `Σ apartado.pares` de los apartados con `estado ∈ {'Confirmada','Apartado'}`, `fechaLimite >= ahora` y sucursal visible. Antes de contar se aplica la revisión 6.6 (los vencidos pasan a `Vencido` y ya no cuentan). Se muestra como "n pzas". | `paresEnApartado({ sucursalIds, ahora })` |
| **Alertas stock crítico** | Número de combinaciones (sku, sucursal) **visibles** cuya suma de pares en todas las tallas cumple `1 <= Σ pares <= 3` (`CONFIGURACION.stockCriticoMaxPares`). Con 0 o con 4 o más no cuenta. Incluye productos y sucursales inactivas si son visibles. | `stockCritico({ sucursalIds }).length` |
| **Top 3 más vendidos** | Sobre **todo el historial** (sin `desde`/`hasta`, D-06) y las sucursales visibles: por SKU, `pares = Σ partida.pares` e `importe = Σ partida.subtotal`. Orden: `pares DESC, importe DESC, sku ASC`. Los primeros 3 llevan `posicion` del 1 al 3. `nombre` y `marca` salen del producto actual; si el SKU no existe, del nombre de la partida y marca `''`. | `rankingProductos({ limite: 3, sucursalIds })` |
| **Corte de caja del día** | Se agrupan por `(sucursalId, concepto, formaPago)`: (a) las ventas del día con `concepto = 'Venta'`, `tickets` = número de ventas y `total = Σ venta.total`; (b) los anticipos del día con `concepto = 'Anticipo'`, `tickets` = número de anticipos y `total = Σ anticipo.monto`. Además, `totalGeneral = Σ filas.total` y `ticketsTotales = Σ filas.tickets`. **Invariante:** `totalGeneral = dineroVendidoHoy + Σ anticipos del día`. | `corteDeCaja(hoy)` |
| **Ventas realizadas hoy** | Una fila por partida de las ventas de hoy visibles, la venta más reciente primero (`fecha DESC, folio DESC`). | `ventas.listar(hoy)` (no es del puerto de informes) |
| **Apartados pendientes (n)** | Cuántos apartados visibles hay con `estado ∈ {'Registrada','WhatsApp abierto','Confirmada'}`, después de la revisión 6.6. | `apartados.listar({ sucursalIds, estados })` |
| **Traspasos por recibir (n)** | Cuántos traspasos hay `En tránsito`: el admin cuenta todos; el encargado, solo los que tienen `destinoId` = su sucursal de trabajo. | `traspasos.listar({ estado: 'En tránsito' })` |
| **Reporte por periodo** | `hoy`: igual que "Hoy". `7` / `30`: `desde = inicioDelDia(ahora) − (N−1) días` (o sea, hoy y los N−1 días calendario anteriores completos), `hasta = ahora + 1 ms`. `todo`: `desde = null`. Totales: `vendido = Σ total`, `tickets = número de ventas`, `pares = Σ partida.pares`. Ranking igual que el top 3 pero con el periodo y `limite` 10 (el CSV lo pide completo con `limite = 9007199254740991`). | `totalesVentas`, `rankingProductos`, `ventas.listar` |

**Orden de las filas del corte.** Lo fija el caso de uso, no el puerto: sucursales en el orden de `sucursales.listar()` (la principal primero), `Venta` antes que `Anticipo` y formas de pago en el orden de `FORMAS_PAGO`. El backend puede devolver las filas en cualquier orden.

## 6. Pruebas

**Unitarias de casos de uso (12).** Usan un reloj fijo: 13/12/2026 12:00 en Ciudad de México.

- **Dinero vendido hoy:** solo cuenta las ventas del día local; la venta de las 23:59 del día anterior (05:59 UTC del 13) queda fuera.
- **Corte de caja:** agrupación por sucursal, concepto y forma de pago; anticipo de hoy dentro y anticipo de ayer fuera; el invariante corte = ventas + anticipos.
- **Productos en apartado:** cuentan Confirmada y Apartado vigentes; el apartado vencido no cuenta y queda en `Vencido`; el Registrado no cuenta en pares, pero sí en pendientes.
- **Encargado:** solo ve su sucursal en todos los bloques; con "Trabajando en" Her-Vaz ve Her-Vaz.
- **Stock crítico:** cuentan 1 y 3 pares; 0 y 4 pares no.
- **Ranking:** desempates por pares, luego importe y luego SKU.
- **Periodos:** hoy, 7, 30 y todo; un periodo inválido se toma como hoy; línea informativa literal.
- **Top 10 contra CSV completo:** la pantalla muestra 10; el CSV, los 12 modelos.
- **CSV:** BOM, `\r\n`, comillas y comas dentro del texto, acentos y encabezados.
- **Fórmulas:** protección contra inyección.
- **Permisos.**
- **Sin datos:** todo queda en cero.

**Unitarias de vista (3):**

- accesos por rol;
- filas combinadas;
- textos;
- datos que se incrustan en la página (sin la lista de ventas).

**API y página (6):**

- **Escenario 8 completo por HTTP:** el anticipo cuenta en "en apartado" y no en ventas; la entrega cobra $1,104; el corte da Venta $1,104 + Anticipo $195 = $1,299.
- **Escenario 12:** la venta de 2 modelos aparece en los indicadores, en las ventas del día y en el reporte.
- **Escenario 18:** el CSV viene con BOM, `Content-Type` y `Content-Disposition` correctos y con acentos.
- **Accesos:** 401 y 403 en los tres endpoints y en la página.
- **Encargado:** nunca ve Her-Vaz (API, CSV y página).
- **Página:** todos los textos, los accesos con sus destinos, el periodo en la URL y el CSV, sin gráficas y con estilos de impresión.

**`npm test`: 398 pruebas, 398 correctas, 0 fallidas.** Antes de este agente eran 377; agregué 21.

### Criterios de aceptación

- [x] **Escenario 8** (corte de caja con anticipo y saldo): en el caso de uso, por HTTP y en el navegador.
- [x] **Escenario 18** (CSV con acentos y PDF sin barra ni controles): prueba de API, descarga real en Chrome y modo impresión (captura `k1-impresion`).
- [x] **Ninguna gráfica en la pantalla:** prueba de página y comprobación en el navegador.
- [x] **Los totales cuadran** (corte = ventas del día + anticipos del día): prueba unitaria, de API y en el navegador.
- [x] **El encargado nunca ve datos de otra sucursal:** prueba unitaria, de API, de CSV, de página y en el navegador.

**Escenario de otro agente que cierro:** el **12** ya se ve también en K1.

## 7. Para otros agentes

- **backend/07:** la tabla de §5 es la definición que debe reproducir con SQL. Las pruebas de contrato de `informes` ya existen (02). Recomiendo agregar casos con el borde de medianoche en México y con empate en pares.
- **03 Diseño UI (propuestas, ver A12-2 y A12-3):**
  - agregar `.dd-barra` y `.dd-barra-inferior` a la lista de ocultos en `@media print` de `componentes.css` (o pedírselo a 05 en `navegacion.css`);
  - crear una clase para "tabla con alto máximo y desplazamiento interno en ≥ 768 px";
  - crear una clase para "número de posición en círculo".
- **05 Navegación:** los accesos directos de K1 usan los destinos de `rutas.md` §1.2. Quedan listos para la verificación final de enlaces.
- **14 QA:** el guion de 34 comprobaciones de §2 sirve de base para el e2e del escenario 18.

## 8. Contrato

Respeté las formas de `api.md` §4.8. Las respuestas **agregan** campos que no rompen nada:

- en el resumen: `generado`, y `fecha` en cada fila de `ventasHoy`;
- en el reporte: `linea`, `desde` y `hasta`.

Pido a 02 que los anote en `api.md`/`openapi.yaml` si el orquestador los aprueba.

## 9. Decisiones tomadas sin consultar

| # | Decisión | Motivo |
|---|---|---|
| A12-1 | En K1 **solo se imprime el reporte** (encabezado, línea, totales y ranking top 10). El resto de la pantalla lleva `.dd-no-imprimir`. | El PDF se llama "Reporte de ventas" y su encabezado es "Zapatería Don David — Reporte de ventas". Las ventas del periodo completas van en el CSV. |
| A12-2 | Agregué un bloque `<style media="print">` (con `bloque('estilos', …)`) que oculta `.dd-barra`, `.dd-barra-inferior` y "Saltar al contenido". | Los estilos de impresión de 03 ocultan `nav` y `.btn`, pero no el `<header>` del panel, así que el logo se imprimía. La CSP permite estilos en línea. Lo propuse a 03/05 (§7) para quitarlo de la vista. |
| A12-3 | Estilos en línea mínimos: el tamaño del círculo de posición del top 3 (`2.5rem`) y el `max-height`/`overflow-y` de "Ventas realizadas hoy", que pone el JS solo en ≥ 768 px y lo calcula con la altura real de 20 filas. | No existen clases de 03 para esto. Hay precedente en A10-10. |
| A12-4 | "Productos en apartado" cuenta **pares** (Confirmada y Apartado no vencidos), como dicen la §8.2 y el puerto. | La definición del agente y la especificación coinciden ("n pzas"). |
| A12-5 | "Apartados pendientes" = Registrada, WhatsApp abierto y Confirmada (no incluye `Apartado`). | Lo dice literalmente la definición del agente. Un apartado con anticipo ya no espera acción hasta la entrega. |
| A12-6 | Los periodos de 7 y 30 días son **días calendario completos** (hoy y los N−1 días anteriores desde las 00:00), no "N×24 h hacia atrás desde ahora" como dice la definición del agente. | Uso `rangoPeriodo` del dominio (02) para que la pantalla, el CSV y el backend tengan una sola definición. Si el equipo humano prefiere 24 h, el cambio va en el dominio. |
| A12-7 | El ranking completo del CSV pide `limite = Number.MAX_SAFE_INTEGER`. | El puerto no tiene "sin límite" y no es mi territorio. En PostgreSQL ese valor es válido en `LIMIT`. |
| A12-8 | El cambio de periodo se hace sin recargar (API más esqueleto). Sin JS, el formulario `GET` recarga la página con el mismo resultado. | Así se cumple la regla 9 de `componentes.md` (esqueleto y error en recargas parciales) sin depender del JS. |
| A12-9 | Protección contra inyección de fórmulas en el CSV (`'` delante de `= + - @`). | Seguridad: los nombres de modelo los escribe el personal y el archivo se abre en Excel. |
| A12-10 | Textos propios provisionales: "Resumen de hoy · <alcance>", las notas de las tres tarjetas, "Pares vendidos en todo el historial", "Incluye las ventas y los anticipos recibidos hoy.", "Ver reporte", "Más vendidos del periodo (top 10)", "Sin ventas en este periodo." con su texto de apoyo, y la columna "Concepto / Forma de pago" con el formato "Venta · Efectivo". | La especificación no los fija. Están en `TEXTOS_K1`, pendientes del visto bueno del equipo humano. |
| A12-11 | Las alertas de stock crítico van en rojo solo cuando son más de 0. | Un "0" rojo parecería una alerta. |

La entrega no está en commit: la sube el equipo humano.
