# Reporte del agente 10 · Punto de venta (K3)

> Fecha: 13/12/2026 · Rama `frontend-maricruz` · Trabajé en modo autónomo; las decisiones ambiguas están en §8.

## 1. Qué se entregó

| Pieza | Archivo(s) |
|---|---|
| Casos de uso | `src/aplicacion/casos-uso/punto-de-venta/` (`_comun.js`, `consultar-productos.js`, `registrar-venta.js`, `listar-ventas.js`, `index.js`) |
| API `/api/v1` | `src/presentacion/modulos/punto-de-venta/api.js` |
| Página K3 | `src/presentacion/modulos/punto-de-venta/{rutas,modelos-vista}.js` · `src/presentacion/vistas/paginas/punto-de-venta/punto-de-venta.ejs` |
| Navegador | `src/presentacion/publico/js/punto-de-venta/punto-de-venta.js` (pantalla) · **`enviar-venta.js`** (para el agente 13, §6) |
| Pruebas | `pruebas/unitarias/punto-de-venta/{casos-uso,vistas}.test.js` · `pruebas/api/punto-de-venta/{_app.js,punto-de-venta.test.js}` |
| Capturas | `docs/reportes/capturas/frontend-10/` (12 imágenes) |

No toqué archivos de otros agentes. K3 aparece sola en el menú de los tres roles, porque ya estaba en `PANTALLAS`.

## 2. Pantalla K3 — `/panel/punto-de-venta`

Usa el mismo patrón que K2, K4 y K7–K9: el servidor incrusta los datos en la página y `/js/punto-de-venta/punto-de-venta.js` pinta la rejilla y el ticket. Al cargar se ve un **esqueleto**. La rejilla tiene **estado vacío** y **estado de error con "Reintentar"** (por ejemplo, si falla la recarga después de una venta). Solo uso componentes de 03, clases del tema y utilidades de Bootstrap.

- **Encabezado.** "Punto de venta" y el subtítulo literal según el rol: "Mostrando existencias de tu sucursal asignada" o, para el admin, "Elige la sucursal en la que se realiza la venta".
- **Filtros** (reglas F13 del dominio):
  - Sucursal: el admin elige entre las activas; para encargado y vendedor queda fija en su sucursal de trabajo y deshabilitada.
  - "Buscar por SKU o nombre" (componente `buscador`).
  - "Filtrar por marca", con las marcas que hay en esa sucursal.
  - Filtran mientras se escribe, en el navegador. Arriba de la rejilla hay un contador "n modelos en <sucursal>".
- **Rejilla.** 1 columna en celular y 2 desde 768 px. Desde 992 px tiene desplazamiento interno. Cada tarjeta muestra:
  - el SKU en monoespaciado;
  - "MARCA (CATEGORÍA)", el nombre, "Género: …" y el precio;
  - el selector **"Talla N (n disp)"**, donde los disponibles son la existencia menos los pares que ya están en el ticket (`disponiblesConTicket` del dominio). Las tallas agotadas no aparecen;
  - el botón **Agregar** (`add_shopping_cart`).
  - Cuando todo el modelo ya está en el ticket, la tarjeta dice "Todo está en el ticket". La rejilla vacía dice "No hay productos con existencia que coincidan en esta sucursal."
- **Ticket** (`receipt_long`, con una insignia que cuenta los pares):
  - Tabla con Artículo · Talla · Cant. (botones − / +) · Subtotal · quitar (`close`, etiqueta "Quitar del ticket").
  - **−** se deshabilita en 1 y **+** al llegar a la existencia. Agregar el mismo SKU y talla suma 1.
  - Sin artículos dice "El ticket está vacío."
  - Debajo: "Forma de pago" (Efectivo por omisión), "Total a pagar" en grande (`aria-live`) y "Cobrar y finalizar venta" (`payments`). Mientras se envía, el botón queda deshabilitado con spinner.
