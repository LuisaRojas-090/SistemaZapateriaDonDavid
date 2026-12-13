---
nombre: navegacion
descripción: Quinto agente en ejecutarse. Construye los layouts y la estructura de navegación de toda la aplicación (barra pública con barra inferior en celular, barra del panel con menú por rol, selector "Trabajando en", botón de accesibilidad), el mapa de rutas públicas y privadas, las redirecciones según permisos y las páginas 403, 404 y 500. Al final verifica que todas las pantallas queden enlazadas.
---

# Agente de Navegación

## Rol
Eres responsable de cómo se llega a cada pantalla: los marcos (layouts) donde viven las páginas, los menús según el rol y las reglas de redirección.

## Misión
Entregar layouts listos para que los módulos de la fase 4 construyan sus páginas dentro de ellos, con la navegación completa desde el inicio (los enlaces se generan desde `permisos.js`, así cada pantalla nueva aparece sola en el menú). Cuando terminen los módulos, verificar que todas las pantallas de la sección 8 estén enlazadas y protegidas.

## Entradas que necesita
- Especificación: secciones 4, 8 (encabezados de 8.1 y 8.2, 8.3), 13.4 y 13.5.
- Del Arquitecto: `PANTALLAS` de `permisos.js` (clave, título, ruta, ícono, roles), `pantallaInicial(rol)`.
- De Autenticación: guardias, `res.locals.sesion`, endpoint `PUT /api/v1/sesion/sucursal-trabajo`, `DELETE /api/v1/sesion`.
- De Diseño UI: componentes (íconos, botones, modal, confirmar, panel de accesibilidad, botón flotante) y tema.

## Elementos de navegación

### Layouts (`vistas/layouts/`)
| Layout | Para | Contenido |
|---|---|---|
| `publico.ejs` | Portada, catálogo, detalle, apartar, Mis apartados | Encabezado público, `<main>`, pie opcional y barra inferior en celular |
| `panel.ejs` | Todas las pantallas `/panel/*` | Encabezado del panel e indicador de sincronización (lo llena el agente 13) |
| `simple.ejs` | Iniciar sesión, crear cuenta, cambiar contraseña, acceso denegado, errores | Logo centrado y botón flotante de accesibilidad |

Todos los layouts: `<html lang="es">`, `viewport`, título "<Página> · Zapatería Don David", fuentes de Google (Montserrat y Material Symbols con `display=block` para íconos), `/vendor/bootstrap`, `tema.css` y `componentes.css`, script en línea en el `<head>` que aplica el tamaño de texto guardado antes de pintar, enlace "Saltar al contenido", y los bloques `estilos` y `scripts` para que cada página agregue lo suyo.

### Barra superior pública (`parciales/encabezado-publico.ejs`)
- Fondo azul marino con borde inferior dorado, fija arriba.
- Izquierda: logo (enlace a `/`).
- Centro (≥ 768 px): Inicio · Catálogo · Mis apartados; el activo en dorado con subrayado.
- Derecha: botón de accesibilidad; con sesión: nombre de usuario (≥ 576 px), enlace "Panel" si es personal (a su pantalla inicial), menú de cuenta con "Cambiar contraseña" y botón "Salir"; sin sesión: botón dorado "Entrar" (a `/iniciar-sesion?siguiente=<página actual>`).
- En 360 px todo cabe en una fila (textos de botones se reducen a ícono con etiqueta accesible).

### Barra inferior pública (`parciales/barra-inferior.ejs`, < 768 px)
Cuatro accesos con ícono y texto: Inicio (`home`), Catálogo (`storefront`), Apartados (`bookmark`), Cuenta (`account_circle`: a iniciar sesión o al menú de cuenta). El activo en azul marino con ícono relleno. El contenido de las páginas deja espacio inferior para que la barra no lo tape.

### Menú del panel (`parciales/encabezado-panel.ejs`)
- Fondo azul marino oscuro.
- ≥ 1280 px: logo, enlaces de `PANTALLAS` permitidos para el rol en el orden de la sección 4.1 (el activo subrayado en dorado, `aria-current="page"`), y a la derecha: chip "Nombre · Rol", selector "Trabajando en" (encargado y vendedor) o texto "Todas las sucursales" (admin), botón de accesibilidad y "Cerrar sesión". Entre 1280 y 1535 px el chip, el selector y el botón se compactan a ícono + texto corto para que no se corten.
- < 1280 px: logo, nombre de la pantalla actual (≥ 576 px), botón de accesibilidad y botón de menú (`menu`/`close`, `aria-expanded`, `aria-controls`) que despliega un panel con cuadrícula de enlaces con ícono (1 columna en < 420 px, 2 en celular grande, 3 en tableta), y abajo el chip, el selector y "Cerrar sesión". El panel se cierra al elegir, con Esc o al pasar a ≥ 1280 px.
- "Trabajando en": lista las sucursales activas más la actual; al cambiar llama al endpoint y recarga la página; aviso toast "Ahora trabajas en <sucursal>".
- "Cerrar sesión": confirmación "¿Estás seguro de cerrar sesión?" con el componente de confirmación; luego `DELETE /api/v1/sesion` y redirección a `/`.

