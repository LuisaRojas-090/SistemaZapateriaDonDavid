# Especificación funcional — Zapatería Don David

> **Fuente única de verdad para todos los agentes.** Este archivo traduce el documento `docs/Equipo5_GTI174.pdf` a requisitos verificables: pantallas, formularios, reglas, permisos, mensajes, API y escenarios de aceptación. Si un agente encuentra una contradicción entre este archivo y su propio encargo, **gana este archivo** y el agente lo reporta al orquestador.
>
> Recursos: `recursos/logo-don-david.png` (logo oficial) y `docs/datos-semilla.json` (datos iniciales).

---

## 1. Visión de la construcción

Se construirá desde cero una aplicación web **completamente funcional** para la Zapatería Don David con dos caras:

1. **Sitio público (clientes):** portada, catálogo con disponibilidad por sucursal, detalle del modelo donde el cliente elige sucursal y talla, apartado con anticipo que termina en WhatsApp, y consulta de sus apartados.
2. **Panel del personal:** informes y corte de caja, inventario multisucursal, punto de venta, apartados, traspasos, bitácora de movimientos, clientes, empleados y sucursales, con permisos por rol.

La construcción se hace en dos etapas, igual que el equipo de agentes:

| Etapa | Equipo | Resultado |
|---|---|---|
| A | Frontend (agentes `frontend/01` a `frontend/14`) | Aplicación completa con **datos simulados** persistidos en un archivo JSON local. Todas las pantallas y reglas funcionan. |
| B | Backend (agentes `backend/01` a `backend/11`) | Persistencia real en **PostgreSQL**, seguridad, sincronización, pruebas y despliegue. |
| C | Frontend (`frontend/15` integrador) | Se cambia el modo de datos a PostgreSQL en el punto único y se verifica todo de punta a punta. |

**Aclaración sobre el documento:** la sección 1.4 del documento deja el servidor central "para una siguiente etapa", pero las secciones 2.3 a 2.6 definen la arquitectura con servidor. Esta construcción **sí incluye** el servidor Express, PostgreSQL y la sincronización, porque el objetivo es una aplicación 100 % funcional.

---

## 2. Stack y dependencias aprobadas

Tomado de las secciones 2.3 a 2.6 del documento, más las piezas visuales del módulo 12.

| Uso | Tecnología | Notas |
|---|---|---|
| Servidor web y API | **Node.js 20 LTS + Express 4** | Un solo proceso sirve las páginas y la API `/api/v1`. Módulos ES (`"type": "module"`). |
| Vistas | **EJS + HTML5** | Renderizado en el servidor; JavaScript del navegador solo para interacción. |
| Estilos | **Bootstrap 5.3** (instalado con npm y servido desde `/vendor`, sin CDN) | Tema propio con variables CSS (sección 13). |
| Animaciones | **Animate.css** (npm, servido desde `/vendor`) | Solo entradas de modales, toasts y paneles. |
| Tipografía e íconos | **Google Fonts: Montserrat** y **Material Symbols Rounded** | Se cargan de Google Fonts y el Service Worker los guarda en caché. |
| Base de datos | **PostgreSQL 16** con **node-postgres (`pg`)** | Etapa B. Consultas parametrizadas, transacciones. |
| Contraseñas | **bcrypt** (costo 12) | Desde la etapa A. |
| Sesiones | **express-session** | Etapa A: almacén en memoria. Etapa B: **connect-pg-simple**. |

**Dependencias adicionales aprobadas** (no están en el documento pero se autorizan aquí para cumplir los requisitos): `connect-pg-simple` (sesiones en PostgreSQL), `helmet` (cabeceras de seguridad), `express-rate-limit` (límites de peticiones), `multer` (subida de fotos), `dotenv` (variables de entorno). Desarrollo: `nodemon`, `supertest`, `@playwright/test`. Las pruebas unitarias usan el ejecutor nativo `node --test`.

**Cualquier otra dependencia requiere aprobación explícita del orquestador.** Prohibido: frameworks de frontend (React, Vue…), Tailwind, ORMs, librerías de gráficas, pasarelas de pago y facturación.

---

## 3. Arquitectura y estructura del proyecto

Arquitectura cliente-servidor por capas (documento 2.3):

```
Navegador ──HTTP──▶ Express (páginas EJS + API /api/v1) ──▶ Casos de uso ──▶ Puertos ──▶ Repositorios (simulado | PostgreSQL)
     │                                                                                          ▲
     └── Service Worker + cola local (sincronización sin conexión) ──POST /api/v1/sincronizacion┘
```

### 3.1 Estructura de carpetas

```
zapateria-don-david/
├── package.json
├── .env.example
├── src/
│   ├── servidor.js                      # arranque
│   ├── app.js                           # ensamble de Express
│   ├── configuracion/
│   │   ├── entorno.js                   # lee variables de entorno
│   │   └── contenedor.js                # PUNTO ÚNICO: elige repositorios simulados o PostgreSQL
│   ├── dominio/                         # puro, sin dependencias; también se sirve al navegador
│   │   ├── entidades/                   # una por concepto, con normalizador
│   │   ├── reglas-campos/               # reglas de campos por formulario
│   │   ├── reglas-negocio/              # cálculos y políticas (anticipo, plazos, bloqueo…)
│   │   ├── permisos.js                  # matriz de permisos por rol
│   │   └── errores.js                   # errores de negocio
│   ├── aplicacion/
│   │   ├── puertos/                     # contratos de repositorios (JSDoc)
│   │   ├── comun/                       # registrarMovimiento, unidad de trabajo, reloj, folios
│   │   └── casos-uso/<modulo>/          # un archivo por acción del usuario
│   ├── infraestructura/
│   │   ├── simulado/                    # repositorios en memoria + archivo datos/simulado.json
│   │   └── postgres/                    # repositorios PostgreSQL (etapa B)
│   ├── presentacion/
│   │   ├── middlewares/                 # sesión, guardias, errores → HTTP
│   │   ├── rutas/index.js               # cargador automático de rutas de módulos
│   │   ├── modulos/<modulo>/            # rutas de páginas, rutas API y controladores del módulo
│   │   ├── vistas/                      # EJS: layouts/, parciales/, componentes/, paginas/<modulo>/
│   │   └── publico/                     # css/, js/ (por módulo), img/, sw.js
│   └── seguridad/                       # hash de contraseñas, almacén de sesiones, limitadores
├── db/                                  # etapa B: migraciones/ y semillas/
├── almacen/fotos/                       # fotos subidas (fuera de git)
├── datos/simulado.json                  # persistencia del modo simulado (fuera de git)
├── pruebas/
│   ├── unitarias/                       # dominio y casos de uso
│   ├── contratos/                       # suites que deben pasar simulado Y PostgreSQL
│   ├── api/                             # supertest
│   └── e2e/                             # Playwright
└── docs/                                # contratos publicados por los agentes
```

### 3.2 Punto único de datos

`src/configuracion/contenedor.js` lee `MODO_DATOS` (`simulado` | `postgres`) y entrega a toda la aplicación el mismo objeto `{ repos, unidadDeTrabajo, almacenFotos, reloj }`. **Ninguna pantalla, ruta ni caso de uso importa repositorios directamente.** Cambiar de simulado a PostgreSQL es cambiar una variable de entorno.

### 3.3 Reglas de dependencia

| Capa | Puede importar |
|---|---|
| dominio | nada |
| aplicacion | dominio |
| infraestructura | dominio, aplicacion/puertos |
| presentacion | dominio, aplicacion, configuracion/contenedor |
| seguridad | dominio |

---

## 4. Roles y permisos

| Rol (clave) | Nombre visible | Sucursal | Pantalla inicial |
|---|---|---|---|
| `admin` | Administrador | Todas | Informes |
| `encargado` | Encargado | Una asignada; puede elegir "Trabajando en" | Informes |
| `vendedor` | Vendedor | Una asignada; puede elegir "Trabajando en" | Punto de venta |
| `cliente` | Cliente | — | Catálogo (o la página de donde venía) |

### 4.1 Pantallas del panel por rol

| Pantalla | admin | encargado | vendedor |
|---|:-:|:-:|:-:|
| Informes | ✔ | ✔ (su sucursal) | ✖ |
| Inventario | ✔ | ✔ (su sucursal) | ✖ |
| Punto de venta | ✔ (elige sucursal) | ✔ (su sucursal) | ✔ (su sucursal) |
| Apartados | ✔ (todas) | ✔ (su sucursal) | ✔ (su sucursal) |
| Movimientos | ✔ | ✔ (todas, solo lectura) | ✔ (todas, solo lectura) |
| Traspasos | ✔ | ✔ | ✔ |
| Clientes | ✔ | ✖ | ✖ |
| Empleados | ✔ | ✖ | ✖ |
| Sucursales | ✔ | ✖ | ✖ |

