# Contrato de la API REST `/api/v1`

> Dueño: agente 02 Arquitecto (frontend). Fuente: especificación §11 (y §4, §6, §8–§10, §12).
> Versión 1 · 13/12/2026. Versión legible por máquina: [`openapi.yaml`](openapi.yaml).
> Los módulos del frontend (etapa A) y el backend (etapa B) implementan **exactamente** este contrato.
> Cualquier cambio se pide al orquestador y se anota en `docs/contratos/CAMBIOS.md`.

## 1. Convenciones

| Tema | Regla |
|---|---|
| Formato | JSON (`Content-Type: application/json; charset=utf-8`). Excepciones: fotos (`multipart/form-data`, campo `foto`) y `reporte.csv` (`text/csv`). |
| Autenticación | Cookie de sesión `dd.sid` (HttpOnly, SameSite=Lax, Secure en producción). La crea `POST /sesion` o `POST /clientes`. |
| Fechas | ISO 8601 en UTC (`2026-12-13T18:05:00.000Z`). La interfaz las muestra en `dd/mm/aaaa hh:mm` (hora de México) con `dominio/reglas-negocio/formato.js`. |
| Dinero | **Pesos con decimales** (`1299`, `1299.5`). El repositorio PostgreSQL convierte a centavos. |
| Ids | `sucursalId`, `usuarioId`: número entero (en el simulado y en PostgreSQL). Productos por `sku`; ventas, apartados y traspasos por `folio`; empleados y clientes por `usuario`. |
| Validación | Siempre en el servidor con las reglas de `src/dominio/reglas-campos/` (mismas que el navegador). **Todos** los errores de campo vuelven a la vez en `campos`. |
| Permisos | Siempre en el servidor con `src/dominio/permisos.js`, aunque la interfaz oculte el botón. |
| Alcance por sucursal | "Sucursal visible" = todas para el admin; la sucursal de trabajo (`Trabajando en`) para encargado y vendedor (regla 6.10). |
| Idempotencia | Las operaciones con `idOperacion` (UUID v4) se aplican una sola vez: si se repite el id se devuelve **el mismo resultado** guardado con `200` (aplicada) o el mismo error (rechazada). Ver §12. |
| Revisión de vencimientos | Antes de leer apartados o clientes, el servidor aplica la regla 6.6 (`revisarVencimientos`). |
| Usuarios en respuestas | Nunca se envía `hashContrasena`. |

## 2. Formato de errores

Siempre:

```json
{ "error": { "tipo": "validacion", "mensaje": "Este campo es obligatorio.", "campos": { "usuario": "Este campo es obligatorio." } } }
```

| `tipo` | HTTP | Cuándo |
|---|---|---|
| `validacion` | 400 | Algún campo no cumple su regla (F1–F14). `campos` trae **todos** los errores; `mensaje` es el primero. También JSON mal formado. |
| `no_autenticado` | 401 | No hay sesión (o la sesión no corresponde al tipo de usuario requerido). |
| `sesion_expirada` | 401 | La sesión venció por 30 min sin actividad (M-AUT-09). |
| `sin_permiso` | 403 | El rol no puede hacer la acción (M-PERM-01). |
| `no_encontrado` | 404 | Folio, SKU, usuario o sucursal inexistente (o ruta inexistente). |
| `conflicto` | 409 | Duplicado, existencia insuficiente (M-VE-02, M-AP-04, M-AP-05, M-TR-05) o estado que ya no admite la acción (M-AP-07, M-AP-08, M-TR-06). |
| `demasiadas_peticiones` | 429 | 5 intentos fallidos de inicio de sesión en 15 min (M-AUT-02). |
| `interno` | 500 | Cualquier otro error. `mensaje` = M-GEN-06; nunca hay detalles técnicos. |

En la tabla de cada endpoint, **Errores** lista los tipos propios del endpoint; `400` por JSON mal formado, `401` por falta de sesión y `500` aplican a todos los que lo requieran.

## 3. Representaciones

Los campos de las entidades son los de la §5 (normalizadores en `src/dominio/entidades/`). Las respuestas agregan campos calculados (en *cursiva*).

