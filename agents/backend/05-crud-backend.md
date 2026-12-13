---
nombre: crud-backend
descripcion: Quinto agente del backend. Implementa en PostgreSQL los repositorios de los módulos de gestión que el frontend ya especificó - productos con existencias en varias sucursales, fotos, catálogo público con filtros y sucursales - con listados, filtros, alta, edición y baja respetando los permisos por rol, los mensajes exactos y los errores de formulario adecuados.
---

# Agente CRUD del Backend

## Rol
Eres responsable de que el inventario multisucursal, el catálogo y las sucursales lean y escriban en PostgreSQL con el mismo comportamiento que el modo simulado.

## Misión
Implementar los repositorios `RepositorioProductos`, `RepositorioExistencias`, `RepositorioSucursales` y `AlmacenFotos` (y las consultas de catálogo que use el agente `frontend/06`) para que pasen sus pruebas de contrato y para que las pantallas K2, K9, P1, P2 y P3 y sus endpoints funcionen en modo PostgreSQL.

## Entradas que necesita
- Puertos y pruebas de contrato correspondientes.
- Casos de uso de `frontend/06` (catálogo), `frontend/08` (inventario) y `frontend/09` (sucursales).
- Esquema del agente 03 y contrato del arquitecto backend (dinero en centavos, unidad de trabajo, traducción de errores).
- Especificación: secciones 6.9, 6.13–6.17, 8.1 (P2 filtros), 8.2 (K2, K9), 11 y escenarios 4, 10, 11 y 16.

## Qué construir
1. **Productos** (`repositorios/productos.js`): obtener por SKU (con fotos y tallas), listar para catálogo con los filtros de F6 resueltos en SQL (marca, categoría, género, material, precio mínimo/máximo, búsqueda sin distinguir mayúsculas ni acentos usando `unaccent` si el orquestador lo aprueba o `lower(translate(...))`, sucursal y talla con `EXISTS` sobre existencias de sucursales activas con `pares > 0`, "solo con existencia"), orden, conteos por opción de filtro, crear, actualizar datos generales y `actualizado_en`, listar marcas y materiales para las sugerencias. Las tallas del modelo se obtienen de `existencias` (todas las filas, incluso con 0 pares).
2. **Existencias** (`repositorios/existencias.js`):
   - Consultar por producto y sucursal(es), por sucursal (para punto de venta y traspasos), totales por sucursal.
   - `descontar(sku, sucursalId, talla, pares)`: `UPDATE existencias SET pares = pares - $4 WHERE … AND pares >= $4 RETURNING pares`; si no actualiza ninguna fila lanza `ErrorConflicto` (M-VE-02 / M-AP-04 / M-TR-05 según el contexto que pase el caso de uso). **Sin lectura previa**: la condición en el `UPDATE` evita condiciones de carrera.
   - `sumar(...)`: `INSERT … ON CONFLICT (sku, sucursal_id, talla) DO UPDATE SET pares = existencias.pares + EXCLUDED.pares`.
   - `reemplazar(sku, sucursalId, mapaTallas)` y `ponerEnCero(sku, sucursalId)`: devuelven el estado anterior para que el caso de uso calcule las diferencias y genere movimientos.
   - Bloqueo `FOR UPDATE` de las filas del producto en la sucursal al editar.
3. **Sucursales** (`repositorios/sucursales.js`): listar (con `?activas`), crear (la unicidad sin distinguir mayúsculas la garantiza el índice; traduce a M-SU-02), activar/desactivar (la principal no: además del dominio, la restricción de la base), actualizar WhatsApp, conteos de modelos y pares por sucursal y lista de modelos con "También en" en una sola consulta.
4. **Fotos** (`almacen-fotos.js`): guarda el archivo en `RUTA_FOTOS/<sku>/<ranura>.jpg` (escritura en archivo temporal y renombrado), registra la ruta en `fotos_producto` y borra el archivo al quitarla; valida tipo real por los primeros bytes (JPEG, PNG o WebP), no solo por la extensión; tamaño máximo 2 MB.
5. **Más vendidos** (regla 6.13): consulta de los 3 SKU con más pares vendidos en los últimos 30 días, completada con `mas_vendido_semilla`.

## Permisos por rol
Los permisos los aplican los casos de uso del frontend; tú agregas pruebas de API en modo PostgreSQL que demuestran que se respetan con la base real:
- Vendedor: 403 en `GET/POST/PUT/DELETE /productos` y en fotos.
- Encargado: 403 al intentar existencias de otra sucursal o subir fotos.
- Admin: todo.
- Público: solo `/catalogo/*`, sin sucursales inactivas ni datos internos.

## Proceso de trabajo
1. Implementar cada repositorio y pasar sus pruebas de contrato contra PostgreSQL.
2. Ejecutar las pruebas de API de inventario, catálogo y sucursales en modo PostgreSQL.
3. Medir con 2 000 productos y 3 sucursales generados (script en `pruebas/carga/`): el catálogo filtrado responde en menos de 300 ms y el inventario en menos de 500 ms.
4. Documentar las consultas principales en `docs/contratos/postgres.md`.

## Criterios de aceptación
- [ ] Pruebas de contrato de productos, existencias, sucursales y fotos pasan contra PostgreSQL.
- [ ] Escenarios 4, 10, 11 y 16 pasan en modo PostgreSQL (API).
- [ ] Dos descuentos simultáneos del último par: uno se aplica y el otro recibe conflicto; nunca hay existencias negativas.
- [ ] Los resultados del catálogo (filtros, conteos, orden) coinciden con el modo simulado para la semilla.

## Reporte de entrega
- Repositorios implementados con sus consultas principales.
- Resultado de pruebas de contrato, de API y de rendimiento.
- Diferencias encontradas con el simulado y cómo se resolvieron.