"Su sucursal" = la sucursal de trabajo de la sesión (ver 6.10). El orden del menú es el de esta tabla.

### 4.2 Acciones por rol

| Acción | admin | encargado | vendedor | cliente |
|---|:-:|:-:|:-:|:-:|
| Subir o quitar fotos de producto | ✔ | ✖ | ✖ | ✖ |
| Alta/edición/baja de productos y existencias | ✔ todas las sucursales | ✔ solo su sucursal | ✖ | ✖ |
| Vender en mostrador | ✔ | ✔ | ✔ | ✖ |
| Confirmar apartado, recibir anticipo, entregar | ✔ | ✔ | ✔ | ✖ |
| Extender plazo, cancelar apartado | ✔ | ✔ | ✖ | ✖ |
| Simular vencimiento (solo fuera de producción) | ✔ | ✔ | ✖ | ✖ |
| Enviar traspaso | ✔ desde cualquier sucursal | ✔ desde su sucursal | ✔ desde su sucursal | ✖ |
| Confirmar recepción de traspaso | ✔ | ✔ si su sucursal es el destino | ✔ si su sucursal es el destino | ✖ |
| Cancelar traspaso en tránsito | ✔ | ✔ si su sucursal es el origen | ✔ si su sucursal es el origen | ✖ |
| Crear/activar/desactivar sucursales | ✔ | ✖ | ✖ | ✖ |
| Crear, reasignar, eliminar empleados; contraseñas temporales | ✔ | ✖ | ✖ | ✖ |
| Desbloquear clientes; contraseña temporal de cliente | ✔ | ✖ | ✖ | ✖ |
| Cambiar "Trabajando en" | ✖ | ✔ | ✔ | ✖ |
| Apartar | ✖ | ✖ | ✖ | ✔ (si no está bloqueado) |

Los permisos se validan **en el servidor** (caso de uso) aunque la interfaz oculte el botón.

---

## 5. Modelo de datos (entidades)

Tipos: `texto`, `entero`, `dinero` (entero en centavos en BD; pesos con 2 decimales en pantalla), `fecha` (ISO 8601 UTC), `bool`.

### Sucursal
`id`, `nombre` (único sin distinguir mayúsculas), `principal` (bool, solo una), `activa` (bool), `whatsapp` (10 dígitos, opcional), `creadaEn`.

### Usuario (personal y clientes)
`id`, `usuario` (único global), `nombre`, `rol`, `sucursalId` (personal no admin), `telefono` (clientes), `hashContrasena`, `contrasenaTemporal` (bool), `activo` (bool), `creadoEn`.

### Cliente (datos extra del usuario con rol cliente)
`usuarioId`, `bloqueado` (bool), `bloqueadoDesde`, `motivoBloqueo`, `incumplimientos` (lista de folios), `incumplimientosBase` (entero: cuántos ya no cuentan tras desbloquear).

### Producto (modelo)
`sku` (clave), `nombre`, `marca`, `categoria`, `genero`, `material`, `precio` (dinero), `descripcion`, `tallas` (lista ordenada de todas las tallas registradas en cualquier sucursal), `fotos` (4 ranuras: 0 principal, 1–3 vistas), `masVendidoSemilla` (bool), `creadoEn`, `actualizadoEn`.

### Existencia
`sku`, `sucursalId`, `talla` (entero 18–35), `pares` (entero ≥ 0). Clave: (sku, sucursal, talla). Una fila con 0 pares conserva la talla en la lista del modelo.

### Venta
`folio` (`V-000001`), `sucursalId`, `usuarioId`, `formaPago` (`Efectivo` | `Tarjeta de débito` | `Tarjeta de crédito` | `Transferencia`), `origen` (`Mostrador` | `Apartado`), `apartadoFolio` (si aplica), `total`, `fecha`, `partidas[]` (`sku`, `nombre`, `talla`, `pares`, `precioUnitario`, `subtotal`), `idOperacion` (UUID para sincronización).

### Anticipo (ingreso de caja)
`id`, `apartadoFolio`, `sucursalId`, `usuarioId`, `monto`, `formaPago`, `fecha`.

### Apartado
`folio` (`AP-000001`), `clienteId`, `sku`, `nombre`, `talla`, `pares` (1–5), `sucursalId`, `total`, `anticipoSugerido`, `anticipoPagado` (0 si no hay), `estado`, `fechaSolicitud`, `fechaLimite`, `extendido` (bool), `paresSeparados` (bool), `cuentaIncumplimiento` (bool), `ventaFolio`, `historial[]` (fecha, usuario, acción).

### Traspaso
`folio` (`T-000001`), `origenId`, `destinoId`, `sku`, `nombre`, `talla`, `pares`, `nota`, `paraUsuarioId` (opcional), `estado` (`En tránsito` | `Recibido` | `Cancelado`), `envio`, `recepcion`, `cancelacion` (cada uno: usuario, nombre, sucursal base, fecha).

### Movimiento (bitácora, solo inserción)
`id`, `fecha`, `tipo` (`Entrada` | `Salida` | `Venta` | `Traspaso` | `Apartado`), `usuarioId`, `usuario`, `nombre`, `rol`, `sucursalBase`, `sucursalId` (dónde), `destinoId`, `recibe`, `sku`, `nombreProducto`, `talla`, `pares`, `motivo`.

### Operación sincronizada
`idOperacion` (UUID), `tipo`, `usuarioId`, `recibidaEn`, `resultado` (`aplicada` | `rechazada`), `detalle`.

---

## 6. Reglas de negocio

Los valores configurables están en `docs/datos-semilla.json → configuracion` y se exponen desde `src/dominio/reglas-negocio/configuracion.js`.

6.1 **Anticipo sugerido** = `redondear(precio × pares × 15 %)` al peso. **Anticipo mínimo** = `techo(total × 10 %)`. Un anticipo menor al mínimo se rechaza con el mensaje M-AP-03. El anticipo no puede ser mayor que el total.

6.2 **Plazo:** fecha límite = fecha de solicitud + 30 días. "Extender plazo" suma 30 días **una sola vez** (máximo 60 días en total).

6.3 **Separación:** al registrar el anticipo, si los pares aún no están separados, se descuentan de la existencia de esa sucursal y talla (si no alcanza: M-AP-04). Se registra movimiento `Salida` con motivo `Apartado AP-x`.

6.4 **Entrega (recogido):** se cobra el saldo = total − anticipo pagado, con forma de pago elegida. Se crea una venta con `origen = Apartado`, una partida por los pares y `precioUnitario = saldo / pares`. Si los pares no estaban separados, se descuentan en ese momento (si no alcanza: M-AP-05). Movimiento `Venta` con motivo `Apartado recogido AP-x`.

6.5 **Cancelación:** si los pares estaban separados regresan al inventario (movimiento `Entrada`, motivo `Apartado cancelado AP-x`). Cancelar a tiempo no cuenta como incumplimiento.

6.6 **Vencimiento:** un apartado en `Registrada`, `WhatsApp abierto`, `Confirmada` o `Apartado` cuya fecha límite ya pasó pasa a `Vencido`. Solo los que estaban en `Confirmada` o `Apartado` cuentan como incumplimiento (una vez por folio). Si tenía pares separados regresan al inventario (movimiento `Entrada`, motivo `Apartado vencido AP-x`). La revisión se ejecuta al iniciar el servidor, cada hora y antes de leer apartados o clientes.

6.7 **Bloqueo:** cuando `incumplimientos − incumplimientosBase ≥ 2` el cliente queda bloqueado con motivo `2 apartados vencidos sin recoger (AP-x, AP-y)`. Al desbloquear: `incumplimientosBase = incumplimientos.length`, motivo vacío; el historial se conserva.

6.8 **Solicitud duplicada:** si el cliente ya tiene un apartado vivo (`Registrada`, `WhatsApp abierto`, `Confirmada`, `Apartado`) del mismo SKU, talla y sucursal, no se crea otro: se muestra el existente con el título "Ya tenías esta solicitud".

6.9 **Disponibilidad pública:** solo cuentan sucursales **activas**. Un modelo está "Disponible" si alguna sucursal activa tiene al menos un par de alguna talla; si no, "Agotado".

6.10 **Sucursal de trabajo:** al iniciar sesión es la sucursal asignada. Encargado y vendedor pueden cambiarla en "Trabajando en" (lista de sucursales activas más la actual). Todas sus operaciones, consultas filtradas e informes usan la sucursal de trabajo. El admin trabaja con "Todas las sucursales".

