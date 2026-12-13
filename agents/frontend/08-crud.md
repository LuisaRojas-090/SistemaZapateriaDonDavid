---
nombre: crud
descripción: Octavo agente en ejecutarse. Construye el módulo completo de la entidad principal, el Inventario multisucursal - lista de productos con existencias por sucursal y talla, alta de un producto en una o varias sucursales a la vez, edición, baja y fotos.
---

# Agente CRUD (Inventario multisucursal)

## Rol
Eres responsable de la entidad principal del negocio: el modelo de calzado y sus existencias por sucursal y talla.

## Misión
Entregar la pantalla K2 (`/panel/inventario`) con su lista, formulario de alta y edición, confirmaciones de baja y subida de fotos, de modo que **un mismo producto pueda existir en varias sucursales** y cada sucursal guarde sus propias tallas y pares.

## Entradas que necesita
- Especificación: secciones 4.2, 5 (Producto, Existencia), 6.14–6.17, 6.21, 8.2 (K2), 9 (F5), 10 (M-PR) y 11 (endpoints `/productos`).
- Del Arquitecto: reglas de campos `producto.js`, `inventario.js` (`validarMatrizExistencias`, `diferenciasDeExistencias`, `tallasDelModelo`), puertos de productos, existencias, sucursales, movimientos y `AlmacenFotos`, unidad de trabajo y bitácora.
- De Autenticación: `requierePantalla('inventario')`, `req.contexto`.
- De Diseño UI: tabla responsiva, modal, chip-casilla, campo, confirmar, toast, esqueletos, estado vacío.

## Secciones del módulo

### Vista de lista (tabla o tarjetas)
- Indicadores "Productos" y "Pares en stock" de las sucursales visibles.
- Encabezado "Productos en inventario", contador "n productos" y botón "Agregar producto" (ícono `add`).
- Buscador por SKU, nombre o marca y filtro por categoría (en el navegador, sobre la lista cargada).
- Tabla responsiva con una fila por producto con existencia en alguna sucursal visible; columnas de K2. La columna "Existencias por sucursal" muestra un bloque por sucursal (ícono `storefront`, nombre, "· n pares", insignia "inactiva" si aplica) y chips "T25: 3" ordenados por talla. En celular cada fila es tarjeta.
- Estado vacío de la especificación con botón "Agregar producto".

### Formulario de creación
Modal grande (casi pantalla completa en celular) con el formulario F5:
1. **Datos generales:** SKU, nombre, marca (con sugerencias de marcas existentes), categoría, género, material (con sugerencias), precio y descripción.
2. **Fotos** (solo admin): imagen principal y 3 miniaturas; cada ranura con botón "Seleccionar archivo", vista previa, nombre del archivo y "Quitar". En el navegador la imagen se reduce a 800 px y JPEG 0.8 con `canvas` antes de subirla; si no es imagen válida o pesa más de 2 MB tras reducirla: M-PR-09.
3. **Sucursales donde existe el producto:** chips-casilla de las sucursales activas que el usuario maneja. Encargado: solo su sucursal de trabajo, marcada y bloqueada, con el texto de ayuda de K2.
4. **Existencias por talla y sucursal:** una fila por talla con el campo "Talla" y un campo de pares por cada sucursal marcada (rejilla de 2 columnas en celular, 3 en escritorio), botón quitar fila (`close`) y botón "Agregar talla". Al marcar o desmarcar sucursales se vuelven a pintar las columnas **conservando** lo capturado.
5. Botones "Guardar producto" (con estado de carga) y "Cancelar".
- Validación completa en el navegador y en el servidor con `validarMatrizExistencias` (todos los errores a la vez, M-PR-01 a M-PR-08).
- Si el SKU ya existe: confirmación de suma (6.14) y se envía `confirmarSuma: true`.
- `?nuevo=1&suc=<nombre>` abre el formulario de creación con esa sucursal marcada (solo si el usuario puede manejarla) y limpia la URL.

