# Reporte del agente 08 · Inventario multisucursal (CRUD)

> Fecha: 13/12/2026 · Rama `frontend-celeste` · Trabajo en modo autónomo; las decisiones ambiguas están en §6.

## 1. Qué se entregó

| Pieza | Archivo(s) |
|---|---|
| Casos de uso | `src/aplicacion/casos-uso/inventario/` (`_comun.js`, `consultas.js`, `guardar.js`, `fotos.js`, `index.js`) |
| API `/api/v1` | `src/presentacion/modulos/inventario/api.js` (multer en memoria, campo `foto`) |
| Página K2 | `src/presentacion/modulos/inventario/{rutas,modelos-vista}.js` · `src/presentacion/vistas/paginas/inventario/panel.ejs` |
| Navegador | `src/presentacion/publico/js/inventario/panel.js` |
| Pruebas | `pruebas/unitarias/inventario/{casos-uso,vistas}.test.js` · `pruebas/api/inventario/{_app.js,inventario.test.js}` |
| Capturas | `docs/reportes/capturas/frontend-08/` |

## 2. Pantalla K2 — `/panel/inventario` (admin, encargado)

- Indicadores "Productos" y "Pares en stock" (sucursales visibles), "Productos en inventario", contador "n productos" y "Agregar producto" (`add`).
- Buscador por SKU, nombre o marca y filtro por categoría **en el navegador** sobre la lista cargada (reglas F14 `reglasInventario`).
- Tabla responsiva (clases `dd-tabla` de 03): Imagen · SKU/Marca · Categoría/Género · Descripción truncada · Existencias por sucursal (`storefront`, nombre, "· n pares", insignia "inactiva", chips "T25: 3") · Precio · Editar/Eliminar. A < 768 px cada fila es tarjeta.
- Vacío: "No hay productos con existencia." + "Usa “Agregar producto”." con botón; sin coincidencias de filtro: estado propio.
- **Modal F5** (grande; casi pantalla completa en celular): datos generales con reglas F5 (marca y material con `datalist` de sugerencias), fotos (solo admin: 4 ranuras con "Seleccionar archivo", vista previa, nombre y "Quitar"; reducción a 800 px JPEG 0.8 con `canvas`, M-PR-09 si falla o pesa > 2 MB), chips-casilla de sucursales manejables (encargado: la suya marcada y bloqueada + ayuda de K2), matriz "Existencias por talla y sucursal" (rejilla 2 columnas en celular / 3 en escritorio, quitar fila `close`, "Agregar talla", nota literal de K2).
- **Marcar/desmarcar sucursales conserva lo capturado**: los valores viven en el estado del modal (`edicion.filas[i].pares[sucursalId]`) y se capturan antes de volver a pintar columnas (verificado en navegador: 4 pares de Her-Vaz siguen tras desmarcar y volver a marcar).
- Validación completa en el navegador con `F5.validar` del dominio (todos los errores de la matriz a la vez en el resumen) y de nuevo en el servidor.
- SKU existente → 409 → confirmación literal de 6.14 → reenvío con `confirmarSuma: true`.
- Edición: título "Editar producto, sucursales y tallas", SKU de solo lectura; marcadas = manejables con pares; filas = unión de tallas con pares (vacío si 0). Desmarcar sucursal con pares → "Se darán de baja las existencias en: … ¿Continuar?".
- Eliminar → confirmación de peligro literal de K2 → baja 6.15 en las sucursales manejables con pares.
- `?nuevo=1&suc=<sucursal>` abre el alta con esa sucursal marcada (si la maneja; nombre sin acentos/mayúsculas o id) y limpia la URL con `history.replaceState`.

### Capturas (`docs/reportes/capturas/frontend-08/`)
`lista-{360,1280}` · `alta-{360,1280}` (alta en Don David + Her-Vaz) · `alta-errores-1280` · `alta-suma-1280` · `edicion-{360,1280}` · `edicion-confirmar-1280` · `eliminar-1280` · `encargado-alta-{360,1280}`.
Verificado en Chrome con Playwright: alta en dos sucursales en 360 y 1280 px, foto en ranura 0, errores de matriz, edición que desmarca Her-Vaz, suma sobre SKU existente, eliminar, encargado con `?nuevo=1&suc=`; **sin errores de JavaScript** (solo el 404 de la redirección a `/panel/informes`, módulo no montado en la app de prueba, y el 409 esperado) y sin desplazamiento horizontal ni en la lista ni en el modal.

## 3. Casos de uso (`src/aplicacion/casos-uso/inventario/`)

| Caso de uso | Implementado |
|---|---|
| `listarInventario(contenedor, contexto, filtros)` | Productos con pares en sucursales visibles (inactivas incluidas con `activa: false`), `ExistenciaSucursal[]` por talla, indicadores, sucursales manejables y sugerencias de marca/material; filtros F14. |
| `obtenerProductoParaEditar` | Solo manejables; `marcadas` y `filas` según K2. (La interfaz calcula lo mismo con `datosEdicion` sobre la lista, porque el contrato no tiene `GET /productos/:sku`.) |
| `agregarProducto` | F5 + matriz; 403 si se pide una sucursal no manejable; 409 `{ requiereConfirmacion, nombre }` sin `confirmarSuma`; crea o **suma** (no cambia datos); actualiza `tallas`; `Entrada` "Alta / entrada de mercancía" por talla y sucursal. Una unidad de trabajo. |
| `editarProducto` | Reemplaza en marcadas, 0 en manejables desmarcadas; "Ajuste desde edición" / "Baja en sucursal (desde edición)". |
| `darDeBajaExistencias` | 6.15 con `bajaDeProducto`; `Salida` "Baja de producto"; sigue en el catálogo como agotado. |
| `subirFoto` / `quitarFoto` | Solo admin (`fotos.gestionar`); ranura 0–3 (otra → 404); tipo por **firma real** (JPEG/PNG/WebP) y ≤ 2 MB → M-PR-09; reemplazar borra la anterior del almacén; si falla la actualización se borra la nueva. |