- **Columnas.** Desde 1200 px: productos 2/3 y ticket 1/3, fijo al desplazarse (`sticky-lg-top`, debajo de la barra). Entre 992 y 1199 px la proporción es 7/12 y 5/12 (A10-8). En celular el ticket va debajo, y el **botón flotante "Ver ticket (n) · $total"** aparece cuando hay artículos y el ticket no está a la vista. Al tocarlo, desplaza la página y enfoca el ticket.
- **Ticket compacto.** Si la caja del ticket mide menos de 34 rem (columna de 1/3, celular o texto al 130 %), la tabla de 5 columnas no cabe. Mido el ancho con un `ResizeObserver` y, en ese caso, cada fila se pinta en dos renglones con la misma `<table>`, el mismo orden de celdas y etiquetas para lectores de pantalla (A10-9). Comprobé que el ticket no se desplaza a lo ancho a 768, 992, 1100, 1280 y 1440 px, al 100 % y al 130 %.
- **Cambiar de sucursal (admin)** con artículos en el ticket abre una confirmación de peligro ("El ticket tiene artículos de X. Al cambiar a Y se vaciará el ticket. ¿Continuar?"). Si cancela, vuelve a la sucursal anterior. Si acepta, vacía el ticket, recarga la rejilla y pone `?sucursal=<id>` en la URL.
- **Cobro exitoso:**
  - mensaje verde dentro del ticket, "Venta realizada. Folio V-000123 · $X · <forma de pago>" (el folio no se parte entre renglones);
  - un toast con el mismo texto;
  - el ticket queda vacío y la forma de pago vuelve a Efectivo;
  - la rejilla se recarga desde el servidor con las existencias nuevas.
- **M-VE-02** (alguien vendió el último par antes): mensaje rojo, el ticket **se conserva** y la rejilla se recarga. **M-VE-01**: si se cobra con el ticket vacío. Sin red: M-GEN-05. Sesión vencida: el mensaje lo dice y aclara que el ticket sigue ahí. **El ticket nunca se vacía ante un error.**
- **Teclado.** El orden de Tab es buscar → limpiar → marca → talla → Agregar → … → forma de pago → Cobrar. Enter en "Agregar" agrega la talla y el foco se queda en el botón de esa tarjeta. Al usar − / + o quitar, el foco pasa al control vecino o al ticket.

### Verificación en navegador (Chrome con Playwright, app real con la semilla)

Pasaron **44 de 44 comprobaciones**, entre ellas:
- sin desplazamiento horizontal a 1280, a 360 y a 360 con el texto al 130 %;
- 2 columnas, desplazamiento interno de la rejilla y ticket fijo a 1280;
- flujo con teclado (Tab y Enter en "Agregar"), "Talla 26 (5 disp)" → "(4 disp)" y la suma de la misma talla;
- totales con − y +, y el éxito literal "Venta realizada. Folio V-000001 · $3,848 · Tarjeta de crédito";
- existencias recargadas (26: 5 → 3) y M-VE-01;
- **M-VE-02 real**: otra caja (admin) vende el último par por la API y el vendedor recibe el mensaje rojo, conserva el ticket y la rejilla se recarga sin el modelo;
- el botón flotante: oculto con el ticket vacío, con texto "Ver ticket (2) · $2,198", lleva al ticket y se oculta cuando el ticket está a la vista;
- cambio de sucursal del admin: cancelar conserva todo; aceptar vacía el ticket y cambia la URL.

En la consola solo aparecieron dos cosas, ninguna de este módulo:
- el 404 de `/panel/informes` al iniciar sesión el admin (ese módulo, de 12, todavía no existe);
- el **409 intencional** de la prueba M-VE-02. Es el código que exige el contrato y D-26 lo permite.

### Capturas (`docs/reportes/capturas/frontend-10/`)

- **Escritorio (1280):** `k3-inicial-1280` · `k3-ticket-1280` (ticket con artículos) · `k3-venta-exitosa-1280` · `k3-conflicto-1280` (M-VE-02 con el ticket conservado) · `k3-admin-cambiar-sucursal-1280`
- **Celular (360):** `k3-inicial-360` · `k3-flotante-360` · `k3-ticket-360` · `k3-venta-exitosa-360` · `k3-inicial-360-130` · `k3-flotante-360-130` · `k3-ticket-360-130`

