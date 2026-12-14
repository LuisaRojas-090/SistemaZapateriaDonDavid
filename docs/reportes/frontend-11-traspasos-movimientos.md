# Reporte del agente 11 · Traspasos (K5) y Movimientos (K6)

> Fecha: 13/12/2026 · Rama `frontend-maricruz` · Trabajé en modo autónomo; las decisiones ambiguas están en §8.

## 1. Qué se entregó

| Pieza | Archivo(s) |
|---|---|
| Casos de uso de traspasos | `src/aplicacion/casos-uso/traspasos/` (`_comun.js`, `enviar-traspaso.js`, `acciones.js`, `consultas.js`, `index.js`) |
| Casos de uso de movimientos | `src/aplicacion/casos-uso/movimientos/` (`listar-movimientos.js`, `index.js`) |
| API `/api/v1` | `src/presentacion/modulos/traspasos/api.js` · `src/presentacion/modulos/movimientos/api.js` |
| Página K5 | `src/presentacion/modulos/traspasos/{rutas,modelos-vista}.js` · `vistas/paginas/traspasos/traspasos.ejs` · `publico/js/traspasos/traspasos.js` |
| Página K6 | `src/presentacion/modulos/movimientos/{rutas,modelos-vista}.js` · `vistas/paginas/movimientos/movimientos.ejs` · `publico/js/movimientos/movimientos.js` |
| Pruebas | `pruebas/unitarias/traspasos/{casos-uso,vistas}.test.js` · `pruebas/unitarias/movimientos/casos-uso.test.js` · `pruebas/api/traspasos/{_app.js,traspasos.test.js}` |
| Capturas | `docs/reportes/capturas/frontend-11/` (15 imágenes) |

Solo creé archivos nuevos dentro de los territorios `traspasos` y `movimientos`, más este reporte y sus capturas. No modifiqué ningún archivo existente ni agregué dependencias. Las dos pantallas aparecen solas en el menú de los tres roles porque ya estaban en `PANTALLAS`.

## 2. Pantallas

### K5 Traspasos — `/panel/traspasos`

Usa el mismo patrón que K3 y K4: el servidor incrusta los datos en la página y `/js/traspasos/traspasos.js` pinta las opciones y el historial. Al cargar se ve un esqueleto. Hay estado vacío ("Aún no hay traspasos." y otro para un filtro sin resultados) y estado de error con "Reintentar".

- **Encabezado:** ícono `local_shipping`, "Traspasos entre sucursales" y el texto literal de K5.
- **Nuevo envío (F9).** En escritorio, el formulario va a la izquierda (5/12) y el historial a la derecha (7/12); dentro del formulario los campos van en dos columnas (`dd-formulario__rejilla--dos`). En celular, todo va en una columna.
  - **Origen:** el admin elige cualquier sucursal (las inactivas dicen "(inactiva)"). Para encargado y vendedor está fijo en su sucursal de trabajo y deshabilitado, con la ayuda "Los pares salen de tu sucursal de trabajo."
  - **Destino:** sucursales activas distintas del origen. Se recalcula al cambiar el origen.
  - **Modelo:** "SKU · nombre", solo los que tienen existencia en el origen. Se recarga al cambiar el origen; si no hay ninguno, dice "Sin existencia en esa sucursal".
  - **Talla:** "Talla N (n disp)". Se recarga al cambiar el modelo y fija el `max` de Pares.
  - **Para:** "Cualquiera de la sucursal" más los empleados del destino, como "Nombre (Rol)". Se pide a `GET /api/v1/empleados?sucursal=<destino>` (de 09) cada vez que cambia el destino.
  - **Nota** opcional.
  - **Enviar traspaso.** Se valida con las mismas reglas F9 del dominio, y todos los errores aparecen a la vez. Si sale bien: toast "Traspaso enviado", el formulario se limpia (conserva el origen), el envío aparece arriba del historial y la existencia mostrada baja sin recargar.
- **Historial.** El contador "n en tránsito" va en una insignia ámbar con `aria-live`. Cada traspaso es una tarjeta con:
  - folio y fecha, e insignia de estado (§7.2);
  - "<modelo> · talla N × n";
  - "Origen → Destino · para <empleado>";
  - "Envió: Nombre (usuario · base: X)", "Recibió: … · fecha", "Canceló: … · fecha" y la nota.
  - **Botones según 4.2**, calculados en el servidor con la sucursal de trabajo: "Confirmar recepción en <destino>" y "Cancelar envío". Cancelar pide la confirmación de peligro "¿Cancelar este traspaso? Los pares regresan a <origen>." Si no puede recibir, la tarjeta muestra la ayuda literal "La recepción la confirma alguien en <destino> (cambia “Trabajando en” si estás cubriendo)."
  - Después de cada acción se vuelve a pintar solo esa tarjeta, el foco pasa a su título y salen los toasts "Recepción confirmada" o "Traspaso cancelado". Si otra persona ya lo había recibido o cancelado (409), aparece un toast con el mensaje y el historial se recarga.
