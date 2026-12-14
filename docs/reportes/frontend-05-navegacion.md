# Reporte — Agente 05 Navegación (frontend)

**Fecha:** 13/12/2026
**Rama:** `frontend-celeste`. Nada está en commit: todo queda como archivos nuevos para revisión.
**Alcance de esta entrega:** pasos 1 a 5 del proceso de `agents/frontend/05-navegacion.md`. El paso 6 (verificación final de enlaces) se hace al cerrar la fase 4, cuando el orquestador avise.
**Estado:** pasos 1–5 terminados. Hay 1 asunto de territorio y 3 encargos para otros agentes que debe decidir el orquestador (§8).
**Paso 6 (13/12/2026):** terminado. No falta ninguna ruta y ninguna está mal protegida. Quedan observaciones V-1 a V-6 para el orquestador (§10).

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
| Verificación final de enlaces | ✅ (con observaciones) | Paso 6, §10: ninguna ruta faltante ni mal protegida; 4 observaciones de contrato y 1 pendiente propio (V-1 a V-6) |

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

Cuando el orquestador avise: recorrer con admin, encargado, vendedor, cliente y sin sesión todas las rutas de `rutas.md` §1 y los enlaces de §1.2. Comprobar que cada `/panel/*` use `requierePantalla` y `usarLayout('panel')`, que exista `?nuevo=1&suc=` en inventario, y reportar a cada dueño lo que falte. **Hecho: ver §10.**

## 10. Verificación final

**Fecha:** 13/12/2026 · **Rama:** `frontend-maricruz`, después de `769de4e` (fase 4 completa: 06 a 12).
**Resultado:** todas las rutas de `rutas.md` §1 existen, responden lo que pide el contrato con cada rol, usan el layout correcto y aparecen en el menú correcto. **No falta ninguna ruta y ninguna está mal protegida.** Quedan 4 observaciones de contrato y 1 pendiente propio (§10.5), y ninguno bloquea.

### 10.1 Método

- **Revisión de código:** cada `rutas.js` de los módulos. Las 9 rutas `/panel/*` llevan `requierePantalla('<clave>')` con la clave de `PANTALLAS`, y sus vistas llaman `usarLayout('panel')`. Las públicas usan `usarLayout('publico')` y las de error `usarLayout('simple')`.
- **Recorrido real:** la app completa (`crearApp` con **todos** los módulos reales, semilla de pruebas en memoria, sin `.env`), servida en un puerto local y recorrida con `fetch` y la cookie de sesión de cada perfil: sin sesión, `cliente1`, `vendedor`, `encargado` y `admin`. Para cada ruta se comprobó lo siguiente:
  - el estado HTTP y el destino de la redirección;
  - el layout (`<body class="dd-layout-…">`) y que haya **un** botón de accesibilidad;
  - en el panel: los enlaces de la barra y del menú, exactos y en el orden de la §4.1, `aria-current` en la pantalla activa y "Cerrar sesión" en la barra y en el menú;
  - en el sitio público: "Entrar" sin sesión, "Panel" a la pantalla inicial del personal, "Cambiar contraseña" con sesión y la barra inferior.
- **Enlaces de cada página:** se juntaron todos los `<a href>` internos de las páginas que respondieron 200 y se pidió cada uno con el mismo perfil (49, 39, 43, 47 y 50 enlaces distintos). **Ninguno responde 404 ni 5xx.**
- **Casos de sesión:** contraseña temporal (las 10 rutas del panel × 3 roles del personal) y sesión vencida a los 31 min (sesión nueva por ruta, admin y cliente).
- **Producción:** `/dev/componentes` y `/dev/navegacion/*` → 404.
- `npm test`: **398 de 398** pasan.

Los scripts del recorrido son temporales y no se agregan al proyecto: no son de mi territorio de pruebas y lo que cubren ya lo prueban `pruebas/api/navegacion` y las pruebas de cada módulo.

### 10.2 Matriz de rutas por perfil

