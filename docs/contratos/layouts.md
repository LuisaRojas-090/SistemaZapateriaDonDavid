# Contrato de layouts — Zapatería Don David

> Dueño: agente 05 Navegación · Versión 1.0 · 13/12/2026.
> Código: `src/presentacion/modulos/navegacion/` (motor y `/panel`), `src/presentacion/vistas/layouts/`, `vistas/parciales/`, `publico/js/navegacion/` (`panel.js`, `publico.js`, `ajuste.js`), `publico/css/navegacion.css`.
> Rutas y páginas de error: [`rutas.md`](rutas.md). Componentes: [`componentes.md`](componentes.md). Sesión: [`guardias.md`](guardias.md).
> Todo cambio a este contrato se pide al orquestador y se anota en `CAMBIOS.md`.

## 1. Cómo declara una página su layout

EJS no tiene layouts. El módulo `navegacion` (orden `-90`, justo después de `dev`) envuelve `res.render` en **todas** las peticiones y da a cada vista cuatro ayudantes. La ruta no cambia: sigue siendo `res.render('paginas/<m>/<vista>', datos)`.

```ejs
<%# vistas/paginas/inventario/inventario.ejs %>
<% usarLayout('panel', { titulo: 'Inventario', pantalla: 'inventario' }) %>
<% agregarScript('/js/inventario/inventario.js') %>

<h1>Inventario</h1>
…solo el contenido de la página: sin <html>, <head>, <body>, barras ni <main>…
```

| Ayudante | Uso |
|---|---|
| `usarLayout(nombre, opciones)` | `'publico'`, `'panel'` o `'simple'` (otro nombre → error 500). Llámalo **una vez**, al inicio de la vista. |
| `agregarScript(src)` | Bloque **scripts**: `<script type="module" src>` al final del `<body>`, **después** de `recursos-pie` (Bootstrap y `/js/ui/iniciar.js`). Solo rutas propias que empiezan con `/` (CSP, D-18); `https://…` o `//…` → error 500. |
| `agregarEstilo(href)` | Bloque **estilos**: `<link rel="stylesheet">` al final del `<head>`, después de `navegacion.css`. Recuerda la regla de oro de `componentes.md`: las pantallas no escriben estilos propios; existe para casos aprobados por el orquestador. |
| `bloque('estilos' \| 'scripts', html)` | HTML crudo en el bloque (sin escapar: solo HTML armado por la propia vista). |

- Los ayudantes devuelven `''`: usa `<% … %>` (o `<%- … %>`; no pinta nada).
- Una vista que **no** llama `usarLayout` se envía tal cual (así siguen funcionando vistas con su propio `<html>`, como `/dev/componentes`).
- `res.render(vista, datos, callback)` también recibe la página completa con su layout (lo usa el manejador de errores de 02).
- El layout recibe los mismos locales que la vista (`sesion`, `contexto`, `aviso`, `ui`, `nav` y los `datos` de la ruta) más `pagina` (las opciones de `usarLayout`), `bloques` y `cuerpo` (el HTML de la vista).
- **Cuidado con los nombres de locales:** EJS hereda las variables de la vista en los parciales. No uses en tus datos de ruta los nombres `pagina`, `bloques`, `cuerpo`, `nav`, `usarLayout`, `agregarScript`, `agregarEstilo` ni `bloque`.

## 2. Los tres layouts

Todos: `<html lang="es">`, `viewport`, título `"<titulo> · Zapatería Don David"`, favicon (`/img/favicon-32.png`, `/img/icono-180.png`), `componentes/recursos-cabeza` (aplica el tamaño de texto guardado **antes de pintar**, fuentes Montserrat y Material Symbols con `display=block`, Bootstrap, Animate, `tema.css`, `componentes.css`), `/css/navegacion.css`, enlace **"Saltar al contenido"** (visible al recibir el foco) a `<main id="contenido" tabindex="-1">`, el **toast** de `res.locals.aviso` (04, `avisarTrasRedirigir`), **un solo** botón de accesibilidad y `componentes/recursos-pie`.