Diferencias con `existenciasResultantes`/`bajaDeProducto` del dominio; cada una se registra con `registrarMovimiento` y la fecha del reloj inyectado.

### Ejemplo de movimientos (pruebas unitarias)
Alta DD-2000 en Don David (T26: 2, T29: 1) y Her-Vaz (T28: 3, T29: 4) → 4 × `Entrada` "Alta / entrada de mercancía".
Edición a solo Don David (T26: 5, T27: 1):

| Tipo | Sucursal | Talla | Pares | Motivo |
|---|---|---|---|---|
| Entrada | Don David | 26 | 3 | Ajuste desde edición |
| Entrada | Don David | 27 | 1 | Ajuste desde edición |
| Salida | Don David | 29 | 1 | Ajuste desde edición |
| Salida | Her-Vaz | 28 | 3 | Baja en sucursal (desde edición) |
| Salida | Her-Vaz | 29 | 4 | Baja en sucursal (desde edición) |

## 4. Endpoints (`api.md` §4.3)
`GET /productos` (no-store; `{ productos, indicadores, sucursales }`) · `POST /productos` (201 nuevo / 200 suma / 409) · `PUT /productos/:sku` · `DELETE /productos/:sku/existencias` · `PUT /productos/:sku/fotos/:ranura` (multipart `foto`) · `DELETE /productos/:sku/fotos/:ranura`. Todas con `requierePantalla('inventario')` (401/403); los casos de uso vuelven a validar.

## 5. Pruebas
- Unitarias: 11 (alta en 2 sucursales con tallas distintas, suma, edición que reemplaza, desmarcar, validación de matriz completa, encargado limitado, vendedor sin acceso, baja, listado/indicadores/inactivas, fotos solo admin, modelo de vista `?nuevo=1&suc=` y textos).
- API y página: 5 (permisos por rol, escenario 10, escenario 11, fotos multipart con archivo servido y borrado, K2 admin/encargado).
- `npm test`: **294 pruebas, 294 correctas, 0 fallidas**.

## 6. Decisiones tomadas sin consultar

| # | Decisión | Motivo |
|---|---|---|
| A08-1 | **Corrección fuera de territorio** en `publico/js/ui/modal.js` (de 03): `terminar` del cierre es idempotente y retira el listener `animationend`. | Si el respaldo de 400 ms cerraba antes que `animationend`, el listener quedaba colgado y cerraba el modal al terminar la animación de la siguiente apertura (tras guardar, "Agregar producto" no abría). Afecta a todos los modales; cambio mínimo de 6 líneas. |
| A08-2 | Las fotos se suben **después** de guardar el producto (PUT por ranura), porque en un alta el SKU aún no existe. Si alguna falla, el producto queda guardado y se avisa. | Contrato: fotos por endpoint separado. |
| A08-3 | El almacén genera un nombre único por subida (`/fotos/<SKU>-<ranura>-<marca de tiempo>-<aleatorio>.jpg`) en lugar de `/fotos/<sku>/<ranura>.jpg?v=…`. | Así la URL cambia en cada subida y el catálogo ve la nueva al instante con caché larga; el almacén es del Arquitecto y ya funcionaba así. |
| A08-4 | El tipo de la foto se decide por la firma del archivo, no por el `Content-Type`. | Evita subir otro contenido renombrado. |
| A08-5 | Errores de la matriz sin campo propio se unen en `campos.existencias` en la API (además de `mensaje`). | El formato de error tiene un texto por campo; así se ven todos a la vez. |
| A08-6 | `GET /productos` también devuelve `sucursales` (manejables), como dice el contrato; la página incrusta además `sugerencias`. | — |
| A08-7 | Con `?nuevo=1&suc=` de una sucursal no manejable el modal se abre sin marcarla (encargado: la suya ya marcada). | "solo si el usuario puede manejarla". |
| A08-8 | La lista se filtra en el navegador; la API acepta además `buscar` y `categoria` (F14). | Lo piden el agente y el contrato. |

## Correcciones

### D-001 (QA) — 13/12/2026

**Defecto:** el toast de éxito de K2 decía "Producto agregado" (alta), "Producto actualizado" (edición) o "Pares sumados al producto existente" (suma sobre SKU existente). La §10 pide un solo texto: "Producto guardado".

**Qué hice:**

| Archivo | Cambio |
|---|---|
| `src/presentacion/publico/js/inventario/panel.js` (`enviar`) | El aviso tras guardar ahora es `avisar(mensaje('productoGuardado'))`. El texto sale de `EXITOS.productoGuardado` del dominio (`dominio/mensajes.js`), así que ya no hay texto escrito a mano en la vista. Es el mismo para alta, edición y suma. |

**No toqué** (fuera de mi territorio): `pruebas/e2e/e10-alta-producto.spec.js` y `e11-encargado-alta.spec.js` son de QA (14). La prueba "E10 · D-001 …" sigue marcada `test.fail`, así que **ahora va a fallar como "pasó inesperadamente"** hasta que QA quite el `test.fail`. También pueden dejar `TOAST_PRODUCTO` solo con "Producto guardado".

**Pruebas:** `npm test`: **414 pruebas, 414 correctas, 0 fallidas**. No ejecuté las pruebas e2e (Playwright).