- **Filtro del historial:** Todos / En tránsito / Recibidos / Cancelados (F14). Se aplica al cambiar y queda en la URL (`?estado=`).

### K6 Movimientos — `/panel/movimientos`

- "Movimientos y bitácora" (ícono `history`) y el texto literal de K6.
- **Filtros F12:**
  - Sucursal: Todas o cada una; coincide con el origen **o** el destino.
  - Empleado: Todos o quienes tienen movimientos.
  - Tipo: Todos o los 5 tipos.
  - Se aplican al cambiar (o con "Filtrar") y quedan en la URL (`?sucursal=&empleado=&tipo=`). Al recargar la página se conservan. El ícono "Quitar filtros" vuelve a `/panel/movimientos`.
- **Lista:** más reciente primero, 50 por página, con "Cargar más" que agrega la página siguiente sin repetir registros y lleva el foco al primero nuevo. Arriba dice "Mostrando n de total". Cada tarjeta muestra:
  - título (modelo · talla × pares, o el motivo si no hay producto) e insignia de color por tipo (§7.3);
  - el motivo;
  - "Hecho por **Nombre** (usuario · Rol · sucursal base: X) · fecha y hora";
  - "En sucursal: **X** → destino: **Y** · recibe: **Z**" (destino y recibe solo si existen).
- Vacío: "No hay movimientos con ese filtro." Error con "Reintentar".
- **Solo lectura para todos los roles:** no hay botones de edición ni de borrado, ni rutas de escritura (`POST` y `DELETE /api/v1/movimientos` responden 404).

### Verificación en navegador (Chrome con Playwright, app real con la semilla en un archivo temporal)

Pasaron **41 de 41 comprobaciones**:

- **Errores:** M-TR-01 y M-TR-05 a la vez en el resumen.
- **Envío:** "Talla 28 (6 disp)" pasa a "(4 disp)" sin recargar; formulario limpio; contador "1 en tránsito".
- **Cancelación:** confirmación con el texto literal; insignia "Cancelado"; la existencia regresa.
- **Filtros:** del historial y de K6, reflejados en la URL y conservados al recargar.
- **Recepción y permisos:** el vendedor de El Inge no ve "Confirmar recepción"; al cambiar "Trabajando en" a Her-Vaz sí lo ve, recibe, y la tarjeta muestra "Recibió: Vendedor El Inge (vendedor · base: El Inge)".
- **Origen del admin:** puede cambiarlo; los modelos se recargan y el destino excluye el origen.
- **K6:** muestra la venta "Venta en mostrador" hecha en K3 (escenario 12), la recepción, quién, rol, sucursal base, destino y quién recibe.
- **Error simulado:** sin red, aparece M-GEN-05 con "Reintentar", y "Reintentar" recupera la lista.
- **Diseño:** sin desplazamiento horizontal a 360 px ni a 360 px con el texto al 130 %, en las dos pantallas. Con Tab, desde Nota se llega a "Enviar traspaso".

En la consola solo apareció un `net::ERR_FAILED`: es el corte de red que provoqué a propósito para probar "Reintentar".

### Capturas (`docs/reportes/capturas/frontend-11/`)

- **Escritorio (1280):**
  - K5: `k5-inicial-1280` · `k5-errores-1280` · `k5-enviado-1280` · `k5-cancelar-confirmacion-1280` · `k5-admin-1280`
  - K6: `k6-1280` · `k6-filtros-1280` · `k6-vacio-1280` · `k6-error-1280`
- **Celular (360):**
  - K5: `k5-360` (El Inge sin botón de recepción) · `k5-recibir-360` · `k5-recibido-360` · `k5-360-130`
  - K6: `k6-360` · `k6-360-130`

## 3. Casos de uso

**`src/aplicacion/casos-uso/traspasos/`**