| Nombre | Campos |
|---|---|
| **Sucursal** | `id`, `nombre`, `principal`, `activa`, `whatsapp`, `creadaEn` |
| **SucursalResumen** | Sucursal + *`modelos`* (con existencia), *`pares`* (solo `GET /sucursales` para el admin) |
| **UsuarioPublico** | `id`, `usuario`, `nombre`, `rol`, *`nombreRol`*, `sucursalId`, `telefono`, `contrasenaTemporal`, `activo`, `creadoEn` |
| **Sesion** | `usuario` (UsuarioPublico), `rol`, `debeCambiarContrasena`, *`sucursalTrabajo`* (Sucursal o `null` = "Todas las sucursales"), *`opcionesTrabajandoEn`* (Sucursal[]: activas + la actual; vacío para admin y cliente), *`pantallas`* (`{clave, titulo, ruta, icono}[]` del rol), *`pantallaInicial`* |
| **ExistenciaSucursal** | `sucursalId`, *`nombre`*, *`activa`*, *`pares`* (total), `tallas`: `{ talla, pares }[]` |
| **ProductoCatalogo** | `sku`, `nombre`, `marca`, `categoria`, `genero`, `material`, `precio`, `descripcion`, `tallas`, `fotos` (4 ranuras, URL o `null`), *`masVendido`*, *`disponible`* (6.9), *`sucursales`*: ExistenciaSucursal[] (**solo activas con al menos un par**) |
| **ProductoInventario** | Producto (§5) + *`existencias`*: ExistenciaSucursal[] (sucursales visibles, incluidas inactivas con su insignia; tallas con 0 pares incluidas) |
| **ProductoPuntoDeVenta** | `sku`, `nombre`, `marca`, `categoria`, `genero`, `precio`, `fotos`, *`tallas`*: `{ talla, pares }[]` (solo > 0, de la sucursal elegida) |
| **Venta** | §5: `folio`, `sucursalId`, *`sucursal`* (nombre), `usuarioId`, *`registro`* (nombre de quien cobró), `formaPago`, `origen`, `apartadoFolio`, `total`, `fecha`, `partidas[]` (`sku`, `nombre`, `talla`, `pares`, `precioUnitario`, `subtotal`), `idOperacion` |
| **Anticipo** | §5: `id`, `apartadoFolio`, `sucursalId`, `usuarioId`, `monto`, `formaPago`, `fecha` |
| **Apartado** | §5 completo + *`sucursal`* (nombre), *`cliente`* (`{ usuario, nombre }`), *`saldo`*, *`color`* (7.1), *`acciones`* (lista de `confirmar`, `anticipo`, `entregar`, `extender`, `cancelar`, `vencerSimulado` según rol, estado y entorno; vacía para el cliente) |
| **Traspaso** | §5 completo + *`origen`*, *`destino`* (nombres), *`para`* (nombre o `null`), *`color`*, *`puedeRecibir`*, *`puedeCancelar`* (4.2 con la sucursal de trabajo) |
| **Movimiento** | §5 completo + *`sucursal`*, *`destino`* (nombres), *`color`* (7.3) |
| **ClienteResumen** | `usuario`, `nombre`, `telefono`, `bloqueado`, `bloqueadoDesde`, `motivoBloqueo`, `incumplimientos` (folios), *`incumplimientosActivos`*, *`apartados`* (cuántos), *`historial`* (folios de sus apartados, más reciente primero) |
| **Empleado** | `id`, `usuario`, `nombre`, `rol`, *`nombreRol`*, `sucursalId`, *`sucursal`* (nombre o "Todas las sucursales"), `activo`, `contrasenaTemporal` |
| **ResultadoOperacion** | `idOperacion`, `resultado` (`aplicada` \| `rechazada`), `folio?`, `error?` (objeto de error de la §2 sin envoltura) |

## 4. Endpoints

Quién: **público** (sin sesión) · **sesión** (cualquiera con sesión) · **personal** (admin, encargado, vendedor) · **cliente** · roles explícitos.

### 4.1 Sesión y cuentas (dueño: 04 Autenticación)

