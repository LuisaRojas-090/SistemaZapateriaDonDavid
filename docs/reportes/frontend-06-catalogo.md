# Reporte — Agente 06 Catálogo (frontend)

**Fecha:** 13/12/2026
**Rama:** `frontend-celeste`. Nada está en commit: todo queda como archivos nuevos para revisión.
**Alcance:** proceso completo de `agents/frontend/06-catalogo.md` (pasos 1 a 4).
**Estado:** terminado. Hay 3 discrepancias de contrato y 3 encargos para otros agentes que debe decidir el orquestador (§7 y §8).

**Fuentes:**
- `agents/frontend/06-catalogo.md`.
- `docs/especificacion-funcional.md`: §6 (reglas del catálogo), §8.1 (P1–P3), §13.4, §13.5 y §15 (escenarios 4, 5 y 16).
- `docs/contratos/` completo (`README.md`, `api.md`, `openapi.yaml`, `componentes.md`, `rutas.md`, `layouts.md`, `guardias.md`).
- `docs/plan.md` (§5) y `docs/decisiones.md` (D-14, D-18, D-19, D-28, D-31, D-32).

**Contrato publicado:** sección **§8 "Tarjeta de producto"** en [`docs/contratos/componentes.md`](../contratos/componentes.md) (por indicación de la usuaria; es el único archivo existente que se modificó, solo agregando la sección al final).

## Criterios de aceptación

| Criterio | Resultado | Evidencia |
|---|---|---|
| Escenario 4 (filtrar por Her-Vaz resalta Her-Vaz en todas las tarjetas) | ✅ | Prueba de API "P2 escenario 4" (con y sin JS: 6 de 9 modelos, chip resaltado con `aria-current` y enlace con `?suc=Her-Vaz` en las 6) + recorrido en Edge marcando la casilla |
| Escenario 5 (DD-1110, El Inge, talla 30 → sugerencia Her-Vaz) | ✅ | Prueba unitaria y de API: "La talla 30 sí está en otra sucursal:" con Her-Vaz, botón deshabilitado "Talla 30 agotada en El Inge"; al elegir Her-Vaz → "Apartar talla 30 en Her-Vaz" → `/apartar/DD-1110?talla=30&suc=Her-Vaz`. Repetido en Edge con clics |
| Escenario 16 (parte de catálogo) | ✅ | Unitaria y de API: al desactivar El Inge desaparece de tarjetas, filtros y detalle; `?suc=El Inge` se ignora |
| Los filtros de la URL se restauran al recargar y al compartir | ✅ | Cada cambio hace `history.replaceState('/catalogo?…')`; el servidor pinta la misma página filtrada desde la URL (Edge: recargar conserva la casilla y los 6 resaltados) |
| El detalle nunca ofrece apartar sin existencia | ✅ | Prueba que recorre todas las sucursales × tallas de DD-1110: el botón solo se habilita si hay pares; modelo agotado → "Modelo agotado" |
| Sin desplazamiento horizontal a 360 px; rejilla 1/2/3 columnas | ✅ | Edge: 0 px en P1, P2, P2 filtrado y P3 a 360, 768, 1280 y 1440 px, y a 130 % en 360 y 1280. Rejilla `row-cols-1 row-cols-sm-2 row-cols-xl-3` (ver §7.4) |
| Teclado y lector de pantalla | ✅ | Botones de ícono con `aria-label`, `aria-expanded`/`aria-controls` en "Más información", `aria-pressed` en tallas, `aria-live` en conteo y sugerencia, foco devuelto al botón "Filtros" al cerrar el panel y al conteo al quitar un chip, flechas entre sucursales y miniaturas, Esc cierra la capa de información |
| Catálogo con 9 modelos en < 1 s en local | ✅ | `/` 64 ms, `/catalogo` 102 ms, `/catalogo?suc=Her-Vaz` 106 ms, `/producto/DD-1110` 29 ms |

**Verificación:**
- `npm test`: **250 de 250** pasan (226 anteriores + 24 nuevas: 14 unitarias y 10 de API).
- Recorrido en Edge (Playwright): sin errores de consola en ninguna página ni ancho.

## 1. Pantallas

| Pantalla | Ruta | Vista | JS |
|---|---|---|---|
| P1 Portada | `GET /` | `paginas/catalogo/portada.ejs` | `/js/catalogo/portada.js` |
| P2 Catálogo | `GET /catalogo` | `paginas/catalogo/catalogo.ejs` | `/js/catalogo/catalogo.js` |
| P3 Detalle | `GET /producto/:sku` | `paginas/catalogo/detalle.ejs` | `/js/catalogo/detalle.js` |
| Error (500 en pantalla) | — | `paginas/catalogo/error.ejs` | — |

