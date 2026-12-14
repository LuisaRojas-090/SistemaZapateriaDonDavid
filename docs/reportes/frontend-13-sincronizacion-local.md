# Reporte del agente 13 · Sincronización local (§12, escenario 19)

> Fecha: 13/12/2026 · Rama `frontend-maricruz` · Trabajé en modo autónomo; las decisiones ambiguas están en §7.

## 1. Flujo

| Situación | Navegador | Cola (IndexedDB `dd-sincronizacion`) | Servidor |
|---|---|---|---|
| **En línea** | K3/K4 envían como siempre (`POST /ventas`, `POST /apartados/:folio/<acción>`) con `idOperacion`. | No se toca. | Caso de uso normal, idempotente (`ejecutarIdempotente`). |
| **Error con respuesta** (400, 403, 404, 409, 5xx) | La pantalla muestra el error como siempre. | **No se encola.** | — |
| **Sin red** (fetch sin respuesta o `navigator.onLine === false`) | El envoltorio encola y devuelve un resultado provisional: venta → `V-PEND-n`, aviso ámbar literal y descuento optimista de la rejilla. Apartado → respuesta 202 con la tarjeta ya actualizada. Indicador "Sin conexión · n". | `{ idOperacion, tipo, datos, usuario, sucursalId, creadaEn, orden, estado: "pendiente", folio, resumen }` | No recibe nada. |
| **Página sin red** | SW: `/panel/punto-de-venta` y `/panel/apartados` salen de la última copia. Otra página `/panel/*`, o una de esas dos sin copia → "Sin conexión". | — | — |
| **Reenvío** (evento `online`, al cargar cualquier página del panel, cada 30 s con pendientes, o "Sincronizar ahora") | Envía en orden de creación, en lotes de 50, y marca "Enviando" (el ícono gira). Al terminar: toast "n operaciones sincronizadas · V-PEND-1 → V-000001" y la pantalla recarga sus datos. | `aplicada` → se borra. `rechazada` → "Con conflicto" con su mensaje. | `POST /sincronizacion`: cada operación, en orden, con el **mismo caso de uso** que su ruta y en su propia unidad de trabajo. Si el id ya existía, devuelve lo guardado. |
| **Conflicto** | El modal ofrece "Reintentar" (con un id nuevo) y "Descartar" (con confirmación de peligro). | Reintentar → vuelve a "pendiente" en su mismo lugar de la fila. Descartar → se borra. | — |
| **Sesión vencida** (401) | Se detiene el reenvío y un toast pide iniciar sesión. | Nada se borra; todo vuelve a "pendiente". | — |
| **Cerrar sesión con pendientes** | La confirmación dice: "Tienes n operaciones sin sincronizar. Si cierras sesión se enviarán cuando vuelvas a entrar en este equipo." | La cola es por usuario y se conserva. | — |

## 2. Archivos construidos (todos en mi territorio, D-08 / plan §5)

| Pieza | Archivo |
|---|---|
| Caso de uso | `src/aplicacion/casos-uso/sincronizacion/aplicarOperaciones.js` |
| API | `src/presentacion/modulos/sincronizacion/api.js` (`POST /api/v1/sincronizacion`) |
| Página "Sin conexión" | `src/presentacion/modulos/sincronizacion/rutas.js` (`GET /panel/sin-conexion`) · `vistas/paginas/sincronizacion/sin-conexion.ejs` (layout `simple`) |
| Indicador y modal de la cola | `vistas/parciales/sincronizacion/indicador.ejs` (el layout `panel` lo incluye solo, layouts.md §3) |
| Service Worker | `src/presentacion/publico/sw.js` |
| Navegador | `publico/js/sincronizacion/cola.js` (IndexedDB, `encolar`, `envolverEnvio`) · `sincronizador.js` · `integraciones.js` (K3 y K4) · `indicador.js` (UI y registro del SW) |
| Pruebas | `pruebas/unitarias/sincronizacion/aplicar-operaciones.test.js` · `pruebas/api/sincronizacion/{_app.js, sincronizacion.test.js}` · `pruebas/api/sincronizacion/navegador-sin-conexion.mjs` (Playwright) |
| Capturas | `docs/reportes/capturas/frontend-13/` (14 imágenes) |

No modifiqué archivos de otros agentes.

## 3. Endpoint `POST /api/v1/sincronizacion` (api.md §4.9)