## 3. Casos de uso (`src/aplicacion/casos-uso/punto-de-venta/`)

| Caso de uso | Implementado |
|---|---|
| `consultarProductosParaVenta(c, ctx, sucursalId?)` | Todo el personal (`ventas.crear`); el cliente recibe 403. **Admin:** cualquier sucursal activa y, si no pide ninguna, la principal; una inexistente o inactiva da 404. **Encargado y vendedor:** su sucursal de trabajo; pedir otra da 403. Devuelve `{ sucursal, productos: ProductoPuntoDeVenta[], marcas, sucursales }`. Solo incluye tallas con más de 0 pares, ordenadas; los productos van por SKU y las marcas en orden alfabético. |
| `registrarVenta(c, ctx, { sucursalId, formaPago, partidas, idOperacion })` | Primero `exigir('ventas.crear', { sucursalId, sucursalTrabajoId })`: un vendedor o encargado en otra sucursal recibe 403 sin tocar nada. Después todo va en **una unidad de trabajo idempotente** (`ejecutarIdempotente`): (1) sucursal (404) y F13 `validarVenta` (400; M-VE-01 en `campos.partidas`); (2) `agruparPartidas`; (3) SKU inexistente → 404; (4) `existencias.descontar` **atómico** por partida; si una no alcanza → **409 M-VE-02** "Ya no hay existencia suficiente de <modelo> talla <t>." en `mensaje` y `campos.partidas`, y la unidad revierte los descuentos anteriores, el folio y todo lo demás; (5) `construirPartidas` con el **precio vigente del producto** (lo que mande el navegador se ignora); (6) folio `V-` con `siguienteFolio`, `origen = Mostrador`, `total = totalTicket`; (7) `registrarMovimientos`: un movimiento `Venta` "Venta en mostrador" por partida. Si el `idOperacion` ya se aplicó, devuelve **la misma venta** con `repetida: true` sin descontar de nuevo; si ya se rechazó, lanza **el mismo error**. |
| `listarVentas(c, ctx, { desde, hasta, sucursal })` | Admin y encargado (los mismos que ven Informes). Solo sucursales visibles: el encargado que pide otra recibe 403. `desde` es inclusivo y `hasta` exclusivo; una fecha inválida da 400. Devuelve `Venta` (§3) con `sucursal` y `registro`, la más reciente primero. |

La representación `Venta` es la §5 más `sucursal` (nombre) y `registro` (nombre de quien cobró), como pide `api.md` §3.

## 4. Endpoints (`api.md` §4.5)

| Ruta | Guardia | Notas |
|---|---|---|
| `GET /punto-de-venta/productos?sucursal=:id` | `requierePantalla('punto-de-venta')` | `200 { sucursal, productos, marcas }`, exactamente las claves del contrato. Sin caché. |
| `POST /ventas` | `requierePantalla('punto-de-venta')` | `201 { venta }` si es nueva. `200 { venta }` (la misma) si el `idOperacion` se repite. Errores 400 · 403 · 404 · 409. Sin caché. |
| `GET /ventas?desde&hasta&sucursal` | `requierePantalla('informes')` | `200 { ventas }`. El vendedor y el cliente reciben 403. |

## 5. Pruebas

**Unitarias (21).**
- Consulta: vendedor fijo en su sucursal; tallas con 0 pares excluidas; forma exacta de `ProductoPuntoDeVenta`; 403 para vendedor y encargado en otra sucursal y para el cliente; admin con sucursal por omisión, inexistente o inactiva.
- **Escenario 12:**
  - venta de 2 modelos: existencias, folio, `origen`, total con precios del servidor, `sucursal` y `registro`;
  - un movimiento por partida con la sucursal base;
  - aparece en `informes.totalesVentas` y en `corteDeCaja`.