| Caso de uso | Implementado |
|---|---|
| `enviarTraspaso(c, ctx, { origen?, destino, sku, talla, pares, paraUsuario?, nota? })` | Solo personal. **Origen:** el admin lo elige; para los demás es la sucursal de trabajo, y pedir otra da 403 (`exigir('traspasos.enviar')`). En **una unidad de trabajo**: (1) SKU inexistente → 404; (2) F9 con la existencia de esa talla en el origen y los empleados del destino (`listarEmpleadosDeSucursal` de 09), con todos los errores a la vez (M-TR-01 a M-TR-05; destino inactivo → M-TR-01); (3) `existencias.descontar` atómico (si otro se llevó los pares → 409 M-TR-05 en `campos.pares`); (4) folio `T-` consecutivo, estado `En tránsito` y firma `envio` (usuario, nombre, sucursal base, fecha); (5) movimiento `Traspaso` "Envío T-x: sale de O hacia D" con destino y quién recibe (el nombre de "Para", si se eligió). |
| `recibirTraspaso(c, ctx, folio)` | En una unidad de trabajo: 404 → 403 (admin, o sucursal de trabajo = destino) → 409 si ya no está en tránsito. Suma al destino; `existencias.sumar` crea la fila si esa talla no existía allí. Guarda `recepcion` y registra "Recepción T-x: llegó a D desde O" con `recibe` = quien recibió. |
| `cancelarTraspaso(c, ctx, folio)` | Igual, pero el 403 aplica si no es admin ni la sucursal de trabajo es el origen. Regresa los pares al origen, guarda `cancelacion` y registra "Cancelación T-x: regresan a O". |
| `listarTraspasos(c, ctx, { estado })` | Todos los traspasos (todo el personal los ve), más reciente primero, con `enTransito` contado sobre todos, sin importar el filtro. Un estado desconocido equivale a "todos". |
| `prepararEnvio(c, ctx)` | Datos de F9 para la página: orígenes por rol, destinos activos y modelos con existencia por origen (tallas con más de 0 pares). |

Un traspaso que ya cambió de estado responde **409 "Este traspaso ya fue recibido."** o **"… ya fue cancelado."**, como pide el agente (ver A11-1). Como leer, verificar y cambiar ocurre en la misma unidad de trabajo (exclusiva en el simulado), dos recepciones simultáneas no pueden sumar dos veces (hay prueba).

**`src/aplicacion/casos-uso/movimientos/`**

| Caso de uso | Implementado |
|---|---|
| `listarMovimientos(c, ctx, { sucursal, empleado, tipo, pagina })` | Todo el personal ve todas las sucursales; el cliente recibe 403. Lee los filtros con `leerMovimientos` (F12) validando contra las sucursales y los autores, así que un valor desconocido se ignora. Ordena del más reciente al más antiguo, 50 por página. Devuelve `movimientos` (Movimiento §3 con `sucursal`, `destino` y `color`), `total`, `pagina`, `porPagina`, `hayMas`, `empleados` (`listarAutores`) y, solo para la página, `sucursales` y `filtros`. |

No existe ningún caso de uso que cree, edite o borre movimientos: solo los escribe `registrarMovimiento` dentro de otros casos de uso (hay prueba de que el módulo exporta únicamente la consulta).

## 4. Endpoints (`api.md` §4.7)

| Ruta | Guardia | Respuesta |
|---|---|---|
| `GET /traspasos?estado=` | `requierePantalla('traspasos')` | `200 { traspasos, enTransito }` (exactamente esas claves) |
| `POST /traspasos` | `requierePantalla('traspasos')` | `201 { traspaso }` · 400 F9 · 403 · 404 SKU · 409 M-TR-05 |
| `POST /traspasos/:folio/recepcion` | `requierePantalla('traspasos')`; 4.2 en el caso de uso | `200 { traspaso }` · 403 · 404 · 409 |
| `POST /traspasos/:folio/cancelacion` | igual | `200 { traspaso }` · 403 · 404 · 409 |
| `GET /movimientos?sucursal&empleado&tipo&pagina` | `requierePantalla('movimientos')` | `200 { movimientos, total, pagina, porPagina: 50, hayMas, empleados }` |

Todas las respuestas llevan `Cache-Control: no-store`. Sin sesión responden 401 y para el cliente 403, en los cinco endpoints.

## 5. Pruebas