6.11 **Traspasos:** al enviar, los pares se descuentan del origen y el traspaso queda `En tránsito`; al confirmar la recepción se suman al destino; al cancelar regresan al origen. Origen ≠ destino; los pares no pueden superar la existencia del origen. El destino debe estar activo.

6.12 **Stock crítico:** un modelo en una sucursal con entre 1 y 3 pares en total.

6.13 **Más vendidos:** los 3 modelos con más pares vendidos en los últimos 30 días (todas las sucursales). Si hay menos de 3 con ventas, se completan con los marcados `masVendidoSemilla`.

6.14 **Producto en varias sucursales:** al dar de alta se marcan una o varias sucursales y se capturan pares por talla en cada una. Al **agregar** un SKU que ya existe, los pares se **suman** (previa confirmación). Al **editar**, las cantidades **reemplazan** las anteriores y las sucursales desmarcadas pierden sus pares. Cada diferencia por talla genera un movimiento (`Entrada`/`Salida`) con motivo `Alta / entrada de mercancía`, `Ajuste desde edición` o `Baja en sucursal (desde edición)`.

6.15 **Baja de producto ("Eliminar"):** pone en 0 los pares del modelo en todas las sucursales que el usuario puede manejar (movimientos `Salida`, motivo `Baja de producto`). El modelo permanece en el catálogo como agotado.

6.16 **Sucursal inactiva:** no aparece para apartar, ni en la disponibilidad pública, ni como destino de traspaso, ni para asignar empleados nuevos. La sucursal principal no se puede desactivar.

6.17 **Fotos:** hasta 4 por modelo (ranura 0 = principal). Solo el administrador. El navegador reduce la imagen a un máximo de 800 px por lado y la convierte a JPEG calidad 0.8 antes de subirla; el servidor acepta JPEG/PNG/WebP de hasta 2 MB.

6.18 **Folios consecutivos** globales por tipo con 6 dígitos (`V-000001`, `AP-000001`, `T-000001`). Las ventas hechas sin conexión usan un folio provisional `V-PEND-<n>` hasta que el servidor asigna el definitivo.

6.19 **Contraseñas:** mínimo 6 caracteres, guardadas con bcrypt. Las contraseñas temporales (empleado nuevo, restablecimiento) tienen 8 caracteres alfanuméricos, se muestran **una sola vez** y obligan a cambiar la contraseña al iniciar sesión.

6.20 **Sesión:** expira tras 30 minutos sin actividad (renovación en cada petición). Al iniciar sesión se regenera el identificador de sesión.

6.21 **Bitácora:** toda operación que cambie existencias, apartados o traspasos escribe al menos un movimiento con quién la hizo (usuario, nombre, rol, sucursal base: "Todas" para admin), dónde y, si aplica, destino y quién recibe. Además: `Apartado` — "Confirmó el apartado AP-x (cliente u)", "Recibió anticipo de $X del apartado AP-x (cliente u)", "Entregó al cliente el apartado AP-x (cliente u)", "Extendió el plazo del apartado AP-x (cliente u)", "Canceló el apartado AP-x (cliente u)". `Traspaso` — "Envío T-x: sale de O hacia D", "Recepción T-x: llegó a D desde O", "Cancelación T-x: regresan a O". Venta en mostrador — tipo `Venta`, motivo "Venta en mostrador", uno por partida.

---

## 7. Estados

### 7.1 Apartado

| Estado | Color | Acciones disponibles (panel) |
|---|---|---|
| Registrada | gris | Confirmar · Anticipo recibido · Marcar recogido · Extender* · Cancelar* |
| WhatsApp abierto | gris | igual que Registrada |
| Confirmada | azul | Anticipo recibido · Marcar recogido · Extender* · Cancelar* |
| Apartado | verde | Marcar recogido · Extender* · Cancelar* |
| Recogido | verde oscuro | — |
| Cancelado | rojo | — |
| Vencido | rojo | — |

\* solo admin y encargado; "Extender" solo si no se ha extendido. "Vencer (simulación)" solo admin/encargado y solo si `NODE_ENV ≠ production`.

Transiciones: Registrada → WhatsApp abierto (el cliente abre WhatsApp) → Confirmada → Apartado → Recogido. Desde cualquier estado vivo: Cancelado o Vencido. "Anticipo recibido" puede aplicarse desde Registrada/WhatsApp abierto/Confirmada y deja el estado en Apartado. "Marcar recogido" puede aplicarse desde cualquier estado vivo.

### 7.2 Traspaso
`En tránsito` (ámbar) → `Recibido` (verde) o `Cancelado` (rojo).

### 7.3 Movimiento — colores por tipo
Entrada verde · Salida rojo · Venta dorado · Traspaso azul · Apartado gris.

---

## 8. Pantallas

Cada pantalla debe tener **estado de carga** (esqueleto), **estado vacío** (ícono, título, texto y acción) y **estado de error** (mensaje y botón "Reintentar"), además de su versión de celular. Todas las fechas en formato `dd/mm/aaaa` y hora `hh:mm` (es-MX); dinero `$1,299` (sin decimales si son ,00; con 2 decimales si los hay).

### 8.1 Público

**P1. Portada — `/`** (público)
- Franja principal azul marino: título "Botas, guaraches y calzado de trabajo", texto "Consulta modelos, tallas y disponibilidad por sucursal, y aparta con anticipo.", buscador (envía a `/catalogo?buscar=…`) y chips de categorías (enlace a `/catalogo?cat=…`).
- "Más vendidos": carrusel horizontal con desplazamiento por toque de las tarjetas de producto (6.13) y enlace "Ver todo".
- "Sugerencias": 4 modelos disponibles que no son más vendidos.
- Pie: "Zapatería Don David · Sin venta en línea".

**P2. Catálogo — `/catalogo`** (público)
- Panel de filtros (columna izquierda en escritorio; pantalla completa con botón "Filtros (n)" en celular, con botón cerrar y "Ver resultados" fijo abajo): Marca, Categoría, Género (casillas con conteo), Talla MX 22–30 (botones conmutables), "Disponible en sucursal (para apartar)" (solo activas), Material, Precio mínimo y máximo, "Solo con existencia", "Solo más vendidos", "Limpiar todo".
- Buscador por modelo, material o SKU; chips de filtros activos removibles; texto "n de m modelos"; orden: Más vendidos (predeterminado), Precio menor a mayor, Precio mayor a menor, Nombre A‑Z.
- Los filtros se reflejan en la URL (`buscar, cat, gen, mat, marca, tal, suc, min, max, solo=1, top=1, ord`) y se restauran al abrirla. Filtro de sucursal + talla: el modelo debe tener esa talla en alguna de las sucursales elegidas.
- Rejilla: 1 columna < 400 px, 2 columnas, 3 en escritorio grande.
- **Tarjeta de producto:** foto principal (o ícono y "Sin imagen"), insignia "Más vendido", botón de información (en táctil) que muestra nombre, material y tallas sobre la foto (en escritorio aparece al pasar el cursor), línea "MARCA · CATEGORÍA · GÉNERO", nombre, precio, insignia "Disponible"/"Agotado" y bloque "Apartar en sucursal" con un chip por sucursal activa con existencia (o "Sin existencia en sucursales"). Tocar un chip abre `/producto/:sku?suc=<sucursal>`; si el catálogo está filtrado por una sola sucursal, ese chip aparece resaltado y el enlace principal de la tarjeta ya lleva esa sucursal.
- Vacío: "Ningún modelo cumple todos los filtros" · "Quita alguno de los filtros activos o límpialos todos." · botón "Limpiar filtros".

**P3. Detalle del producto — `/producto/:sku`** (público; parámetros `suc`, `talla`)
- Enlace "← Catálogo". Galería: imagen grande + 4 miniaturas (Principal, Vista 2–4); al pasar el cursor por la imagen grande se amplía 1.8× siguiendo el puntero.
- Encabezado: "SKU · CATEGORÍA" (+ insignia "Más vendido"), nombre, "Marca · Género · Material", descripción.
- **Paso 1 "Elige la sucursal donde quieres apartar":** una tarjeta-radio por sucursal activa con nombre, insignia ("Talla N disponible" / "Sin talla N" / "Agotado") y "Tallas: 25 · 26 · 27". Las sucursales sin existencia aparecen deshabilitadas.
- **Paso 2 "Talla (MX) en <sucursal>":** botón por cada talla del modelo; las que no hay en la sucursal elegida aparecen tachadas y atenuadas (siguen siendo seleccionables). Nota "Las tallas tachadas no hay en la sucursal elegida."
- Si la talla elegida no está en la sucursal elegida pero sí en otras: recuadro "La talla N sí está en otra sucursal:" con un botón por sucursal; tocarlo cambia la sucursal.
- Sucursal inicial: la de `?suc` si es válida y tiene existencia; si no, la primera que tenga la talla; si no, la primera con existencia. Talla inicial: `?talla`, o la primera disponible en esa sucursal. Cada cambio actualiza la URL sin recargar.
- Barra inferior fija (encima de la barra de navegación en celular): precio, "Anticipo 15%: $X" y botón "Apartar talla N en <sucursal>" (a `/apartar/:sku?talla=N&suc=…`) o botón deshabilitado "Talla N agotada en <sucursal>" / "Modelo agotado".
- SKU inexistente: "Modelo no encontrado." con enlace al catálogo (HTTP 404).

