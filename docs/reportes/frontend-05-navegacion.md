# Reporte — Agente 05 Navegación (frontend)

**Fecha:** 13/12/2026
**Rama:** `frontend-celeste`. Nada está en commit: todo queda como archivos nuevos para revisión.
**Alcance de esta entrega:** pasos 1 a 5 del proceso de `agents/frontend/05-navegacion.md`. El paso 6 (verificación final de enlaces) se hace al cerrar la fase 4, cuando el orquestador avise.
**Estado:** pasos 1–5 terminados. Hay 1 asunto de territorio y 3 encargos para otros agentes que debe decidir el orquestador (§8).

**Fuentes:**
- `agents/frontend/05-navegacion.md`.
- `docs/especificacion-funcional.md`: §4, §8 (8.1, 8.2, 8.3), §13.4 y §13.5.
- `docs/contratos/`: `README.md` (§3, §6, §7, §8), `componentes.md` y `guardias.md`.
- `docs/plan.md` (§1.4, §5, §9) y `docs/decisiones.md` (D-18, D-21, D-23, D-26, D-27, D-28).

**Contratos publicados:** [`docs/contratos/rutas.md`](../contratos/rutas.md) (v1.0) y [`docs/contratos/layouts.md`](../contratos/layouts.md) (v1.0).

## Criterios de aceptación

| Criterio | Resultado | Evidencia |
|---|---|---|
| Cada rol ve exactamente las pantallas de la §4.1, en ese orden | ✅ | Prueba "cada rol ve exactamente sus pantallas…" (barra y menú, con íconos de `PANTALLAS`) |
| Escenario 15 (página) | ✅ | Vendedor en `/panel/inventario` → 403 "Acceso denegado", "Tu rol (Vendedor) no tiene permiso para ver Inventario." y "Ir a mi pantalla" → `/panel/punto-de-venta` (prueba de API). La parte de API la cierra 08 |
| Escenario 21 | ✅ | Recorrido en Edge (§5): 100 → 130 %, "Aumentar" deshabilitado, Esc devuelve el foco, el 130 % se conserva en otra página y otro layout, 90 % deshabilita "Reducir" |
| Escenario 22 (parte de layouts) | ✅ | Edge: 0 px de desplazamiento horizontal y ningún control cortado en 360, 768, 1280 y 1440 px, al 100 % y al 130 %, con cada rol; menú con botón en < 1280 px. Las tablas como tarjetas son de 03 (ya aprobado). La verificación con todas las pantallas reales queda para la fase 6 |
| Un solo botón de accesibilidad por página, presente en todas | ✅ | Prueba "un solo botón de accesibilidad…" (panel, público, simple, 404, 403, solo personal) y medición en Edge |
| Sin desplazamiento horizontal a 360 px; menú del panel con botón en < 1280 px | ✅ | §5 |
| Teclado, foco visible y `aria-current` | ✅ | Orden de Tab (§5), "Saltar al contenido" visible al recibir el foco, foco dorado sobre las barras oscuras, `aria-current="page"` en barra, menú y barra inferior |
| Verificación final de enlaces | ⏳ | Paso 6: al cerrar la fase 4 |

**Verificación:**
- `npm test`: **226 de 226** pasan (196 anteriores + 30 nuevas: 7 unitarias y 23 de API). Una ejecución hecha mientras corría el navegador falló solo en la prueba de tiempos de 04 (`contrasenas.test.js`). Es el defecto conocido de D-24 (C-1), según D-28; la siguiente ejecución pasó completa.
- Solo archivos nuevos; no se modificó ningún archivo existente.

## 1. Layouts y motor de layouts

EJS no tiene layouts y no se aprueban dependencias nuevas (D-14), así que el módulo `navegacion` envuelve `res.render` (`modulos/navegacion/layout.js`). La vista llama `usarLayout('publico' | 'panel' | 'simple', opciones)` y, si quiere, `agregarScript(src)`, `agregarEstilo(href)` o `bloque('estilos' | 'scripts', html)`. Detalle en `layouts.md` §1.

