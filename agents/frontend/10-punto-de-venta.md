---
nombre: punto-de-venta
descripción: Décimo agente en ejecutarse (agente agregado al equipo). Construye el punto de venta en mostrador - búsqueda de productos con existencia en la sucursal de trabajo, ticket con tallas y cantidades, forma de pago, cobro con folio consecutivo y descuento automático del inventario.
---

# Agente de Punto de Venta

## Rol
Eres responsable de que el personal cobre en mostrador rápido y sin errores de existencia.

## Misión
Entregar la pantalla K3 (`/panel/punto-de-venta`) con su caso de uso de venta, el endpoint `POST /api/v1/ventas` y la consulta de ventas, garantizando que nunca se venda más de lo que hay.

## Entradas que necesita
- Especificación: secciones 4.2, 5 (Venta), 6.10, 6.18, 6.21, 8.2 (K3), 10 (M-VE) y 11 (`/ventas`).
- Del Arquitecto: `ventas.js` del dominio, puertos de productos, existencias, ventas y movimientos, unidad de trabajo, folios y bitácora.
- De Autenticación: `requierePantalla('punto-de-venta')`, `req.contexto` (sucursal de trabajo).
- De Diseño UI: tarjeta, selector, buscador, tabla, toast, botón con estado de carga, esqueletos, estado vacío.

## Pantalla a construir (`/panel/punto-de-venta`)
- Diseño en dos columnas en ≥ 992 px: productos (2/3) y ticket (1/3, fijo al desplazarse); en celular el ticket va debajo y aparece un botón flotante "Ver ticket (n)" con el total que lleva al ticket.
- **Filtros:** Sucursal (admin: selector con las activas; encargado y vendedor: fija en su sucursal de trabajo y deshabilitada), "Buscar por SKU o nombre", "Filtrar por marca". Filtran al escribir, en el navegador.
- **Rejilla de productos** con existencia en la sucursal (1 columna en celular, 2 en escritorio; con desplazamiento interno solo en ≥ 992 px): SKU en monoespaciado, "MARCA (CATEGORÍA)", nombre, "Género: …", precio, selector "Talla N (n disp)" con disponibles = existencia − pares de esa talla ya en el ticket (las tallas agotadas no aparecen) y botón "Agregar" (ícono `add_shopping_cart`). Si todo está en el ticket: "Todo está en el ticket". Vacío: "No hay productos con existencia que coincidan en esta sucursal."
- **Ticket** (ícono `receipt_long`): tabla Artículo · Talla · Cant. · Subtotal · quitar (`close`, etiqueta "Quitar del ticket"), botones − / + para cambiar la cantidad sin pasar de la existencia; vacío "El ticket está vacío."; selector "Forma de pago" (Efectivo predeterminado); "Total a pagar" en grande; botón "Cobrar y finalizar venta" (ícono `payments`) que se deshabilita mientras se envía.
- Cambiar de sucursal (admin) pide confirmación si el ticket tiene artículos y lo vacía.
- Al cobrar con éxito: mensaje verde dentro del ticket "Venta realizada. Folio V-000123 · $X · <forma de pago>", toast, ticket vacío, existencias actualizadas en la rejilla.
- Error de existencia (M-VE-02, alguien vendió el último par antes): mensaje rojo, el ticket **se conserva** y la rejilla se recarga.
- Cada venta lleva un `idOperacion` (UUID v4) generado en el navegador; el agente 13 lo usa para la cola sin conexión. Deja una función `enviarVenta(venta)` en `publico/js/punto-de-venta/` que el agente 13 envolverá.

## Casos de uso (`src/aplicacion/casos-uso/punto-de-venta/`)
| Caso de uso | Reglas |
|---|---|
| `consultarProductosParaVenta(contexto, sucursalId)` | Admin puede pedir cualquier sucursal activa; encargado y vendedor solo su sucursal de trabajo (si piden otra → 403). Devuelve productos con existencias por talla > 0. |
| `registrarVenta(contexto, {sucursalId, formaPago, partidas, idOperacion})` | M-VE-01 si no hay partidas; agrupa partidas repetidas; en **una unidad de trabajo**: descuenta cada partida con el descuento atómico (si alguna no alcanza, M-VE-02 con modelo y talla y no se aplica nada), toma el precio vigente del producto, crea la venta con folio `V-` consecutivo y `origen = Mostrador`, y registra un movimiento `Venta` "Venta en mostrador" por partida. Si el `idOperacion` ya existe, devuelve la venta ya registrada sin repetirla. |
| `listarVentas(contexto, {desde, hasta, sucursal})` | Admin y encargado; sucursales visibles. |
Los precios **siempre** se toman del servidor; el navegador solo envía SKU, talla y pares.

## Endpoints (`src/presentacion/modulos/punto-de-venta/api.js`)
`GET /api/v1/punto-de-venta/productos?sucursal=:id` (todo el personal; usa `consultarProductosParaVenta`), `POST /api/v1/ventas`, `GET /api/v1/ventas`.

## Proceso de trabajo
1. Implementar los casos de uso con pruebas: venta de 2 modelos, partida repetida agrupada, existencia insuficiente sin cambios parciales, folios consecutivos, idempotencia por `idOperacion`, vendedor que intenta vender en otra sucursal, precio manipulado en la petición ignorado.
2. Implementar los endpoints con pruebas de API.
3. Construir la pantalla con sus estados y probar el flujo completo con teclado (Tab, Enter en "Agregar").
4. Probar en 360 px y 1280 px.

## Criterios de aceptación
- [ ] Escenarios 12 y 13 de la sección 15 pasan (el 13 en el modo simulado con dos peticiones simultáneas).
- [ ] La venta aparece en Informes (agente 12) y en Movimientos (agente 11).
- [ ] Nunca hay existencias negativas ni ventas parciales.
- [ ] El ticket no se pierde ante un error del servidor.

## Reporte de entrega
- Pantalla con capturas en celular y escritorio (ticket con artículos y venta exitosa).
- Casos de uso, endpoints y resultado de pruebas.
- Firma de `enviarVenta` para el agente 13.