### 2.1 `publico` — P1 a P5

| Opción | Valor | Efecto |
|---|---|---|
| `titulo` | texto | `<title>` |
| `activo` | `'inicio'` · `'catalogo'` · `'apartados'` · `null` | Enlace activo. Por omisión se deduce de la ruta: `/` → inicio; `/catalogo`, `/producto/*` → catalogo; `/mis-apartados`, `/apartar/*` → apartados |
| `contenedor` | `true` (por omisión) · `false` | `true`: `<main class="container-xl py-4">`. `false`: `<main>` a todo el ancho (la franja azul de P1 arma su propio `.container-xl`) |
| `pie` | `true` (por omisión) · `false` | Pie "Zapatería Don David · Sin venta en línea" |

- **Barra superior** (`parciales/encabezado-publico.ejs`): azul marino con borde inferior dorado, fija arriba. Logo (a `/`) · Inicio · Catálogo · Mis apartados (≥ 768 px; el activo en dorado con subrayado y `aria-current="page"`) · accesibilidad · con sesión: "Panel" (solo personal, a su pantalla inicial) y el menú de cuenta (nombre de usuario ≥ 576 px; "Cambiar contraseña" y "Salir") · sin sesión: botón dorado "Entrar" con `siguiente`. En < 576 px los botones quedan en ícono con su texto para lectores de pantalla.
- Si en ≥ 768 px la barra no cabe en una fila (p. ej. con el texto al 130 % y sesión), `/js/navegacion/publico.js` baja los enlaces a una segunda fila (`.dd-barra-publica--dos-filas`).
- **Barra inferior** (`parciales/barra-inferior.ejs`, < 768 px): Inicio · Catálogo · Apartados · Cuenta, el activo en azul marino con ícono relleno. El `<body>` lleva `dd-con-barra-inferior`, que reserva el espacio y sube el `boton-flotante` de 03. **Una barra fija propia de la página** (p. ej. la barra de apartar de P3) debe ir encima: `bottom: calc(4rem + env(safe-area-inset-bottom))` en < 768 px (pídela a 03 como clase de componente).

### 2.2 `panel` — `/panel/*`

| Opción | Valor | Efecto |
|---|---|---|
| `titulo` | texto | `<title>` y nombre de la pantalla actual en la barra (< 1280 px) si la ruta no es de `PANTALLAS` |
| `pantalla` | clave de `PANTALLAS` (`'inventario'`…) | Enlace activo. Por omisión se deduce de la ruta (`/panel/<clave>` y sus sub-rutas) |
| `contenedor` | `true` (por omisión) · `false` | `true`: `<main class="container-xxl py-4">` |

- **Requiere sesión de personal**: la ruta debe usar `requierePantalla(clave)` (04). El menú sale de `sesion.pantallas` en el orden de la §4.1.
- **≥ 1280 px:** logo · enlaces (activo subrayado en dorado, `aria-current="page"`) · chip "Nombre · Rol" · "Trabajando en" (encargado y vendedor) o "Todas las sucursales" (admin) · indicador de sincronización (§3) · accesibilidad · "Cerrar sesión". Entre 1280 y 1535 px el chip, el selector y el botón se compactan a ícono + texto corto (nombre, "Todas", "Salir"); el texto completo queda para lectores de pantalla.
- **< 1280 px:** logo · nombre de la pantalla actual (≥ 576 px) · accesibilidad · botón de menú (`menu`/`close`, `aria-expanded`, `aria-controls="dd-menu-panel"`). El panel trae la cuadrícula de enlaces con ícono (1 columna < 420 px, 2 en celular grande, 3 desde 768 px), el chip, el selector y "Cerrar sesión". Se cierra al elegir un enlace, con Esc (el foco vuelve al botón) o al pasar a ≥ 1280 px.
- **Si los enlaces no caben** en ≥ 1280 px (p. ej. admin con el texto al 130 %), `panel.js` pone la barra en modo menú (`.dd-barra-panel--compacta`) en vez de cortarla o desbordarla.
- **"Trabajando en"** (6.10): `<select>` con `sesion.opcionesTrabajandoEn` (activas + la actual). Al cambiar, `PUT /api/v1/sesion/sucursal-trabajo`, recarga y toast "Ahora trabajas en <sucursal>". Si falla, vuelve al valor anterior y muestra el error. Las pantallas no tienen que escuchar el cambio: la recarga trae los datos de la nueva sucursal.
- **"Cerrar sesión"**: `<form method="post" action="/cerrar-sesion">` con `data-dd-confirmar="¿Estás seguro de cerrar sesión?"` (componente de confirmación de 03). El personal vuelve a `/iniciar-sesion` (04).