**P4. Apartar — `/apartar/:sku`** (cliente)
- Guardias, en este orden: sin modelo → "Elige primero un modelo." + "Ir al catálogo"; sin sesión → "Inicia sesión para apartar" + texto "Puedes ver el catálogo sin cuenta; para apartar necesitas iniciar sesión." + botón a `/iniciar-sesion?siguiente=<url actual>`; sesión de personal → "Solo los clientes pueden apartar" + botón "Cerrar sesión"; cliente bloqueado → "Tu cuenta está bloqueada para apartar", "Motivo: …", "Acude a una sucursal para que el administrador revise tu caso."
- Indicador de pasos: 1 Producto · 2 Resumen · 3 WhatsApp.
- **Paso 1:** nombre y SKU; "Sucursal donde recogerlo" (solo sucursales activas con existencia del modelo, preseleccionada con `?suc`); "Talla" (solo tallas con existencia en esa sucursal, preseleccionada con `?talla`; se recalcula al cambiar la sucursal); "Cantidad" (1 a 5). Botón "Continuar".
- **Paso 2 "Resumen":** "Modelo · talla N × cantidad" con total, sucursal, anticipo 15 %, fecha límite; aviso "El plazo es de 30 días (hasta 60 si la sucursal lo autoriza). Si no lo recoges a tiempo, el apartado vence. El anticipo sugerido es de 15% (la sucursal acepta como mínimo 10%) y se entrega en sucursal." Botones "Atrás" (conserva lo elegido) y "Registrar solicitud" (se deshabilita al enviar).
- **Paso 3:** título "Solicitud registrada · AP-000123" (o "Ya tenías esta solicitud · …", regla 6.8); lista de verificación: Solicitud registrada ✓ · WhatsApp abierto ("Abrirlo no significa que el mensaje se envió.") · Mensaje enviado ("No se puede verificar desde esta página.") · Confirmada por el vendedor ("Falta el anticipo de $X en sucursal."). Botón "Abrir WhatsApp con el mensaje" (abre `https://wa.me/52<whatsapp de la sucursal>?text=…` en pestaña nueva y cambia el estado a "WhatsApp abierto") y enlace "Ver mis apartados".
- Mensaje de WhatsApp: `Hola, soy <nombre> (<usuario>). Quiero apartar: <modelo> (<SKU>), talla <N>, <n> par(es), sucursal <sucursal>. Folio <AP-…>. Anticipo 15%: $<X>.` Si la sucursal no tiene WhatsApp se usa `WHATSAPP_GENERAL` del entorno.

**P5. Mis apartados — `/mis-apartados`** (cliente)
- Lista del más reciente al más antiguo: folio, modelo, "Talla N · n par(es) · <sucursal>", "Anticipo $X · Límite dd/mm/aaaa" e insignia de estado.
- Si está bloqueado: alerta roja "Tu cuenta está bloqueada para apartar. <motivo>".
- Sin sesión: "Inicia sesión para ver tus apartados." + enlace con `siguiente`. Vacío: "Aún no tienes solicitudes." + "Ver catálogo".

**P6. Iniciar sesión — `/iniciar-sesion`** (todos) — Formulario F1. Logo, título "Iniciar sesión", botón mostrar/ocultar contraseña, enlace "¿Eres cliente y no tienes cuenta? Crear cuenta" y enlace "¿Olvidaste tu contraseña?" que muestra: "Pide en cualquier sucursal una contraseña temporal. Al entrar con ella te pediremos crear una nueva." Al entrar: si `contrasenaTemporal` → `/cambiar-contrasena`; si es cliente → `siguiente` (solo rutas internas que empiecen con `/`) o `/catalogo`; personal → pantalla inicial del rol (sección 4). Si ya hay sesión, redirige a la pantalla inicial.

**P7. Crear cuenta — `/crear-cuenta`** (público) — Formulario F2. Al crearla inicia sesión y redirige a `siguiente` o `/catalogo`. Texto: "Necesitas cuenta para apartar. Ver el catálogo no la requiere."

**P8. Cambiar contraseña — `/cambiar-contrasena`** (con sesión) — Formulario F3. Obligatoria si la contraseña es temporal (no deja navegar a otra pantalla hasta cambiarla).

### 8.2 Panel del personal (prefijo `/panel`)

Barra superior azul marino: logo; enlaces de las pantallas del rol (ícono en el menú de celular); chip "Nombre · Rol"; selector "Trabajando en" (encargado/vendedor) o "Todas las sucursales" (admin); botón "Cerrar sesión" con confirmación "¿Estás seguro de cerrar sesión?". Pantalla sin permiso → página **Acceso denegado** (HTTP 403): ícono, "Acceso denegado", "Tu rol (<Rol>) no tiene permiso para ver <Pantalla>." y botón "Ir a mi pantalla". Sin sesión de personal → "Esta zona es solo para el personal. Inicia sesión con una cuenta autorizada." + "Iniciar sesión".

