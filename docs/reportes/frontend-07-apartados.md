# Reporte del agente 07 · Apartados

> Fecha: 13/12/2026 · Rama `frontend-celeste` · Trabajo en modo autónomo (sin preguntas al orquestador): cada decisión ambigua está en §6.

## 1. Qué se entregó

| Pieza | Archivo(s) |
|---|---|
| Casos de uso | `src/aplicacion/casos-uso/apartados/` (`_comun.js`, `revisar-vencimientos.js`, `solicitar-apartado.js`, `consultas.js`, `acciones.js`, `index.js`) |
| API `/api/v1` | `src/presentacion/modulos/apartados/api.js` |
| Páginas | `src/presentacion/modulos/apartados/rutas.js` + `modelos-vista.js` · vistas `src/presentacion/vistas/paginas/apartados/{apartar,mis-apartados,panel}.ejs` |
| Tarea programada | `src/presentacion/modulos/apartados/tareas.js` (revisión de vencimientos `alIniciar` y cada hora) |
| Navegador | `src/presentacion/publico/js/apartados/{apartar,panel}.js` |
| Pruebas | `pruebas/unitarias/apartados/{casos-uso,vistas}.test.js` · `pruebas/api/apartados/{_app.js,apartados.test.js}` |
| Capturas | `docs/reportes/capturas/frontend-07/` |

## 2. Pantallas

### P4 Apartar — `/apartar/:sku` (layout público)
- Guardias en el orden de P4, cada una como tarjeta con título, texto y botón: **sin modelo** (también `/apartar` sin SKU) → "Elige primero un modelo." + "Ir al catálogo"; **sin sesión** → "Inicia sesión para apartar" + `/iniciar-sesion?siguiente=<url actual>` (y "Crear cuenta" con el mismo `siguiente`); **personal** → "Solo los clientes pueden apartar" + "Cerrar sesión" (form `POST /cerrar-sesion` con la confirmación de 03); **bloqueado** → título, "Motivo: …" y "Acude a una sucursal…". Después: **sin existencia** → M-AP-02.
- Indicador de pasos con el parcial `pasos` de 03 (paso actual azul marino, completados dorado; `aria-current="step"`).
- Paso 1 (F4): selector de sucursal (solo activas con existencia, preseleccionada con `?suc` por nombre o id), talla (solo con existencia en esa sucursal, preseleccionada con `?talla`, se recalcula al cambiar sucursal conservando la talla si existe), cantidad 1–5 con `max` = existencia. Valida con `F4.validar` del dominio en el navegador (mismas reglas que el servidor).
- Paso 2: resumen (modelo · talla × cantidad, total, sucursal, anticipo 15 %, fecha límite) y el aviso literal de P4. "Atrás" conserva lo elegido; "Registrar solicitud" se deshabilita con spinner mientras envía. Es la **única** llamada al servidor (`POST /api/v1/apartados`).
- Paso 3: "Solicitud registrada · AP-…" o "Ya tenías esta solicitud · AP-…"; lista de verificación (`check_circle` relleno verde / `radio_button_unchecked`); "Abrir WhatsApp con el mensaje" (ícono `chat`) y "Ver mis apartados".

### P5 Mis apartados — `/mis-apartados` (layout público)
Alerta roja de bloqueo arriba; tarjetas del más reciente al más antiguo con folio, modelo, "Talla N · n par(es) · sucursal", "Anticipo $X · Límite dd/mm/aaaa" e insignia del **estado visible**. Sin sesión: "Inicia sesión para ver tus apartados." con `siguiente`. Vacío: "Aún no tienes solicitudes." + "Ver catálogo".