- **Folios** consecutivos y sin huecos aunque falle una venta en medio.
- **Partida repetida** agrupada, incluido el caso 2 + 2 que rebasa la existencia y da M-VE-02.
- **Existencia insuficiente:** no se aplica nada (existencias, folio, ventas ni movimientos).
- Talla sin fila de existencia.
- **Idempotencia:** la misma venta con el id en mayúsculas; un rechazo se repite igual aunque después haya existencia.
- `idOperacion` ausente o inválido; M-VE-01 y F13; SKU y sucursal inexistentes.
- **Permisos:** vendedor en otra sucursal, cliente, admin en otra sucursal (base "Todas") y en una inactiva.
- "Trabajando en" cambiado.
- **Precio manipulado** (`precio`, `precioUnitario`, `subtotal`, `total`, `nombre`) ignorado.
- **Escenario 13:** dos ventas simultáneas del último par → 1 aplicada y 1 M-VE-02, existencia 0.
- **20 ventas simultáneas** sobre 5 pares → 5 aplicadas con folios distintos.
- `listarVentas` por rol, sucursal, `desde` y `hasta`.
- Modelo de vista: los textos literales de la §8.2 y la §10.

**API y página (7).**
- Forma del contrato y `no-store`.
- 401 sin sesión, 403 para el cliente en los 3 endpoints y para el vendedor en `GET /ventas`.
- **Escenario 12 por API**, con precio manipulado.
- Idempotencia 201/200 y 409 repetido idéntico.
- 400 por M-VE-01, F13, `idOperacion` y JSON mal formado; 403 sin descontar; 404 por SKU.
- **Escenario 13 con dos peticiones HTTP simultáneas** (servidor real en un puerto y dos sesiones: vendedor y admin) → `[201, 409]`, existencia 0, una sola venta y un solo movimiento; la rejilla recargada ya no ofrece la talla.
- Página K3: 200 para los tres roles, datos incrustados, selector deshabilitado para el vendedor, `?sucursal` solo para el admin (uno inactivo se ignora), "solo personal" para el cliente y sin sesión.

**`npm test`: 350 pruebas, 350 correctas, 0 fallidas** (eran 322 antes de este agente).

### Criterios de aceptación

- [x] **Escenarios 12 y 13 pasan.** El 13, en el modo simulado con dos peticiones HTTP simultáneas, y también con 20 ventas concurrentes en el caso de uso.
- [~] **La venta aparece en Informes (12) y en Movimientos (11).** Se cumple a nivel de datos: la venta queda en `repos.ventas`, cuenta en `informes.totalesVentas` y `corteDeCaja`, y deja movimientos `Venta` en `repos.movimientos` con el motivo y el autor de la 6.21. Las **pantallas** K1 y K6 aún no existen (agentes 12 y 11), así que la comprobación en pantalla queda para ellos.
- [x] **Nunca hay existencias negativas ni ventas parciales.** El descuento es atómico y la unidad de trabajo es todo o nada; hay pruebas de M-VE-02 sin cambios y de concurrencia.
- [x] **El ticket no se pierde ante un error del servidor.** Se comprobó en el navegador con M-VE-02 real; aplica también sin red, con 5xx y con sesión vencida.

## 6. `enviarVenta` para el agente 13

Archivo: **`/js/punto-de-venta/enviar-venta.js`** (módulo ES). El contrato completo está en el comentario de cabecera.

```js
import { enviarVenta, envolverEnviarVenta, enviarVentaAlServidor, cuerpoDeVenta, nuevoIdOperacion }
  from '/js/punto-de-venta/enviar-venta.js';

/**
 * @param {{ sucursalId, formaPago, partidas: { sku, talla, pares }[], idOperacion: string }} venta  // cuerpo de POST /api/v1/ventas
 * @returns {Promise<{ venta: Venta, repetida: boolean, pendiente: boolean }>}
 * @throws {ErrorApi} { tipo, message, campos, estado } — tipo 'sin_conexion' con estado 0 si fetch falló
 */
enviarVenta(venta)

/** Reemplaza el envío que usa la pantalla; `siguiente` es el anterior (por omisión enviarVentaAlServidor). */
envolverEnviarVenta((siguiente) => async (venta) => { … })
```