| Método y ruta | Quién | Petición | Respuesta | Errores |
|---|---|---|---|---|
| `POST /sesion` | público | F1 `{ usuario, contrasena, siguiente? }` | `200 { usuario: UsuarioPublico, rol, debeCambiarContrasena, redireccion }`. `redireccion`: `/cambiar-contrasena` si la contraseña es temporal; si no, `pantallaInicial(rol, siguiente)`. Regenera el id de sesión (6.20). | 400 (F1) · 401 `no_autenticado` M-AUT-01 (usuario inexistente o contraseña mala, mismo texto) · 403 `sin_permiso` M-AUT-10 (cuenta desactivada) · 429 M-AUT-02 (5 fallos por IP + usuario en 15 min, D-05) |
| `DELETE /sesion` | sesión | — | `204` | — |
| `GET /sesion` | sesión | — | `200 Sesion` | 401 `no_autenticado` · 401 `sesion_expirada` |
| `PUT /sesion/contrasena` | sesión | F3 `{ actual, nueva, confirmacion }` | `200 { mensaje: "Contraseña actualizada", redireccion }` (quita `contrasenaTemporal`) | 400 (F3; `actual` incorrecta → `campos.actual` = M-AUT-01) |
| `PUT /sesion/sucursal-trabajo` | encargado, vendedor | `{ sucursalId }` (activa, o la actual) | `200 Sesion` | 400 (sucursal inactiva o inexistente → `campos.sucursalId`) · 403 (admin o cliente) |
| `POST /clientes` | público | F2 `{ nombre, usuario, telefono, contrasena, siguiente? }` | `201 { usuario: UsuarioPublico, rol: "cliente", redireccion }` (crea Usuario + Cliente e inicia sesión; `redireccion` = `siguiente` interno o `/catalogo`) | 400 (F2) · 409 `conflicto` `campos.usuario` = M-AUT-03 |

### 4.2 Catálogo público (dueño: 06 Catálogo)

| Método y ruta | Quién | Petición | Respuesta | Errores |
|---|---|---|---|---|
| `GET /catalogo/productos` | público | Query F6: `buscar, cat, gen, mat, marca, tal, suc` (listas separadas por coma o repetidas), `min, max, solo=1, top=1, ord` (`vendidos`\|`precio-asc`\|`precio-desc`\|`nombre`), `pagina` (≥ 1, 24 por página) | `200 { productos: ProductoCatalogo[], total, totalModelos, pagina, porPagina: 24, paginas, masVendidos: string[] (SKU, 6.13) }`. Valores inválidos se ignoran (no hay 400). | — |
| `GET /catalogo/productos/:sku` | público | — | `200 { producto: ProductoCatalogo + todasLasTallas: number[] (6.14), anticipoSugerido (1 par, 6.1) }` | 404 "Modelo no encontrado." |
| `GET /catalogo/filtros` | público | — | `200 { marcas, categorias, generos, materiales: { valor, conteo }[], tallas: [22…30], sucursales: { id, nombre }[] (solo activas), precioMin, precioMax }` | — |

### 4.3 Inventario y fotos (dueño: 08 CRUD)

| Método y ruta | Quién | Petición | Respuesta | Errores |
|---|---|---|---|---|
| `GET /productos` | admin, encargado | Query F14: `buscar`, `categoria` | `200 { productos: ProductoInventario[] (con existencia en alguna sucursal visible), indicadores: { productos, pares }, sucursales: Sucursal[] (manejables para F5) }` | 403 |
| `POST /productos` | admin, encargado | F5 `{ sku, nombre, marca, categoria, genero, material, precio, descripcion, sucursales: id[], filas: [{ talla, pares: { [sucursalId]: n } }], confirmarSuma? }` | `201 { producto: ProductoInventario, sumado: false }` si es nuevo · `200 { producto, sumado: true }` si el SKU existía y `confirmarSuma=true` (6.14: los pares se suman; nombre, precio y demás datos **no** se cambian). Movimientos `Entrada` "Alta / entrada de mercancía". | 400 (F5 + matriz M-PR-01…08) · 403 (vendedor; encargado con sucursal distinta de la de trabajo) · 409 `conflicto` si el SKU existe y falta `confirmarSuma`: `mensaje` = "El SKU X ya existe (nombre). Los pares que escribiste se SUMARÁN a sus existencias actuales. ¿Continuar?", `campos.sku` igual |
| `PUT /productos/:sku` | admin, encargado | F5 sin `sku` (el SKU va en la ruta y no cambia) | `200 { producto: ProductoInventario }`. Reemplaza las existencias de las sucursales **manejables**; las desmarcadas quedan en 0 (6.14). Movimientos "Ajuste desde edición" / "Baja en sucursal (desde edición)". | 400 · 403 · 404 |
| `DELETE /productos/:sku/existencias` | admin, encargado | — | `200 { producto: ProductoInventario }` (6.15: 0 pares en las sucursales manejables; sigue en el catálogo como agotado; movimientos "Baja de producto") | 403 · 404 |
| `PUT /productos/:sku/fotos/:ranura` | admin | `multipart/form-data`, campo `foto` (JPEG/PNG/WebP ≤ 2 MB); `ranura` 0–3 | `200 { fotos: (string\|null)[4] }` (reemplaza la foto anterior de la ranura y la borra del almacén) | 400 `campos.foto` = M-PR-09 · 403 · 404 |
| `DELETE /productos/:sku/fotos/:ranura` | admin | — | `200 { fotos }` | 403 · 404 |