- **P1:** franja con título, buscador (GET `/catalogo`) y chips de categoría; carrusel "Más vendidos" con botones Anterior/Siguiente (solo si no caben) y "Ver todo"; 4 sugerencias (disponibles, no más vendidas, recientes primero); estado vacío M-GEN-09 si no hay modelos.
- **P2:** panel de filtros a la izquierda en escritorio y `offcanvas` a pantalla completa en celular (cerrar, "Limpiar todo", "Ver resultados" fijo abajo); marca, categoría, género, talla (chips-casilla 22–30), sucursal, material, precio mín./máx., "Solo con existencia" y "Solo más vendidos"; buscador, orden, conteo "n de m modelos", chips de filtros activos con "Quitar filtro …", estado vacío con "Limpiar filtros". Funciona sin JS (formulario GET y tarjetas pintadas por el servidor); con JS filtra al instante con las reglas del dominio (`/js/dominio/`), sin plantillas en el cliente.
- **P3:** galería (miniaturas con flechas, ampliación 1.8× que sigue al puntero solo con cursor, modal a pantalla completa en táctil/teclado), paso 1 sucursal (tarjetas-radio con insignia "Talla N disponible" / "Sin talla N" / "Agotado" y tallas de cada una), paso 2 talla (botones con `aria-pressed`; tachadas las que no hay en la sucursal), sugerencia de otra sucursal, barra fija con precio, "Anticipo 15%" y el botón de apartar. Título de la pestaña con el nombre del modelo y `meta description`.
- **Estados:** carga con esqueleto (`dd-esqueleto`) en cada foto; vacío (P1 y P2); error con M-GEN-06 y "Reintentar" (HTTP 500); SKU inexistente → 404 "Modelo no encontrado." con la vista de 05.

## 2. Capturas (`docs/reportes/capturas/frontend-06/`)

| Archivo | Qué muestra |
|---|---|
| `portada-360.png`, `portada-360-130.png`, `portada-360-vista.png`, `portada-1280.png` | P1 en celular (100 % y 130 %) y escritorio |
| `catalogo-360.png`, `catalogo-360-130.png`, `catalogo-1280.png` | P2 sin filtros |
| `catalogo-hervaz-360.png`, `catalogo-hervaz-360-130.png`, `catalogo-hervaz-1280.png` | Escenario 4: Her-Vaz resaltado en las 6 tarjetas |
| `catalogo-filtros-360.png` | Panel de filtros abierto en celular |
| `detalle-360.png`, `detalle-360-130.png`, `detalle-360-vista.png`, `detalle-1280.png`, `detalle-1280-vista.png` | Escenario 5 (El Inge + 30 → sugerencia Her-Vaz) y detalle en Her-Vaz |

Las capturas de página completa en celular muestran la barra de apartar y la barra inferior fijas a la mitad: es el efecto de la captura completa; en pantalla quedan pegadas abajo (medido: borde inferior de la barra = borde superior de la barra inferior).

## 3. Componente publicado: tarjeta de producto

`vistas/componentes/tarjeta-producto.ejs` + `/js/catalogo/tarjeta-producto.js`. Parámetros, comportamiento, API de JS y convención `suc` en `componentes.md` §8. Sin CSS propio; sin enlaces anidados (cuerpo, chips y botón de información son hermanos).

## 4. Casos de uso y endpoints

`src/aplicacion/casos-uso/catalogo/` (firma `(contenedor, contexto, datos)`; devuelven exactamente el cuerpo de la API):

| Caso de uso | Endpoint | Respuesta |
|---|---|---|
| `consultarCatalogo` | `GET /api/v1/catalogo/productos` | `{ productos, total, totalModelos, pagina, porPagina (24), paginas, masVendidos }` |
| `consultarDetalle` | `GET /api/v1/catalogo/productos/:sku` | `{ producto (+ todasLasTallas), anticipoSugerido }`; 404 "Modelo no encontrado." |
| `consultarFiltros` | `GET /api/v1/catalogo/filtros` | `{ marcas, categorias, generos, materiales (con conteo), tallas, sucursales activas, precioMin, precioMax }` |
| `consultarPortada` | (solo página) | `{ masVendidos, sugerencias, categorias }` |

- Los tres endpoints son públicos y responden `Cache-Control: public, max-age=60`.
- Solo sucursales activas; "más vendidos" = ranking de pares vendidos en 30 días (`ventas.listar({ desde })`), completado con `masVendidoSemilla`.
- Las páginas usan los mismos casos de uso (P2 pide todos los modelos con `{ porPagina: Infinity }`).

## 5. Pruebas