| Ruta | Sin sesión | Cliente | Vendedor | Encargado | Admin |
|---|---|---|---|---|---|
| `/` · `/catalogo` · `/producto/:sku` (con y sin `?suc`) | 200 público | 200 público | 200 público | 200 público | 200 público |
| `/producto/NO-EXISTE` · ruta inexistente | 404 simple | 404 simple | 404 simple | 404 simple | 404 simple |
| `/apartar/:sku` (con y sin `?talla&suc`) · `/mis-apartados` | 200 público (tarjeta de guardia, D-13) | 200 público | 200 público (tarjeta "personal") | 200 público (tarjeta "personal") | 200 público (tarjeta "personal") |
| `/iniciar-sesion` · `/crear-cuenta` | 200 simple¹ | 303 → `/catalogo` | 303 → `/panel/punto-de-venta` | 303 → `/panel/informes` | 303 → `/panel/informes` |
| `/cambiar-contrasena` | 303 → `/iniciar-sesion?siguiente=%2Fcambiar-contrasena` | 200 simple¹ | 200 simple¹ | 200 simple¹ | 200 simple¹ |
| `/panel` | 401 solo personal | 401 solo personal | 303 → `/panel/punto-de-venta` | 303 → `/panel/informes` | 303 → `/panel/informes` |
| `/panel/informes` · `/panel/inventario` (y `?nuevo=1&suc=1`) | 401 | 401 | **403** acceso denegado | 200 panel | 200 panel |
| `/panel/punto-de-venta` · `/apartados` · `/movimientos` · `/traspasos` | 401 | 401 | 200 panel | 200 panel | 200 panel |
| `/panel/clientes` · `/empleados` · `/sucursales` | 401 | 401 | **403** | **403** | 200 panel |
| `POST /cerrar-sesion` | — | 303 → `/` | 303 → `/iniciar-sesion` | 303 → `/iniciar-sesion` | 303 → `/iniciar-sesion` |
| `/dev/componentes` · `/dev/navegacion/publico` · `/simple` | 200 (fuera de producción) | 200 | 200 | 200 | 200 |
| `/dev/navegacion/panel` | 401 | 401 | 200 panel | 200 panel | 200 panel |

¹ Con el layout provisional de 04 (V-1), no con `usarLayout('simple')`. Tienen un solo botón de accesibilidad, que es flotante.

Después de "Cerrar sesión", `/panel` vuelve a responder 401 con los 3 roles del personal. En producción, `/dev/*` responde 404.

**Contraseña temporal:** `/panel` y las 9 pantallas → 303 a `/cambiar-contrasena` con admin, encargado y vendedor (30 de 30).
**Sesión vencida:** `/panel`, las 9 pantallas y `/cambiar-contrasena` → 303 a `/iniciar-sesion?expirada=1&siguiente=<ruta>` (M-AUT-09) con admin y con cliente. `/mis-apartados` y `/apartar/:sku` → 200 con la tarjeta de guardia (V-4).

### 10.3 Menús

| Rol | Barra (≥ 1280 px) y menú (< 1280 px), en orden | ¿Coincide con §4.1? |
|---|---|---|
| admin | Informes · Inventario · Punto de venta · Apartados · Movimientos · Traspasos · Clientes · Empleados · Sucursales | ✅ en sus 9 pantallas |
| encargado | Informes · Inventario · Punto de venta · Apartados · Movimientos · Traspasos | ✅ en sus 6 pantallas |
| vendedor | Punto de venta · Apartados · Movimientos · Traspasos | ✅ en sus 4 pantallas |
| cliente / sin sesión | Sin menú del panel. Barra pública: Inicio · Catálogo · Mis apartados; barra inferior: Inicio · Catálogo · Apartados · Cuenta | ✅ |

En cada pantalla del panel, el enlace propio lleva `aria-current="page"`. Ningún rol ve un enlace a una pantalla que le responda 403.

### 10.4 Enlaces que ponen los módulos (`rutas.md` §1.2)

| Enlace | Dónde | Resultado |
|---|---|---|
| K9 "Agregar producto" → `/panel/inventario?nuevo=1&suc=<id>` | `js/administracion/sucursales.js:74` (lo pinta el navegador) | ✅ La ruta responde 200 a admin y encargado y 403 al vendedor. `abrirAlta()` de 08 (`inventario/modelos-vista.js:37`) abre el alta y marca la sucursal si el usuario la maneja |
| K9 "Agregar a sucursales" → `/panel/inventario?nuevo=1` | `sucursales.ejs:20` | ✅ |
| Tarjeta de producto → `/producto/:sku?suc=…` | `componentes/tarjeta-producto.ejs` | ✅ 200. El `suc` lleva el **nombre** de la sucursal (V-3) |
| P3 → `/apartar/:sku?talla=N&suc=…` | `detalle.ejs` / `js/catalogo/seleccion.js:64` | ✅ 200. `suc` lleva el **nombre** (V-3) |
| P4 → "Ver mis apartados" | `apartar.ejs:36` y `:120` | ✅ `/mis-apartados` |
| K1 accesos directos | `informes/modelos-vista.js:57` | ✅ Punto de venta, Apartados, Traspasos e `inventario?nuevo=1`, filtrados con `puedeVerPantalla`. "Descargar CSV" → `/api/v1/informes/reporte.csv` responde 200 |
| Páginas de error: Inicio · Catálogo · "Ir a mi pantalla" | 05 | ✅ |