### 4.4 Administración (dueño: 09 Administración)

| Método y ruta | Quién | Petición | Respuesta | Errores |
|---|---|---|---|---|
| `GET /sucursales` | personal | Query `activas=1` | `200 { sucursales: Sucursal[] }` (admin: SucursalResumen[]; principal primero) | 403 (cliente) |
| `POST /sucursales` | admin | F10 `{ nombre, whatsapp? }` | `201 { sucursal }` (activa, no principal) | 400 (F10) · 403 · 409 `campos.nombre` = M-SU-02 |
| `PATCH /sucursales/:id` | admin | `{ activa: boolean }` **o** `{ whatsapp }` (F10.whatsapp, D-04) | `200 { sucursal }` | 400 · 403 · 404 · 409 M-SU-03 (desactivar la principal) |
| `GET /empleados` | admin (lista completa) · personal (solo con `?sucursal=:id`) | Query `sucursal` opcional | admin: `200 { empleados: Empleado[] }` (personal activo) · con `?sucursal`: `200 { empleados: { id, nombre, rol }[] }` (activos de esa sucursal; para F9) | 403 |
| `POST /empleados` | admin | F11 `{ nombre, usuario, rol, sucursal }` | `201 { empleado: Empleado, contrasenaTemporal }` (8 caracteres, se muestra una sola vez; `contrasenaTemporal=true`) | 400 (F11; sucursal inactiva → M-EM-02) · 403 · 409 `campos.usuario` = M-AUT-03 |
| `PATCH /empleados/:usuario` | admin | `{ sucursalId }` (F11.sucursal, activa) | `200 { empleado }` | 400 · 403 · 404 |
| `DELETE /empleados/:usuario` | admin | — | `204` (`activo=false`; revoca sus sesiones) | 403 · 404 · 409 M-EM-03 (propia cuenta o un admin) |
| `POST /usuarios/:usuario/contrasena-temporal` | admin | — | `200 { contrasenaTemporal }` (empleado o cliente; revoca sus sesiones) | 403 · 404 |
| `GET /clientes` | admin | Query F14 `buscar` (nombre, usuario o teléfono) | `200 { clientes: ClienteResumen[] }` | 403 |
| `POST /clientes/:usuario/desbloqueo` | admin | — | `200 { cliente: ClienteResumen }` (6.7) | 403 · 404 |

### 4.5 Punto de venta (dueño: 10 Punto de venta)

| Método y ruta | Quién | Petición | Respuesta | Errores |
|---|---|---|---|---|
| `GET /punto-de-venta/productos` | personal | Query `sucursal` (admin elige; encargado y vendedor: solo su sucursal de trabajo, por omisión esa) | `200 { sucursal: Sucursal, productos: ProductoPuntoDeVenta[] (con existencia > 0), marcas: string[] }` | 403 (otra sucursal) · 404 |
| `POST /ventas` | personal | F13 `{ sucursalId, formaPago, partidas: [{ sku, talla, pares }], idOperacion }` | `201 { venta: Venta }` · repetida (`idOperacion` ya aplicado): `200 { venta }` igual. Descuenta de forma atómica, folio `V-000001`, `origen=Mostrador`, un movimiento `Venta` "Venta en mostrador" por partida. | 400 (F13; M-VE-01) · 403 · 404 (SKU) · 409 M-VE-02 (`campos.partidas`; ninguna partida se aplica) |
| `GET /ventas` | admin, encargado | Query `desde`, `hasta` (ISO; `hasta` exclusivo), `sucursal` | `200 { ventas: Venta[] }` (sucursales visibles; más reciente primero) | 403 |