### K4 Apartados del panel — `/panel/apartados` (layout panel)
Subtítulo y nota al pie literales de K4; filtros estado (Vivos / Todos / cada estado) y búsqueda por folio o cliente (se aplican por API sin recargar y se reflejan en la URL); tarjetas con los botones de `accionesPermitidas(apartado, rol, ahora, { produccion })`; contador "n solicitudes" en `aria-live`; esqueleto, vacío ("No hay solicitudes. Un cliente con cuenta puede crearlas desde el catálogo.") y error con "Reintentar".
- Confirmar: sin modal, toast "Apartado confirmado".
- Anticipo recibido: modal F7 (valor inicial = sugerido, ayuda "Mínimo $X (10 %), sugerido $Y (15 %)", `min`/`max` del apartado); M-AP-03/M-AP-09 en el campo, M-AP-04 en el resumen del modal.
- Marcar recogido: modal F8 con Total, Anticipo pagado y **Saldo a cobrar**; M-AP-05 en el modal.
- Extender plazo: confirmación; M-AP-08 como toast si ya se extendió.
- Cancelar: confirmación de peligro "¿Cancelar este apartado? Si tiene pares separados regresan al inventario."
- Vencer (simulación): solo si el servidor no es producción; confirmación "Esto simula que pasó la fecha límite."; si el cliente queda bloqueado, toast de advertencia con el motivo.
- Tras cada acción se reemplaza **solo esa tarjeta** con el apartado que devuelve la API.
- Confirmar, anticipo, entrega, extensión y cancelación envían `idOperacion` (UUID v4, `crypto.randomUUID` con respaldo `getRandomValues`). El id del modal se genera al abrirlo, así un reintento por error de red reenvía el mismo id.

### Capturas (`docs/reportes/capturas/frontend-07/`)
`apartar-paso1-{360,1280}` · `apartar-errores-{360,1280}` · `apartar-paso2-{360,1280}` · `apartar-paso3-{360,1280}` · `mis-apartados-{360,1280}` · `panel-{360,1280}` · `panel-anticipo-error-1280` · `panel-entrega-1280` · `panel-cancelar-1280` · `panel-todos-1280`.
Verificado en Chrome con Playwright (servidor con la semilla en memoria): flujo completo de P4 en 360 y 1280 px, confirmación → anticipo (rechazo del 10 % y aceptación) → entrega en K4, filtro "Todos"; **0 errores de consola** y sin desplazamiento horizontal en P4, P5 y K4.

## 3. Casos de uso (`src/aplicacion/casos-uso/apartados/`)

Firma `(contenedor, contexto, datos, opciones?)`; `opciones` = `{ produccion }` o `{ whatsappGeneral }` (vienen del entorno en la presentación, la capa de aplicación no lee el entorno).

| Caso de uso | Implementado |
|---|---|
| `solicitarApartado` | Solo cliente; revisa vencimientos y luego bloqueo (M-AP-06, 403); modelo (M-AP-01, 404); sin existencia (M-AP-02, 409); F4 con `campos.sucursalId`/`talla`/`pares` (M-AP-04 en `pares`); duplicado 6.8 **dentro** de la unidad de trabajo (`duplicado: true`, 200); folio `AP-`; total, sugerido y fecha límite del dominio; `Registrada`; no descuenta. |
| `consultarApartar` / `estadoCliente` | Datos de P4 (usa `consultarDetalle` de 06) + WhatsApp por sucursal + bloqueo actualizado. |
| `marcarWhatsAppAbierto` | Solo el dueño (403); `Registrada` → `WhatsApp abierto`; URL `https://wa.me/52<n>?text=…` con el WhatsApp de la sucursal o `WHATSAPP_GENERAL`; `null` si no hay ninguno. |
| `listarMisApartados` | Más reciente primero + `{ bloqueado, motivoBloqueo }`. |
| `listarApartados` | Solo personal; sucursales visibles; F14 (`vivos` por omisión). |
| `confirmarApartado` | Desde Registrada / WhatsApp abierto. |
| `registrarAnticipo` | F7 (mínimo 6.1, máximo el total); separa pares (6.3) con `descontar` atómico; crea **Anticipo**; `Apartado`. |
| `entregarApartado` | F8; venta `origen = Apartado` por el saldo (`precioUnitario = saldo / pares`); descuenta si no estaba separado (M-AP-05); `Recogido` y `ventaFolio`. |
| `extenderPlazo` | Admin/encargado; una vez (M-AP-08). |
| `cancelarApartado` | Admin/encargado; devuelve pares separados; no es incumplimiento. |
| `revisarVencimientos` / `vencerPendientes` | 6.6 + 6.7, idempotente. Se llama al iniciar el servidor y cada hora (`tareas.js`) y antes de listar apartados, de apartar y de cada acción. |
| `simularVencimiento` | Solo fuera de producción (404 en producción); fecha límite 1 s en el pasado + `vencerPendientes` de ese folio; devuelve `{ apartado, cliente: ClienteResumen }`. |
| `aClienteResumen` (exportado) | Representación `ClienteResumen` para que 09 la reutilice en K7. |