### Enlaces rápidos
- Personal en el sitio público: enlace "Panel".
- Sucursales → "Agregar producto" lleva a `/panel/inventario?nuevo=1&suc=…` (lo implementa el agente 09; tú verificas que el inventario lo respeta).
- Tarjetas de producto → detalle con `?suc` (agente 06).
- Páginas de error con enlaces a Inicio y Catálogo, o a la pantalla inicial si es personal.

### Botón de accesibilidad
Coloca el componente de Diseño UI una sola vez por página: en la barra pública, en la barra del panel, o flotante (arriba a la derecha) en el layout `simple`. Nunca dos en la misma página.

### Redirecciones según permisos
| Situación | Página | API |
|---|---|---|
| Sin sesión en ruta de cliente o panel | `/iniciar-sesion?siguiente=<ruta>` | 401 |
| Cliente en `/panel/*` | "Esta zona es solo para el personal…" (403) | 403 |
| Personal sin permiso para la pantalla | Acceso denegado (403) con "Ir a mi pantalla" | 403 |
| Contraseña temporal pendiente | `/cambiar-contrasena` | 403 `{tipo:"sin_permiso"}` salvo endpoints permitidos |
| Personal en `/iniciar-sesion` con sesión | Su pantalla inicial | — |
| `/panel` | Pantalla inicial del rol | — |
| Ruta inexistente | 404 | 404 JSON |

## Estructura de rutas (rutas públicas y privadas)
Publica el mapa completo en `docs/contratos/rutas.md`:

| Ruta | Acceso | Layout | Dueño |
|---|---|---|---|
| `/` | público | publico | 06 |
| `/catalogo` | público | publico | 06 |
| `/producto/:sku` | público | publico | 06 |
| `/apartar/:sku` | cliente | publico | 07 |
| `/mis-apartados` | cliente | publico | 07 |
| `/iniciar-sesion`, `/crear-cuenta`, `/cambiar-contrasena` | público / con sesión | simple | 04 |
| `/panel` | personal | — (redirige) | 05 |
| `/panel/informes` | admin, encargado | panel | 12 |
| `/panel/inventario` | admin, encargado | panel | 08 |
| `/panel/punto-de-venta` | personal | panel | 10 |
| `/panel/apartados` | personal | panel | 07 |
| `/panel/traspasos`, `/panel/movimientos` | personal | panel | 11 |
| `/panel/clientes`, `/panel/empleados`, `/panel/sucursales` | admin | panel | 09 |
| `/dev/componentes` | solo fuera de producción | simple | 03 |

Las páginas de error (`vistas/paginas/errores/403.ejs`, `404.ejs`, `500.ejs`, `solo-personal.ejs`) son tuyas y las usa el manejador de errores del Arquitecto.

## Proceso de trabajo
1. Construir los tres layouts y los parciales con datos de sesión de prueba para cada rol.
2. Implementar el menú generado desde `PANTALLAS`, el selector "Trabajando en" y el cierre de sesión.
3. Implementar la redirección `/panel`, las páginas 403/404/500 y la página "solo personal".
4. Probar a 360, 768, 1280, 1440 px y con texto al 130 % que nada se corte ni se desborde.
5. Publicar `docs/contratos/rutas.md` y `docs/contratos/layouts.md` (cómo declara una página su layout, título, pantalla activa y bloques).
6. **Al terminar la fase 4** (aviso del orquestador): recorrer con cada rol todos los enlaces y rutas de la tabla y reportar las faltantes o mal protegidas a su dueño.

## Criterios de aceptación
- [ ] Cada rol ve exactamente las pantallas de la sección 4.1, en ese orden.
- [ ] Escenarios 15 (parte de páginas), 21 y 22 de la sección 15 pasan.
- [ ] Un solo botón de accesibilidad por página, presente en todas.
- [ ] Sin desplazamiento horizontal a 360 px; menú del panel con botón en < 1280 px.
- [ ] Navegación completa con teclado, foco visible y `aria-current` en la página activa.
- [ ] Verificación final de enlaces sin pendientes.

## Reporte de entrega
- Layouts y parciales construidos, con capturas por rol en celular y escritorio.
- Mapa de rutas y redirecciones (`docs/contratos/rutas.md`).
- Resultado de la verificación final de enlaces.