### 4.6 Apartados (dueño: 07 Apartados)

| Método y ruta | Quién | Petición | Respuesta | Errores |
|---|---|---|---|---|
| `POST /apartados` | cliente | F4 `{ sku, sucursalId, talla, pares }` | `201 { apartado, duplicado: false }` · duplicado (6.8): `200 { apartado: <el existente>, duplicado: true }`. Crea en `Registrada`, total, anticipo sugerido (15 %) y fecha límite (+30 días). **No** separa pares. | 400 (F4; M-AP-04 en `campos.pares`) · 401 · 403 M-AP-06 (bloqueado) o M-PERM-01 (personal) · 404 M-AP-01 (modelo) · 409 M-AP-02 (sin existencia) |
| `GET /mis-apartados` | cliente | — | `200 { apartados: Apartado[] (más reciente primero), cliente: { bloqueado, motivoBloqueo } }` | 401 |
| `POST /apartados/:folio/whatsapp` | cliente dueño | — | `200 { apartado, urlWhatsApp }` (`Registrada` → `WhatsApp abierto`; desde otros estados no cambia el estado y devuelve la URL). URL: `https://wa.me/52<número>?text=<mensaje P4>` con el WhatsApp de la sucursal o `WHATSAPP_GENERAL`; `null` si no hay ninguno. | 403 (no es su apartado) · 404 |
| `GET /apartados` | personal | Query F14 `estado` (`vivos` por omisión, `todos` o un estado), `buscar` (folio o usuario del cliente) | `200 { apartados: Apartado[] }` (sucursales visibles; más reciente primero) | 403 |
| `POST /apartados/:folio/confirmacion` | personal | `{ idOperacion? }` | `200 { apartado }` (→ `Confirmada`; movimiento `Apartado` "Confirmó el apartado AP-x (cliente u)") | 403 (sucursal no visible) · 404 · 409 M-AP-07 |
| `POST /apartados/:folio/anticipo` | personal | F7 `{ monto, formaPago, idOperacion }` | `200 { apartado, anticipo }` (→ `Apartado`; separa pares si no lo estaban, movimiento `Salida` "Apartado AP-x" y `Apartado` "Recibió anticipo de $X…"; crea Anticipo para el corte de caja) | 400 M-AP-03 / M-AP-09 · 403 · 404 · 409 M-AP-04 (no alcanza) / M-AP-07 |
| `POST /apartados/:folio/entrega` | personal | F8 `{ formaPago, idOperacion }` | `200 { apartado, venta }` (venta por el saldo con `origen=Apartado`; → `Recogido`; movimiento `Venta` "Apartado recogido AP-x" y `Apartado` "Entregó al cliente…") | 400 · 403 · 404 · 409 M-AP-05 / M-AP-07 |
| `POST /apartados/:folio/extension` | admin, encargado | `{ idOperacion? }` | `200 { apartado }` (+30 días una vez) | 403 · 404 · 409 M-AP-08 / M-AP-07 |
| `POST /apartados/:folio/cancelacion` | admin, encargado | `{ idOperacion? }` | `200 { apartado }` (pares separados regresan: `Entrada` "Apartado cancelado AP-x") | 403 · 404 · 409 M-AP-07 |
| `POST /apartados/:folio/vencimiento-simulado` | admin, encargado | — | `200 { apartado, cliente: ClienteResumen }` (aplica 6.6 y 6.7 como si hubiera vencido) | 403 · **404 en producción** · 409 M-AP-07 |

### 4.7 Traspasos y movimientos (dueño: 11 Traspasos y movimientos)