### 10.5 Faltantes y observaciones para el orquestador

| # | Para | Asunto | ¿Bloquea? |
|---|---|---|---|
| V-1 | **04** (ya registrado como C-3 en D-31a) | P6, P7 y P8 siguen con `_simple-inicio.ejs` / `_simple-fin.ejs` y no con `usarLayout('simple')`. Funcionan (estados, redirecciones y un solo botón de accesibilidad correctos), pero duplican el `<head>` y no muestran el toast común. | No |
| V-2 | **05** (pendiente propio, D-31c / D-32) | Falta la clase `dd-fijo-sobre-barra-inferior` en `navegacion.css`. 06 usa un respaldo en `js/catalogo/detalle.js` (calcula `bottom` con JS). No lo agregué en este paso porque la instrucción fue solo verificar; pido autorización para cerrarlo y para que 06 cambie después a la clase. | No |
| V-3 | **05** (contrato) con **06** | `rutas.md` §1.2 dice `?suc=<id>`, pero la tarjeta de producto y P3 → P4 mandan el **nombre** de la sucursal (`?suc=Don%20David`) y K9 manda el id. Los tres receptores (P3, P4 y K2) aceptan los dos, así que nada se rompe. Propuesta: `rutas.md` v1.1 dice "`suc` = id o nombre de la sucursal" y se anota en `CAMBIOS.md`. | No |
| V-4 | **05** (contrato) con **07** | `rutas.md` §2, fila "Sin sesión en ruta de cliente → 303", no aplica a `/apartar/:sku` ni a `/mis-apartados`: usan `requiereCliente`, que no corta (D-13), y responden 200 con la tarjeta de guardia (sin sesión, personal o sesión vencida). Es el comportamiento aprobado; falta aclararlo en la tabla (v1.1). | No |
| V-5 | **07** (contrato) | La ruta `/apartar` **sin SKU** (P4, "Elige primero un modelo.") existe y no está en `rutas.md` §1. Propuesta: agregarla en la v1.1 (público, layout `publico`, dueño 07). | No |
| V-6 | **13** (fase 5) | La página "Sin conexión" y `parciales/sincronizacion/indicador.ejs` aún no existen. Son de la fase 5, así que no cuentan como faltante de la fase 4. Al cerrar la fase 5 se repite el recorrido. | No |

V-3, V-4 y V-5 son cambios a mi contrato. No los apliqué: según `rutas.md`, todo cambio se pide al orquestador y se anota en `CAMBIOS.md`. Si se aprueban, publico `rutas.md` v1.1 con los tres juntos.

## Correcciones

| Defecto | Problema | Corrección | Archivo |
|---|---|---|---|
| D-007 (Alta) | A 1280 px, con Montserrat cargada, la lista de 9 enlaces del admin medía 759 px y el `<nav>` 753 px. `panel.js` detectaba el desborde y pasaba la barra a modo "Menú", contra la §13.4 y el escenario 22. A 1440 px cabía sin holgura (913/913). No se veía antes porque D-002 dejaba el panel con la fuente del sistema. | Solo en el rango 1280–1535 px, donde la barra ya se compacta: sin espacio entre enlaces (`gap: 0`; los separa su relleno de 0.3125rem por lado) y relleno lateral de la fila de 1rem a 0.75rem. Se ganan 24 px (16 de la lista y 8 de la columna del `<nav>`), unos 18 px de holgura a 1280 px. No cambian los enlaces, su orden, el subrayado activo ni el área táctil (`--dd-alto-control`). Con texto al 130 % sigue el respaldo a modo "Menú", que es el comportamiento previsto. Por encima de 1535 px y por debajo de 1280 px no cambia nada. | `src/presentacion/publico/css/navegacion.css` |

Verificación:
- `npx playwright test e22 e21` (pruebas de QA, solo ejecutadas): 17 pasan y 3 se omiten por diseño. Entre ellas pasa "E22 · panel: 'Menú' debajo de 1280 px y enlaces en la barra a partir de 1280 px" (admin a 1280 y 1440 px), y también el texto al 130 % en 360 y 1280 px sin desplazamiento horizontal.
- `npm test`: 414 pruebas, 414 pasan, 0 fallan.