Todas validan con `exigir(rol, accion, …)` y que la sucursal sea visible (403); un estado no permitido → M-AP-07 (409). Todo cambio de estado deja **historial** en el apartado y **movimiento** en la bitácora con la fecha del reloj inyectado.

## 4. Endpoints (`api.md` §4.6)

`POST /apartados` (201 / 200 duplicado) · `GET /mis-apartados` · `POST /apartados/:folio/whatsapp` · `GET /apartados` · `POST /apartados/:folio/confirmacion|anticipo|entrega|extension|cancelacion` · `POST /apartados/:folio/vencimiento-simulado` (la ruta **no se monta** en producción → 404). Guardias: `requiereCliente` en las del cliente y `requierePantalla('apartados')` en las del panel; el caso de uso vuelve a validar (vendedor → 403 en extender/cancelar/simular).

## 5. Estados y transiciones implementados

| Desde \ acción | Confirmar | Anticipo | Entregar | Extender* | Cancelar* | Vencer / simular* | WhatsApp (cliente) |
|---|---|---|---|---|---|---|---|
| Registrada | → Confirmada | → Apartado (separa) | → Recogido (descuenta) | +30 d (1 vez) | → Cancelado | → Vencido (sin incumplimiento) | → WhatsApp abierto |
| WhatsApp abierto | → Confirmada | → Apartado (separa) | → Recogido (descuenta) | +30 d | → Cancelado | → Vencido (sin incumplimiento) | sin cambio |
| Confirmada | M-AP-07 | → Apartado (separa) | → Recogido (descuenta) | +30 d | → Cancelado | → Vencido (**incumplimiento**) | sin cambio |
| Apartado | M-AP-07 | M-AP-07 | → Recogido (ya separado) | +30 d | → Cancelado (devuelve) | → Vencido (**incumplimiento**, devuelve) | sin cambio |
| Recogido · Cancelado · Vencido | M-AP-07 | M-AP-07 | M-AP-07 | M-AP-07 | M-AP-07 | M-AP-07 | sin cambio |

\* solo admin y encargado; "Vencer (simulación)" además solo fuera de producción. Con 2 incumplimientos activos el cliente se bloquea (6.7).

Movimientos por transición: solicitud y WhatsApp → `Apartado`; confirmar → `Apartado` "Confirmó…"; anticipo → `Salida` "Apartado AP-x" (si separa) + `Apartado` "Recibió anticipo de $X…"; entrega → `Venta` "Apartado recogido AP-x" + `Apartado` "Entregó…"; extender → `Apartado`; cancelar → `Entrada` "Apartado cancelado AP-x" (si había separados) + `Apartado` "Canceló…"; vencer → `Entrada` "Apartado vencido AP-x" (si había separados) o `Apartado` "Venció el apartado…".

## 6. Decisiones tomadas sin consultar