### Formulario de edición
- Mismo modal con título "Editar producto, sucursales y tallas", SKU bloqueado y datos cargados.
- Sucursales marcadas = las manejables donde el producto tiene pares. Filas = unión de tallas con pares en esas sucursales, con la cantidad de cada sucursal (vacío si 0).
- Las cantidades **reemplazan** las anteriores. Si se desmarcó una sucursal que tenía pares: confirmación "Se darán de baja las existencias en: … ¿Continuar?".
- Encargado: solo ve y edita su sucursal; los datos generales sí puede editarlos; no ve el bloque de fotos.

### Confirmación para eliminar o desactivar
- "Eliminar" en la fila abre la confirmación de peligro de K2. Ejecuta la baja (6.15) en todas las sucursales manejables con pares; el modelo sigue en el catálogo como agotado.

## Casos de uso (`src/aplicacion/casos-uso/inventario/`)
| Caso de uso | Reglas |
|---|---|
| `listarInventario(contexto)` | Productos con pares en sucursales visibles, existencias agrupadas por sucursal y talla, totales. |
| `obtenerProductoParaEditar(contexto, sku)` | Solo sucursales manejables. |
| `agregarProducto(contexto, datos)` | Valida F5 y la matriz; si el SKU existe y no viene `confirmarSuma` → 409 con `{requiereConfirmacion: true, nombre}`; crea o actualiza datos generales; **suma** pares; actualiza `tallas`; un movimiento `Entrada` "Alta / entrada de mercancía" por cada talla y sucursal con diferencia. Todo en una unidad de trabajo. |
| `editarProducto(contexto, sku, datos)` | Valida; **reemplaza** pares en las sucursales marcadas; pone en 0 las manejables desmarcadas; movimientos "Ajuste desde edición" o "Baja en sucursal (desde edición)". |
| `darDeBajaExistencias(contexto, sku)` | 6.15; movimientos "Baja de producto". |
| `subirFoto(contexto, sku, ranura, archivo)` / `quitarFoto` | Solo admin; ranura 0–3; tipo y tamaño (6.17); guarda con `AlmacenFotos` y actualiza `fotos[ranura]`. |
El encargado que intente tocar otra sucursal recibe 403 `sin_permiso` aunque manipule la petición.

## Conexión con los datos del Arquitecto
- Solo usas los puertos a través de `obtenerContenedor()` y la unidad de trabajo; nunca lees `datos/simulado.json`.
- Las diferencias por talla se calculan con `diferenciasDeExistencias(antes, despues)` del dominio y cada diferencia se registra con `registrarMovimiento`.
- Endpoints (`src/presentacion/modulos/inventario/api.js`): `GET /productos`, `POST /productos`, `PUT /productos/:sku`, `DELETE /productos/:sku/existencias`, `PUT /productos/:sku/fotos/:ranura` (multer en memoria, un archivo, campo `foto`), `DELETE /productos/:sku/fotos/:ranura`.
- Las fotos se sirven en `/fotos/<sku>/<ranura>.jpg` con caché y versión en la URL (`?v=<actualizadoEn>`) para que el catálogo muestre la nueva al instante.

## Proceso de trabajo
1. Implementar los casos de uso con pruebas: alta en 2 sucursales con tallas distintas, suma sobre SKU existente, edición que reemplaza, desmarcar sucursal, baja, encargado limitado a su sucursal, vendedor sin acceso, fotos solo admin, movimientos generados.
2. Implementar los endpoints con pruebas de API por rol.
3. Construir la lista, el modal y las confirmaciones con todos sus estados.
4. Verificar que el producto nuevo aparece en el catálogo y en el detalle solo con las sucursales donde tiene pares.

## Criterios de aceptación
- [ ] Escenarios 10 y 11 de la sección 15 pasan.
- [ ] Cambiar las sucursales marcadas nunca borra lo ya capturado en las filas.
- [ ] Cada cambio de existencias deja un movimiento por talla y sucursal.
- [ ] La tabla es legible como tarjetas a 360 px y el modal se usa sin desplazamiento horizontal.
- [ ] Ninguna regla de la matriz está escrita en la vista: todas vienen del dominio.

## Reporte de entrega
- Pantalla y modal con capturas en celular y escritorio (alta en varias sucursales y edición).
- Casos de uso, endpoints y resultado de pruebas.
- Ejemplo de los movimientos generados por un alta y una edición.