- La ruta del módulo no cambia: `res.render('paginas/<m>/x', datos)`.
- Una vista que no llama `usarLayout` sale tal cual (P6–P8 de 04 y `/dev/componentes` siguen igual).
- Funciona con `res.render(…, callback)` del manejador de errores de 02.
- `agregarScript` / `agregarEstilo` rechazan URLs externas (CSP, D-18).
- El módulo se monta con `orden = -90`, justo después de `dev` (−100), porque los layouts usan `res.locals.ui`.

| Layout | Contenido |
|---|---|
| `publico` | Barra superior (azul marino, borde dorado, fija), `<main>`, pie "Zapatería Don David · Sin venta en línea" (opcional) y barra inferior en < 768 px (`body.dd-con-barra-inferior`) |
| `panel` | Barra del panel (azul marino oscuro) con menú por rol, chip, "Trabajando en", espacio para el indicador de sincronización de 13, accesibilidad y "Cerrar sesión" |
| `simple` | Logo centrado sobre azul marino, tarjeta blanca (opcional) y botón de accesibilidad flotante |

Los tres llevan `lang="es"`, `viewport`, título "<Página> · Zapatería Don David", favicon, `recursos-cabeza` y `recursos-pie` de 03 (tamaño de texto antes de pintar, Montserrat y Material Symbols con `display=block`), "Saltar al contenido", el toast de `res.locals.aviso` (pedido P-2b de 04) y los bloques `estilos` y `scripts`.

**Parciales (`vistas/parciales/`):** `cabeza`, `inicio-cuerpo` (saltar al contenido + toast), `encabezado-publico`, `barra-inferior`, `menu-cuenta`, `encabezado-panel`, `cuenta-panel` (chip y "Trabajando en"), `cerrar-sesion` y `navegacion/demostracion` (solo desarrollo).

**Favicon (D-21c):** `img/favicon-32.png` e `img/icono-180.png`, generados del monograma "DD" del logo sobre `--dd-primario`.

## 2. Menú del panel, "Trabajando en" y cierre de sesión

- Los enlaces salen de `req.contexto.pantallas` (las `PANTALLAS` del rol en el orden de la §4.1). Una pantalla nueva aparece sola cuando su módulo monta la ruta.
- ≥ 1280 px: enlaces en la barra. Entre 1280 y 1535 px, el chip, el selector y "Cerrar sesión" se compactan a ícono + texto corto (primer nombre, "Todas", "Salir"). El texto completo queda para lectores de pantalla.
- < 1280 px: nombre de la pantalla actual (≥ 576 px) y botón de menú (`aria-expanded`, `aria-controls`). La cuadrícula tiene 1, 2 o 3 columnas y se cierra al elegir, con Esc o al pasar a ≥ 1280 px.
- **Si los enlaces no caben en ≥ 1280 px**, `/js/navegacion/panel.js` pone la barra en modo menú (`.dd-barra-panel--compacta`). Mide al cargar, al redimensionar, al cambiar el tamaño de texto y cuando cargan las fuentes. Resultado en §5.
- "Trabajando en": `PUT /api/v1/sesion/sucursal-trabajo` (04), recarga y toast "Ahora trabajas en <sucursal>". El aviso viaja en `sessionStorage` a través de la recarga. Si falla, vuelve al valor anterior y muestra el error.
- "Cerrar sesión": `POST /cerrar-sesion` (04) con `data-dd-confirmar="¿Estás seguro de cerrar sesión?"`. Funciona sin JS.

## 3. Redirecciones y páginas de error