- **Cómo envolverla.** Los módulos ES son únicos por URL. El script de 13 importa este archivo y llama `envolverEnviarVenta`; da igual si lo hace antes o después de que cargue la pantalla. Solo `ErrorApi.tipo === 'sin_conexion'` debe ir a la cola (§12). Los 4xx son rechazos de negocio y la pantalla los muestra.
- **Venta pendiente.** Si la envoltura devuelve `{ pendiente: true, venta: { folio: 'V-PEND-n', total?, formaPago, … } }`, la pantalla:
  - muestra el aviso ámbar literal "Sin conexión: la venta se guardó en este equipo y se enviará al recuperar la red." con el folio provisional;
  - vacía el ticket;
  - **descuenta de forma optimista** las existencias mostradas, sin recargar.
- **Evento.** La pantalla emite `dd:venta-registrada` en `document` con `detail = { venta, pendiente, repetida, idOperacion }`, para el indicador.
- **`idOperacion`.**
  - Es un UUID v4 generado en el navegador (`crypto.randomUUID`, o uno armado con `getRandomValues` fuera de un contexto seguro).
  - Se **conserva** para reintentar sin duplicar si no hubo red o hubo 5xx.
  - Se **renueva** tras un 4xx (el rechazo ya quedó guardado con ese id) o si cambia el ticket o la forma de pago.
  - El servidor lo acepta en mayúsculas o minúsculas.
- **Para `POST /sincronizacion`.** Una venta de la cola se aplica con `registrarVenta(contenedor, contexto, datos)` de `src/aplicacion/casos-uso/punto-de-venta/index.js`. Ya es idempotente por `idOperacion` y usa su propia unidad de trabajo. Devuelve `{ venta, repetida }` o lanza el error de negocio (`error.aJSON().error` es el `error` de `ResultadoOperacion`). **No** la anides dentro de otra unidad de trabajo.

## 7. Avisos para otros agentes

- **13 Sincronización.**
  - El permiso se revisa **antes** de la idempotencia. Si un vendedor cambia "Trabajando en" entre la venta sin conexión y la sincronización, la venta encolada con la sucursal anterior recibirá 403 y quedará "Con conflicto". Propongo que la cola guarde la sucursal de trabajo con cada operación y que el indicador lo explique, o que el orquestador decida otra regla.
  - El Service Worker puede guardar en caché `GET /api/v1/punto-de-venta/productos?sucursal=<id>`, que es el que usa la pantalla al recargar.
- **12 Informes.** `GET /api/v1/ventas` y `listarVentas` ya existen (admin y encargado, sucursales visibles). El acceso directo "Nueva venta" de K1 debe ir a `/panel/punto-de-venta`.
- **11 Movimientos.** Cada venta de mostrador deja un movimiento `Venta`, motivo "Venta en mostrador", con `sucursalId`, SKU, nombre, talla y pares, uno por partida.
- **03 Diseño UI.** Propongo tres clases para quitar estilos en línea (A10-10):
  - `.dd-flotante--extendido`: píldora con texto;
  - `.dd-columna-fija`: `sticky` bajo la barra del panel, sin pisar sus menús;
  - `.dd-desplazable-lg`: desplazamiento interno solo desde 992 px.

## 8. Decisiones tomadas sin consultar

