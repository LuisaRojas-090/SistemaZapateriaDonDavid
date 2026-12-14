# Plan del frontend — Zapatería Don David

> Dueño: agente 01 Orquestador (frontend). Fecha: 13/12/2026. Versión 11 (fases 1 y 2 aprobadas; fase 3: 04 rechazado con corrección menor pendiente (D-24, D-28) y 05 aprobado con observaciones (D-29); fase 4: 09 (D-33), 10 (D-36), 11 (D-38) y 12 (D-40) aprobados con observaciones; la fase 4 se cierra con la verificación de enlaces de 05 (D-41c); fase 5: 13 aprobado con observaciones tras la corrección (D-45, D-46), ver §9.11; fase 6: primera pasada de 14 QA hecha antes de tiempo (D-46d), con D-002 corregido y pendiente de verificación).
> Fuentes: `docs/Equipo5_GTI174.pdf`, `docs/especificacion-funcional.md` (fuente única de verdad), `docs/datos-semilla.json`, `agents/frontend/01–15` y `agents/backend/01–11`.
> Las decisiones citadas como **D-xx** están en `docs/decisiones.md`.

---

## 1. Inventario (paso 1 del proceso)

### 1.1 Entidades (especificación §5)

| # | Entidad | Clave | Notas para los agentes |
|---|---|---|---|
| 1 | Sucursal | `id` | `nombre` único sin distinguir mayúsculas; una sola `principal`; `activa`; `whatsapp` opcional de 10 dígitos |
| 2 | Usuario | `id` (`usuario` único global) | Personal y clientes; `contrasenaTemporal`; `activo`; `sucursalId` solo para encargado y vendedor |
| 3 | Cliente | `usuarioId` | `bloqueado`, `motivoBloqueo`, `incumplimientos[]` (folios), `incumplimientosBase` |
| 4 | Producto | `sku` | `precio` en dinero; `tallas` = todas las registradas; `fotos` con 4 ranuras; `masVendidoSemilla` |
| 5 | Existencia | (`sku`, `sucursalId`, `talla`) | `pares` ≥ 0; una fila con 0 pares conserva la talla |
| 6 | Venta | `folio` `V-000001` | `origen` Mostrador/Apartado; `partidas[]`; `idOperacion` |
| 7 | Anticipo | `id` | Ingreso de caja del apartado; entra en el corte de caja |
| 8 | Apartado | `folio` `AP-000001` | 7 estados (§7.1); `historial[]`; `paresSeparados`; `cuentaIncumplimiento` |
| 9 | Traspaso | `folio` `T-000001` | 3 estados (§7.2); `envio`, `recepcion` y `cancelacion` |
| 10 | Movimiento | `id` | Bitácora de solo inserción; 5 tipos (§7.3) |
| 11 | Operación sincronizada | `idOperacion` (UUID) | `resultado` aplicada/rechazada; da la idempotencia |

Las 11 tienen normalizador en `src/dominio/entidades/` (agente 02) y puerto en `src/aplicacion/puertos/`, más los puertos `RepositorioFolios`, `RepositorioInformes`, `RepositorioSesiones`, `AlmacenFotos` y `UnidadDeTrabajo`.

### 1.2 Roles (especificación §4)

| Rol | Sucursal | Pantalla inicial | Pantallas del panel (orden del menú) |
|---|---|---|---|
| `admin` | Todas | `/panel/informes` | Informes · Inventario · Punto de venta · Apartados · Movimientos · Traspasos · Clientes · Empleados · Sucursales |
| `encargado` | Asignada; puede cambiar "Trabajando en" | `/panel/informes` | Informes · Inventario · Punto de venta · Apartados · Movimientos · Traspasos (con datos de su sucursal) |
| `vendedor` | Asignada; puede cambiar "Trabajando en" | `/panel/punto-de-venta` | Punto de venta · Apartados · Movimientos · Traspasos |
| `cliente` | — | `siguiente` o `/catalogo` | Sitio público; apartar y Mis apartados |

Acciones con restricción (§4.2): subir fotos (admin); inventario (admin en todas las sucursales, encargado solo en la suya); extender y cancelar apartados (admin, encargado); simular vencimiento (admin, encargado, fuera de producción); recibir un traspaso (admin, o la sucursal de trabajo igual al destino); cancelar un traspaso (admin, o la sucursal de trabajo igual al origen); sucursales, empleados y desbloqueos (solo admin); apartar (solo un cliente no bloqueado). **Todo se valida en el servidor.**

### 1.3 Reglas de negocio (especificación §6)

Todas viven en `src/dominio/reglas-negocio/` (agente 02). En la columna "Usa", el agente que las aplica en sus casos de uso.

| Regla | Contenido | Archivo del dominio | Usa |
|---|---|---|---|
| 6.1 | Anticipo sugerido 15 % (redondeado); mínimo `techo(10 %)`; no mayor que el total | `apartados.js` | 06 (detalle), 07 |
| 6.2 | Plazo de 30 días; se extiende una sola vez (máximo 60) | `apartados.js` | 07 |
| 6.3 | Separación de pares al recibir el anticipo (M-AP-04) | `apartados.js` | 07 |
| 6.4 | Entrega: venta por el saldo, `origen = Apartado` (M-AP-05) | `apartados.js`, `ventas.js` | 07 |
| 6.5 | Cancelación: los pares separados regresan | `apartados.js` | 07 |
| 6.6 | Vencimiento y su revisión (al iniciar, cada hora y antes de leer) | `apartados.js` | 07 (09 y 12 la invocan) |
| 6.7 | Bloqueo con 2 incumplimientos activos; desbloqueo con base | `clientes.js` | 07, 09 |
| 6.8 | Solicitud duplicada → "Ya tenías esta solicitud" | `apartados.js` | 07 |
| 6.9 | Disponibilidad pública solo en sucursales activas | `inventario.js` | 06 |
| 6.10 | Sucursal de trabajo ("Trabajando en") | `permisos.js` (`sucursalesVisibles`) | 04, 05 y todos los módulos |
| 6.11 | Traspasos: descuento, en tránsito, recepción y cancelación | `traspasos.js` | 11 |
| 6.12 | Stock crítico de 1 a 3 pares por modelo y sucursal | `inventario.js` | 12 |
| 6.13 | Más vendidos: 3 de los últimos 30 días, completados con la semilla | `catalogo.js` | 06 |
| 6.14 | Producto en varias sucursales: alta suma, edición reemplaza | `inventario.js` | 08 |
| 6.15 | Baja de producto: existencias en 0, sigue en el catálogo | `inventario.js` | 08 |
| 6.16 | Sucursal inactiva oculta (apartar, catálogo, destinos, empleados) | `inventario.js`, `permisos.js` | 06, 07, 09, 11 |
| 6.17 | Fotos: 4 por modelo, solo admin, 800 px, JPEG/PNG/WebP de 2 MB | `inventario.js` | 08 |
| 6.18 | Folios consecutivos de 6 dígitos; `V-PEND-n` sin conexión | `aplicacion/comun/folios.js` | 07, 10, 11, 13 |
| 6.19 | Contraseñas: mínimo 6; temporales de 8 caracteres, mostradas una vez | `reglas-campos/*`, `seguridad/contrasenas.js` | 04, 09 |
| 6.20 | Sesión de 30 min con renovación; se regenera al entrar | — (middleware) | 04 |
| 6.21 | Bitácora: cada cambio deja un movimiento con quién lo hizo | `aplicacion/comun/bitacora.js` | 07, 08, 10, 11 |

### 1.4 Pantallas (especificación §8)

| Clave | Ruta | Acceso | Layout | Dueño | Formularios |
|---|---|---|---|---|---|
| P1 Portada | `/` | público | publico | 06 | buscador (F6.buscar) |
| P2 Catálogo | `/catalogo` | público | publico | 06 | F6 |
| P3 Detalle | `/producto/:sku` | público | publico | 06 | selección de sucursal y talla (sin captura) |
| P4 Apartar | `/apartar/:sku` | cliente | publico | 07 | F4 |
| P5 Mis apartados | `/mis-apartados` | cliente | publico | 07 | — |
| P6 Iniciar sesión | `/iniciar-sesion` | todos | simple | 04 | F1 |
| P7 Crear cuenta | `/crear-cuenta` | público | simple | 04 | F2 |
| P8 Cambiar contraseña | `/cambiar-contrasena` | con sesión | simple | 04 | F3 |
| — Redirección del panel | `/panel` | personal | — | 05 | — |
| K1 Informes | `/panel/informes` | admin, encargado | panel | 12 | F12 (periodo) |
| K2 Inventario | `/panel/inventario` | admin, encargado | panel | 08 | F5 + F14 (buscar, categoría) |
| K3 Punto de venta | `/panel/punto-de-venta` | personal | panel | 10 | **F13** |
| K4 Apartados | `/panel/apartados` | personal | panel | 07 | F7, F8 + F14 (estado, buscar) |
| K5 Traspasos | `/panel/traspasos` | personal | panel | 11 | F9 + F14 (estado) |
| K6 Movimientos | `/panel/movimientos` | personal | panel | 11 | F12 |
| K7 Clientes | `/panel/clientes` | admin | panel | 09 | F14 (buscar) |
| K8 Empleados | `/panel/empleados` | admin | panel | 09 | F11 (+ F11.sucursal para reasignar) |
| K9 Sucursales | `/panel/sucursales` | admin | panel | 09 | F10 (+ F10.whatsapp para "Editar WhatsApp") |
| Acceso denegado | (cualquier `/panel/*` sin permiso) | — | simple | 05 | — |
| Solo personal | (`/panel/*` sin sesión de personal) | — | simple | 05 | — |
| 404 | (ruta inexistente) | — | simple | 05 | — |
| 500 | (error) | — | simple | 05 | — |
| Catálogo de componentes | `/dev/componentes` | fuera de producción | simple | 03 | todos (demostración) |
| Sin conexión | (lo sirve el Service Worker) | personal | simple | 13 | — |

Toda pantalla lleva: estado de carga (esqueleto), estado vacío, estado de error con "Reintentar" y versión de celular sin desplazamiento horizontal a 360 px.

---

## 2. Cobertura de formularios (paso 2)

### 2.1 Resultado de la verificación