| Situación | Resultado |
|---|---|
| `/panel` | 303 a la pantalla inicial (`requierePersonal`); sin sesión o cliente → "Solo personal" (401) |
| Contraseña temporal | `/panel` → `/cambiar-contrasena` (guardia global de 04) |
| Personal en `/iniciar-sesion` | Pantalla inicial (ya lo hace 04; probado) |
| 404 | "No encontramos esta página" + Inicio y Catálogo (personal: "Ir a mi pantalla"); muestra el texto del módulo si es propio ("Modelo no encontrado.") |
| 403 | "Acceso denegado", texto del manejador, "Ir a mi pantalla" |
| Solo personal | Texto de la §8.2 + "Iniciar sesión" con `siguiente` (y `expirada=1` si venció); un cliente también ve "Catálogo" |
| 500 | "Algo salió mal" + "Reintentar" (misma URL) e Inicio / "Ir a mi pantalla", sin detalles técnicos |
| validación / conflicto / 429 | `errores/error.ejs`: título y mensaje de la §10 |

Mapa completo en `rutas.md`.

## 4. Pruebas

| Archivo | Pruebas | Cubre |
|---|---|---|
| `pruebas/unitarias/navegacion/menu-layout.test.js` | 7 | Ruta limpia, enlace público activo, pantalla activa, URL de "Entrar" (`siguiente` seguro), chip, ayudantes de layout (nombres y rutas propias) |
| `pruebas/api/navegacion/navegacion.test.js` | 23 | `/panel` por rol, sin sesión, cliente y con temporal; menú exacto por rol y orden; `aria-current`; chip, "Trabajando en" (opciones activas + actual, cambio con PUT), "Todas las sucursales"; cierre de sesión; botón de menú; **un** botón de accesibilidad; estructura común de los 3 layouts y CSP; toast de 04; público sin/con sesión (Entrar con `siguiente`, Panel, menú de cuenta, barra inferior); opciones de layout; escenario 15; 404, 500 y solo personal; bloques; vista sin layout y `render` con callback; recursos externos rechazados; `/dev/navegacion/*` no existe en producción |

## 5. Recorrido en el navegador (Playwright con Edge)

Servidor en memoria con la semilla de pruebas (`crearContenedorDePrueba`, sin `.env`) y los módulos reales `dev`, `autenticacion` y `navegacion`. Las pantallas de la fase 4 aún no existen, así que se usan `/dev/navegacion/publico`, `/dev/navegacion/panel` y `/dev/navegacion/simple`, además de las páginas de error reales.

**Matriz:** 80 combinaciones: 4 anchos (360, 768, 1280 y 1440 px) × texto al 100 % y al 130 % × 10 casos. Los casos son: público sin sesión, cliente y vendedor; panel de admin, encargado y vendedor; 404; 404 del personal; solo personal; 500.

| Medición | Resultado |
|---|---|
| Desplazamiento horizontal (`scrollWidth − clientWidth`) | **0 px** en las 80 |
| Controles de las barras fuera de la pantalla | **0** |
| Botones de accesibilidad por página | **1** en las 80 |
| Errores de consola | **0** (aplicando D-26 a los 401/404; el 500 de la página de demostración es a propósito) |
| Barra del panel ≥ 1280 px al 100 % | Enlaces en la barra para **los 3 roles** a 1280 y 1440 px |
| Barra del panel ≥ 1280 px al 130 % | Modo menú (`--compacta`) para admin y encargado; el vendedor (4 enlaces) los conserva |
| Barra pública 768 px al 130 % con sesión | Los enlaces pasan a una segunda fila (`publico.js`) |

**Corrección durante el recorrido:** la primera pasada encontró que la barra pública se desbordaba a 768 px con el texto al 130 % (hasta 183 px con sesión de personal). También encontró que la barra del admin a 1280 px y 100 % no cabía. Se agregó la segunda fila de respaldo y se compactó la franja de 1280 a 1535 px. La segunda pasada salió limpia.