| # | Decisión | Motivo |
|---|---|---|
| A07-1 | La representación `Apartado` agrega `estadoVisible` (extensión compatible del contrato). | P5/K4 deben mostrar "Vencido" si la fecha pasó aunque la revisión no haya corrido. |
| A07-2 | Movimientos `Apartado` también para la solicitud ("Solicitó el apartado…"), WhatsApp abierto ("Abrió WhatsApp para…") y vencimiento sin pares ("Venció el apartado…"). Autor de la revisión automática: `sistema`. | Criterio "todo cambio de estado deja movimiento"; la §6.21 no da texto para estos casos. Los motivos viven en `MOTIVOS_APARTADO` (mi territorio), no en el dominio. |
| A07-3 | `idOperacion` opcional en el servidor para todas las acciones (si no viene, se aplica sin idempotencia); la interfaz siempre lo envía. | `api.md` lo marca opcional en confirmación/extensión/cancelación; se trata igual en anticipo/entrega para no romper clientes antiguos. |
| A07-4 | WhatsApp: el enlace es un `<a target="_blank">` cuyo `href` se arma en el navegador con `mensajeWhatsApp`/`urlWhatsApp` del dominio (WhatsApp de la sucursal o `WHATSAPP_GENERAL`, ambos en los datos de la página); al hacer clic se llama `POST …/whatsapp` para cambiar el estado. | Abrir la pestaña tras un `fetch` lo bloquearían los navegadores. |
| A07-5 | Errores de F4 en la API usan `campos.sucursalId` (no `sucursal`). | El cuerpo del contrato usa `sucursalId`. |
| A07-6 | Las tarjetas de guardia de P4 responden **200**. | La especificación no pide código y así no hay errores de consola (escenario 23). |
| A07-7 | P5 con sesión de personal muestra "Mis apartados es solo para clientes" con enlace al panel. | P5 solo define el caso sin sesión. |
| A07-8 | En P5 "Anticipo $X" muestra el pagado ("(pagado)") o, si no hay, el sugerido ("(sugerido)"). | La línea de P5 no distingue. |
| A07-9 | `revisarVencimientos` también corre antes de cada acción del panel. | Una acción sobre un apartado ya vencido debe dar M-AP-07 aunque la tarea horaria no haya pasado. |
| A07-10 | En las pruebas de API de producción se verifica la ruta sin sesión (404 vs 401 fuera de producción). | Con `produccion` la cookie es `Secure` y supertest (HTTP) no la reenvía. |

## 7. Pruebas

- Unitarias (`pruebas/unitarias/apartados/`): 20 pruebas — plazo de 30 días, extensión única y a los 61 días vence, anticipo mínimo/máximo, separación, idempotencia del anticipo (no separa dos veces, el rechazo se repite igual), entrega con y sin separación (M-AP-05), cancelación con devolución, vencimiento con y sin incumplimiento (reloj inyectado, idempotente), bloqueo con 2, desbloqueo con base, duplicado, cliente bloqueado, permisos, visibilidad por sucursal, historial y movimientos, modelos de vista.
- API y páginas (`pruebas/api/apartados/`): 8 pruebas — escenarios 6, 7, 8 (incluido el corte de caja con venta y anticipo) y 9; vendedor no extiende/cancela/simula; cliente no ve lo de otro; personal solo sus sucursales; 401/403/404/409; producción; P4 (guardias y flujo), P5 (estado visible "Vencido") y K4.
- `npm test`: **278 pruebas, 278 correctas, 0 fallidas**.

## 8. Para otros agentes

- **09 (Clientes K7):** antes de `GET /clientes` llama `revisarVencimientos(contenedor)`; usa `aClienteResumen(usuario, cliente, apartados)` de `casos-uso/apartados/index.js`. El desbloqueo es `desbloquear(cliente)` del dominio.
- **12 (Informes):** los anticipos se guardan con `repos.anticipos.crear` (concepto "Anticipo" en el corte) y la entrega crea la venta `origen = Apartado` con la forma de pago elegida.
- **13 (Sincronización):** tipos `confirmacion`, `anticipo`, `entrega`, `extension`, `cancelacion` = `confirmarApartado`, `registrarAnticipo`, `entregarApartado`, `extenderPlazo`, `cancelarApartado` con `{ folio, idOperacion, … }`; la idempotencia ya la resuelve `ejecutarIdempotente`.