| Formulario | Pantalla | Tabla completa | Observación |
|---|---|:-:|---|
| F1 Iniciar sesión | P6 | ✔ | — |
| F2 Crear cuenta | P7 | ✔ | — |
| F3 Cambiar contraseña | P8 | ✔ | — |
| F4 Apartar | P4 | ✔ | — |
| F5 Producto | K2 | ✔ | — |
| F6 Filtros del catálogo | P1, P2 | parcial (en prosa) | Tiene rangos y placeholders; suficiente |
| F7 Anticipo | K4 | ✔ | — |
| F8 Entrega | K4 | parcial (en prosa) | Un solo campo (`formaPago`); suficiente |
| F9 Traspaso | K5 | ✔ | — |
| F10 Sucursal | K9 | ✔ | También cubre "Editar WhatsApp" (D-04) |
| F11 Empleado | K8 | ✔ | También cubre la reasignación de sucursal (D-04) |
| F12 Filtros de movimientos y periodo | K6, K1 | parcial (en prosa) | Suficiente |
| **Sin tabla** | K3 (sucursal, buscar, marca, talla, cantidad, forma de pago) | ✖ | Se crea **F13** (D-03) |
| **Sin tabla** | K2 buscar y categoría · K4 estado y buscar · K5 filtro del historial · K7 buscar | ✖ | Se crea **F14** (D-03) |
| Sin tabla, no requiere | Selector "Trabajando en" (6.10), panel de accesibilidad (§13.5) | — | Lista cerrada sin captura libre |

**Conclusión:** F1–F12 cubren todas las pantallas excepto K3 y los filtros del panel. Esos huecos se cubren con F13 y F14, definidas por el orquestador a partir de los textos de §8.2 y **pendientes de aprobación humana** (D-03). No bloquean la fase 1.

### 2.2 F13 Punto de venta (provisional, D-03)

| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| sucursal | Sucursal | selector (admin: sucursales activas; encargado y vendedor: fija en su sucursal de trabajo, deshabilitado) | sí | — | — | activa y visible para el usuario | Selecciona sucursal | — |
| buscar | Buscar por SKU o nombre | búsqueda | no | 0 | 60 | se recorta; sin distinguir mayúsculas ni acentos | Ej. DD-1110 o Bota | — |
| marca | Filtrar por marca | selector | no | — | — | marcas con existencia en la sucursal; opción "Todas" | Todas las marcas | — |
| talla | Talla | selector por tarjeta "Talla N (n disp)" | sí | — | — | disponibles = existencia − pares ya en el ticket; las agotadas no aparecen | — | — |
| pares (partida) | Cant. | botones − / + | sí | 1 | disponible | entero | — | — |
| formaPago | Forma de pago | selector | sí | — | — | Efectivo (predeterminado), Tarjeta de débito, Tarjeta de crédito, Transferencia | — | — |

Validación del ticket: M-VE-01 (sin partidas) y M-VE-02 (existencia insuficiente), con `ventas.js` del dominio.

### 2.3 F14 Filtros del panel (provisional, D-03)

| Pantalla | campo | etiqueta | control | regla | placeholder |
|---|---|---|---|---|---|
| K2 | buscar | Buscar | búsqueda (0–60) | SKU, nombre o marca; en el navegador | Buscar por SKU, nombre o marca |
| K2 | categoria | Categoría | selector | "Todas" + 5 categorías | Todas las categorías |
| K4 | estado | Estado | selector | "Vivos" (predeterminado), "Todos" o cada uno de los 7 estados | — |
| K4 | buscar | Buscar | búsqueda (0–60) | folio o usuario del cliente | Folio o cliente |
| K5 | estado | Mostrar | selector | Todos · En tránsito · Recibidos · Cancelados | — |
| K7 | buscar | Buscar | búsqueda (0–60) | nombre, usuario o teléfono | Nombre, usuario o teléfono |

Archivos del dominio (agente 02): `src/dominio/reglas-campos/punto-de-venta.js` (F13) y ampliar `filtros-panel.js` (F12 + F14).

---

## 3. Fases

| Fase | Agentes | Condición para iniciar | Escenarios que deben pasar al cerrar |
|---|---|---|---|
| 1 | 02 Arquitecto | Este plan publicado; F13 y F14 aprobadas o aceptadas como provisionales | Pruebas unitarias del dominio y de contrato (simulado) |
| 2 | 03 Diseño UI | `npm run dev` arranca y existe `docs/contratos/` | Catálogo `/dev/componentes` a 360 y 1280 px |
| 3 | 04 Autenticación → 05 Navegación | Catálogo de componentes publicado | 1, 2, 3, 20, 21 y la parte de página del 15 (con una ruta de prueba) |
| 4 | 06 → 07 → 08 → 09 → 10 → 11 → 12 (en orden; cada módulo se aprueba antes del siguiente) | Layouts, sesión y guardias listos | 06: 4, 5 · 07: 6, 7, 8 (anticipo), 9 (bloqueo) · 08: 10, 11, 15 (API) · 09: 9 (desbloqueo), 16, 17 · 10: 12, 13 · 11: 14 · 12: 8 (corte de caja), 18 · cierre: 05 verifica los enlaces |
| 5 | 13 Sincronización local | Punto de venta y apartados aprobados | 19 |
| 6 | 14 QA | Todas las pantallas de §1.4 existen | Los 23 en escritorio y celular (incluidos 22 y 23); cero defectos críticos o altos |
| — | Entrega a `backend/01` | Reporte de QA aprobado | — |
| 7 | 15 Integrador | Reporte final de `backend/11` | Los 23 en modo PostgreSQL |

Criterios generales para pasar de fase: `npm run dev` y `npm test` sin errores; reporte del agente entregado; las pantallas nuevas cumplen el estándar visual en celular y escritorio; los escenarios de la fase pasan.

---

## 4. Encargos por agente

Cada encargo remite a su definición en `agents/frontend/NN-*.md`. Aquí solo va lo que el orquestador agrega o precisa.

| Agente | Construye | Consume | Publica | Se verifica con |
|---|---|---|---|---|
| 02 Arquitecto | Proyecto base, dominio (11 entidades, reglas F1–F14, reglas de negocio 6.1–6.21, permisos, mensajes y errores), puertos, servicios comunes, repositorios simulados, contenedor, cargador de rutas y de **tareas** (D-11), manejador de errores, `reiniciar.js` del simulado | Especificación §2–7, 9–11; semilla | `docs/contratos/api.md`, `openapi.yaml`, `puertos.md`, `README.md` de contratos; `/js/dominio/` | Sus criterios + pruebas de contrato; descuento atómico (base del escenario 13) |
| 03 Diseño UI | Tema, componentes EJS y JS de UI, catálogo `/dev/componentes` | Reglas de campos (`atributosHtml`) | `docs/contratos/componentes.md` | Sus criterios; escenarios 21 y 22 (componente de accesibilidad y tabla responsiva) |
| 04 Autenticación | P6–P8, sesión, guardias, limitador, contraseñas | Permisos, reglas F1–F3, puertos de usuarios y clientes | `docs/contratos/guardias.md`; `generarContrasenaTemporal` | Escenarios 1, 2, 3, 20 y la parte de inicio de sesión del 17 |
| 05 Navegación | 3 layouts, parciales, menú por rol, "Trabajando en", 403/404/500/solo personal, espacio para el indicador de sincronización | `PANTALLAS`, guardias, componentes | `docs/contratos/rutas.md`, `layouts.md` | Escenarios 15 (página), 21 y 22; verificación final de enlaces |
| 06 Catálogo | P1–P3, tarjeta de producto, API `/catalogo/*` | `catalogo.js`, `inventario.js`, layout publico | `docs/contratos/tarjeta-producto.md`; `consultarDetalle` | Escenarios 4, 5 y la parte de catálogo del 16 |
| 07 Apartados | P4, P5, K4, casos de uso, revisión de vencimientos y su tarea horaria | `apartados.js`, `clientes.js`, tarjeta, guardias | `revisarVencimientos`; acciones con `idOperacion` | Escenarios 6, 7, 8 (anticipo y entrega) y 9 (bloqueo) |
| 08 CRUD Inventario | K2, modal F5, fotos, API `/productos` | `inventario.js`, `AlmacenFotos` | `?nuevo=1&suc=` funcionando | Escenarios 10, 11 y 15 (`POST /productos` como vendedor → 403) |
| 09 Administración | K7, K8, K9 | `generarContrasenaTemporal`, `revisarVencimientos` | `listarEmpleadosDeSucursal` | Escenarios 9 (desbloqueo), 16 y 17 |
| 10 Punto de venta | K3 (F13), API de ventas | `ventas.js`, descuento atómico | `enviarVenta(venta)` | Escenarios 12 y 13 |
| 11 Traspasos y movimientos | K5, K6 | `traspasos.js`, `listarEmpleadosDeSucursal` | — | Escenario 14; destinos sin sucursales inactivas (16) |
| 12 Dashboard | K1, CSV, impresión | `RepositorioInformes`, `revisarVencimientos` | Definición exacta de cada indicador (para backend/07) | Escenarios 8 (corte de caja) y 18 |
| 13 Sincronización | `sw.js`, cola, indicador, `POST /sincronizacion` | `enviarVenta`, acciones de 07, `RepositorioOperaciones` | — | Escenario 19 |
| 14 QA | Suite e2e, trazabilidad, defectos | Todo | `docs/qa/**` | Los 23 escenarios |
| 15 Integrador | Cambio a PostgreSQL por `MODO_DATOS` | Reportes del backend | `docs/integracion.md` | Los 23 en PostgreSQL |

---

## 5. Territorios de archivos

Un archivo tiene un solo dueño. Esta tabla **reemplaza** la de `agents/frontend/01-orquestador.md` con los ajustes de D-08 (marcados con ➕).