**Interacciones (todas OK):**
- **Menú a 360 px:** abre con `aria-expanded="true"`. Esc lo cierra y devuelve el foco al botón. Se cierra solo al pasar a 1440 px.
- **"Trabajando en":** desde el menú a 360 px cambia a Her-Vaz, recarga, muestra "Ahora trabajas en Her-Vaz" y el selector queda en Her-Vaz. Desde la barra a 1440 px, el toast es "Ahora trabajas en Don David".
- **Cerrar sesión:** pide "¿Estás seguro de cerrar sesión?". Al aceptar, el personal va a `/iniciar-sesion`.
- **Escenario 21:** 130 % deshabilita "Aumentar". Esc devuelve el foco al botón. El 130 % (`font-size` raíz 20.8 px) se conserva en otra página con otro layout. 90 % deshabilita "Reducir".
- **Barra inferior con sesión:** "Cuenta" abre Panel · Cambiar contraseña · Salir y el menú cabe en 360 px.
- **Escenario 3:** "Entrar" lleva a `/iniciar-sesion?siguiente=<página actual>`.
- **Teclado (vendedor, 1440 px):** Saltar al contenido → logo → Punto de venta → Apartados → Movimientos → Traspasos → Trabajando en → Accesibilidad → Cerrar sesión → contenido. "Saltar al contenido" aparece al recibir el foco.

## 6. Capturas (`docs/reportes/capturas/frontend-05/`)

| Qué | Celular | Tableta / escritorio |
|---|---|---|
| Público sin sesión | `publico-anonimo-360.png` · `publico-anonimo-360-130.png` | `publico-anonimo-768.png` · `publico-anonimo-1280.png` |
| Público, cliente | `publico-cliente-360.png` | `publico-cliente-1440.png` |
| Público, menú "Cuenta" (vendedor) | `publico-cuenta-vendedor-360.png` | — |
| Panel de accesibilidad (130 %) | `publico-accesibilidad-360.png` | — |
| Panel, admin | `panel-admin-360.png` · `panel-admin-360-130.png` | `panel-admin-768.png` · `panel-admin-1280.png` (compacto) · `panel-admin-1440.png` |
| Panel, vendedor | `panel-vendedor-360.png` | `panel-vendedor-1280.png` · `panel-vendedor-1440.png` |
| Menú del panel abierto (encargado) | `panel-menu-encargado-360.png` | — |
| "Trabajando en" + toast | `panel-trabajando-en-360.png` | `panel-trabajando-en-1440.png` |
| Confirmación de cierre de sesión | — | `panel-cerrar-sesion-1440.png` |
| 404 · 500 · solo personal | `404-anonimo-360.png` · `500-anonimo-360.png` · `solo-personal-anonimo-360.png` | — |

## 7. Decisiones tomadas (para `docs/decisiones.md`, si el orquestador las aprueba)

1. **Motor de layouts propio** en `modulos/navegacion/layout.js`, en lugar de los pares `_inicio`/`_fin` o de una dependencia como `express-ejs-layouts` (D-14). Las vistas declaran su layout con `usarLayout` y no repiten `<head>` ni barras.
2. **"Cerrar sesión" con `POST /cerrar-sesion` (formulario) y no con `DELETE /api/v1/sesion`**, como pide el plan (§9, fase 3) y `guardias.md` §5. Mi definición decía `DELETE` + redirección a `/`. El formulario funciona sin JS y 04 decide el destino (personal → `/iniciar-sesion`, cliente → `/`).
3. **`/panel` sin sesión muestra "Solo personal" (401)** y no redirige a `/iniciar-sesion`. Así lo pide la §8.2 y así funciona `requierePersonal` (D-25). La tabla de mi definición decía redirigir.
4. **Respaldo cuando una barra no cabe** (`/js/navegacion/ajuste.js`), para cumplir "nada se corta ni se desborda" con el texto al 130 %. En el panel, a ≥ 1280 px pasa a modo menú. En la barra pública, a ≥ 768 px los enlaces bajan a una segunda fila. Las media queries no sirven para esto porque el tamaño de texto se aplica en `<html>` y no cambia el ancho de la pantalla.
5. **Textos fuera de la especificación** (extensión provisional, pedir que se agreguen a la §8): "Panel", "Entrar", "Salir", "Cuenta", "Apartados" (barra inferior), "Menú" (oculto, botón del menú), "Ir a mi pantalla" en 404/500, "Solo personal" (título), "Reintentar" en 500 con "Inicio" como segunda salida, y "Ahora trabajas en <sucursal>" (de mi definición). Todos salen de `agents/frontend/05-navegacion.md` o de la §8; ninguno es un mensaje de validación.
6. **Nombre de usuario en la barra pública:** se muestra `usuario` (p. ej. "cliente1"), que es lo que dice mi definición ("nombre de usuario"). El panel usa "Nombre · Rol".
7. **Páginas de demostración `/dev/navegacion/*`** solo fuera de producción (404 en producción), para revisar los layouts antes de que existan las pantallas de la fase 4. Su vista vive en `parciales/navegacion/` porque `paginas/navegacion/` no está en mi territorio.