**Unitarias de traspasos (14).**
- **Envío:** descuenta del origen y no suma al destino; firma; movimiento completo.
- **"Para":** solo empleados activos del destino; queda en `para` y en `recibe`.
- **F9:** todos los errores a la vez y sin cambios; M-TR-02, destino inactivo, M-TR-05 literal, M-TR-03 y 404 por SKU.
- **Origen:** vendedor o cliente con otro origen → 403; vendedor "Trabajando en" Her-Vaz envía desde Her-Vaz (con sucursal base El Inge).
- **Concurrencia:** dos envíos simultáneos por los últimos pares → uno pasa y nunca hay negativos.
- **Recepción:** suma con una talla nueva en el destino (Her-Vaz no tenía talla 27).
- **Cancelación:** los pares regresan al origen.
- **Permisos 4.2:** los cuatro casos negados y el admin en ambos.
- **Doble recepción simultánea:** una aplicada y otra 409 "Este traspaso ya fue recibido.", sin sumar dos veces. Tampoco se puede cancelar lo recibido ni recibir lo cancelado.
- **Invariante:** pares en sucursales más pares en tránsito no cambian con envíos, recepciones, cancelaciones ni envíos rechazados.
- **Escenario 14** completo.
- `listarTraspasos`: orden, conteo, filtros y `puedeRecibir`/`puedeCancelar` por quien consulta.
- `prepararEnvio`.

**Unitarias de movimientos (4) y de vistas (3).**
- La bitácora muestra los registros reales de **Inventario** (alta), **Punto de venta** (venta), **Apartados** (solicitud y confirmación) y **Traspasos**, con quién, rol, sucursal base, dónde, destino y quién recibe.
- Filtros combinados, incluida la sucursal que coincide por el destino.
- Valores desconocidos ignorados.
- Paginación con 120 registros: 50 + 50 + 20, sin repetidos.
- Solo lectura y 403 para el cliente.
- Textos literales de K5 y K6, y las partes de la tarjeta de movimiento.

**API y páginas (6).**
- Escenario 14 por HTTP con "Trabajando en".
- Errores 400, 403, 404 y 409 con el formato de la §11.
- 401 y 403 en los cinco endpoints.
- `GET /movimientos` con la venta de K3 (escenario 12), filtros combinados y sin rutas de escritura.
- Página K5: datos por rol, destinos sin la sucursal inactiva (escenario 16), filtro desde la URL y "solo personal" sin sesión.
- Página K6: filtros de la URL preseleccionados y sin botones de edición.

**`npm test`: 377 pruebas, 377 correctas, 0 fallidas** (eran 350 antes de este agente; 27 nuevas).

### Criterios de aceptación

- [x] **El escenario 14 pasa:** en el caso de uso, por HTTP y en el navegador.
- [x] **La suma de pares de un modelo en todas las sucursales más los pares en tránsito no cambia** con envíos, recepciones ni cancelaciones (prueba de invariante; también con un envío rechazado).
- [x] **Cada movimiento muestra quién lo hizo, su rol, su sucursal base, dónde, destino y quién recibe** (prueba y captura `k6-1280`).
- [x] **Los filtros de Movimientos funcionan combinados y se conservan en la URL** (prueba de API, de página y del navegador, incluida la recarga).

**Escenarios de otros agentes que cierro:**
- **12:** la venta de mostrador se ve en K6 (prueba de API y captura).
- **16:** los destinos de F9 excluyen las sucursales inactivas (prueba de página).

## 6. Para otros agentes

- **12 Informes:**
  - "Traspasos por recibir (n)" puede contar con `repos.traspasos.listar({ estado: 'En tránsito' })`, o usar `listarTraspasos(...).traspasos.filter(t => t.puedeRecibir)` para contar los que **puede recibir** quien consulta.
  - El acceso directo va a `/panel/traspasos`.
- **13 Sincronización:** los traspasos no entran en la cola sin conexión (§12 no los lista). Si se agregan, `enviarTraspaso` habría que envolverlo en `ejecutarIdempotente`.
- **02 Arquitecto (observación de dominio):** en F9, la regla `pares.maximo` responde primero con el genérico M-GEN-07 ("Debe ser un número entre 1 y N.") y tapa **M-TR-05**. Lo resolví sin tocar el dominio con `validarNuevoEnvio` (servidor) y `validarF9` (navegador), que cambian ese texto por M-TR-05. Propongo que F9 lo resuelva en `reglas-campos/traspaso.js` para quitar ese parche.
- **14 QA:** las capturas y los 41 puntos del recorrido sirven de guion para el e2e del escenario 14.

## 7. Movimientos que escribe Traspasos

| Acción | `tipo` | `sucursalId` | `destinoId` | `recibe` | `motivo` |
|---|---|---|---|---|---|
| Envío | Traspaso | origen | destino | nombre de "Para" o vacío | Envío T-x: sale de O hacia D |
| Recepción | Traspaso | origen | destino | quien recibió | Recepción T-x: llegó a D desde O |
| Cancelación | Traspaso | origen | destino | vacío | Cancelación T-x: regresan a O |