| Agente | Dueño de |
|---|---|
| 01 Orquestador | `docs/plan.md`, `docs/decisiones.md`, `docs/contratos/CAMBIOS.md`, `docs/reportes/frontend-01-orquestador.md` |
| 02 Arquitecto | `package.json`, `.env.example`, ➕`.gitignore`, `src/servidor.js`, `src/app.js`, `src/configuracion/**`, `src/dominio/**`, `src/aplicacion/puertos/**`, `src/aplicacion/comun/**`, `src/infraestructura/simulado/**` (incluye ➕`reiniciar.js`), `src/presentacion/rutas/index.js` (cargador de rutas y ➕de tareas), `src/presentacion/middlewares/errores.js`, `pruebas/contratos/**`, ➕`pruebas/unitarias/dominio/**`, ➕`src/aplicacion/casos-uso/_ejemplo/**`, ➕`pruebas/unitarias/comun/**`, ➕`pruebas/unitarias/infraestructura/**`, ➕`pruebas/api/arquitectura/**` (D-17), `docs/contratos/**` **excepto** los archivos asignados abajo a otros agentes |
| 03 Diseño UI | `src/presentacion/publico/css/**` (**excepto** `navegacion.css`, D-30), `src/presentacion/vistas/componentes/**` (**excepto** `tarjeta-producto.ejs`), `src/presentacion/publico/js/ui/**`, `src/presentacion/vistas/paginas/catalogo-componentes.ejs`, ➕`src/presentacion/modulos/dev/**`, ➕`docs/contratos/componentes.md` |
| 04 Autenticación | `src/aplicacion/casos-uso/autenticacion/**`, `src/presentacion/modulos/autenticacion/**`, `src/presentacion/middlewares/sesion.js`, `src/presentacion/middlewares/guardias.js`, `src/seguridad/contrasenas.js`, ➕`src/seguridad/limitadores.js` (etapa A), `src/presentacion/vistas/paginas/autenticacion/**`, `src/presentacion/publico/js/autenticacion/**`, ➕`pruebas/unitarias/autenticacion/**`, ➕`pruebas/api/autenticacion/**`, ➕`docs/contratos/guardias.md` |
| 05 Navegación | `src/presentacion/vistas/layouts/**`, `src/presentacion/vistas/parciales/**` (**excepto** `parciales/sincronizacion/**`), `src/presentacion/modulos/navegacion/**`, `src/presentacion/vistas/paginas/errores/**`, `src/presentacion/publico/js/navegacion/**`, `src/presentacion/publico/img/**`, ➕`src/presentacion/publico/css/navegacion.css` (D-30), ➕`pruebas/unitarias/navegacion/**`, ➕`pruebas/api/navegacion/**`, ➕`docs/contratos/rutas.md`, ➕`docs/contratos/layouts.md` |
| 06 Catálogo | Territorio de módulo `catalogo` + ➕`src/presentacion/vistas/componentes/tarjeta-producto.ejs` + ➕`docs/contratos/tarjeta-producto.md` |
| 07 Apartados | Territorio de módulo `apartados` (incluye ➕`src/presentacion/modulos/apartados/tareas.js`) |
| 08 CRUD | Territorio de módulo `inventario` |
| 09 Administración | Territorio de módulo `administracion` |
| 10 Punto de venta | Territorio de módulo `punto-de-venta` |
| 11 Traspasos | Territorios de módulo `traspasos` y ➕`movimientos` |
| 12 Dashboard | Territorio de módulo `informes` |
| 13 Sincronización | `src/presentacion/publico/sw.js`, `src/presentacion/publico/js/sincronizacion/**`, `src/aplicacion/casos-uso/sincronizacion/**`, `src/presentacion/modulos/sincronizacion/**`, ➕`src/presentacion/vistas/parciales/sincronizacion/**`, ➕`src/presentacion/vistas/paginas/sincronizacion/**` (página "Sin conexión"), ➕`pruebas/unitarias/sincronizacion/**`, ➕`pruebas/api/sincronizacion/**` |
| 14 QA | `pruebas/e2e/**` (**excepto** `integracion/**`), `playwright.config.js`, `docs/qa/**` (**excepto** `docs/qa/defectos/B-*.md`) |
| 15 Integrador | `docs/integracion.md`, `pruebas/e2e/integracion/**` |

**Territorio de módulo** `<m>`: `src/aplicacion/casos-uso/<m>/**`, `src/presentacion/modulos/<m>/**`, `src/presentacion/vistas/paginas/<m>/**`, `src/presentacion/publico/js/<m>/**`, `pruebas/unitarias/<m>/**`, `pruebas/api/<m>/**`.

Cada agente es dueño de su reporte `docs/reportes/frontend-NN-<nombre>.md` y de sus capturas en `docs/reportes/capturas/frontend-NN/**` (D-21).

`src/presentacion/publico/img/logo-don-david.png` lo entregó 03; su dueño es 05, como el resto de `img/**` (D-21).

### 5.1 Cambio de dueño al pasar al backend (D-09)

| Archivo | Etapa A | Etapa B |
|---|---|---|
| `.env.example` | 02 | backend/11 (lo completa) |
| `src/seguridad/limitadores.js` | 04 (almacén en memoria) | backend/04 (almacén en PostgreSQL) |
| Scripts de `package.json` (`db:*`, `test:contratos:postgres`, `levantar`…) | 02 | Los aplica 02 a pedido de backend/02 y backend/11 (o los autoriza el orquestador) |
| Montaje de middlewares en `src/app.js` | 02 | backend/09, con autorización del orquestador |
| `docs/contratos/postgres.md` · `docs/contratos/esquema.md` | — | backend/02 · backend/03 |
| `docs/qa/defectos/B-*.md` | — | backend/10 |
| Tarea horaria de vencimientos | 07 (`modulos/apartados/tareas.js`) | backend/06 (`src/infraestructura/tareas/vencimientos.js`) |
| `scripts/**`, `Dockerfile`, `docker-compose*.yml` | — | backend/11 (y backend/03 para `docker-compose.db.yml`) |

---

## 6. Escenarios de aceptación → agente responsable

El **responsable** hace que el escenario pase al cerrar su fase y lo cita en su reporte; los **colaboradores** entregan una pieza necesaria. QA (14) los ejecuta todos en la etapa A y el integrador (15) en PostgreSQL. ★ = también lo cubre backend/10 a nivel de API.

| # | Escenario (resumen) | Responsable | Colaboran | Fase |
|---|---|---|---|---|
| 1 ★ | Inicio de sesión por rol → pantalla inicial; contraseña temporal obliga a cambiarla | 04 | 05 (pantallas iniciales), 02 (`pantallaInicial`) | 3 |
| 2 ★ | 5 intentos fallidos → M-AUT-02 | 04 | — (D-05) | 3 |
| 3 | El cliente crea su cuenta y vuelve a la página de origen | 04 | 05 (enlace "Entrar" con `siguiente`) | 3 |
| 4 | Catálogo filtrado por Her-Vaz resalta el chip; la URL se restaura | 06 | — | 4 |
| 5 | DD-1110 en El Inge, talla 30 → sugiere Her-Vaz; el botón cambia | 06 | — | 4 |
| 6 ★ | Apartar DD-1110 t30 en Her-Vaz; duplicado; WhatsApp cambia el estado | 07 | 06 (detalle → apartar) | 4 |
| 7 ★ | Confirmar; anticipo menor al 10 % rechazado; sugerido → baja la existencia, movimiento `Salida` | 07 | 05 ("Trabajando en" Her-Vaz, D-07) | 4 |
| 8 ★ | Entrega cobra el saldo; corte de caja con anticipo y saldo | 07 | 12 (corte de caja) | 4 (cierra con 12) |
| 9 ★ | Vencer 2 → bloqueo; no puede apartar; el admin desbloquea | 07 | 09 (desbloqueo en K7) | 4 (cierra con 09) |
| 10 ★ | Alta en Don David y Her-Vaz; catálogo; editar y desmarcar → baja con movimiento | 08 | 06 (aparece en el catálogo) | 4 |
| 11 ★ | El encargado solo da de alta en su sucursal; no ve fotos | 08 | 04 (contexto) | 4 |
| 12 ★ | Venta de 2 modelos: existencia, folio, informes y movimientos | 10 | 11 (K6), 12 (K1) | 4 (cierra con 12) |
| 13 ★ | Dos ventas simultáneas del último par → una recibe M-VE-02 | 10 | 02 (descuento atómico y unidad de trabajo) | 4 |
| 14 ★ | Traspaso Don David → Her-Vaz; El Inge no recibe; Her-Vaz recibe; otro cancelado | 11 | 05 ("Trabajando en", D-07) | 4 |
| 15 ★ | Vendedor en `/panel/inventario` → 403; `POST /api/v1/productos` → 403 | 05 (página) y 08 (API) | 04 (guardias) | 3 (página) / 4 (API) |
| 16 | Desactivar El Inge → fuera del catálogo y de los destinos; la principal no se desactiva | 09 | 06 (catálogo), 11 (destinos) | 4 (cierra con 11) |
| 17 | Crear empleado: contraseña temporal una vez; al entrar debe cambiarla | 09 | 04 (cambio obligatorio) | 4 |
| 18 | Reporte de 30 días: CSV con acentos; PDF sin barra | 12 | 03 (estilos de impresión de la tabla) | 4 |
| 19 ★ | Venta sin conexión, sincronización única, conflicto | 13 | 10 (`enviarVenta`), 07 (acciones con `idOperacion`) | 5 |
| 20 | La sesión expira a los 30 min (M-AUT-09) | 04 | — | 3 |
| 21 | Botón de accesibilidad 90–130 %, se conserva, Esc devuelve el foco | 05 | 03 (componente) | 3 |
| 22 | 360/768/1280/1440 px sin desplazamiento; tablas como tarjetas; menú < 1280 | 05 | 03 y todos los módulos | 6 (verificación final) |
| 23 | Sin errores en la consola | 14 | Todos | 6 |

Conteo por responsable: 04 → 4 · 05 → 2 · 06 → 2 · 07 → 4 · 08 → 2 · 09 → 2 · 10 → 2 · 11 → 1 · 12 → 1 · 13 → 1 · 14 → 1 = 22, más el 15, que comparten 05 (página) y 08 (API). **Total: 23, todos asignados.**

---

## 7. Dependencias entre agentes

| Consumidor | Necesita | De |
|---|---|---|
| Todos | Dominio, puertos, contenedor, `api.md` | 02 |
| 04–13 | Componentes y tema | 03 |
| 05–13 | Guardias, `req.contexto`, `res.locals.sesion` | 04 |
| 06–13 | Layouts, rutas, espacio del indicador | 05 |
| 07 | Tarjeta de producto, `consultarDetalle` | 06 |
| 09, 12 | `revisarVencimientos` | 07 |
| 09 | `?nuevo=1&suc=` de inventario | 08 |
| 11 | `listarEmpleadosDeSucursal` | 09 |
| 12 | Ventas (10), anticipos (07) | 07, 10 |
| 13 | `enviarVenta` (10), acciones con `idOperacion` (07) | 07, 10 |
| backend/07 | Definición de indicadores | 12 |

---

## 8. Riesgos y pendientes