- **Guardia:** `requierePersonal`. Sin sesión → 401; cliente → 403. Si el cuerpo no trae `operaciones` (arreglo), si el JSON está mal formado o si llegan más de 50 → 400 `campos.operaciones`.
- **Respuesta:** `200 [{ idOperacion, resultado, folio?, error? }]`, en el mismo orden y con `no-store`. `folio` es el de la venta (`V-`) o el del apartado (`AP-`). En una entrega se agrega `ventaFolio`.
- **Cada operación, en orden:**
  1. **Forma.** Se valida el tipo del contrato, el UUID y que `datos` sea un objeto. Si falla → `rechazada · validacion`.
  2. **Identidad.** Si `usuario` no es el de la sesión (sin distinguir mayúsculas) → `rechazada · sin_permiso`, y no se guarda.
  3. **Id de otra persona.** Si el `idOperacion` ya lo registró otro usuario → `sin_permiso`, sin revelar su resultado.
  4. **Caso de uso.** Se llama al mismo caso de uso que la ruta: `registrarVenta`, `confirmarApartado`, `registrarAnticipo`, `entregarApartado`, `extenderPlazo` o `cancelarApartado`. Cada uno ya usa `ejecutarIdempotente`, con su unidad de trabajo, y guarda "aplicada" o "rechazada". **No se anida** otra unidad.
- **Errores.** Un error de negocio se vuelve `rechazada` con `{ tipo, mensaje, campos }`. Un error técnico se vuelve `rechazada · interno` con M-GEN-06; no se guarda, así que se puede reintentar, y el detalle va a la consola. Ningún error detiene el lote.
- **Bitácora.** Los movimientos los generan los casos de uso al aplicar cada operación (§12).

## 4. Resultado de las pruebas

**Unitarias (8)** — `aplicarOperaciones`:
- **Lote mixto:** venta + confirmación + anticipo + extensión del mismo apartado, en orden. Se revisan existencias, estado, extensión y movimientos.
- **Reenvío del mismo lote:** se probó dos veces y con el id en mayúsculas. Los resultados y folios son idénticos; ventas, movimientos, folio `V` y existencias no cambian.
- **Existencia insuficiente:** queda `rechazada` (M-VE-02) y las demás del lote se aplican. Los folios quedan consecutivos sin hueco. Reenviar la rechazada devuelve el mismo rechazo.
- **Usuario distinto:** se rechaza sin aplicarse ni guardarse. Un id de otro usuario no se reutiliza.
- **Vendedor que cambió "Trabajando en":** 403. Al volver a su sucursal, la misma operación se aplica.
- **Forma:** cuerpo, lote de 51, cliente, tipo, UUID, `datos`, `null` y F13. Ninguna detiene el lote.
- **Error técnico:** queda como `interno` y el lote sigue.
- **Entrega y cancelación:** la entrega devuelve `folio` + `ventaFolio`; una segunda cancelación da M-AP-07.

**API (5)** — `pruebas/api/sincronizacion/`:
- 401, 403, 400 (cuerpo, JSON mal formado) y lista vacía.
- **Escenario 19:** aplicada y rechazada, reenvío y **dos reenvíos simultáneos** → una sola venta y existencia −1. Además, la misma venta por `POST /ventas` devuelve 200 con el mismo folio.
- Operación de otro usuario y acciones de apartado con `folio`.
- Página "Sin conexión": texto literal y `href=""` para reintentar.
- El indicador sale en el panel (usuario, sucursal, versión, script, modal, `aria-live`) y **no** en `/catalogo`. `/sw.js` se sirve como JavaScript y el registro usa `scope: '/panel/'`.

**`npm test`: 411 pruebas, 411 correctas, 0 fallidas** (eran 398 antes de este agente).

### Prueba sin conexión en Chrome con Playwright (`context.setOffline(true)`)

`node pruebas/api/sincronizacion/navegador-sin-conexion.mjs [--capturas]`. Levanta la app real con la semilla en memoria en `http://localhost` (contexto seguro) y usa el Chrome del sistema. **26 de 26 comprobaciones** tras la corrección (13 a 1280 px y 13 a 360 px; antes 24, sin revisar fuentes), **0 errores de consola** aparte de los de red esperados:

1. El vendedor abre K3 con red. El SW la controla y la guarda; el indicador está oculto.
2. En `/catalogo` no hay controlador y el único registro tiene alcance `/panel/`.
3. Sin red, `reload()` → K3 sale de la copia. Insignia ámbar `cloud_off` "Sin conexión".
4. Vende DD-1110 t27: aviso literal + "Folio V-PEND-1", y "(6 disp)" baja a "(5 disp)" sin red.
5. Otra caja deja DD-1045 t26 en 0 y este equipo la vende sin red → V-PEND-2. Indicador "2".
6. El modal lista las 2 en orden, "Pendiente", con resumen y hora. "Sincronizar ahora" queda deshabilitado sin red.
7. El botón "Cerrar sesión" lleva el aviso literal con n = 2.
8. Vuelve la red → se sincroniza sola. Toast "1 operación sincronizada · V-PEND-1 → V-000001". V-PEND-2 queda "Con conflicto" (insignia roja). En el servidor: una sola venta y existencia −1.
9. Reenviar el mismo lote desde el navegador → mismo folio, sin venta nueva.
10. Conflicto: se ve el mensaje M-VE-02. "Reintentar" usa un id nuevo y vuelve a dar conflicto. "Descartar" pide confirmación y deja la cola vacía y el indicador oculto.
11. K4: abre con red; sin red, "Confirmar" → la tarjeta pasa a "Confirmada" y la cola sube a 1, pero en el servidor sigue `Registrada`. Al volver la red queda `Confirmada`.
12. `/panel/movimientos` (nunca abierta) sin red → página "Sin conexión" con el texto literal.

Capturas (`docs/reportes/capturas/frontend-13/`, en 1280 y 360): `k3-sin-conexion` · `k3-venta-pendiente` · `cola-sin-conexion` · `sincronizada` · `cola-conflicto` · `k4-confirmar-sin-conexion` · `sin-conexion-pagina`.
~~En las capturas los íconos se ven como texto ("cloud_off", "sync"…) porque el navegador de prueba no cargó Material Symbols de Google Fonts.~~ **Atribución incorrecta (D-42).** La causa era el Service Worker, no el entorno: con la página controlada, el SW interceptaba Google Fonts, la CSP (`connect-src 'self'`) bloqueaba su `fetch` y `cachePrimero` respondía `Response.error()`. Ver "Correcciones". Las capturas actuales ya muestran los íconos.

### Criterios de aceptación

- [x] **El escenario 19 pasa.** En navegador sin conexión (pasos 3–10) y por API, con reenvíos simultáneos.
- [x] **Ninguna operación se aplica dos veces aunque se reenvíe.** Hay pruebas unitarias, de API (en paralelo) y en navegador.
- [x] **Los errores de validación nunca se encolan; solo los de red.** `esFallaDeRed` solo acepta errores sin estado HTTP. Las respuestas 4xx/5xx se relanzan a la pantalla.
- [x] **El sitio público no queda bajo el Service Worker.** Alcance `/panel/`, comprobado en navegador y por API.

## 5. Service Worker (`/sw.js?v=<versión>`, alcance `/panel/`)

- **Registro.** Lo hace `indicador.js` solo si `isSecureContext` (HTTPS o `localhost`). La versión sale de `app.locals.version` (package.json).
- **Cachés.** `dd-v<versión>` (estáticos), `dd-v<versión>-paginas` y `dd-v<versión>-datos`. Al activar se borran las demás `dd-*`; se usa `skipWaiting` y `clients.claim`.
- **Precarga.**
  - Bootstrap, Animate, `tema.css`, `componentes.css`, `navegacion.css`, el logo, los íconos y `accesibilidad-inicial.js`.
  - El **grafo completo de módulos ES** de UI, navegación, K3, K4 y sincronización. Se recorren sus `import`, así que entra el dominio que usan.
  - Las hojas de Google Fonts y la página "Sin conexión".
- **Estrategias.** Son las de la definición del agente (§1 del encargo). Solo intercepta `GET`: POST, PUT, PATCH y DELETE ni siquiera pasan por `respondWith`. Solo guarda respuestas 200 sin redirección.
- **Primera visita.** La página que registró el SW se guarda con un mensaje `guardar-pagina`, porque su carga no pasó por el SW.
- **Cambio de usuario en el equipo.** Se borran páginas y datos guardados (`limpiar-datos`), para no mostrar sin red la pantalla de otra persona.

## 6. Avisos para otros agentes

- **10 Punto de venta.**
  - Después de sincronizar, el aviso ámbar del ticket ("… Folio V-PEND-2 …") se queda en pantalla. La rejilla sí se recarga, con el "Reintentar" de su rejilla.
  - Propongo que K3 escuche `dd:sincronizacion-completada` en `window` (`detail = { aplicadas, rechazadas, texto }`) para limpiar el aviso y recargar sin depender del botón oculto.
- **07 Apartados.**
  - K4 no publica un punto de extensión, así que envuelvo `fetch` **solo** para `POST /api/v1/apartados/:folio/(confirmacion|anticipo|entrega|extension|cancelacion)` con `idOperacion`.
  - Sin red, respondo 202 `{ apartado (optimista), pendiente: true }`. Por eso K4 muestra también su toast verde ("Apartado confirmado") además del ámbar de la cola.
  - Propongo un `envolverAccion` como el `envolverEnviarVenta` de 10, y que el toast cambie si `r.pendiente`.