| # | Decisión | Motivo |
|---|---|---|
| A10-1 | En `POST /ventas`, `idOperacion` es **obligatorio**: si falta o no es UUID, responde 400 con `campos.idOperacion`. | El agente pide que toda venta lleve uno, y sin él no hay idempotencia ni cola. |
| A10-2 | El 403 por permiso se decide antes de la idempotencia y no se guarda. Los 400, 404 y 409 sí se guardan como "rechazada": reenviar el mismo id devuelve el mismo error. | `api.md` §1: "el mismo error (rechazada)". El permiso depende de la sesión, no de la operación. |
| A10-3 | Sucursal inexistente en `POST /ventas` → 404. Si el admin pide una sucursal inactiva → 400 `campos.sucursalId` (regla F13 de opciones, texto M-PERM-01). El encargado o vendedor cuya sucursal de trabajo esté inactiva **sí** puede vender en ella. | El contrato solo nombra 404 para el SKU. "Trabajando en" conserva la sucursal actual aunque esté inactiva (6.10), así que su caja debe poder cobrar. |
| A10-4 | `GET /ventas` usa la guardia `requierePantalla('informes')`. Una sucursal no visible da 403 y una fecha inválida da 400. | La tabla dice "admin, encargado", igual que Informes. |
| A10-5 | `consultarProductosParaVenta` devuelve además `sucursales` (las que se pueden elegir). La API devuelve solo `{ sucursal, productos, marcas }`. | La página necesita las opciones del selector y la API respeta el contrato tal cual. |
| A10-6 | En la página, `?sucursal=<id>` solo lo usa el admin. Uno desconocido o inactivo se ignora y se usa la principal; para los demás roles siempre se ignora. | La página no debe dar 404 por un enlace viejo. La API sí responde 403 o 404. |
| A10-7 | Productos por SKU y marcas en orden alfabético. El M-VE-02 lleva `campos.partidas` además del mensaje. | La especificación no fija el orden, y el contrato pide `campos.partidas`. |
| A10-8 | La proporción 2/3–1/3 se aplica desde 1200 px. Entre 992 y 1199 px es 7/12–5/12. | En 992 px, 1/3 deja ~290 px de ticket: no caben ni la forma de pago ni el total grande sin apretarse. |
| A10-9 | El **ticket compacto** se activa por debajo de 34 rem, medido con `ResizeObserver`. No usa `dd-tabla` para no mezclarse con su versión de tarjetas en menos de 768 px. Entre 544 y 767 px se usa la tabla de 03 en modo tarjetas. | La tabla de 5 columnas necesita ~366 px al 100 % y ~475 px al 130 %. Se desbordaba y escondía el botón de quitar (lo detecté en la verificación). |
| A10-10 | Estilos en línea mínimos: el botón flotante con texto (`width:auto`, radio de píldora, `padding`); `top:5rem; z-index:1` del ticket fijo (el `z-index` 1020 de `sticky-lg-top` taparía el menú del panel); el espaciador de 5 rem bajo el flotante; `min-width` de la cantidad; el `flex` de la celda compacta; y `max-height`/`overflow` de la rejilla y del ticket desde JS solo en ≥ 992 px. | No existen clases de 03 para esto. La CSP permite `style`. Lo propuse a 03 en §7. |
| A10-11 | El botón flotante aparece solo si el ticket tiene artículos **y** no está a la vista. No lleva utilidades `d-*`. | Si dijera "Ver ticket (0)" no aportaría nada. Además, el `!important` de `d-inline-flex` vencía al atributo `hidden`; lo detecté en la verificación y lo corregí. |
| A10-12 | Texto de la confirmación de cambio de sucursal: título "Cambiar de sucursal" y "El ticket tiene artículos de X. Al cambiar a Y se vaciará el ticket. ¿Continuar?", con el botón "Cambiar y vaciar ticket". | La §8.2 pide confirmar pero no fija el texto. |
| A10-13 | Tras una venta exitosa, la forma de pago vuelve a Efectivo. Agregar al ticket no muestra toast: lo anuncian el total (`aria-live`) y el selector "(n disp)". | Cada venta empieza con el valor predeterminado. Un toast por par agregado sería ruido en mostrador. |
| A10-14 | Si la sesión venció al cobrar, el mensaje dice que el ticket sigue en la pantalla. No hay redirección automática. | Redirigir perdería el ticket; el criterio de aceptación lo prohíbe. |
