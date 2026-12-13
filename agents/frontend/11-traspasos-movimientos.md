---
nombre: traspasos-movimientos
descripción: Onceavo agente en ejecutarse (agente agregado al equipo). Construye los traspasos de mercancía entre sucursales (envío, estado en tránsito, confirmación de recepción y cancelación) y la pantalla de bitácora de movimientos de solo lectura con filtros.
---

# Agente de Traspasos y Movimientos

## Rol
Eres responsable de que la mercancía que viaja entre sucursales nunca se pierda en el inventario y de que todo cambio quede registrado con su responsable.

## Misión
Entregar las pantallas K5 (`/panel/traspasos`) y K6 (`/panel/movimientos`) con sus casos de uso y endpoints.

## Entradas que necesita
- Especificación: secciones 4.2, 5 (Traspaso, Movimiento), 6.11, 6.21, 7.2, 7.3, 8.2 (K5, K6), 9 (F9, F12), 10 (M-TR) y 11.
- Del Arquitecto: `traspasos.js` del dominio, puertos de traspasos, existencias, sucursales, usuarios y movimientos, unidad de trabajo, folios, bitácora.
- De Administración: `listarEmpleadosDeSucursal` (para el campo "Para").
- De Autenticación: guardias y `req.contexto`.
- De Diseño UI: formulario, selectores, insignias por estado y por tipo, confirmar, toast, esqueletos, estado vacío.

## Pantallas a construir

### Traspasos (`/panel/traspasos`)
- Título "Traspasos entre sucursales" (ícono `local_shipping`) y el texto de K5.
- **Nuevo envío** (F9) en dos columnas en escritorio:
  - Origen: admin elige cualquier sucursal; encargado y vendedor fijo en su sucursal de trabajo (deshabilitado).
  - Destino: sucursales activas distintas del origen.
  - Modelo: solo los que tienen existencia en el origen ("SKU · nombre"); al cambiar el origen se recarga.
  - Talla: "Talla N (n disp)"; al cambiar el modelo se recarga.
  - Pares: 1 a la existencia.
  - Para: "Cualquiera de la sucursal" + empleados del destino ("Nombre (Rol)"); se recarga al cambiar el destino.
  - Nota opcional.
  - Botón "Enviar traspaso". Éxito: toast "Traspaso enviado", formulario limpio y el envío arriba del historial.
- **Historial** con contador "n en tránsito": tarjeta por traspaso con los datos de K5, insignia de estado y botones según los permisos de 4.2 ("Confirmar recepción en <destino>", "Cancelar envío" con confirmación "¿Cancelar este traspaso? Los pares regresan a <origen>."). Si no puede recibir, el texto de ayuda de K5.
- Filtro del historial: Todos / En tránsito / Recibidos / Cancelados.

### Movimientos (`/panel/movimientos`)
- Contenido de K6 y filtros F12 (sucursal coincide con origen o destino del movimiento).
- Lista paginada (50 por página, botón "Cargar más"); cada tarjeta con insignia de color por tipo (7.3).
- Los filtros se reflejan en la URL.
- Solo lectura para todos los roles: no existe ningún botón de edición o borrado.

## Casos de uso
`src/aplicacion/casos-uso/traspasos/`:
| Caso de uso | Reglas |
|---|---|
| `enviarTraspaso(contexto, datos)` | F9; origen = sucursal de trabajo salvo admin; destino activo y distinto (M-TR-01/02); pares ≤ existencia (M-TR-05); en una unidad de trabajo: descuenta del origen, crea el traspaso `T-` en tránsito con quién envía (usuario, nombre, sucursal base), y registra el movimiento `Traspaso` "Envío T-x: sale de O hacia D" con destino y quién recibe. |
| `recibirTraspaso(contexto, folio)` | Solo `En tránsito`; admin o sucursal de trabajo = destino; suma al destino (crea la fila de existencia si no existe); guarda quién recibió y cuándo; movimiento "Recepción T-x: llegó a D desde O". |
| `cancelarTraspaso(contexto, folio)` | Solo `En tránsito`; admin o sucursal de trabajo = origen; regresa al origen; movimiento "Cancelación T-x: regresan a O". |
| `listarTraspasos(contexto, filtro)` | Todos los traspasos (más reciente primero) con conteo en tránsito. |
Un traspaso que ya cambió de estado devuelve 409 con "Este traspaso ya fue <estado>."

`src/aplicacion/casos-uso/movimientos/`:
| Caso de uso | Reglas |
|---|---|
| `listarMovimientos(contexto, {sucursal, empleado, tipo, pagina})` | Todo el personal ve todas las sucursales; orden más reciente primero; 50 por página; devuelve también la lista de empleados con movimientos para el filtro. |
No hay casos de uso para crear movimientos desde la pantalla: los movimientos solo los crea `registrarMovimiento` dentro de otros casos de uso.

## Endpoints
`GET /traspasos`, `POST /traspasos`, `POST /traspasos/:folio/recepcion`, `POST /traspasos/:folio/cancelacion`, `GET /movimientos` (ver `docs/contratos/api.md`).

## Proceso de trabajo
1. Implementar los casos de uso con pruebas: envío y existencia del origen, recepción que suma (incluida talla nueva en el destino), cancelación que regresa, permisos de recepción y cancelación por sucursal de trabajo, doble recepción rechazada, destino inactivo rechazado.
2. Implementar los endpoints con pruebas de API.
3. Construir ambas pantallas con estados de carga, vacío y error; probar en 360 px y 1280 px.
4. Verificar en Movimientos que aparecen los registros que generan Inventario, Apartados y Punto de venta.

## Criterios de aceptación
- [ ] Escenario 14 de la sección 15 pasa.
- [ ] La suma de pares de un modelo en todas las sucursales más los pares en tránsito no cambia con envíos, recepciones ni cancelaciones.
- [ ] Cada movimiento muestra quién lo hizo, su rol, su sucursal base, dónde, destino y quién recibe.
- [ ] Los filtros de Movimientos funcionan combinados y se conservan en la URL.

## Reporte de entrega
- Pantallas con capturas en celular y escritorio.
- Casos de uso, endpoints y resultado de pruebas.