- **02 Arquitecto (contrato, versión 1.1).** Registrar en `api.md` §4.9 y `openapi.yaml`:
  - 400 por más de 50 operaciones;
  - `ventaFolio` opcional en `ResultadoOperacion` para la entrega;
  - que `usuario` ausente se toma como el de la sesión.
- **05 Navegación.** `rutas.md` dice "(sin conexión) — (Service Worker)": la URL real es `GET /panel/sin-conexion` (personal, layout `simple`). Reutilicé las clases `dd-pagina-error` de las páginas de error.
- **Backend 08.** El endpoint solo usa los casos de uso y `repos.operaciones.obtener`. Con PostgreSQL no cambia nada si `ejecutarIdempotente` cumple el contrato de operaciones (id único sin distinguir mayúsculas).

## 7. Decisiones tomadas sin consultar

| # | Decisión | Motivo |
|---|---|---|
| A13-1 | En la cola local los tipos son `venta` y `apartado.<acción>` (como pide la definición del agente). Al enviar se traducen a los del contrato (`confirmacion`, `anticipo`…). | La definición y `api.md` usan nombres distintos; el contrato manda en la API. |
| A13-2 | Máximo 50 operaciones por petición (400 si llegan más). | El navegador envía lotes de 50; así una petición no bloquea el servidor demasiado tiempo. |
| A13-3 | Usuario distinto → `rechazada · sin_permiso`, sin guardarse. Un `idOperacion` de otro usuario → `sin_permiso`. `usuario` ausente → se usa la sesión. | "Cada operación se ejecuta con la identidad de la sesión". No guardarlo permite que el dueño la sincronice después. |
| A13-4 | "Reintentar" un conflicto genera un **`idOperacion` nuevo** y conserva el lugar en la fila (`orden`, `idAnterior`). | El rechazo quedó guardado con el id anterior (A10-2): reenviarlo devolvería el mismo error. Una rechazada nunca se aplicó, así que no hay riesgo de duplicar. |
| A13-5 | Apartados: envoltura de `fetch` limitada a las 5 acciones, con respuesta 202 y apartado optimista calculado con el dominio (`aplicarAnticipo`, `extenderPlazo`, `accionesPermitidas`, sin "Vencer (simulación)"). | No hay punto de extensión en K4 y no puedo tocar su archivo (§6). |
| A13-6 | La página "Sin conexión" vive en `/panel/sin-conexion` (personal) y también se muestra para cualquier otra página `/panel/*` sin red, con enlaces a Punto de venta y Apartados. | El SW necesita una URL para guardarla. Es mejor que la página de error del navegador. |
| A13-7 | La versión del SW llega por `?v=` desde `app.locals.version`. | Un archivo estático no puede leer package.json, y la URL nueva fuerza la actualización del SW. |
| A13-8 | Toast "n operaciones sincronizadas" + " · V-PEND-1 → V-000001" (hasta 3 ventas). También se anuncia en `aria-live`. | La prueba pide comprobar el folio definitivo, y en mostrador sirve para anotarlo en el ticket provisional. |
| A13-9 | Insignia: ámbar "Sin conexión" (`cloud_off`). Con red: "n pendientes" en tono acento (`sync`, gira con Web Animations y respeta `prefers-reduced-motion`). Con conflictos: rojo `sync_problem`. Menos de 576 px: ícono + cifra (el texto queda para lectores de pantalla). | Debe ser compacto (≤ 44 px) y no puedo escribir CSS propio (componentes.md): solo uso `dd-insignia`, `dd-barra__boton` y `dd-barra__texto`. |
| A13-10 | Al cerrar sesión con pendientes, el botón cambia su `data-dd-confirmar` al texto literal y se marca como peligro. | Usa la confirmación de 03 sin tocar el parcial de 05. |
| A13-11 | Entre pestañas, un solo envío a la vez (`navigator.locks`). Las operaciones en "Enviando" que quedaron de una pestaña cerrada se reenvían. | El servidor es idempotente, pero así no hay peticiones de sobra. |
| A13-12 | Cola por usuario: las operaciones de otra persona se quedan en el equipo, sin mostrarse, hasta que esa persona vuelva a entrar. | Así lo pide la definición del agente. |

## 8. Limitaciones conocidas

