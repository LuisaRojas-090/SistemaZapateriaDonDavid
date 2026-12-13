# Contrato de rutas de páginas — Zapatería Don David

> Dueño: agente 05 Navegación · Versión 1.0 · 13/12/2026.
> Fuentes: especificación §4, §8 (8.1, 8.2, 8.3), §13.4 y §13.5; `docs/contratos/guardias.md` (04); `src/dominio/permisos.js` (02).
> Layouts: [`layouts.md`](layouts.md). Todo cambio a este contrato se pide al orquestador y se anota en `CAMBIOS.md`.

## 1. Mapa de rutas

| Ruta | Pantalla | Acceso | Guardia (04) | Layout | Dueño |
|---|---|---|---|---|---|
| `/` | P1 Portada | público | — | `publico` (`contenedor: false` para la franja) | 06 |
| `/catalogo` | P2 Catálogo | público | — | `publico` | 06 |
| `/producto/:sku` | P3 Detalle (`?suc`, `?talla`) | público | — | `publico` | 06 |
| `/apartar/:sku` | P4 Apartar | cliente | `requiereCliente` (no corta, D-13) | `publico` | 07 |
| `/mis-apartados` | P5 Mis apartados | cliente | `requiereCliente` | `publico` | 07 |
| `/iniciar-sesion` | P6 | público (con sesión → pantalla inicial) | — | `simple` | 04 |
| `/crear-cuenta` | P7 | público (con sesión → pantalla inicial) | — | `simple` | 04 |
| `/cambiar-contrasena` | P8 | con sesión | `requiereSesion` | `simple` | 04 |
| `POST /cerrar-sesion` | Cerrar sesión | con sesión | — | — (redirige) | 04 |
| `/panel` | Redirección | personal | `requierePersonal` | — (303 a la pantalla inicial) | **05** |
| `/panel/informes` | K1 | admin, encargado | `requierePantalla('informes')` | `panel` | 12 |
| `/panel/inventario` | K2 (`?nuevo=1&suc=…`) | admin, encargado | `requierePantalla('inventario')` | `panel` | 08 |
| `/panel/punto-de-venta` | K3 | personal | `requierePantalla('punto-de-venta')` | `panel` | 10 |
| `/panel/apartados` | K4 | personal | `requierePantalla('apartados')` | `panel` | 07 |
| `/panel/movimientos` | K6 | personal | `requierePantalla('movimientos')` | `panel` | 11 |
| `/panel/traspasos` | K5 | personal | `requierePantalla('traspasos')` | `panel` | 11 |
| `/panel/clientes` | K7 | admin | `requierePantalla('clientes')` | `panel` | 09 |
| `/panel/empleados` | K8 | admin | `requierePantalla('empleados')` | `panel` | 09 |
| `/panel/sucursales` | K9 | admin | `requierePantalla('sucursales')` | `panel` | 09 |
| (sin conexión) | Página "Sin conexión" | personal | — (Service Worker) | `simple` | 13 |
| `/dev/componentes` | Catálogo de componentes | solo fuera de producción | — | propio | 03 |
| `/dev/navegacion/publico` · `/simple` · `/panel` · `/error` | Demostración de layouts | solo fuera de producción (`/panel` con `requierePersonal`) | — | el indicado | 05 |

- **Clave de `requierePantalla`** = `clave` de `PANTALLAS` (`permisos.js`). El menú del panel se genera de `req.contexto.pantallas` (las `PANTALLAS` del rol en el orden de la §4.1), así que una pantalla nueva aparece sola en el menú cuando su módulo monta la ruta: **no hay que tocar la navegación**.
- **Todas** las rutas `/panel/*` deben llevar `requierePantalla(clave)` aunque la pantalla sea para todo el personal: así la respuesta sin sesión, de cliente o de rol sin permiso es la misma en todo el panel.
- Las sub-rutas de una pantalla (`/panel/apartados/AP-000123`) marcan activo el enlace de su pantalla.

### 1.1 Menú del panel por rol (§4.1)

| Rol | Pantalla inicial | Menú (orden) |
|---|---|---|
| admin | `/panel/informes` | Informes · Inventario · Punto de venta · Apartados · Movimientos · Traspasos · Clientes · Empleados · Sucursales |
| encargado | `/panel/informes` | Informes · Inventario · Punto de venta · Apartados · Movimientos · Traspasos |
| vendedor | `/panel/punto-de-venta` | Punto de venta · Apartados · Movimientos · Traspasos |
| cliente | `siguiente` o `/catalogo` | — (sitio público) |

### 1.2 Enlaces de navegación fijos