## 8. Pendientes que debe atender el orquestador

| # | Para | Asunto |
|---|---|---|
| N-1 | **Orquestador** (territorio) | `src/presentacion/publico/css/navegacion.css` es un archivo **nuevo** en la carpeta de 03 (`css/**`). Las barras necesitan estilos que `componentes.css` no tiene (punto de corte de 1280 px, barra inferior, menú del panel, foco dorado sobre azul marino). Solo usa tokens de `tema.css` y clases nuevas con prefijo `dd-barra*`, `dd-menu-panel*`, `dd-saltar`, `dd-simple*`, `dd-pie-publico` y `dd-pagina-error*`. Propuesta: asignarlo a 05 (como el logo en D-21a) o que 03 lo adopte sin cambios. No toqué `componentes.css` ni `tema.css`. |
| N-2 | **04 Autenticación** | **Quitar el layout provisional.** En `iniciar-sesion.ejs`, `crear-cuenta.ejs` y `cambiar-contrasena.ejs`: (1) cambiar `<%- include('_simple-inicio', { titulo: 'X' }) %>` por `<% usarLayout('simple', { titulo: 'X' }) %>`; (2) cambiar `<%- include('_simple-fin', { script: '/js/autenticacion/formularios.js' }) %>` por `<% agregarScript('/js/autenticacion/formularios.js') %>`; (3) borrar `_simple-inicio.ejs` y `_simple-fin.ejs`. El layout `simple` ya pinta logo, tarjeta, accesibilidad flotante, "Saltar al contenido" y el toast. En `pruebas/api/autenticacion/_app.js` agregar `reexportar(dir, 'navegacion', 'rutas.js')`: sin ese módulo las páginas de error caen en la página mínima de 02 (las pruebas pasan, pero se escriben errores en consola). Sus pruebas actuales (título, `dd-accesibilidad--flotante`, sin scripts en línea) siguen valiendo con el layout. |
| N-3 | **03 Diseño UI** | D-27 sigue abierto: en < 768 px el botón flotante de accesibilidad del layout `simple` queda arriba a la izquierda y dentro del flujo. Se ve en `404-anonimo-360.png`. No lo corregí (es de 03). |
| N-4 | **03 Diseño UI** (para 06) | Una clase de componente para barras fijas de página que deban ir **encima** de la barra inferior en celular (P3 "barra de apartar"): `bottom: calc(4rem + env(safe-area-inset-bottom))` en < 768 px. |
| N-5 | **13 Sincronización** | El indicador va en `vistas/parciales/sincronizacion/indicador.ejs` (su territorio). El layout lo incluye si existe al arrancar (`layouts.md` §3). |

## 9. Paso 6 (al cerrar la fase 4)

Cuando el orquestador avise: recorrer con admin, encargado, vendedor, cliente y sin sesión todas las rutas de `rutas.md` §1 y los enlaces de §1.2. Comprobar que cada `/panel/*` use `requierePantalla` y `usarLayout('panel')`, que exista `?nuevo=1&suc=` en inventario, y reportar a cada dueño lo que falte.