| Método y ruta | Quién | Petición | Respuesta | Errores |
|---|---|---|---|---|
| `GET /traspasos` | personal | Query F14 `estado` (`todos`, `En tránsito`, `Recibido`, `Cancelado`) | `200 { traspasos: Traspaso[], enTransito: number }` (todos; más reciente primero) | 403 |
| `POST /traspasos` | personal | F9 `{ origen, destino, sku, talla, pares, paraUsuario?, nota? }` (`origen` solo lo elige el admin; para los demás es su sucursal de trabajo) | `201 { traspaso }` (descuenta del origen; `En tránsito`; movimiento `Traspaso` "Envío T-x: sale de O hacia D") | 400 (F9, M-TR-01…05) · 403 · 404 · 409 M-TR-05 (no alcanza al aplicar) |
| `POST /traspasos/:folio/recepcion` | admin, o sucursal de trabajo = destino | — | `200 { traspaso }` (suma al destino; "Recepción T-x: llegó a D desde O") | 403 · 404 · 409 M-TR-06 |
| `POST /traspasos/:folio/cancelacion` | admin, o sucursal de trabajo = origen | — | `200 { traspaso }` (regresa al origen; "Cancelación T-x: regresan a O") | 403 · 404 · 409 M-TR-06 |
| `GET /movimientos` | personal | Query F12 `sucursal` (coincide con origen o destino), `empleado` (usuarioId), `tipo`, `pagina` (50 por página) | `200 { movimientos: Movimiento[], total, pagina, porPagina: 50, hayMas, empleados: { id, usuario, nombre }[] }` (todas las sucursales, solo lectura) | 403 |

### 4.8 Informes (dueño: 12 Dashboard)

| Método y ruta | Quién | Petición | Respuesta | Errores |
|---|---|---|---|---|
| `GET /informes/resumen` | admin, encargado | — | `200 { alcance: "Todas las sucursales" \| <sucursal>, accesos: { apartadosPendientes, traspasosPorRecibir }, indicadores: { dineroVendidoHoy, paresEnApartado, alertasStockCritico }, top3: Ranking[] (todo el historial, D-06), corteDeCaja: { filas: { sucursalId, sucursal, concepto: "Venta"\|"Anticipo", formaPago, tickets, total }[], totalGeneral, ticketsTotales }, ventasHoy: { folio, sucursal, sku, articulo, talla, pares, subtotal }[], stockCritico: { sku, nombre, marca, sucursalId, sucursal, pares }[] }` | 403 |
| `GET /informes/reporte` | admin, encargado | Query F12 `periodo` (`hoy`\|`7`\|`30`\|`todo`) | `200 { periodo, etiqueta, alcance, generado, totales: { vendido, tickets, pares }, ranking: Ranking[] (top 10), ventas: Venta[] }` · `Ranking` = `{ posicion, sku, nombre, marca, pares, importe }` | 403 |
| `GET /informes/reporte.csv` | admin, encargado | Query `periodo` | `200 text/csv; charset=utf-8` con BOM, separador coma, comillas dobles; `Content-Disposition: attachment; filename="reporte-ventas-AAAA-MM-DD.csv"`. Secciones "MÁS VENDIDOS" y "VENTAS DEL PERIODO" (§8.2 K1). | 403 |

### 4.9 Sincronización y salud

| Método y ruta | Quién | Petición | Respuesta | Errores |
|---|---|---|---|---|
| `POST /sincronizacion` (dueño: 13) | personal | `{ operaciones: [{ idOperacion, tipo: "venta"\|"confirmacion"\|"anticipo"\|"entrega"\|"extension"\|"cancelacion", datos, creadaEn, usuario, sucursalId, folio? }] }` | `200 ResultadoOperacion[]` en el mismo orden. Cada operación se aplica con el mismo caso de uso que su ruta, en orden, en su propia transacción e idempotente. Una rechazada no detiene a las siguientes. | 400 (cuerpo sin `operaciones`) · 401 |
| `GET /salud` (dueño: 02) | público | — | `200 { estado: "ok", baseDatos: "ok", version }` · `503 { estado: "degradado", baseDatos: "error", version }` | — |

## 5. Páginas y API usan los mismos casos de uso

Las rutas de páginas (`src/presentacion/modulos/<m>/rutas.js`) llaman a los **mismos casos de uso** que `api.js`, nunca a la API por HTTP. Un caso de uso recibe `(contenedor, req.contexto, datos)` y devuelve el mismo objeto que la API pone en el cuerpo. Plantilla: `src/aplicacion/casos-uso/_ejemplo/`.