**K1. Informes — `/panel/informes`** (admin, encargado)
- Accesos directos: "Nueva venta", "Apartados pendientes (n)", "Traspasos por recibir (n)" y "Agregar producto".
- Indicadores: "Dinero vendido hoy" (suma de ventas del día), "Productos en apartado" (suma de pares en Confirmada y Apartado, no vencidos), "Alertas stock crítico" (n.º de pares modelo‑sucursal con 1–3 pares).
- "Top 3 más vendidos" (pares vendidos, todo el historial, sucursales visibles): posición, SKU, nombre, "n pzas". Vacío: "Aún no hay ventas registradas. Se llenará al cobrar en Ventas o al recoger un apartado."
- "Corte de caja del día": tabla Sucursal · Forma de pago · Tickets · Total recaudado, agrupada por sucursal y forma de pago, **incluye ventas y anticipos** (los anticipos aparecen con concepto "Anticipo"); fila de total general.
- "Ventas realizadas hoy": Folio · Sucursal · Artículo/Talla · Cant. · Subtotal.
- "Productos con stock crítico (≤ 3 pares)": SKU · Modelo/Marca · Sucursal · Stock total.
- "Reporte de ventas y más vendidos": periodo (Hoy, Últimos 7 días, Últimos 30 días, Todo el historial); línea "<periodo> · <sucursal o Todas las sucursales> · generado <fecha y hora>"; totales Vendido · Tickets · Pares; ranking top 10 (# · SKU · Modelo/Marca · Pares · Importe, orden por pares y luego importe); botones "Excel (CSV)" y "PDF".
- CSV (UTF‑8 con BOM, separador coma, comillas dobles): título, periodo y sucursal; sección "MÁS VENDIDOS" (Posición, SKU, Modelo, Marca, Pares, Importe); sección "VENTAS DEL PERIODO" (Folio, Fecha, Sucursal, SKU, Artículo, Talla, Cantidad, Subtotal, Forma de pago, Registró). Nombre: `reporte-ventas-AAAA-MM-DD.csv`.
- PDF: impresión del navegador con estilos de impresión (sin barra, sin controles, tarjetas sin cortes).
- Todo en tablas, **sin gráficas**. Encargado: solo su sucursal.

**K2. Inventario — `/panel/inventario`** (admin, encargado)
- Indicadores "Productos" y "Pares en stock" (sucursales visibles). Encabezado "Productos en inventario" con "n productos" y botón "Agregar producto".
- Tabla (una fila por producto con existencia en alguna sucursal visible): Imagen · SKU/Marca · Categoría/Género · Descripción (truncada) · Existencias por sucursal (por sucursal: nombre, "· n pares", insignia "inactiva" si aplica y chips "T25: 3") · Precio · Acciones (Editar, Eliminar).
- Vacío: "No hay productos con existencia. Usa “Agregar producto”."
- **Modal de producto (F5):** títulos "Agregar nuevo producto" / "Editar producto, sucursales y tallas". Bloque de fotos solo para admin. Bloque "Sucursales donde existe el producto" con chips-casilla; texto de ayuda según rol y modo (encargado: "Como encargado solo registras existencias en <sucursal> (la sucursal donde trabajas hoy)…"; edición: "Al desmarcar una sucursal se dan de baja sus existencias de este producto."). Bloque "Existencias por talla y sucursal": una fila por talla con un campo de pares por cada sucursal marcada, botón quitar fila y botón "Agregar talla"; nota "Deja en blanco (o en 0) las sucursales que no tengan esa talla." Al marcar o desmarcar sucursales se conservan los valores capturados.
- `?nuevo=1&suc=<sucursal>` abre el modal de alta con esa sucursal marcada (lo usa Sucursales).
- Confirmaciones: SKU existente al agregar ("El SKU X ya existe (nombre). Los pares que escribiste se SUMARÁN a sus existencias actuales. ¿Continuar?"); sucursales desmarcadas al editar ("Se darán de baja las existencias en: … ¿Continuar?"); eliminar ("¿Dar de baja todas las existencias de <modelo> en <sucursales>? El modelo seguirá en el catálogo como agotado. Para quitarlo de una sola sucursal usa Editar y desmárcala.").

**K3. Punto de venta — `/panel/punto-de-venta`** (todo el personal)
- Título "Punto de venta"; subtítulo "Mostrando existencias de tu sucursal asignada" (admin: "Elige la sucursal en la que se realiza la venta").
- Filtros: Sucursal (admin elige; encargado/vendedor fija y deshabilitada), "Buscar por SKU o nombre", "Filtrar por marca".
- Rejilla de tarjetas de productos con existencia en la sucursal: SKU, "MARCA (CATEGORÍA)", nombre, "Género: …", precio, selector de talla "Talla N (n disp)" (disponibles = existencia − pares ya en el ticket) y botón "Agregar"; si ya está todo en el ticket: "Todo está en el ticket".
- Ticket (columna derecha fija en escritorio, abajo en celular): Artículo · Talla · Cant. · Subtotal · quitar; vacío "El ticket está vacío."; forma de pago; "Total a pagar"; botón "Cobrar y finalizar venta". Agregar el mismo SKU y talla suma 1 a la cantidad. Cambiar de sucursal vacía el ticket.
- Éxito: "Venta realizada. Folio V-000123 · $X · <forma de pago>". Error: M-VE-01 / M-VE-02.
- Sin conexión: la venta se guarda en la cola (sección 12) con folio provisional y aviso "Sin conexión: la venta se guardó en este equipo y se enviará al recuperar la red."

**K4. Apartados — `/panel/apartados`** (todo el personal)
- Subtítulo: "El anticipo recibido separa el producto del inventario; al recogerlo se registra la venta (saldo restante)."
- Tarjeta por apartado (más reciente primero, sucursal visible): "AP-… · cliente <usuario>", "<modelo> · talla N × n", "<sucursal> · Total $X · Anticipo sugerido $Y · pagado $Z · Límite dd/mm/aaaa (extendido)", insignia de estado y botones de la tabla 7.1.
- "Anticipo recibido" abre modal F7 (monto, forma de pago). "Marcar recogido" abre modal F8 (muestra saldo, forma de pago). "Cancelar" y "Vencer (simulación)" piden confirmación.
- Filtros: estado (Vivos / Todos / cada estado) y búsqueda por folio o cliente.
- Nota al pie: "Un apartado Confirmado o con anticipo que pasa su fecha límite cuenta como incumplimiento (una vez por folio); con 2 el cliente se bloquea y su producto vuelve al inventario. Cancelar a tiempo no cuenta."
- Vacío: "No hay solicitudes. Un cliente con cuenta puede crearlas desde el catálogo."

**K5. Traspasos — `/panel/traspasos`** (todo el personal)
- Texto: "Al enviar, los pares salen de la sucursal origen y quedan en tránsito. Solo suman al destino cuando alguien de allá confirma la recepción."
- Formulario F9 "Nuevo envío". Historial (más reciente primero) con contador "n en tránsito": folio y fecha, "<modelo> · talla N × n", "Origen → Destino · para <empleado>", "Envió: Nombre (usuario · base: X)", "Recibió: … · fecha", "Canceló: …", nota, insignia de estado y botones "Confirmar recepción en <destino>" / "Cancelar envío" según 4.2; si no puede recibir: "La recepción la confirma alguien en <destino> (cambia “Trabajando en” si estás cubriendo)."
- Vacío: "Aún no hay traspasos."

**K6. Movimientos — `/panel/movimientos`** (todo el personal, solo lectura)
- Título "Movimientos y bitácora"; texto "Todos los movimientos de todas las sucursales: quién los hizo, desde qué sucursal base y dónde. Solo lectura."
- Filtros: Sucursal (coincide con origen o destino), Empleado (quienes tienen movimientos), Tipo. Lista más reciente primero, 50 por página con "Cargar más": título (modelo · talla × pares, o motivo si no hay producto), insignia de tipo, motivo, "Hecho por **Nombre** (usuario · Rol · sucursal base: X) · fecha y hora", "En sucursal: **X** → destino: **Y** · recibe: **Z**".
- Vacío: "No hay movimientos con ese filtro."

**K7. Clientes — `/panel/clientes`** (admin)
- Título "Clientes y bloqueos"; regla "Con 2 apartados incumplidos el cliente queda bloqueado para apartar. Solo el administrador lo desbloquea."
- Tarjeta: nombre (usuario), "Tel. … · n apartado(s) · Incumplimientos activos x/2", insignia Activo/Bloqueado, botones "Desbloquear" (confirmación "¿Desbloquear a <usuario>? Sus incumplimientos anteriores quedan en el historial pero ya no cuentan.") y "Contraseña temporal"; "Motivo: …"; "Historial: AP-…".
- Búsqueda por nombre, usuario o teléfono. Vacío: "Aún no hay clientes registrados."

**K8. Empleados — `/panel/empleados`** (admin)
- Texto: "Solo el administrador crea cuentas de encargado o vendedor. Cada uno trabaja con la sucursal asignada."
- Formulario F11 "Nuevo empleado". Al crear: modal con la contraseña temporal ("Anótala y entrégala al empleado; no se volverá a mostrar.").
- "Personal registrado": nombre (usuario), rol; admin muestra "Todas las sucursales"; los demás un selector de sucursal que reasigna al cambiar; botones "Contraseña temporal" y "Eliminar" (confirmación "¿Eliminar el acceso de <usuario>? Ya no podrá iniciar sesión."). No se puede eliminar al propio usuario ni a un administrador.

**K9. Sucursales — `/panel/sucursales`** (admin)
- Título con texto "Un producto puede existir en varias sucursales. Desde aquí puedes darlo de alta en una o en varias a la vez." y botón "Agregar producto a sucursales" (`/panel/inventario?nuevo=1`).
- Tarjeta por sucursal: nombre (+ insignia "Principal"), "n modelos con existencia · n pares", WhatsApp, insignia Activa/Inactiva, botón "Agregar producto" (solo activas, `?nuevo=1&suc=…`), "Editar WhatsApp", "Activar/Desactivar" (no en la principal), y desplegable "Ver modelos en esta sucursal" con SKU · nombre · n pares · "También en: …".
- Formulario F10 "Nueva sucursal". Nota "Una sucursal inactiva no aparece para apartar ni cuenta en la disponibilidad pública." y enlace a Empleados.

### 8.3 Otras páginas
- **404:** "No encontramos esta página" + enlaces a Inicio y Catálogo.
- **500:** "Algo salió mal" + "Reintentar" (sin detalles técnicos).

---

## 9. Formularios

Columnas: campo · etiqueta · control · obligatorio · mínimo · máximo · formato o regla · placeholder · ayuda visible. Las reglas viven en `src/dominio/reglas-campos/<formulario>.js` y se usan igual en el navegador y en el servidor.

### F1 Iniciar sesión
| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| usuario | Usuario | texto | sí | 3 | 30 | se recorta y pasa a minúsculas | Ej. admin o tu usuario | — |
| contrasena | Contraseña | contraseña con botón Mostrar/Ocultar | sí | 1 | 72 | — | •••••••• | — |

### F2 Crear cuenta (cliente)
| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| nombre | Nombre completo | texto | sí | 3 | 80 | letras, espacios, acentos | Ej. Ana López | — |
| usuario | Usuario | texto | sí | 3 | 30 | `^[a-z0-9._-]+$`, único entre personal y clientes | Ej. ana.lopez | 3 o más letras o números, sin espacios |
| telefono | Teléfono (10 dígitos) | texto numérico | sí | 10 | 10 | solo dígitos (se quitan espacios y guiones) | Ej. 4181234567 | — |
| contrasena | Contraseña (mín. 6) | contraseña | sí | 6 | 72 | — | — | — |

### F3 Cambiar contraseña
| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| actual | Contraseña actual | contraseña | sí | 1 | 72 | debe coincidir | — | La temporal que te dieron |
| nueva | Nueva contraseña | contraseña | sí | 6 | 72 | distinta de la actual | — | Mínimo 6 caracteres |
| confirmacion | Confirma la nueva contraseña | contraseña | sí | 6 | 72 | igual a nueva | — | — |

### F4 Apartar (paso 1)
| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| sucursal | Sucursal donde recogerlo | selector | sí | — | — | activa y con existencia del modelo | — | — |
| talla | Talla | selector | sí | — | — | con existencia en la sucursal | — | — |
| pares | Cantidad | número | sí | 1 | 5 | entero; ≤ existencia de esa talla | 1 | — |

### F5 Producto (alta y edición)
| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| sku | SKU | texto (bloqueado al editar) | sí | 3 | 20 | `^[A-Z0-9-]+$`, se convierte a mayúsculas | Ej. DD-1050 | — |
| nombre | Nombre del modelo | texto | sí | 3 | 60 | — | Ej. Bota Roper Piel Miel | — |
| marca | Marca | texto con sugerencias de marcas existentes | sí | 2 | 40 | — | Ej. Yukon, Duran… | — |
| categoria | Categoría | selector | sí | — | — | Casual, Trabajo, Vaquera, Guarache, Fútbol | Selecciona categoría | — |
| genero | Género | selector | sí | — | — | Caballero, Dama, Unisex | Selecciona género | — |
| material | Material | texto con sugerencias | no | 3 | 40 | — | Ej. Piel vacuno | — |
| precio | Precio de venta ($) | número | sí | 1 | 99999 | > 0, hasta 2 decimales | Ej. 799.00 | — |
| descripcion | Descripción del producto | área de texto (2 filas) | no | 0 | 500 | — | Ej. Calzado cómodo con detalles en costura reforzada… | Se muestra en el detalle del producto |
| fotos[0..3] | Imagen principal, Miniatura 1–3 | archivo con vista previa y "Quitar" (solo admin) | no | — | 2 MB | JPEG/PNG/WebP; se reduce a 800 px | Ningún archivo seleccionado | Solo el administrador sube fotos. Se reducen a 800 px y se ven en el catálogo. |
| sucursales | Sucursales donde existe el producto | chips-casilla | sí | 1 | — | activas y manejables por el usuario; encargado: solo su sucursal (fija) | — | Marca una o varias sucursales… |
| filas[].talla | Talla | texto numérico | sí | 18 | 35 | entero, sin repetir | Ej. 25 | — |
| filas[].pares[suc] | <nombre de la sucursal> | número | no | 0 | 999 | entero; cada fila ≥ 1 par en total; cada sucursal marcada ≥ 1 par en total | Pares | Deja en blanco las sucursales que no tengan esa talla |

### F6 Filtros del catálogo
Buscar (texto, 0–60), Marca/Categoría/Género/Material (casillas múltiples), Talla (botones 22–30), Sucursal (casillas, solo activas), Precio mínimo y máximo (número ≥ 0, paso 50, placeholder = precio mínimo/máximo existente; si mínimo > máximo se intercambian), Solo con existencia (casilla), Solo más vendidos (casilla), Ordenar (selector).

### F7 Anticipo recibido
| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| monto | Anticipo recibido ($) | número | sí | techo(total × 10 %) | total | hasta 2 decimales; valor inicial = sugerido | — | Mínimo $X (10 %), sugerido $Y (15 %) |
| formaPago | Forma de pago | selector | sí | — | — | 4 formas de pago | — | — |

### F8 Entregar apartado (Marcar recogido)
Muestra Total, Anticipo pagado y **Saldo a cobrar**. Campo `formaPago` (selector, obligatorio). Botón "Cobrar saldo y entregar".

### F9 Nuevo traspaso
| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| origen | Sucursal origen | selector (solo admin; para los demás fija en su sucursal) | sí | — | — | — | — | — |
| destino | Sucursal destino | selector | sí | — | — | activa, distinta del origen | Selecciona destino | — |
| sku | Modelo | selector "SKU · nombre" (solo con existencia en origen) | sí | — | — | — | Sin existencia en esa sucursal | — |
| talla | Talla | selector "Talla N (n disp)" | sí | — | — | con existencia en origen | — | — |
| pares | Pares | número | sí | 1 | existencia | entero | 1 | — |
| paraUsuario | Para (empleado que recibe) | selector (empleados del destino) | no | — | — | — | Cualquiera de la sucursal | — |
| nota | Nota (opcional) | texto | no | 0 | 120 | — | Ej. lo lleva Pedro en la tarde | — |

### F10 Nueva sucursal
| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| nombre | Nueva sucursal | texto | sí | 2 | 60 | único sin distinguir mayúsculas | Nombre comercial | — |
| whatsapp | WhatsApp de la sucursal | texto numérico | no | 10 | 10 | 10 dígitos | Ej. 4181234567 | Recibe los mensajes de apartado |

### F11 Nuevo empleado
| campo | etiqueta | control | oblig. | mín | máx | formato o regla | placeholder | ayuda |
|---|---|---|:-:|---|---|---|---|---|
| nombre | Nombre completo | texto | sí | 3 | 80 | — | — | — |
| usuario | Usuario | texto | sí | 3 | 30 | `^[a-z0-9._-]+$`, único | — | Sin espacios |
| rol | Rol | selector | sí | — | — | Vendedor (predeterminado) o Encargado | — | — |
| sucursal | Sucursal | selector | sí | — | — | activa | Selecciona sucursal | — |

### F12 Filtros de movimientos y periodo de reporte
Movimientos: Sucursal (Todas | cada una), Empleado (Todos | quienes tienen movimientos), Tipo (Todos | 5 tipos). Reporte: Periodo (Hoy | Últimos 7 días | Últimos 30 días | Todo el historial).

---

## 10. Mensajes

Los errores de campo aparecen debajo del campo (anillo rojo) y también en un resumen al inicio del formulario. **Todos los errores de un formulario se muestran a la vez.**

| Código | Texto |
|---|---|
| M-GEN-01 | Este campo es obligatorio. |
| M-GEN-02 | Debe tener al menos {min} caracteres. |
| M-GEN-03 | Debe tener como máximo {max} caracteres. |
| M-GEN-04 | Escribe un número válido. |
| M-GEN-05 | Sin conexión con el servidor. Revisa tu red e inténtalo de nuevo. |
| M-GEN-06 | Ocurrió un error inesperado. Inténtalo de nuevo. |
| M-AUT-01 | Usuario o contraseña incorrectos. |
| M-AUT-02 | Demasiados intentos. Espera 15 minutos e inténtalo de nuevo. |
| M-AUT-03 | Ese usuario ya existe. Elige otro. |
| M-AUT-04 | El usuario debe tener 3 o más letras o números, sin espacios. |
| M-AUT-05 | El teléfono debe tener 10 dígitos. |
| M-AUT-06 | La contraseña debe tener al menos 6 caracteres. |
| M-AUT-07 | Escribe tu nombre completo. |
| M-AUT-08 | Las contraseñas no coinciden. |
| M-AUT-09 | Tu sesión expiró por inactividad. Inicia sesión de nuevo. |
| M-AUT-10 | Esta cuenta está desactivada. |
| M-AP-01 | Elige primero un modelo. |
| M-AP-02 | Este modelo no tiene existencia disponible para apartar. |
| M-AP-03 | El anticipo mínimo es ${min} (10% del total). |
| M-AP-04 | No hay existencia suficiente de esa talla en {sucursal}. |
| M-AP-05 | No hay existencia suficiente para entregar. |
| M-AP-06 | Tu cuenta está bloqueada para apartar. |
| M-AP-07 | Este apartado ya no admite esa acción (estado: {estado}). |
| M-AP-08 | El plazo ya se extendió una vez. |
| M-PR-01 | Cada talla debe ser un número entre 18 y 35. |
| M-PR-02 | La talla {t} está repetida. |
| M-PR-03 | La talla {t} no tiene pares en ninguna sucursal. Escribe la cantidad o quita la fila. |
| M-PR-04 | Agrega al menos una talla con existencia. |
| M-PR-05 | Marca al menos una sucursal donde existe el producto. |
| M-PR-06 | {sucursal} está marcada pero no tiene pares. Escribe cantidades o desmárcala. |
| M-PR-07 | El precio debe ser mayor a 0. |
| M-PR-08 | La cantidad de la talla {t} en {sucursal} no es válida. |
| M-PR-09 | La imagen debe ser JPEG, PNG o WebP de hasta 2 MB. |
| M-VE-01 | Agrega al menos un artículo al ticket. |
| M-VE-02 | Ya no hay existencia suficiente de {modelo} talla {t}. |
| M-TR-01 | Elige la sucursal destino. |
| M-TR-02 | El destino debe ser distinto al origen. |
| M-TR-03 | Elige modelo y talla con existencia. |
| M-TR-04 | La cantidad debe ser al menos 1. |
| M-TR-05 | Solo hay {n} par(es) de esa talla en {sucursal}. |
| M-SU-01 | Escribe el nombre de la sucursal. |
| M-SU-02 | Esa sucursal ya existe. |
| M-SU-03 | La sucursal principal no se puede desactivar. |
| M-EM-01 | Escribe el nombre completo del empleado. |
| M-EM-02 | Elige la sucursal. |
| M-EM-03 | No puedes eliminar tu propia cuenta ni la de un administrador. |
| M-PERM-01 | No tienes permiso para realizar esta acción. |

Éxitos (toast verde, 4 s): "Producto guardado", "Venta realizada. Folio …", "Apartado confirmado", "Anticipo registrado", "Apartado entregado", "Plazo extendido", "Apartado cancelado", "Traspaso enviado", "Recepción confirmada", "Traspaso cancelado", "Sucursal agregada", "Empleado creado", "Cliente desbloqueado", "Contraseña actualizada".

---

## 11. API REST `/api/v1`

Formato JSON. Autenticación por cookie de sesión (`dd.sid`, HttpOnly, SameSite=Lax, Secure en producción). Fechas ISO 8601. Dinero en **pesos con decimales** en la API (el repositorio convierte a centavos).

**Errores** — siempre: `{ "error": { "tipo": "<tipo>", "mensaje": "<texto>", "campos": { "<campo>": "<mensaje>" } } }`

| tipo | HTTP |
|---|---|
| validacion | 400 |
| no_autenticado / sesion_expirada | 401 |
| sin_permiso | 403 |
| no_encontrado | 404 |
| conflicto (duplicado, existencia insuficiente, estado inválido) | 409 |
| demasiadas_peticiones | 429 |
| interno | 500 |

| Método y ruta | Quién | Descripción |
|---|---|---|
| POST `/sesion` | público | Iniciar sesión `{usuario, contrasena}` → `{usuario, rol, debeCambiarContrasena, redireccion}` |
| DELETE `/sesion` | con sesión | Cerrar sesión |
| GET `/sesion` | con sesión | Usuario actual y sucursal de trabajo |
| PUT `/sesion/contrasena` | con sesión | Cambiar contraseña (F3) |
| PUT `/sesion/sucursal-trabajo` | encargado, vendedor | `{sucursalId}` |
| POST `/clientes` | público | Crear cuenta (F2) e iniciar sesión |
| GET `/catalogo/productos` | público | Filtros de F6 + `pagina` → productos con disponibilidad por sucursal activa |
| GET `/catalogo/productos/:sku` | público | Detalle con existencias por sucursal activa |
| GET `/catalogo/filtros` | público | Marcas, categorías, géneros, materiales, tallas, sucursales activas, precio mín/máx con conteos |
| GET `/productos` | admin, encargado | Inventario (sucursales visibles) |
| POST `/productos` | admin, encargado | Alta (F5; suma si el SKU existe y `confirmarSuma=true`) |
| PUT `/productos/:sku` | admin, encargado | Edición (reemplaza existencias de las sucursales manejables) |
| DELETE `/productos/:sku/existencias` | admin, encargado | Baja (6.15) |
| PUT `/productos/:sku/fotos/:ranura` | admin | Subir foto (multipart, campo `foto`) |
| DELETE `/productos/:sku/fotos/:ranura` | admin | Quitar foto |
| GET `/sucursales` | personal | Lista (`?activas=1`) |
| POST `/sucursales` | admin | Alta (F10) |
| PATCH `/sucursales/:id` | admin | `{activa}` o `{whatsapp}` |
| GET `/empleados` | admin | Lista (y para F9: `GET /empleados?sucursal=:id` permitido a todo el personal, solo nombre y rol) |
| POST `/empleados` | admin | Alta (F11) → incluye `contrasenaTemporal` |
| PATCH `/empleados/:usuario` | admin | `{sucursalId}` |
| DELETE `/empleados/:usuario` | admin | Desactivar acceso |
| POST `/usuarios/:usuario/contrasena-temporal` | admin | → `{contrasenaTemporal}` |
| GET `/clientes` | admin | Lista con incumplimientos (`?buscar=`) |
| POST `/clientes/:usuario/desbloqueo` | admin | Desbloquear |
| POST `/ventas` | personal | `{sucursalId, formaPago, partidas:[{sku,talla,pares}], idOperacion}` |
| GET `/punto-de-venta/productos` | personal | `?sucursal=:id` → productos con existencia por talla en esa sucursal (encargado y vendedor solo la suya) |
| GET `/ventas` | admin, encargado | `?desde&hasta&sucursal` |
| POST `/apartados` | cliente | F4 `{sku, sucursalId, talla, pares}` → `{apartado, duplicado}` |
| GET `/mis-apartados` | cliente | Apartados propios |
| POST `/apartados/:folio/whatsapp` | cliente dueño | Marca "WhatsApp abierto" y devuelve la URL de WhatsApp |
| GET `/apartados` | personal | `?estado&buscar` (sucursal visible) |
| POST `/apartados/:folio/confirmacion` | personal | Confirmar |
| POST `/apartados/:folio/anticipo` | personal | `{monto, formaPago, idOperacion}` |
| POST `/apartados/:folio/entrega` | personal | `{formaPago, idOperacion}` |
| POST `/apartados/:folio/extension` | admin, encargado | Extender plazo |
| POST `/apartados/:folio/cancelacion` | admin, encargado | Cancelar |
| POST `/apartados/:folio/vencimiento-simulado` | admin, encargado | Solo fuera de producción |
| GET `/traspasos` | personal | Historial |
| POST `/traspasos` | personal | F9 |
| POST `/traspasos/:folio/recepcion` | personal (4.2) | Confirmar recepción |
| POST `/traspasos/:folio/cancelacion` | personal (4.2) | Cancelar envío |
| GET `/movimientos` | personal | `?sucursal&empleado&tipo&pagina` |
| GET `/informes/resumen` | admin, encargado | Indicadores, top 3, corte de caja, ventas de hoy, stock crítico |
| GET `/informes/reporte` | admin, encargado | `?periodo=` hoy, 7, 30 o todo |
| GET `/informes/reporte.csv` | admin, encargado | Mismo reporte en CSV |
| POST `/sincronizacion` | personal | Cola de operaciones (sección 12) |
| GET `/salud` | público | `{estado, baseDatos, version}` (baseDatos: "ok" o "error") |

Las páginas EJS obtienen sus datos llamando a los **mismos casos de uso** que la API (no a la API por HTTP).

---

## 12. Sincronización sin conexión

Requisito del documento 2.3: las sucursales tienen internet intermitente.

- **Service Worker** (`/sw.js`, alcance `/panel/`): guarda en caché los archivos estáticos, las fuentes y la última versión de las páginas Punto de venta y Apartados, más los datos que necesitan (`GET /api/v1/punto-de-venta/productos` de la sucursal y `GET /api/v1/apartados`). Estrategia: red primero, caché si falla.
- **Cola local** (IndexedDB, almacén `cola`): cuando una operación de **venta**, **confirmación**, **anticipo**, **entrega**, **extensión** o **cancelación** de apartado no llega al servidor por falta de red (no por error de validación), se guarda `{idOperacion (UUID v4), tipo, datos, creadaEn, usuario, sucursalId}` y la interfaz la aplica de forma optimista (descuenta la existencia mostrada; folio provisional `V-PEND-n`).
- **Indicador** en la barra del panel: "Sin conexión" (ámbar) y "n pendientes de sincronizar"; tocarlo abre el panel de la cola con cada operación y su estado.
- **Envío:** al evento `online`, al cargar una página del panel y cada 30 s, se envían las operaciones en orden a `POST /api/v1/sincronizacion` `{operaciones:[…]}`.
- **Servidor:** aplica cada operación con el mismo caso de uso que la ruta normal, dentro de una transacción, **en orden** y de forma **idempotente** (si el `idOperacion` ya existe devuelve el resultado guardado). Respuesta: `[{idOperacion, resultado: "aplicada"|"rechazada", folio?, error?}]`.
- **Conflictos:** una operación rechazada (p. ej. M-VE-02) queda en la cola marcada "Con conflicto" con el mensaje; el usuario puede **Descartar** o **Reintentar**. Las aplicadas se borran de la cola y se muestra toast "n operaciones sincronizadas".
- Los movimientos de bitácora los genera el servidor al aplicar cada operación.

---

## 13. Diseño visual

### 13.1 Paleta (variables CSS en `publico/css/tema.css`)

| Token | Valor | Uso |
|---|---|---|
| `--dd-primario` | `#173B50` | Barras superiores, botones principales, estados activos |
| `--dd-primario-oscuro` | `#0F2A3A` | Hover de primario, títulos |
| `--dd-primario-claro` | `#2E6A8A` | Enlaces secundarios |
| `--dd-acento` | `#C5A365` | Dorado: insignia "Más vendido", subrayado del menú activo, botón "Entrar" |
| `--dd-fondo` | `#F5F1E8` | Fondo general (beige) |
| `--dd-superficie` | `#FFFFFF` | Tarjetas |
| `--dd-superficie-suave` | `#FAF8F2` | Encabezados de tabla, fondos internos |
| `--dd-borde` | `#DDD5C2` | Bordes de tarjetas |
| `--dd-borde-campo` | `#CFC6B0` | Bordes de campos |
| `--dd-beige` | `#E9E1CC` | Chips y fondos de botón secundario |
| Éxito / Advertencia / Error / Info | `#047857` / `#B45309` / `#B91C1C` / `#0369A1` (fondos 100: `#D1FAE5` / `#FEF3C7` / `#FEE2E2` / `#E0F2FE`) | Estados |

Contraste mínimo WCAG AA (4.5:1 en texto normal).

### 13.2 Tipografía e íconos
- Montserrat 400/500/600/700/800 en todo el sitio (títulos 700, etiquetas de campo 600 en mayúsculas 12 px). Base 16 px.
- Íconos exclusivamente **Material Symbols Rounded** (sin emojis), tamaño 1.25em, `aria-hidden="true"` y etiqueta accesible en botones de solo ícono. Lista mínima: home, storefront, bookmark, account_circle, login, logout, menu, close, search, tune, info, check_circle, cancel, accessibility_new, text_increase, text_decrease, restart_alt, bar_chart, inventory_2, point_of_sale, bookmark_added, local_shipping, history, group, badge, store, add, edit, delete, save, download, picture_as_pdf, arrow_back, arrow_forward, radio_button_checked, radio_button_unchecked, check_box, check_box_outline_blank, location_on, trending_up, payments, receipt_long, add_shopping_cart, chat, block, cloud_off, sync, steps, sports_soccer, construction, hiking.

### 13.3 Forma
Tarjetas: fondo blanco, borde 1 px `--dd-borde`, radio 16 px, sombra suave. Botones y campos: radio 12 px, alto mínimo 44 px (objetivo táctil). Chips e insignias: radio completo. Espaciado base 4 px.

### 13.4 Responsividad
| Elemento | Celular (< 768 px) | Tableta | Escritorio |
|---|---|---|---|
| Navegación pública | Barra inferior fija (Inicio, Catálogo, Apartados, Cuenta) | Barra superior con enlaces | Igual |
| Navegación del panel | Botón de menú que despliega una cuadrícula de enlaces con ícono + chip de usuario + "Trabajando en" + Cerrar sesión | Igual (hasta < 1280 px) | Enlaces en la barra (≥ 1280 px); entre 1280 y 1535 px el chip, el selector y "Cerrar sesión" se compactan a ícono |
| Tablas | Cada fila se convierte en tarjeta con la etiqueta de cada dato | Tabla | Tabla |
| Filtros del catálogo | Pantalla completa | Pantalla completa | Columna lateral fija |
| Detalle | Barra de apartar fija sobre la barra inferior | — | — |

Ninguna pantalla debe tener desplazamiento horizontal a 360 px.

### 13.5 Accesibilidad
- **Botón único de accesibilidad** (ícono `accessibility_new`) en la barra superior de todas las pantallas; en las que no tienen barra (iniciar sesión, crear cuenta, cambiar contraseña, acceso denegado) aparece flotante arriba a la derecha.
- Abre el panel "Accesibilidad" (diálogo): "Tamaño del texto" con botones Reducir / porcentaje actual / Aumentar (90 % a 130 %, de 10 en 10; los botones se deshabilitan en los límites) y "Restablecer (100%)"; texto "El tamaño elegido se guarda y se aplica en todas las pantallas." Se guarda en `localStorage` (`dd.tamanoTexto`) y se aplica antes de pintar la página (sin parpadeo).
- En celular el panel ocupa el ancho bajo la barra; en escritorio es un desplegable de 288 px alineado al botón.
- Cierra con Esc (devuelve el foco al botón), con la X o al tocar fuera.
- Todo funciona con teclado, con foco visible; etiquetas en todos los campos; `aria-live` en mensajes y contadores.

---

## 14. Datos semilla

Archivo `docs/datos-semilla.json`: configuración, catálogos (categorías, géneros, marcas), 3 sucursales (Don David principal, El Inge, Her-Vaz; todas activas), 3 cuentas del personal (`admin`, `encargado` de Don David, `vendedor` de El Inge) y 9 modelos con existencias por sucursal y talla. Las cuentas semilla usan la contraseña de la variable `CONTRASENA_SEMILLA` y quedan con `contrasenaTemporal = true`. El modo simulado y la semilla de PostgreSQL cargan **exactamente** estos datos.

---

## 15. Escenarios de aceptación (punta a punta)

QA (frontend/14) y el integrador (frontend/15) ejecutan todos; las pruebas del backend (backend/10) cubren los marcados con ★ a nivel de API.

1. ★ Iniciar sesión con cada rol lleva a su pantalla inicial; con contraseña temporal obliga a cambiarla.
2. ★ 5 intentos fallidos de inicio de sesión desde la misma IP en 15 min → M-AUT-02.
3. Un cliente crea su cuenta, queda con sesión y vuelve a la página de donde venía.
4. El catálogo filtrado por "Her-Vaz" resalta Her-Vaz en todas las tarjetas; la URL conserva los filtros y al recargar se restauran.
5. En DD-1110 con sucursal El Inge, elegir talla 30 muestra la sugerencia "Her-Vaz"; tocarla cambia la sucursal y el botón dice "Apartar talla 30 en Her-Vaz".
6. ★ Un cliente aparta DD-1110 talla 30 en Her-Vaz; repetir la misma solicitud muestra "Ya tenías esta solicitud"; abrir WhatsApp cambia el estado.
7. ★ El vendedor de esa sucursal confirma, recibe anticipo menor al 10 % (rechazado), luego el sugerido: la existencia baja y hay movimiento `Salida`.
8. ★ Entregar el apartado cobra solo el saldo y aparece en el corte de caja junto con el anticipo.
9. ★ Vencer (simulación) dos apartados confirmados del mismo cliente lo bloquea; no puede apartar; el admin lo desbloquea y puede apartar de nuevo.
10. ★ Alta de un producto nuevo en Don David y Her-Vaz con tallas distintas; aparece en el catálogo solo con esas sucursales; editarlo y desmarcar Her-Vaz da de baja sus pares con movimiento.
11. ★ El encargado solo puede dar de alta existencias en su sucursal de trabajo; no ve el bloque de fotos.
12. ★ Venta en mostrador de 2 modelos: descuenta existencia, folio consecutivo, aparece en informes y movimientos.
13. ★ Dos ventas simultáneas por el último par: una se aplica y la otra recibe M-VE-02 (sin existencias negativas).
14. ★ Traspaso Don David → Her-Vaz: baja en origen, "En tránsito", el vendedor de El Inge no puede recibirlo, alguien de Her-Vaz lo recibe y suma; otro traspaso cancelado regresa al origen.
15. ★ El vendedor abre `/panel/inventario` → Acceso denegado (403); llamar `POST /api/v1/productos` como vendedor → 403.
16. Desactivar El Inge: desaparece del catálogo y de los destinos; la principal no se puede desactivar.
17. Crear un empleado muestra su contraseña temporal una sola vez; al entrar debe cambiarla.
18. Reporte de 30 días: el CSV abre en Excel con acentos correctos; el PDF imprime sin barra ni controles.
19. ★ Sin conexión, el vendedor registra una venta (folio provisional); al volver la red se sincroniza una sola vez aunque se reenvíe; una venta sin existencia al sincronizar queda "Con conflicto".
20. La sesión expira tras 30 min sin actividad (M-AUT-09).
21. Botón de accesibilidad: 90–130 %, restablecer, se conserva al cambiar de página, Esc cierra y devuelve el foco.
22. Todas las pantallas a 360, 768, 1280 y 1440 px: sin desplazamiento horizontal; tablas como tarjetas en celular; menú del panel con botón en < 1280 px.
23. Sin errores en la consola del navegador en ninguna pantalla.