| Dónde | Enlace | Destino |
|---|---|---|
| Barra pública | Logo · Inicio · Catálogo · Mis apartados | `/` · `/` · `/catalogo` · `/mis-apartados` |
| Barra pública, sin sesión | Entrar | `/iniciar-sesion?siguiente=<página actual>` (sin `siguiente` en la portada, P6–P8) |
| Barra pública, personal | Panel | `sesion.pantallaInicial` |
| Menú de cuenta (público) | Cambiar contraseña · Salir | `/cambiar-contrasena` · `POST /cerrar-sesion` (con confirmación) |
| Barra inferior (< 768 px) | Inicio · Catálogo · Apartados · Cuenta | `/` · `/catalogo` · `/mis-apartados` · P6 con `siguiente` o menú de cuenta (con "Panel" para el personal) |
| Barra del panel | Logo | `sesion.pantallaInicial` |
| Barra del panel | Cerrar sesión | `POST /cerrar-sesion` con "¿Estás seguro de cerrar sesión?" |
| Barra del panel | "Trabajando en" | `PUT /api/v1/sesion/sucursal-trabajo` y recarga |
| Páginas de error | Inicio · Catálogo, o "Ir a mi pantalla" (personal) | `/` · `/catalogo` · `sesion.pantallaInicial` |

**Enlaces que ponen los módulos** (05 los verifica al cerrar la fase 4): K9 "Agregar producto" → `/panel/inventario?nuevo=1&suc=<id>` (09 → 08); tarjeta de producto → `/producto/:sku?suc=<id>` (06); P3 → `/apartar/:sku?talla=N&suc=<id>` (06 → 07); P4 → "Ver mis apartados" (07); K1 accesos directos → `/panel/punto-de-venta`, `/panel/apartados`, `/panel/traspasos`, `/panel/inventario?nuevo=1` (12).

## 2. Redirecciones y respuestas según permisos

| Situación | Página | API |
|---|---|---|
| Sin sesión en ruta de cliente (`requiereSesion`) | `303` → `/iniciar-sesion?siguiente=<ruta>` | `401 no_autenticado` |
| Sin sesión en `/panel/*` | "Solo personal" (401): "Esta zona es solo para el personal. Inicia sesión con una cuenta autorizada." + "Iniciar sesión" (con `siguiente`) | `401` |
| Sesión vencida (30 min) en página protegida | `303` → `/iniciar-sesion?expirada=1&siguiente=<ruta>` (M-AUT-09) | `401 sesion_expirada` |
| Cliente en `/panel/*` | "Solo personal" (401) + "Iniciar sesión" y "Catálogo" | `403 sin_permiso` |
| Personal sin permiso para la pantalla | "Acceso denegado" (403): "Tu rol (<Rol>) no tiene permiso para ver <Pantalla>." + "Ir a mi pantalla" | `403 sin_permiso` |
| Contraseña temporal pendiente | `303` → `/cambiar-contrasena` (también `/panel`) | `403 sin_permiso` salvo los endpoints de `guardias.md` §4 |
| Con sesión en `/iniciar-sesion` o `/crear-cuenta` | `303` → pantalla inicial del rol | — |
| `/panel` | `303` → pantalla inicial del rol | — |
| Ruta inexistente | 404 "No encontramos esta página" + Inicio y Catálogo (personal: "Ir a mi pantalla") | `404 no_encontrado` |
| Error inesperado | 500 "Algo salió mal" + "Reintentar" (sin detalles técnicos) | `500 interno` M-GEN-06 |

Códigos HTTP: los de esta tabla los exige la especificación; el mensaje de consola "Failed to load resource" que provocan no cuenta para el escenario 23 (D-26).

## 3. Páginas de error (05) que usa el manejador de 02

| Tipo (`error.tipo`) | Vista | Estado | Contenido |
|---|---|---|---|
| `no_encontrado` | `paginas/errores/404` | 404 | Ícono `search`, "No encontramos esta página"; si el módulo lanzó `ErrorNoEncontrado` con texto propio (p. ej. "Modelo no encontrado."), se muestra debajo |
| `sin_permiso` | `paginas/errores/403` | 403 | Ícono `block`, "Acceso denegado", texto del manejador, "Ir a mi pantalla" |
| `no_autenticado` · `sesion_expirada` | `paginas/errores/solo-personal` | 401 | Ícono `badge` (o `schedule` si venció), texto de la §8.2 (o M-AUT-09), "Iniciar sesión" con `siguiente` (y `expirada=1`) |
| `interno` | `paginas/errores/500` | 500 | Ícono `cancel`, "Algo salió mal", "Reintentar" (misma URL) e "Inicio" / "Ir a mi pantalla" |
| `validacion` · `conflicto` · `demasiadas_peticiones` | `paginas/errores/error` | 400 · 409 · 429 | Título del manejador, mensaje de la §10, enlaces de salida |

Todas usan el layout `simple` (botón de accesibilidad flotante, §13.5). Un módulo **no** pinta estas páginas: lanza el error de `dominio/errores.js` y el manejador elige la vista.