## 8. Decisiones tomadas sin consultar

| # | Decisión | Motivo |
|---|---|---|
| A11-1 | El 409 de un traspaso que ya cambió de estado dice "Este traspaso ya fue recibido." o "… ya fue cancelado.", y no M-TR-06 de `mensajes.js` ("Este traspaso ya no admite esa acción (estado: X)."). | Lo pide literalmente mi definición de agente. M-TR-06 es una extensión de 02 que no está en la §10. El equipo humano decide cuál queda; cambiarlo es una línea en `_comun.js`. |
| A11-2 | Los tres movimientos de un traspaso llevan `sucursalId` = origen y `destinoId` = destino, también la recepción. | Así, filtrar K6 por cualquiera de las dos sucursales muestra el recorrido completo del traspaso. El motivo ya dice dónde ocurrió cada paso. |
| A11-3 | Orden de las respuestas en recepción y cancelación: 404 → 403 → 409. | El permiso depende del traspaso (origen o destino), así que hay que leerlo primero. A quien no tiene permiso no se le revela el estado. |
| A11-4 | El admin puede elegir una sucursal **inactiva** como origen (con la marca "(inactiva)"), pero no como destino. | "admin elige cualquier sucursal" (F9/K5) y 6.16 solo excluye las inactivas como destino. Así se puede sacar mercancía de una sucursal que se cerró. |
| A11-5 | Si encargado o vendedor mandan `origen` igual a su sucursal de trabajo, se acepta; si es otra, 403. Si no lo mandan, se usa la de trabajo. | `api.md`: "origen solo lo elige el admin; para los demás es su sucursal de trabajo". |
| A11-6 | Un SKU inexistente da 404 "Modelo no encontrado."; un SKU existente sin existencia en esa talla da 400 M-TR-03. | `api.md` lista 404, y el formulario solo ofrece modelos con existencia. |
| A11-7 | `enTransito` cuenta todos los traspasos en tránsito, sin importar el filtro del historial. | El contador "n en tránsito" de K5 describe el estado real, no la vista filtrada. |
| A11-8 | Filtro de empleados de K6: quienes tienen movimientos, **incluidos clientes** (el cliente que solicita un apartado deja un movimiento `Apartado`, de 07). | F12 dice "quienes tienen movimientos" y `listarAutores` del puerto los devuelve así. |
| A11-9 | Textos propios: "No hay traspasos con ese filtro." / "Elige "Todos"…", "Los pares salen de tu sucursal de trabajo.", "(inactiva)", "Mostrando n de total", "Quitar filtros", "Cambia la sucursal, el empleado o el tipo para ver más." y el texto de apoyo del vacío de K5. | La especificación no los fija; son ayudas cortas. Quedan en `TEXTOS_K5` y `TEXTOS_K6`, pendientes de visto bueno del equipo humano. |
| A11-10 | Tras enviar, recibir o cancelar, la existencia de F9 se ajusta en el navegador con la respuesta (sin recargar). Si hay un 409, se avisa y el historial se recarga. | Mismo criterio que K4: no perder lo capturado. El servidor vuelve a validar todo de forma atómica. |
| A11-11 | Sin estilos en línea en estas pantallas. | Todo sale de `tema.css`, `componentes.css` y Bootstrap. |

La entrega no está en commit: la sube el equipo humano.

## Correcciones

| Defecto | Problema | Corrección | Archivo |
|---|---|---|---|
| D-006 (Baja) | En escritorio (1280 px), K5 "Nuevo envío" ocupa la columna de 5/12; en la rejilla de dos columnas, el ícono del campo y la flecha del `select` dejaban el marcador de "Sucursal destino" en "Selecciona destin" (§13.4, §9 F9). Era la observación O-3 de la revisión. | "Sucursal origen" y "Sucursal destino" pasan a ancho completo (`clase: 'dd-ancho-completo'`, regla ya existente en `componentes.css`). Ahora el marcador "Selecciona destino" se ve completo. Talla y Pares siguen lado a lado. En celular no cambia nada, porque la rejilla ya era de una columna. No cambian los textos, los ids ni los atributos `data-*` que usa `/js/traspasos/traspasos.js`. | `src/presentacion/vistas/paginas/traspasos/traspasos.ejs` |

Pruebas después de la corrección: `npm test`: 414 pruebas, 414 pasan, 0 fallan.