### 2.3 `simple` — P6 a P8, acceso denegado, solo personal, errores y "Sin conexión"

| Opción | Valor | Efecto |
|---|---|---|
| `titulo` | texto | `<title>` |
| `tarjeta` | `true` (por omisión) · `false` | `true`: el contenido va en una tarjeta blanca centrada |
| `ancho` | `'normal'` (por omisión) · `'amplio'` | Ancho de la tarjeta: formularios cortos (`col-md-8 col-lg-6 col-xl-5`) o `col-lg-10 col-xl-8` |

Fondo azul marino, logo centrado (a `/`) y el botón de accesibilidad **flotante** arriba a la derecha (`panel-accesibilidad` con `flotante: true`). El `<h1>` lo pone la página.

## 3. Indicador de sincronización (agente 13)

13 crea `src/presentacion/vistas/parciales/sincronizacion/indicador.ejs` (su territorio). Si el archivo existe **al arrancar el servidor**, el layout `panel` lo incluye en la barra, entre "Trabajando en" y el botón de accesibilidad, dentro de `<div class="dd-barra-panel__sincronizacion" data-dd-sincronizacion>`. Recibe los mismos locales que el layout (`sesion`, `nav`, `ui`…). Debe medir como máximo 44 px de alto y ser compacto (ícono + texto corto) para no forzar el modo menú. Su script lo agrega 13 desde su propio parcial o con `/js/sincronizacion/…` en las páginas del panel (pedir al orquestador si hace falta cargarlo en el layout).

## 4. Datos de navegación (`res.locals.nav`)

| Campo | Contenido |
|---|---|
| `nav.url` · `nav.ruta` | URL pedida y su ruta sin parámetros |
| `nav.enlacesPublicos` · `nav.enlacePublicoActivo` | Inicio · Catálogo · Mis apartados y el activo deducido |
| `nav.urlEntrar` | `/iniciar-sesion?siguiente=<página actual>` |
| `nav.indicadorSincronizacion` | `true` si existe el parcial de 13 |
| `nav.pantallaActiva(url, clave?)` · `nav.textoChip(sesion)` · `nav.nombreCorto(nombre)` | Ayudantes de los parciales |

Funciones puras en `modulos/navegacion/menu.js` (`ENLACES_PUBLICOS`, `enlacePublicoActivo`, `pantallaActiva`, `urlEntrar`, `textoChip`, `nombreCorto`).

## 5. Reglas para las pantallas (fase 4)

1. No pintes barras, menús, `<main>`, "Saltar al contenido", toasts del servidor ni el botón de accesibilidad: los pone el layout. **Nunca** incluyas otro `panel-accesibilidad`.
2. Empieza el contenido con un `<h1>` (el layout no lo pone).
3. Toda ruta `/panel/*` lleva `requierePantalla(clave)` y `usarLayout('panel', { titulo, pantalla: clave })`.
4. Para avisar tras redirigir usa `avisarTrasRedirigir(req, texto, tono)` (04): el layout lo pinta.
5. Para errores lanza los de `dominio/errores.js`; no pintes páginas de error propias (salvo los estados de error dentro de la pantalla, §8).
6. Prueba la pantalla a 360, 768, 1280 y 1440 px y con el texto al 130 % (componentes.md §7); el layout ya pasa esas pruebas.

Demostración en vivo (solo fuera de producción): `/dev/navegacion/publico`, `/dev/navegacion/simple` y `/dev/navegacion/panel` (con sesión de personal).