| # | Riesgo o pendiente | Mitigación | Ref. |
|---|---|---|---|
| R1 | F13 y F14 no están aprobadas por el equipo humano | La fase 1 avanza con ellas como provisionales; si cambian, 02 actualiza solo 2 archivos del dominio | D-03 |
| R2 | El número de sucursales (PDF y README: 4; semilla: 3) | Se usa la semilla; confirmar con el equipo | D-02 |
| R3 | Her-Vaz sin personal en la semilla | "Trabajando en" o admin en los escenarios 7 y 14 | D-07 |
| R4 | La skill `ui-ux-pro-max` no está disponible | 03 aplica §13 y su checklist; la revisión visual la hace el orquestador con QA | D-12 |
| R5 | Archivos que cambian de dueño en la etapa B | Tabla §5.1; todo cambio se anota en `docs/contratos/CAMBIOS.md` | D-09 |
| R6 | Escenario 13 en el simulado (un proceso) puede pasar sin probar la concurrencia real | Prueba de contrato del descuento atómico con promesas en paralelo; la concurrencia real la verifica backend/10 | — |
| R7 | Clave del límite de intentos (IP o IP + usuario) | Se usa IP + usuario; confirmar | D-05 |
| R8 | 9 mensajes de extensión fuera de la §10 | Aprobados como provisionales; agregarlos a la §10 | D-16 |
| R9 | CSP sin scripts en línea | 03–13 cargan todo el JS desde archivos (`/js/<modulo>/…`), sin `<script>` en línea ni `onclick`; el orquestador lo revisa en cada fase | D-18 |
| R10 | El borde de campo de la §13.1 (`#CFC6B0`, 1.70:1) no cumple el 3:1 de WCAG 1.4.11 | Se mantiene el valor de la especificación; propuesta `#8A7F66` (3.96:1) pendiente del equipo; el cambio es de un solo token | D-22 |

---

## 9. Estado de las fases