- **Los conflictos se resuelven a mano** (Reintentar o Descartar). No hay fusión automática. Un conflicto por existencia, al reintentarse, sigue fallando mientras no llegue mercancía.
- **El descuento optimista vive solo en la pantalla.** Si sin red se recarga K3, la copia guardada muestra las existencias de cuando hubo red, sin las ventas pendientes. Entonces se puede vender de más sin conexión; el servidor lo detecta como conflicto (M-VE-02) al sincronizar.
- **Cambiar "Trabajando en"** entre la venta sin red y la sincronización da conflicto 403 (aviso de 10). Se resuelve volviendo a esa sucursal y pulsando "Reintentar".
- **El resumen de una venta pendiente no lleva el total**, porque la petición no lleva precios (6.18: los pone el servidor). La pantalla de 10 sí muestra el total que calculó.
- **La cola vive en el navegador de ese equipo.** Si se borran los datos del sitio antes de sincronizar, se pierde. Por eso hay aviso al cerrar sesión.
- **Solo Punto de venta y Apartados** funcionan sin red. Las demás pantallas muestran "Sin conexión", y los traspasos no se encolan (fuera de §12).
- El SW solo se registra en HTTPS o `localhost`. En una IP de la red local sin HTTPS no hay modo sin conexión.
- La prueba de Playwright no está en `npm test` porque necesita Chrome; se corre con el comando de §4.

## Correcciones

### D-002 (QA) · encargos C-1 y C-2 de D-42 — 13/12/2026

**Defecto:** en cuanto el SW controlaba una página del panel, no cargaban Montserrat ni Material Symbols: los íconos se veían como texto y había 2 errores `net::ERR_FAILED` por página. Por eso fallaba el escenario 23. La parte de 02 (C-0, `connect-src` con Google Fonts en `src/app.js`) ya estaba aplicada.

**C-1 · `src/presentacion/publico/sw.js`**

| Cambio | Por qué |
|---|---|
| Las fuentes de Google tienen su propio manejador `fuentes(event)`, separado de `cachePrimero` (que ahora solo atiende estáticos propios) | Para reglas propias de otro origen sin tocar la estrategia de los estáticos |
| Sin copia en caché: red; si el `fetch` del worker falla, **segundo intento** con la petición sin modificar; solo si también falla, `Response.error()` | El SW nunca debe empeorar el caso con red |
| Búsqueda en caché por URL con `ignoreVary: true` | La precarga de `FUENTES_CSS` se hace en modo `cors` y la hoja `<link>` se pide `no-cors`; con `Vary` la copia precargada podía no coincidir |
| Las respuestas opacas se guardan y se entregan **solo** a peticiones `no-cors` (hojas `<link>` sin `crossorigin`); las fuentes `woff2` (modo `cors`) nunca reciben una opaca | Una respuesta opaca a una petición `cors` rompe la fuente |
| La precarga de `FUENTES_CSS` guarda solo respuestas `guardable` (200 sin redirección) | Para no guardar errores |

Comprobado con C-0 aplicado: la precarga de las 2 hojas se completa (están en la caché del SW) y las fuentes cargan en páginas controladas, con red y sin ella.

**C-2 · `pruebas/api/sincronizacion/navegador-sin-conexion.mjs`**, en cada ancho:
- Paso nuevo: **con red y página controlada**, `document.fonts.check('24px "Material Symbols Rounded"')` es `true`, Montserrat está entre las fuentes `loaded`, no hay `requestfailed` hacia `fonts.googleapis.com` ni `fonts.gstatic.com`, y las 2 hojas están en la caché.
- En el paso **sin conexión**, tras `reload()` de K3: Material Symbols y Montserrat siguen cargadas desde la caché del SW.
- Las 14 capturas se repitieron con `--capturas` en `docs/reportes/capturas/frontend-13/`, más 2 nuevas (`k3-con-red-controlada-1280/360`). Los íconos se ven como íconos.

**C-3 · este reporte:** corregí la §4. La causa de los íconos rotos era el SW, no el entorno. Actualicé también el conteo de la prueba de navegador.

**Verificación:**
- `npm test`: **412/412**.
- `node pruebas/api/sincronizacion/navegador-sin-conexion.mjs --capturas`: **26/26**, 0 errores de consola.
- Suite de QA `npx playwright test e19 e23 visual-recorrido`: **27/27** en escritorio y celular (antes fallaban 12 por D-002: e23 y el recorrido visual de admin, encargado y vendedor).

**Archivos (todos de mi territorio, salvo la línea `Estado` de `docs/qa/defectos/D-002.md`, por encargo):** `src/presentacion/publico/sw.js`, `pruebas/api/sincronizacion/navegador-sin-conexion.mjs`, `docs/reportes/capturas/frontend-13/*.png` y este reporte.

**Pendiente:** QA (14) debe verificar y cerrar D-002 con la suite completa.