- `pruebas/unitarias/catalogo/casos-uso.test.js` (8): forma `ProductoCatalogo`, filtros combinados, sucursal + talla (id o nombre), sucursal inactiva oculta, más vendidos con y sin ventas (y ventas de más de 30 días fuera), portada, detalle y 404, paginación y valores inválidos.
- `pruebas/unitarias/catalogo/seleccion-y-vistas.test.js` (6): selección inicial, escenario 5, nunca apartar sin existencia, modelo agotado, filtros de URL y chips, `jsonSeguro`.
- `pruebas/api/catalogo/catalogo.test.js` (10): los 3 endpoints, P1, escenario 4, estado vacío, tarjeta accesible sin enlaces anidados ni scripts en línea, escenario 5, 404 y escenario 16.

## 6. Decisiones tomadas (para `docs/decisiones.md`, si el orquestador las aprueba)

1. **`suc` por nombre en las URL públicas** (`?suc=Her-Vaz`), como pide la definición del agente; al leer se acepta id o nombre.
2. **P2 muestra todos los modelos filtrados sin paginar**; la API sí pagina de 24 en 24 (con 9 modelos no hace falta paginar en la página).
3. **El servidor pinta todas las tarjetas** y oculta (`hidden`) las que no cumplen; el JS solo muestra/oculta y reordena. Así no hay plantillas duplicadas en el cliente.
4. **Selección inicial del detalle según §8.1:** se respeta `?talla` aunque no esté en la sucursal (para mostrar la sugerencia). La regla "primera talla disponible" se aplica cuando el cliente cambia de sucursal.
5. **Datos para el navegador** en `<div hidden data-json>` (sin `<script>` en línea, CSP D-18).
6. **Las tallas no muestran conteo de pares** (el chip-casilla de 03 no lo tiene); las demás casillas sí.
7. **Miniaturas** solo con 2 fotos o más.

## 7. Discrepancias de contrato (decide el orquestador)

1. **`suc` id o nombre:** `rutas.md` documenta `?suc=<id>` y `openapi.yaml` pide ids; la definición del agente pide nombre. Implementé nombre al escribir y ambos al leer. Hay que alinear `rutas.md` (05) y `openapi.yaml` (01).
2. **Pares exactos en datos públicos:** `api.md` (`ProductoCatalogo`) incluye `pares` por sucursal y talla; la definición del agente dice "datos públicos sin conteos exactos". Seguí `api.md` (la API manda los pares); las pantallas no los muestran. Si se decide ocultarlos, basta con quitarlos en `aProductoCatalogo` (`_comun.js`).
3. **Índice de contratos:** `README.md` de contratos lista `tarjeta-producto.md`, pero por indicación de la usuaria la tarjeta quedó como §8 de `componentes.md`. Hay que actualizar el índice.

## 8. Encargos para otros agentes

1. **05 (D-31c / D-32):** clase `dd-fijo-sobre-barra-inferior` para la barra de apartar. Mientras tanto `detalle.js` agrega `fixed-bottom` y calcula `bottom` con la altura de `.dd-barra-inferior` (estilo en línea desde JS, permitido por la CSP). Sin JS la barra queda al final de la página.
2. **05:** opción `descripcion` en `usarLayout` para la `meta description`; hoy se inyecta con `bloque('estilos', …)`.
3. **03:** la §13.4 pide 1 columna por debajo de 400 px y 2 desde ahí; Bootstrap no tiene ese corte, así que uso 576 px (`sm`). Si se quiere exacto, hace falta una clase del tema.
4. **Limitación conocida:** sin JS, en celular el panel `offcanvas-lg` no se puede abrir (en escritorio sí funciona como formulario GET). Se aceptó porque el sitio requiere JS para el resto de las interacciones; si no, 03/05 tendrían que dar una alternativa.

## 9. Archivos

Nuevos (territorio del módulo `catalogo`):
- `src/aplicacion/casos-uso/catalogo/` (`_comun.js`, `consultar-catalogo.js`, `consultar-detalle.js`, `consultar-filtros.js`, `consultar-portada.js`, `index.js`)
- `src/presentacion/modulos/catalogo/` (`api.js`, `rutas.js`, `modelos-vista.js`)
- `src/presentacion/vistas/paginas/catalogo/` (`portada.ejs`, `catalogo.ejs`, `detalle.ejs`, `error.ejs`) y `vistas/componentes/tarjeta-producto.ejs`
- `src/presentacion/publico/js/catalogo/` (`tarjeta-producto.js`, `portada.js`, `catalogo.js`, `detalle.js`, `seleccion.js`, `chips.js`)
- `pruebas/unitarias/catalogo/`, `pruebas/api/catalogo/`, `docs/reportes/capturas/frontend-06/`

Modificado: `docs/contratos/componentes.md` (nueva §8). No se tocó `docs/decisiones.md`. Sin dependencias nuevas, sin CSS propio.