| Fase | Agente | Estado | Fecha | Decisión | Observaciones |
|---|---|---|---|---|---|
| 1 | 02 Arquitecto | **Aprobado con observaciones** | 13/12/2026 | D-15 a D-19 | O-1: quitar del reporte `docs/reportes/frontend-02-arquitecto.md` el valor de `CONTRASENA_SEMILLA` (§7) antes del commit (D-19). O-2: la página "En construcción" usa estilos en línea y fuente del sistema; la reemplaza 05/06, no se corrige. |
| 2 | 03 Diseño UI | **Aprobado con observaciones** | 13/12/2026 | D-20 a D-23 | 6/6 criterios. O-1: borde de campo bajo 3:1, pendiente del equipo (D-22, R10). O-2: la cabecera de `catalogo-componentes.ejs` (línea 32) usa un color fijo en `style`; es página solo de desarrollo, no se corrige ahora. O-3: `porcentaje()` de `js/ui/formato.js` interpreta `1` como 100 %; 12 debe pasar siempre fracciones. O-4: la entrega no está en commit; la sube el equipo humano. |
| 3 | 04 Autenticación | **Rechazado (corrección menor)** | 13/12/2026 | D-24 a D-27 | Cumple 4 de 5 criterios; falla "`npm test` sin errores" por una prueba intermitente (C-1) y hay un texto fuera de la especificación (C-2). Encargo exacto en §9.4. Decisiones técnicas y `guardias.md` v1.0 aprobados (D-25). Escenario 23 en páginas de error: D-26. Defecto de 03 (botón flotante en celular): encargo D-27, en paralelo. |
| 3 | 05 Navegación | **Aprobado con observaciones** | 13/12/2026 | D-28 a D-31 | Inició por instrucción del equipo con 04 aún pendiente (D-28). Cumple 5 de 6 criterios; el 6.º (verificación final de enlaces) se ejecuta al cerrar la fase 4. Revisión en §9.5. Contratos `rutas.md` y `layouts.md` v1.0. `navegacion.css` pasa a 05 (D-30). Pendientes con dueño en D-31: C-3 para 04, D-27 para 03, clase `dd-fijo-sobre-barra-inferior` para 05 antes de P3, indicador de 13. |
| 4 | 06 Catálogo | **Habilitado** | 13/12/2026 | D-29 | Condición cumplida: existen layouts (`layouts.md`), rutas (`rutas.md`), sesión y guardias (`guardias.md`). Las páginas usan `usarLayout('publico', …)`; P3 consume `dd-fijo-sobre-barra-inferior` cuando 05 la publique (D-31c). |
| 3 | (encargo original) | — | 13/12/2026 | D-20 | Condición cumplida: catálogo de componentes publicado (`componentes.md` v1.0). **Antes de 04:** 02 aplica P-2 (`view options` en `app.js`, D-23) y lo anota en `docs/contratos/CAMBIOS.md`. **Para 05:** incluir `recursos-cabeza` y `recursos-pie` en los 3 layouts, colocar `panel-accesibilidad` (barra o `flotante: true` en el layout simple), usar `body.dd-con-barra-inferior` en el sitio público y agregar el favicon (D-21). |
| 4 | 09 Administración | **Aprobado con observaciones** | 13/12/2026 | D-33 a D-35 | 4/4 criterios y 4/4 criterios de fase. Escenarios 9 y 17 cerrados; 16 cumplido en la parte de 09, se cierra con 11. Revisión en §9.6. Observaciones: textos provisionales y 3 estilos en línea (D-34); registro de extensiones de API por 02 (D-35). Las revisiones de 06, 07 y 08 no están registradas en esta copia del plan (sus entregas se integraron con el PR #6); el equipo humano debe confirmar su estado. |
| 4 | 10 Punto de venta | **Aprobado con observaciones** | 13/12/2026 | D-36, D-37 | 3/4 criterios completos; el 4.º (venta visible en K1 y K6) se cumple en datos y API, y la parte de pantalla la cierran 11 y 12. 4/4 criterios de fase. Escenario 13 cerrado; 12 cumplido en la parte de 10, se cierra con 11 y 12. Revisión en §9.7. Entrega `enviarVenta` para 13. |
| 4 | 11 Traspasos y movimientos | **Aprobado con observaciones** | 13/12/2026 | D-38, D-39 | 4/4 criterios y 4/4 criterios de fase. Escenarios 14 y 16 cerrados; 12 cumplido en K6, solo falta K1 (12). Revisión en §9.8. Observaciones: texto del 409 provisional y encargo menor a 02 para M-TR-06 y M-TR-05 en F9 (D-39); textos A11-9 provisionales. |
| 4 | 12 Dashboard (Informes) | **Aprobado con observaciones** | 13/12/2026 | D-40, D-41 | 4/4 criterios y 4/4 criterios de fase. Escenarios 8, 12 y 18 cerrados. Revisión en §9.9. Observaciones: A12-6 (periodos en días calendario) pendiente de confirmación del equipo humano; estilos de impresión y en línea temporales hasta que 05 y 03 publiquen sus clases (D-41a, b); registro de extensiones de API por 02 (D-41d); textos A12-10 provisionales. |
| 4 | (cierre de fase) | **Pendiente** | 13/12/2026 | D-41c | Los 7 módulos están entregados. Falta que 05 haga la verificación final de enlaces (incluye los accesos directos de K1) y que el equipo humano confirme el estado de 06, 07 y 08 (ver la fila de 09). |
| 5 | 13 Sincronización local | **Aprobado con observaciones** (segunda entrega) | 13/12/2026 | D-42 a D-46 | Primera entrega rechazada por el estándar visual (D-42). Corregido con C-0 de 02 (D-43) y C-1 a C-3 de 13. `npm test` 412/412, `npm run dev`, prueba sin conexión 26/26 y suite de QA `e19`, `e23` y `visual-recorrido` 27/27. Escenario 19 cerrado. Revisión en §9.11. Observaciones O-1 a O-8 (D-44, D-46). |
| 6 | 14 QA | **Aprobado con observaciones** (regresión final) | 13/12/2026 | D-46, D-47 | 23/23 escenarios en ambos tamaños; `npm test` 414/414; e2e 150 pasan, 1 falla esperada y 0 fallos inesperados. D-001 a D-007 Verificados. **D-008 (Media, 05) abierto**; no bloquea. |
| — | Entrega a `backend/01` | **Entregada** | 13/12/2026 | D-47 | `docs/reportes/entrega-a-backend.md`: reporte de QA, contratos vigentes, plan y pendientes P-01 a P-10 y H-1 a H-7. |
| B-1 | backend/02 Arquitecto (etapa B) | **Aprobado con observaciones** | 14/12/2026 | DB-15 a DB-20 | Seguimiento en `docs/plan-backend.md` §10–§11. Afecta al frontend: ver §9.12 |
| 7 | 15 Integrador | Pendiente | — | — | — |

### 9.1 Contratos publicados

| Contrato | Dueño | Versión | Estado |
|---|---|---|---|
| `docs/contratos/README.md` (integración: módulos `rutas.js`/`api.js`/`tareas.js`, middleware de sesión, vistas de error, CSP, cambio a PostgreSQL) | 02 | 1.0 | Aprobado |
| `docs/contratos/api.md` + `openapi.yaml` (48 operaciones, 24 esquemas, formato de error §11) | 02 | 1.0 | Aprobado |
| `docs/contratos/puertos.md` (14 repositorios, `AlmacenFotos`, `UnidadDeTrabajo`, `reloj`) | 02 | 1.0 | Aprobado |
| `/js/dominio/` (dominio servido al navegador) | 02 | 1.0 | Aprobado |
| `docs/contratos/componentes.md` (23 parciales EJS, 11 módulos de `/js/ui/`, `res.locals.ui`, guía responsiva y de accesibilidad) | 03 | 1.0 | Aprobado (corrección D-27 pendiente, no cambia el contrato) |
| `docs/contratos/guardias.md` (sesión, `req.contexto` extendido, 5 guardias, contraseña temporal, rutas y utilidades de 04, `generarContrasenaTemporal`) | 04 | 1.0 | Aprobado (D-25); la entrega de 04 sigue pendiente por D-24 |
| `docs/contratos/rutas.md` (mapa de rutas de página, menú por rol, enlaces fijos, redirecciones y respuestas por permiso, páginas de error) | 05 | 1.0 | Aprobado (D-29) |
| `docs/contratos/layouts.md` (`usarLayout`, opciones de `publico`/`panel`/`simple`, bloques `estilos`/`scripts`, indicador de 13, `res.locals.nav`, reglas para la fase 4) | 05 | 1.0 | Aprobado (D-29) |

### 9.2 Escenarios cerrados en la fase 1

Pruebas unitarias del dominio y de contrato con el simulado: pasan (124/124). El descuento atómico del último par (base del escenario 13) está cubierto por la suite de contrato `existencias`; el escenario 13 completo lo cierra 10 en la fase 4.

### 9.3 Escenarios cerrados en la fase 2

Catálogo `/dev/componentes` a 360 y 1280 px (también a 768 y 1440 px y al imprimir): sin desplazamiento horizontal, tabla como tarjetas por debajo de 768 px y como tabla al imprimir, 0 errores de consola. Las partes de componente de los escenarios **21** (panel de accesibilidad 90–130 %, se conserva, Esc devuelve el foco) y **22** (tabla responsiva) quedan listas; los cierra 05 en la fase 3 con los layouts reales.

### 9.4 Revisión de 04 Autenticación (13/12/2026) — RECHAZADO, corrección menor

**Criterios de `agents/frontend/04-autenticacion.md`:**

| Criterio | Estado | Verificación del orquestador |
|---|---|---|
| Escenarios 1, 2, 3, 17 (inicio con temporal) y 20 | ✅ | Pruebas de API y de página de 04 (`sesion.test.js`, `paginas-guardias.test.js`) revisadas y en verde; flujo real con `npm run dev`. Las pantallas iniciales del personal aún responden 404 (son de 10 y 12): el escenario 1 se cierra con rutas de prueba, como prevé la §3. |
| Ningún endpoint devuelve el hash ni datos de otra cuenta | ✅ | `UsuarioPublico` sin `hashContrasena`; prueba dedicada |
| Inexistente y contraseña incorrecta: mismo mensaje y mismo tiempo | ✅ funcional / ❌ prueba | Mismo `401` M-AUT-01 y comparación bcrypt contra un hash fijo del mismo costo. La prueba de tiempos es **intermitente** (C-1) |
| `siguiente` no redirige a otro dominio | ✅ | `https://`, `//`, `/\` y `javascript:` → `/catalogo` |
| Teclado, 360 px y texto al 130 % | ✅ | Capturas y medición de 04 (0 px de desborde en 360/768/1280/1440 y 360 al 130 %). El botón flotante en celular queda a la izquierda por un defecto de 03 (D-27), no de 04 |
| **Fase:** `npm run dev` arranca | ✅ | Salud `ok`; P6 y P7 = 200; P8 sin sesión → 303 a P6 |
| **Fase:** `npm test` sin errores | ❌ | 195/196 en la primera ejecución (falla la prueba de tiempos) y 196/196 en las 3 siguientes |
| **Fase:** reporte en el formato acordado | ✅ | `docs/reportes/frontend-04-autenticacion.md` |
| **Fase:** estándar visual | ✅ | Tema, componentes de 03, sin estilos propios, sin emojis, sin scripts en línea |
| **Reglas:** territorio, dependencias, capas | ✅ | Solo archivos nuevos en su territorio; sin dependencias nuevas; la capa de aplicación no importa paquetes |
| **Reglas:** todo texto visible sale de la especificación | ❌ | "Escribe tu contraseña actual y la nueva." (P8 voluntario) no existe en la §8 ni en la definición del agente (C-2). "Guardar contraseña", "Cancelar" y "Saltar al contenido" se aprueban como extensión (D-25) |

**Encargo exacto de corrección para 04 Autenticación** (solo estos cambios; no tocar el contrato `guardias.md`, ni la API, ni otros archivos):

1. **C-1 — Prueba de tiempos determinista.** En `pruebas/unitarias/autenticacion/contrasenas.test.js`, reemplaza la prueba "usuario inexistente y contraseña incorrecta cuestan lo mismo", que compara tiempos de reloj, por una verificación que no dependa de la carga de la máquina: demuestra que `comparar(texto, null)` ejecuta `bcrypt.compare` contra un hash **del mismo costo** que el cifrador (por ejemplo, exportando desde `src/seguridad/contrasenas.js` un acceso de solo lectura al hash fijo, o leyendo su costo, y comprobando que es `$2b$<costo>$`). Conserva la prueba del espía de `casos-uso.test.js` (los dos caminos llaman a `comparar`). Si quieres dejar una medición de tiempo, que solo informe y nunca haga fallar la suite.
2. **C-2 — Texto fuera de la especificación.** En `src/presentacion/vistas/paginas/autenticacion/cambiar-contrasena.ejs`, quita el párrafo "Escribe tu contraseña actual y la nueva." del cambio voluntario. Ajusta la prueba de P8 que corresponda. Si crees que hace falta un texto ahí, pídelo al orquestador en tu reporte; no lo agregues.
3. **Reporte.** Agrega al final de `docs/reportes/frontend-04-autenticacion.md` una sección "Corrección (D-24)" con qué cambió, por qué y la evidencia: `npm test` ejecutado **10 veces seguidas** con 0 fallos (anota el total de pruebas) y `npm run dev` arrancando.

**Verificación al reentregar:** el orquestador ejecuta `npm test` al menos 5 veces seguidas (0 fallos) y revisa el texto de P8. Si pasa, 04 queda aprobado y 05 inicia.

**Agregado C-3 (D-31a, por la entrega de 05):** se ejecuta junto con C-1 y C-2 cuando el equipo autorice la corrección (D-28).

4. **C-3 — Quitar el layout provisional.** En `iniciar-sesion.ejs`, `crear-cuenta.ejs` y `cambiar-contrasena.ejs` cambia `<%- include('_simple-inicio', { titulo: 'X' }) %>` por `<% usarLayout('simple', { titulo: 'X' }) %>` y `<%- include('_simple-fin', { script: '/js/autenticacion/formularios.js' }) %>` por `<% agregarScript('/js/autenticacion/formularios.js') %>`. Borra `_simple-inicio.ejs` y `_simple-fin.ejs`. En `pruebas/api/autenticacion/_app.js` agrega el módulo `navegacion` (`reexportar(dir, 'navegacion', 'rutas.js')`). Verificación: las pruebas de P6–P8 siguen en verde (título, `dd-accesibilidad--flotante`, sin scripts en línea) y cada página tiene **un** botón de accesibilidad y el logo del layout `simple` (no dos).

### 9.5 Revisión de 05 Navegación (13/12/2026) — APROBADO con observaciones

**Criterios de `agents/frontend/05-navegacion.md`:**

| Criterio | Estado | Verificación del orquestador |
|---|---|---|
| Cada rol ve exactamente las pantallas de la §4.1, en ese orden | ✅ | Prueba de API con la lista exacta por rol (barra y menú); el menú sale de `req.contexto.pantallas` (`PANTALLAS` del dominio), sin permisos copiados. Capturas del admin (9 enlaces) y del encargado (6) |
| Escenario 15 (página) | ✅ | Prueba: vendedor en `/panel/inventario` → 403, título y `<h1>` "Acceso denegado", texto "Tu rol (Vendedor) no tiene permiso para ver Inventario." y "Ir a mi pantalla" → `/panel/punto-de-venta`. La parte de API la cierra 08 |
| Escenario 21 | ✅ | Recorrido del agente: 90–130 %, límites deshabilitados, Esc devuelve el foco, se conserva entre páginas y layouts. "Restablecer (100%)" es del componente de 03 aprobado en la fase 2 (§9.3); QA lo repite en la fase 6 |
| Escenario 22 (layouts) | ✅ | 80 combinaciones (4 anchos × 100/130 % × 10 casos): 0 px de desborde; menú con botón en < 1280 px. Capturas revisadas sin cortes. Cierre definitivo en la fase 6 con todas las pantallas |
| Un solo botón de accesibilidad por página, presente en todas | ✅ | Prueba en panel, público, simple, 404, 403 y solo personal; `curl` a `/dev/navegacion/publico`: 1 |
| Sin desplazamiento horizontal a 360 px; menú del panel con botón en < 1280 px | ✅ | Medición del agente y capturas a 360 px (público, panel, menú abierto) |
| Teclado, foco visible y `aria-current` | ✅ | Prueba de `aria-current="page"` en barra, menú y barra inferior; orden de Tab y "Saltar al contenido" documentados |
| Verificación final de enlaces sin pendientes | ⏳ No se evalúa ahora | Paso 6: al cerrar la fase 4 (D-31e). No cuenta como incumplimiento |
| **Fase:** `npm run dev` arranca | ✅ | Arranca en modo simulado (con `PUERTO=3107`: el 3000 lo ocupaba otro `node src/servidor.js` ya abierto); salud `ok`; `/panel` → 401 "Solo personal"; 404 HTML y JSON |
| **Fase:** `npm test` sin errores | ✅ | 226/226 en 3 ejecuciones seguidas |
| **Fase:** reporte en el formato acordado | ✅ | `docs/reportes/frontend-05-navegacion.md` con capturas por rol en celular y escritorio y mapa de rutas |
| **Fase:** estándar visual | ✅ | Tema de la §13, componentes de 03, sin emojis, íconos Material Symbols |
| **Reglas:** territorio | ✅ con observación | Todo en el territorio de 05 salvo `css/navegacion.css` (carpeta de 03), que el agente **reportó** (N-1); se asigna a 05 (D-30) |
| **Reglas:** dependencias, CSP, textos | ✅ | Sin dependencias nuevas; sin `style`, `onclick` ni scripts en línea; `agregarScript` rechaza URLs externas. Textos fuera de la §8 aprobados como extensión provisional (D-30.5) |

**Observaciones (no bloquean):**
- O-1: `navegacion.css` usa `#fff` y `rgba(255,255,255,…)` literales en las barras en lugar de un token (p. ej. `--dd-superficie`). Se corrige si 05 vuelve a tocar el archivo (junto con D-31c); no cambia el resultado visual.
- O-2: Desviaciones de su definición, aprobadas porque siguen la especificación y los contratos: `POST /cerrar-sesion` en lugar de `DELETE /api/v1/sesion` y "Solo personal" (401) en lugar de redirigir (D-30.2, D-30.3).
- O-3: Hay un proceso `node src/servidor.js` escuchando en el puerto 3000 desde las 07:56; el equipo debe cerrarlo antes de usar `npm run dev` con el puerto por omisión.
- O-4: La entrega no está en commit; la sube el equipo humano.

**Pendientes con dueño (D-31):** C-3 para 04 (§9.4); D-27 para 03; clase `dd-fijo-sobre-barra-inferior` en `navegacion.css` para 05 antes de que 06 construya P3; indicador de sincronización de 13 en `parciales/sincronizacion/indicador.ejs`; paso 6 de 05 al cerrar la fase 4.

**Siguiente paso:** se habilita la fase 4 con **06 Catálogo**.

### 9.6 Revisión de 09 Administración (13/12/2026) — APROBADO con observaciones

**Criterios de `agents/frontend/09-administracion.md`:**

| Criterio | Estado | Verificación del orquestador |
|---|---|---|
| Escenario 9 (desbloqueo) | ✅ | Pruebas unitaria y de API: dos vencimientos → bloqueado; desbloqueo en K7 conserva el historial y el cliente vuelve a apartar. Recorrido en navegador del agente (capturas `clientes-desbloquear/desbloqueado-1280`). Con 07, el escenario queda **cerrado** |
| Escenario 16 | ✅ (parte de 09) | Con `npm run dev`: desactivar la principal → 409 "La sucursal principal no se puede desactivar."; desactivar El Inge la saca de `?activas=1` y de `/catalogo`. Prueba unitaria: fuera de los destinos de F9, de "Trabajando en" y de empleados nuevos. Se **cierra con 11** (destinos en pantalla) |
| Escenario 17 | ✅ | Con `npm run dev`: crear empleado → 201 con la temporal; el empleado entra y `redireccion` = `/cambiar-contrasena`. **Cerrado** |
| Temporal una vez y nunca en texto plano | ✅ | La temporal no aparece en `GET /empleados`, en el HTML de K8 ni en el archivo de datos del simulado (solo el hash). Respuesta `no-store`; el modal la borra del DOM al cerrar (comprobación del agente en navegador) |
| Empleado eliminado: no entra y su sesión abierta deja de funcionar | ✅ | Con `npm run dev`: DELETE → 204; su sesión abierta → 401; volver a entrar → 403 "Esta cuenta está desactivada." En simulado `revocarDeUsuario` devuelve 0; lo cubre la guardia de 04, que revisa `activo` en cada petición. La revocación real es de backend/04 |
| "Agregar producto" abre el alta con la sucursal marcada | ✅ | Botón por sucursal → `/panel/inventario?nuevo=1&suc=<id>` (lo pinta el JS; prueba de API de `?nuevo=1&suc=3` y recorrido en navegador con Her-Vaz marcada) |
| **Fase:** `npm run dev` arranca | ✅ | Simulado en `PUERTO=3109`; salud `ok`; K7, K8 y K9 = 200 para el admin; sin sesión → 401 "Solo personal" |
| **Fase:** `npm test` sin errores | ✅ | 322/322 en 3 ejecuciones seguidas (294 antes de 09; 28 pruebas nuevas) |
| **Fase:** reporte en el formato acordado | ✅ | `docs/reportes/frontend-09-administracion.md`: pantallas con 23 capturas (360 y 1280 px, texto al 130 %), casos de uso, endpoints y pruebas |
| **Fase:** estándar visual | ✅ con observación | Tema y componentes de 03, estados de carga, vacío y error en las 3 pantallas, sin desplazamiento horizontal a 360 px, sin emojis. 3 estilos en línea (D-34, A09-8) |
| **Reglas:** territorio y dependencias | ✅ | Solo archivos nuevos del módulo `administracion`, su reporte y sus capturas. Sin dependencias nuevas; `package-lock.json` quedó sin cambios |
| **Reglas:** CSP | ✅ | 0 `<script>` en línea en K7–K9; todo el JS en `/js/administracion/` |
| **Reglas:** reglas de negocio solo en el dominio | ✅ | Usa F10, F11, `desbloquear`, `revisarVencimientos` y `generarContrasenaTemporal`; no copia reglas |
| **Reglas:** todo texto visible sale de la especificación | ✅ con observación | Textos literales de la §8.2 y la §10; los que no existen se aprueban como extensión **provisional** (D-34) |
| **Reglas:** cambios de contrato registrados | ⚠️ | Extensiones compatibles de API no anotadas en `CAMBIOS.md`; las registra 02 (D-35) |

**Observaciones (no bloquean):**
- O-1: Textos fuera de la §10 pendientes del equipo humano (D-34).
- O-2: 3 estilos en línea hasta que 03 publique `.dd-fila-formulario` y el giro de `.dd-desplegable__icono`; después, 09 los reemplaza (D-34).
- O-3: Registro de las extensiones de API por 02 (D-35).
- O-4: Revocación real de sesiones al eliminar o restablecer: backend/04 en PostgreSQL. Si el admin restablece su propia contraseña, perderá su sesión.
- O-5: `/panel/informes` (pantalla inicial del admin) responde 404 hasta que 12 entregue.
- O-6: La entrega no está en commit; la sube el equipo humano.

**Escenarios:** 9 y 17 cerrados; 16 pendiente de la parte de 11.

**Siguiente paso:** se habilita **10 Punto de venta**.

### 9.7 Revisión de 10 Punto de venta (13/12/2026) — APROBADO con observaciones

**Criterios de `agents/frontend/10-punto-de-venta.md`:**

| Criterio | Estado | Verificación del orquestador |
|---|---|---|
| Escenarios 12 y 13 (el 13 en simulado con dos peticiones simultáneas) | ✅ 13 / ✅ 12 (parte de 10) | 13: prueba de API con servidor real y dos sesiones HTTP simultáneas → `[201, 409]`, existencia 0, una venta y un movimiento; además 20 ventas concurrentes sobre 5 pares en el caso de uso. 12: prueba unitaria y de API de 2 modelos (existencias, folio `V-`, `origen` Mostrador, total con precios del servidor, un movimiento `Venta` por partida, aparece en `informes.totalesVentas` y `corteDeCaja`); recorrido real con `npm run dev` (folio `V-000001`, total 899 con `precio: 1` manipulado). **Cerrado el 13**; el 12 se cierra con 11 y 12 |
| La venta aparece en Informes (12) y Movimientos (11) | ⚠️ parcial, no imputable a 10 | Datos y API: `GET /ventas` del admin devuelve la venta; los movimientos `Venta` existen en el repositorio (prueba). K1 y K6 aún no existen: la verificación en pantalla pasa a 11 y 12 (§9, filas de 11 y 12) |
| Nunca existencias negativas ni ventas parciales | ✅ | Descuento atómico dentro de `ejecutarIdempotente` (`registrar-venta.js`); pruebas de M-VE-02 sin cambios (existencias, folio, venta y movimientos), agrupado 2 + 2 que rebasa, concurrencia. Con `npm run dev`: 999 pares → 409 M-VE-02 con modelo y talla en `campos.partidas` |
| El ticket no se pierde ante un error del servidor | ✅ | Código de `punto-de-venta.js` revisado: el ticket solo se vacía tras éxito o venta pendiente. Captura `k3-conflicto-1280` (M-VE-02 real con el ticket conservado); sin red, 5xx y sesión vencida conservan el ticket (A10-14) |
| Proceso: casos de uso con las 7 pruebas pedidas | ✅ | 2 modelos, agrupado, insuficiente sin parciales, folios consecutivos, idempotencia, vendedor en otra sucursal y precio manipulado: todas presentes y en verde |
| Proceso: teclado, 360 y 1280 px | ✅ | Recorrido Playwright del agente (44/44) y capturas a 1280, 360 y 360 al 130 % revisadas: dos columnas, ticket fijo, botón flotante, sin desborde |
| Entregable: `enviarVenta` para 13 | ✅ | `/js/punto-de-venta/enviar-venta.js` = 200; firma y envoltura (`envolverEnviarVenta`) documentadas en el reporte §6 |
| **Fase:** `npm run dev` arranca | ✅ | Simulado en `PUERTO=3123` con variables de entorno temporales (sin `.env`, D-19); salud `ok`; K3 = 200 para el vendedor; sin sesión → 401, como K2 y K4 |
| **Fase:** `npm test` sin errores | ✅ | 350/350 en 3 ejecuciones seguidas (322 antes de 10; 28 nuevas) |
| **Fase:** reporte en el formato acordado | ✅ | `docs/reportes/frontend-10-punto-de-venta.md` con 12 capturas, casos de uso, endpoints, pruebas y firma de `enviarVenta` |
| **Fase:** estándar visual | ✅ con observación | Tema de la §13 y componentes de 03; esqueleto, vacío y error con "Reintentar"; Material Symbols; sin emojis; sin desborde a 360 px. Estilos en línea mínimos (A10-10, D-37) |
| **Reglas:** territorio y dependencias | ✅ | Solo archivos nuevos del módulo `punto-de-venta`, su reporte y sus capturas; ningún archivo existente modificado; sin dependencias nuevas |
| **Reglas:** reglas de negocio solo en el dominio | ✅ | Usa `validarVenta` (F13), `agruparPartidas`, `construirPartidas`, `totalTicket`, `disponiblesConTicket`, `exigir`, `siguienteFolio`, `registrarMovimientos` |
| **Reglas:** todo texto visible sale de la especificación | ✅ con observación | Textos literales de la §8.2 y M-VE-01/02. Extensiones provisionales en D-37 (confirmación de cambio de sucursal, botón flotante, aviso de sesión vencida con el ticket conservado, 404 "No encontramos el modelo <SKU>.") |
| **Reglas:** cambios de contrato registrados | ⚠️ | Códigos de error adicionales sin anotar en `CAMBIOS.md`; los registra 02 junto con D-35 (D-37) |

**Observaciones (no bloquean):**
- O-1: Textos fuera de la especificación, pendientes del equipo humano (D-37). Si se rechaza el 404 del SKU, 10 lo cambia por M-GEN-09.
- O-2: Estilos en línea hasta que 03 publique `.dd-flotante--extendido`, `.dd-columna-fija` y `.dd-desplazable-lg`; después, 10 los reemplaza (D-37).
- O-3: Registro de los códigos de error nuevos por 02 (D-37).
- O-4: La parte de pantalla del criterio 2 y del escenario 12 la cierran 11 (K6) y 12 (K1).
- O-5: `/panel/informes` (pantalla inicial del admin y del encargado) sigue en 404 hasta que 12 entregue.
- O-6: La entrega no está en commit; la sube el equipo humano.

**Escenarios:** 13 cerrado; 12 cumplido en la parte de 10, se cierra con 11 y 12.

**Siguiente paso:** se habilita **11 Traspasos y movimientos**.

### 9.8 Revisión de 11 Traspasos y movimientos (13/12/2026) — APROBADO con observaciones

**Criterios de `agents/frontend/11-traspasos-movimientos.md`:**

| Criterio | Estado | Verificación del orquestador |
|---|---|---|
| Escenario 14 de la §15 | ✅ | Prueba unitaria, prueba de API y recorrido HTTP propio con el servidor real: `T-000001` Don David → Her-Vaz (Don David 8 → 6, En tránsito); vendedor de El Inge → 403; con "Trabajando en" Her-Vaz → 200 Recibido (Her-Vaz 3 → 5); doble recepción → 409; `T-000002` cancelado por el encargado (el vendedor en Her-Vaz → 403) y el par regresa al origen. **Cerrado** |
| Suma de pares en sucursales + en tránsito constante | ✅ | Prueba de invariante del agente (incluye envío rechazado) y medición propia: 11 pares en cada paso (envío, recepción, envío, cancelación) |
| Cada movimiento muestra quién, rol, sucursal base, dónde, destino y quién recibe | ✅ | `GET /movimientos` devuelve `nombre`, `rol`, `sucursalBase`, `sucursal`, `destino`, `recibe`; tarjeta K6 revisada en `k6-360` y `k6-1280` |
| Filtros de Movimientos combinados y en la URL | ✅ | Prueba de API y de página (filtros de la URL preseleccionados); `?tipo=Traspaso&sucursal=Her-Vaz` → 4 registros (coincide por destino); valores desconocidos ignorados; capturas `k6-filtros-1280`/`k6-vacio-1280` |
| Proceso: pruebas pedidas (envío, recepción con talla nueva, cancelación, permisos, doble recepción, destino inactivo) | ✅ | Las 6 presentes y en verde; además concurrencia de envíos |
| Proceso: carga, vacío y error; 360 y 1280 px | ✅ | Esqueleto, vacío ("Aún no hay traspasos." / "No hay movimientos con ese filtro.") y error M-GEN-05 con "Reintentar"; 15 capturas revisadas, sin desborde a 360 px ni al 130 % |
| Proceso: K6 muestra registros de Inventario, Apartados y Punto de venta | ✅ | Prueba unitaria con los cuatro orígenes; captura `k6-360` con "Venta en mostrador" (escenario 12) |
| Solo lectura en K6 | ✅ | Sin botones de edición; `POST /movimientos` → 404; el módulo solo exporta la consulta |
| **Fase:** `npm run dev` arranca | ✅ | Simulado en `PUERTO=3127` con variables de entorno temporales (sin `.env`, D-19); salud `ok`; K5 sin sesión → 401 |
| **Fase:** `npm test` sin errores | ✅ | 377/377 en 3 ejecuciones seguidas (350 antes; 27 nuevas) |
| **Fase:** reporte en el formato acordado | ✅ | `docs/reportes/frontend-11-traspasos-movimientos.md` con 15 capturas, casos de uso, endpoints y pruebas |
| **Fase:** estándar visual | ✅ con observación | Tema §13, componentes de 03, insignias por estado (§7.2) y por tipo (§7.3), Material Symbols, sin emojis. Ver O-3 |
| **Reglas:** territorio y dependencias | ✅ | Solo archivos nuevos en `traspasos` y `movimientos`, su reporte y sus capturas; 0 archivos existentes modificados; sin dependencias nuevas; sin estilos ni scripts en línea |
| **Reglas:** reglas de negocio solo en el dominio | ⚠️ no imputable | Usa `F9`, `puedeRecibir`, `puedeCancelar`, `firma`, `exigir`, `registrarMovimiento`, `siguienteFolio`. Dos parches locales (`validarNuevoEnvio` para M-TR-05 y `exigirEnTransito` con el texto del 409) cubren huecos del dominio; los corrige 02 (D-39) |
| **Reglas:** todo texto visible sale de la especificación | ✅ con observación | Textos literales de K5, K6, F9 y M-TR-01…05. Textos propios A11-9 y el 409 (A11-1), provisionales (D-39) |
| **Reglas:** cambios de contrato registrados | ⚠️ | El texto del 409 difiere de `api.md` (M-TR-06); lo registra 02 (D-39) |

**Observaciones (no bloquean):**
- O-1: El texto del 409 ("Este traspaso ya fue …") es provisional. 02 alinea M-TR-06, `api.md` y `CAMBIOS.md` (D-39).
- O-2: Encargo menor a 02: F9 debe responder M-TR-05 en `pares.maximo`. Después, 11 quita `validarNuevoEnvio`/`validarF9` y su `exigirEnTransito` local (D-39).
- O-3: A 1280 px, en la rejilla de dos columnas, el marcador "Selecciona destino" se corta. En `k5-enviado-1280`, la tarjeta nueva se ve sobre el contador "n en tránsito" durante su animación de entrada; en reposo se ve bien (`k5-admin-1280`). Si QA (14) lo reporta, 11 lo ajusta.
- O-4: Textos A11-9 pendientes del equipo humano.
- O-5: La entrega no está en commit; la sube el equipo humano.

**Escenarios:** 14 y 16 cerrados; 12 cumplido en K6 (10 y 11), se cierra con 12 (K1).

**Siguiente paso:** se habilita **12 Dashboard (Informes)**.

### 9.9 Revisión de 12 Dashboard (Informes) (13/12/2026) — APROBADO con observaciones

**Criterios de `agents/frontend/12-dashboard.md`:**

| Criterio | Estado | Verificación del orquestador |
|---|---|---|
| Escenario 8 de la §15 (corte de caja) | ✅ | Prueba unitaria, prueba de API y recorrido HTTP propio con el servidor real. `AP-000001` ($1,199) con anticipo de $180: "Productos en apartado" = 1 y "Dinero vendido hoy" no cambia. La entrega cobra solo el saldo (`V-000003` $1,019). En el corte aparecen "Venta · Efectivo" y "Anticipo · Transferencia". **Cerrado** |
| Escenario 18 de la §15 (CSV y PDF) | ✅ | CSV de 30 días por HTTP: `text/csv; charset=utf-8`, `Content-Disposition` con `reporte-ventas-2026-12-13.csv`, BOM, `\r\n` y acentos correctos. En la captura `k1-impresion` el PDF solo muestra el encabezado "Zapatería Don David — Reporte de ventas", la línea, los totales y el ranking, sin barra ni controles. **Cerrado** (QA lo repite en e2e) |
| Ninguna gráfica en la pantalla | ✅ | Todo son tablas y listas; prueba de página y capturas. El ícono `bar_chart` del título es un ícono, no una gráfica |
| Los totales cuadran (corte = ventas del día + anticipos del día) | ✅ | Medición propia: $2,997 = $2,817 + $180; prueba de invariante del agente; captura `k1-admin-1280` ($27,900 = $27,435 + $465) |
| El encargado nunca ve datos de otra sucursal | ✅ | Encargado en Don David con una venta en Her-Vaz el mismo día: ni el resumen (corte, ventas del día y stock crítico) ni el CSV contienen Her-Vaz; pruebas unitarias, de API y de página |
| Proceso: pruebas con reloj fijo (hoy/ayer, anticipo, apartado vencido, stock con 0 y 4 pares, encargado, empate) | ✅ | Todas presentes y en verde, incluido el borde de medianoche en México |
| Proceso: carga, vacío, error; tablas como tarjetas en celular; impresión | ✅ | Capturas `k1-cargando`, `k1-vacio`, `k1-error` (M-GEN-05 con "Reintentar"), `k1-admin-360` (tarjetas, sin desborde) e `k1-impresion` |
| Reporte: indicadores definidos para backend/07 | ✅ | §5 del reporte, con una consulta del puerto por indicador y el invariante del corte |
| **Fase:** `npm run dev` arranca | ✅ | Simulado; `/` → 200; K1 y `/api/v1/informes/resumen` sin sesión → 401 |
| **Fase:** `npm test` sin errores | ✅ | 398/398 (377 antes; 21 nuevas) |
| **Fase:** reporte en el formato acordado | ✅ | `docs/reportes/frontend-12-dashboard.md` con 12 capturas, casos de uso, endpoints, ejemplo de CSV, definiciones y pruebas |
| **Fase:** estándar visual | ✅ con observación | Tema de la §13, componentes de 03, Material Symbols, sin emojis. Ver O-2 |
| **Reglas:** territorio y dependencias | ✅ | Solo archivos nuevos en `informes`, su reporte y sus capturas; 0 archivos existentes modificados; sin dependencias nuevas |
| **Reglas:** reglas de negocio solo en el dominio | ✅ | Usa `rangoPeriodo`, `leerPeriodo`, `exigirPantalla`, `revisarVencimientos` y `RepositorioInformes`; la vista no calcula |
| **Reglas:** todo texto visible sale de la especificación | ✅ con observación | Textos literales de K1 y de la definición del agente. Los de A12-10 son provisionales (D-41) |
| **Reglas:** cambios de contrato registrados | ⚠️ | Campos adicionales que no rompen nada (`generado`, `fecha`, `linea`, `desde`, `hasta`); los registra 02 (D-41d) |

**Observaciones (no bloquean):**
- O-1: A12-6. Los periodos de 7 y 30 días son días calendario completos, según `rangoPeriodo` del dominio. Falta la confirmación del equipo humano (D-41).
- O-2: El bloque `<style media="print">` y los dos `style` en línea son temporales. Se quitan cuando 05 oculte la barra al imprimir (D-41a) y 03 publique sus clases (D-41b).
- O-3: 02 registra las extensiones de la API (D-41d).
- O-4: Los textos de A12-10 están pendientes del equipo humano.
- O-5: La entrega no está en commit; la sube el equipo humano.

**Escenarios:** 8, 12 y 18 cerrados. Con esto, todos los escenarios de la fase 4 tienen responsable cerrado.

**Siguiente paso:** se cierra la fase 4 cuando 05 termine la verificación final de enlaces (D-41c). **13 Sincronización local** queda habilitado si el equipo humano confirma que 07 Apartados está aprobado.

### 9.10 Revisión de 13 Sincronización local (13/12/2026) — RECHAZADO, corrección acotada

**Verificación propia del orquestador:**
- `npm test`: 411/411.
- `npm run dev`: arranca en modo simulado. `/` → 200; `/sw.js` y `/js/sincronizacion/indicador.js` se sirven como JavaScript; `/panel/sin-conexion` sin sesión → 401; `POST /api/v1/sincronizacion` sin sesión → 401 `no_autenticado`. El servidor sigue vivo a los 30 s; el "app crashed" de nodemon solo aparece al detenerlo con `timeout`.
- `node pruebas/api/sincronizacion/navegador-sin-conexion.mjs`: 24/24 con Chrome (1280 y 360 px).
- Diagnóstico de fuentes con Playwright: sin SW cargan Montserrat y Material Symbols. Con la página controlada, `cargadas: []` y `requestfailed` en las dos hojas de `fonts.googleapis.com` (`net::ERR_FAILED`). La CSP de `/sw.js` incluye `connect-src 'self'`.

**Criterios de `agents/frontend/13-sincronizacion-local.md`:**

| Criterio | Estado | Verificación |
|---|---|---|
| Escenario 19 de la §15 | ✅ | En navegador: venta sin red con `V-PEND-1`, sincronización única con el folio definitivo y conflicto por existencia. Por API: reenvío y dos reenvíos simultáneos dejan una sola venta |
| Ninguna operación se aplica dos veces aunque se reenvíe | ✅ | Pruebas unitarias, de API en paralelo y en navegador; el servidor usa el mismo caso de uso con `ejecutarIdempotente` |
| Los errores de validación nunca se encolan; solo los de red | ✅ | `esFallaDeRed` descarta todo error con estado HTTP; los 4xx y 5xx llegan a la pantalla |
| El sitio público no queda bajo el Service Worker | ✅ | Alcance `/panel/`; en `/catalogo` no hay controlador (Playwright) |
| Proceso: caso de uso y endpoint con pruebas (lote mixto, reenvío, existencia insuficiente, usuario distinto) | ✅ | 8 unitarias y 5 de API |
| Proceso: cola, envoltorio y sincronizador conectados a K3 y K4 | ✅ con observación | K3 con `envolverEnviarVenta`; K4 con una envoltura de `fetch` temporal (D-44c) |
| Proceso: SW y página "Sin conexión" | ❌ | Funcionan sin red, pero **rompen las fuentes con red** (C-1) |
| Proceso: prueba con Playwright sin conexión | ✅ con observación | 24/24, pero no comprueba las fuentes. Por eso no detectó el defecto (C-2) |
| Reporte: tabla del flujo, archivos, endpoint, pruebas y limitaciones | ✅ con observación | Completo, pero §4 atribuye los íconos rotos al entorno (C-3) |
| **Fase:** `npm run dev` arranca | ✅ | — |
| **Fase:** `npm test` sin errores | ✅ | 411/411 (398 antes; 13 nuevas) |
| **Fase:** reporte en el formato acordado | ✅ | `docs/reportes/frontend-13-sincronizacion-local.md` + 14 capturas |
| **Fase:** estándar visual en celular y escritorio | ❌ | Íconos como texto y sin Montserrat en todo el panel controlado por el SW (capturas de 13 frente a las de 10) |
| **Reglas:** territorio, dependencias, CSP sin scripts en línea | ✅ | Solo archivos nuevos en su territorio (D-08); sin dependencias; script externo; sin `style` ni `onclick` |
| **Reglas:** reglas de negocio solo en el dominio | ✅ | El apartado optimista usa `aplicarAnticipo`, `extenderPlazo` y `accionesPermitidas` del dominio |
| **Reglas:** todo texto visible sale de la especificación | ⚠️ | Hay textos provisionales (D-44) |

**Encargo de corrección** (en este orden):

- **C-0 · 02 Arquitecto (D-43).**
  - En `directivasCsp` de `src/app.js`, `connectSrc` pasa a `["'self'", 'https://fonts.googleapis.com', 'https://fonts.gstatic.com']`.
  - Agregar una prueba en `pruebas/api/arquitectura/` que lea el encabezado CSP de `/sw.js` y compruebe esos dos orígenes en `connect-src`.
  - Anotar el cambio en `docs/contratos/CAMBIOS.md`.
- **C-1 · 13: el SW nunca debe empeorar el caso con red.**
  - Con C-0 aplicado, comprobar que la precarga de `FUENTES_CSS` se completa y que las fuentes cargan en una página controlada.
  - En `cachePrimero` de `sw.js`, si una petición a otro origen no está en caché y el `fetch` del worker falla, debe responder con el resultado de un segundo intento (`fetch(request)` sin modificar), no con `Response.error()`. Si también falla, entonces sí con error.
  - Cuidar las peticiones `no-cors` de las hojas (`<link>` sin `crossorigin`): guardar la respuesta opaca o la `cors`, pero que la página la acepte.
- **C-2 · 13: prueba que detecte el defecto.** En `navegador-sin-conexion.mjs`, en cada ancho:
  - con red y página controlada: `document.fonts.check('24px "Material Symbols Rounded"')` es `true`, Montserrat aparece entre las fuentes `loaded` y no hay `requestfailed` hacia `fonts.googleapis.com` ni `fonts.gstatic.com`;
  - sin red, tras `reload()` de K3: Material Symbols sigue cargada (desde la caché del SW).
  - Repetir las 14 capturas con `--capturas`: los íconos deben verse como íconos.
- **C-3 · 13: reporte.** Corregir §4 (la causa de los íconos rotos era el SW y no el entorno), agregar las comprobaciones de fuentes al conteo y anotar la corrección en una sección "Corrección (D-42)". `npm test` y la prueba de Playwright deben seguir sin errores.

**Observaciones (no bloquean; dueños en D-44):**
- O-1: doble toast en K4 sin red (07).
- O-2: el aviso ámbar de K3 sigue en pantalla después de sincronizar (10).
- O-3: la envoltura de `fetch` de K4 es temporal (07 y 13).
- O-4: textos provisionales.
- O-5: registros de contrato (02 y 05).
- O-6: la prueba de Playwright pasa a `pruebas/e2e/` (14).
- O-7: en desarrollo, el SW sirve `/js/**` primero desde la caché. Tras editar código del panel, hay que recargar dos veces o usar "Update on reload" en DevTools. Avisar al equipo.
- O-8: la entrega no está en commit; la sube el equipo humano.

**Escenario 19:** cumplido en lo funcional. Se cierra cuando se apruebe la corrección.

**Siguiente paso (cumplido, ver §9.11):** primero 02 aplica C-0; después 13 aplica C-1 a C-3 y vuelve a entregar. La fase 6 (14 QA) no inicia hasta que 13 quede aprobado y se cierre la fase 4 (D-41c).

### 9.11 Revisión de 13 Sincronización local, segunda entrega (13/12/2026) — APROBADO con observaciones

**Verificación propia del orquestador:**
- `npm test`: 412/412. Son 411 más la prueba de CSP de 02; las de 13 siguen pasando.
- `npm run dev`: arranca en modo simulado. `/` → 200. `/sw.js` y `/js/sincronizacion/indicador.js` → 200 como JavaScript. La CSP de `/sw.js` trae `connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com`. `/panel/sin-conexion` sin sesión → 401 y `POST /api/v1/sincronizacion` sin sesión → 401. El "app crashed" de nodemon aparece solo al detenerlo con `timeout`.
- `node pruebas/api/sincronizacion/navegador-sin-conexion.mjs`: 26/26 (13 a 1280 px y 13 a 360 px) y 0 errores de consola.
- Suite de QA `npx playwright test e19 e23 visual-recorrido`: 27/27 en escritorio y celular. Antes fallaban 12 por D-002.
- Capturas de 13 (`docs/reportes/capturas/frontend-13/`): íconos y Montserrat correctos con red y sin red (K3 y K4 sin conexión, cola en 360 px).
- Alcance de los cambios: 13 solo tocó `sw.js` y `navegador-sin-conexion.mjs`, más su reporte, sus capturas y la línea `Estado` de D-002 por encargo. 02 solo tocó `src/app.js`, su prueba y `CAMBIOS.md`. Ambos dentro de su territorio.

**Criterios de `agents/frontend/13-sincronizacion-local.md`:**

| Criterio | Estado | Verificación |
|---|---|---|
| Escenario 19 de la §15 | ✅ | Prueba de 13 (26/26) y `e19` de QA en ambos tamaños |
| Ninguna operación se aplica dos veces aunque se reenvíe | ✅ | Sin cambios en cola ni endpoint; pruebas unitarias, de API y de navegador siguen pasando |
| Los errores de validación nunca se encolan; solo los de red | ✅ | Sin cambios; pruebas de 13 pasan |
| El sitio público no queda bajo el Service Worker | ✅ | Alcance `/panel/`; `e19` de QA lo comprueba |

**Encargo de corrección (§9.10):**

| Encargo | Estado | Verificación |
|---|---|---|
| C-0 (02) | ✅ | CSP con los dos orígenes; prueba de la CSP de `/sw.js`; entrada en `CAMBIOS.md` |
| C-1 (13) | ✅ | Manejador `fuentes()`: copia por URL con `ignoreVary`, segundo intento de red antes del error, y respuestas opacas solo para peticiones `no-cors`. `cachePrimero` queda solo para estáticos propios. La precarga de `FUENTES_CSS` se completa: la prueba comprueba las 2 hojas en caché |
| C-2 (13) | ✅ | Con red y página controlada: Material Symbols y Montserrat cargadas, sin `requestfailed` a Google Fonts. Sin red, tras recargar K3, ambas siguen cargadas. 16 capturas, las 14 anteriores más 2 nuevas |
| C-3 (13) | ✅ con observación | §4 corregida (tachada y explicada) y conteo actualizado; la sección se llama "Correcciones" por instrucción del equipo (D-46a) |

**Criterios de fase:**

| Criterio | Estado |
|---|---|
| `npm run dev` arranca | ✅ |
| `npm test` sin errores | ✅ 412/412 |
| Reporte en el formato acordado | ✅ |
| Estándar visual en celular y escritorio | ✅ Antes fallaba (D-42); ahora el panel controlado por el SW conserva tema, Montserrat e íconos |

**Observaciones (no bloquean):**
- O-1 a O-7 de §9.10 siguen vigentes. En `k4-confirmar-sin-conexion-360` se ve el doble toast (O-1, dueño 07).
- O-8 (D-46b): el commit `5514eb7` mezcla los cambios de 02 y 13. El reporte de 13 y el estado de D-002 siguen sin commit.
- D-002 queda "Corregido". Solo QA lo marca "Verificado".

**Escenario 19:** cerrado. **Fase 5:** cerrada.

**Siguiente paso:**
1. 05 hace la verificación final de enlaces para cerrar la fase 4 (D-41c).
2. 04 aplica C-1 a C-3 de §9.4; eso corrige también D-003, D-004 y D-005 de QA.
3. 08 corrige D-001 y 11 corrige D-006 (defectos de QA).
4. 14 verifica las correcciones y repite la suite completa. Después el orquestador revisa la entrega de 14.

### 9.12 Etapa B: fase 1 del backend (14/12/2026) — efecto en archivos del frontend

Registrado por `backend/01`. El detalle está en `docs/plan-backend.md` §11 y en `docs/decisiones.md` (DB-15 a DB-20).

| Archivo del frontend | Qué pasó | Qué falta (dueño) |
|---|---|---|
| `package.json`, `package-lock.json` (02) | backend/02 agregó `pg` y `connect-pg-simple` (DB-13) y los scripts `db:migrar`, `db:sembrar`, `db:reiniciar`, `test:contratos:postgres` y `test:infra:postgres`. Lo autorizó backend/01 según §5.1 (DB-16) | Registro en `docs/contratos/CAMBIOS.md` (01) y visto bueno de 02 (SC-01) |
| `pruebas/contratos/postgres.test.js` (02, `pruebas/contratos/**`) | Lo creó backend/02, como indica README §5. Sin `DATABASE_URL_PRUEBAS` se omite; `npm test` da 414 pasan y 1 omitida | Confirmación de 02 (SC-02) |
| `src/configuracion/contenedor.js` (02) | Sin cambios | Exponer `almacenLimites: infra.almacenLimites ?? null` para el limitador persistente (SC-08, DB-17) |
| `.env.example` (02 → backend/11, §5.1) | Sin cambios todavía | backend/02 agrega `DATABASE_URL_PRUEBAS=` (comentada y sin valor) por autorización puntual (DB-19) |

`src/dominio`, `src/aplicacion` y `src/presentacion` no cambiaron. Las pruebas del frontend siguen en verde.

