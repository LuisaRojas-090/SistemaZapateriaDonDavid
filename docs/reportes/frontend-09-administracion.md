# Reporte del agente 09 · Administración (Sucursales, Empleados y Clientes)

> Fecha: 13/12/2026 · Rama `frontend-maricruz` · Trabajé en modo autónomo; las decisiones ambiguas están en §7.

## 1. Qué se entregó

| Pieza | Archivo(s) |
|---|---|
| Casos de uso | `src/aplicacion/casos-uso/administracion/` (`_comun.js`, `sucursales.js`, `empleados.js`, `clientes.js`, `index.js`) |
| API `/api/v1` | `src/presentacion/modulos/administracion/api.js` |
| Páginas K7, K8, K9 | `src/presentacion/modulos/administracion/{rutas,modelos-vista}.js` · `src/presentacion/vistas/paginas/administracion/{sucursales,empleados,clientes,_modal-contrasena}.ejs` |
| Navegador | `src/presentacion/publico/js/administracion/{_comun,sucursales,empleados,clientes}.js` |
| Pruebas | `pruebas/unitarias/administracion/{casos-uso,vistas}.test.js` · `pruebas/api/administracion/{_app.js,administracion.test.js}` |
| Capturas | `docs/reportes/capturas/frontend-09/` (23 imágenes) |

No toqué archivos de otros agentes. Las tres pantallas aparecen solas en el menú del admin, porque ya estaban en `PANTALLAS`.

## 2. Pantallas

Las tres pantallas usan el mismo patrón que K2 y K4. El servidor incrusta los datos en la página y `/js/administracion/*.js` pinta la lista. Mientras carga se ve un **esqueleto**. Cada lista tiene su **estado vacío** y un **estado de error con "Reintentar"**. Después de cada acción solo se vuelve a pintar la tarjeta que cambió. Solo uso componentes de 03, clases del tema y utilidades de Bootstrap.

### K9 Sucursales — `/panel/sucursales`
- Título y texto de la §8.2. El botón superior "Agregar producto a sucursales" lleva a `/panel/inventario?nuevo=1`. Arriba de la lista hay un contador "n sucursales · n activas".
- Hay una tarjeta por sucursal: la principal primero y las demás por nombre. Cada tarjeta muestra:
  - el nombre, con la insignia "Principal" (acento) en la principal;
  - "n modelos con existencia · n pares";
  - "WhatsApp: 418 123 4567" o "Sin WhatsApp";
  - la insignia Activa (éxito) o Inactiva (neutra).
- Botones de cada tarjeta:
  - "Agregar producto" (solo en sucursales activas) → `/panel/inventario?nuevo=1&suc=<id>`;
  - "Editar WhatsApp" abre un modal con el campo de F10;
  - "Desactivar" (`toggle_off`) o "Activar" (`toggle_on`). No aparece en la principal. Desactivar pide confirmación de peligro con el texto literal.
- Desplegable "Ver modelos en esta sucursal": botón con `aria-expanded` y `aria-controls`. Su ícono `expand_more` gira 180° con los tokens de duración y curva, y no gira si el usuario pidió movimiento reducido. La lista va en 2 columnas desde `lg` y muestra:
  - el SKU en `font-monospace`;
  - el nombre del modelo;
  - **n pares**;
  - "También en: …", donde las sucursales inactivas aparecen como "(inactiva)".
- F10 "Nueva sucursal" va al final: campos y botón en una fila en escritorio, apilados en 360 px (verificado). El nombre repetido se avisa también en el navegador. Debajo está la nota de la §8.2 y el enlace a Empleados.

### K8 Empleados — `/panel/empleados`
- F11 en dos columnas (`dd-formulario__rejilla--dos`). Vendedor es el rol predeterminado y solo se ofrecen sucursales activas.
- Al crear un empleado se abre el modal "Empleado creado" con:
  - el usuario;
  - la contraseña temporal en `fs-2` monoespaciada, con el botón "Copiar" (si el portapapeles falla, el texto queda seleccionado para copiarlo a mano);
  - el aviso "Anótala y entrégala al empleado; no se volverá a mostrar.".
- **Al cerrar el modal, la contraseña se borra del DOM** (verificado). El servidor nunca la escribe en el HTML.
- "Personal registrado" muestra los administradores primero, luego encargados y vendedores, y dentro de cada grupo por nombre. Cada tarjeta lleva:
  - nombre, (usuario) e insignia del rol, más "Tu cuenta" o "Contraseña temporal pendiente de cambiar" cuando aplica;
  - para el admin, "Todas las sucursales";
  - para los demás, un selector de sucursal con las activas más la actual. Al cambiarlo se reasigna en ese momento con el toast "Sucursal asignada"; si falla, vuelve al valor anterior;
  - "Contraseña temporal": pide confirmación y abre el mismo modal;
  - "Eliminar": no aparece para administradores ni para la cuenta propia. Pide confirmación con el texto literal y, al terminar, el foco pasa a "Personal registrado".

### K7 Clientes — `/panel/clientes`
- Título "Clientes y bloqueos" y la regla de la §8.2.
- Buscador por nombre, usuario o teléfono. El teléfono se puede escribir con espacios o guiones. Busca en la API al enviar, mientras se escribe (con 350 ms de espera) y al limpiar. Conserva `?buscar=` en la URL y descarta respuestas viejas.
- Tarjeta por cliente:
  - nombre (usuario);
  - "Tel. … · n apartado(s) · Incumplimientos activos x/2";
  - insignia Activo o Bloqueado;
  - "Motivo: …" si está bloqueado;
  - "Historial: AP-…, AP-…" si tiene incumplimientos;
  - "Desbloquear" (solo bloqueados, con la confirmación literal) y "Contraseña temporal".
- Orden: bloqueados primero, luego por nombre.
- Hay dos vacíos distintos: "Aún no hay clientes registrados." (no hay ninguno) y "Ningún cliente coincide con la búsqueda." (la búsqueda no encontró nada).

### Verificación en navegador (Chrome, 360 y 1280 px, y texto al 130 %)
Usé un script con Playwright sobre la app real con la semilla. Pasaron **59 comprobaciones**:
- Sin desplazamiento horizontal en las 3 pantallas, a los dos anchos y al 130 %.
- La flecha del desplegable queda girada 180°.
- F10 se apila en 360 px.
- K9 → K2 abre el alta con Her-Vaz marcada y Don David sin marcar.
- La contraseña desaparece del DOM al cerrar el modal.
- Reasignar cambia la sucursal en el repositorio.
- Eliminar quita la tarjeta.
- Búsqueda por teléfono, desbloqueo con el historial conservado, y error → Reintentar.

En la consola solo aparecieron dos errores, ninguno de este módulo:
- el 404 de `/panel/informes` al iniciar sesión (ese módulo, de 12, todavía no existe);
- el 500 que provoqué a propósito para probar el estado de error.

### Capturas (`docs/reportes/capturas/frontend-09/`)
- **K9:** `sucursales-{360,1280}` (con el desplegable abierto) · `sucursales-360-130` · `sucursales-formulario-360` · `sucursales-errores-1280` · `sucursales-desactivar-1280` · `sucursales-whatsapp-1280` · `sucursales-despues-1280` · `sucursales-agregar-producto-1280`
- **K8:** `empleados-{360,1280}` · `empleados-360-130` · `empleado-creado-{360,1280}` · `empleados-errores-1280` · `empleados-eliminar-1280`
- **K7:** `clientes-{360,1280}` · `clientes-360-130` · `clientes-sin-resultados-1280` · `clientes-desbloquear-1280` · `clientes-desbloqueado-1280` · `clientes-error-1280`

En las capturas de página completa, la barra fija del panel aparece a media página. Es un efecto de la captura, no de la pantalla.

## 3. Casos de uso (`src/aplicacion/casos-uso/administracion/`)

| Caso de uso | Implementado |
|---|---|
| `listarSucursales(c, ctx, { activas, conModelos })` | Todo el personal; el cliente recibe 403. El personal recibe `Sucursal[]`. El admin recibe `SucursalResumen[]` (`modelos`, `pares`) y, con `conModelos`, también `listaModelos: { sku, nombre, pares, tambienEn }[]`. La principal va primero. |
| `crearSucursal` | F10. Si el nombre ya existe (sin distinguir mayúsculas ni espacios extra) → 409 con `campos.nombre` = M-SU-02. La sucursal queda activa y no principal, con `creadaEn` del reloj. |
| `cambiarEstadoSucursal` | `activa` debe ser booleano (si no, 400). Desactivar la principal → 409 M-SU-03. Las existencias no se tocan. |
| `actualizarWhatsappSucursal` | `F10.validarWhatsapp`: 10 dígitos o vacío. |
| `listarEmpleados` / `listarEmpleadosDeSucursal` | Solo cuentas activas. La segunda está permitida a todo el personal (`empleados.listarDeSucursal`), devuelve solo `{ id, nombre, rol }` y da 404 si la sucursal no existe. |
| `crearEmpleado` | F11 con una sucursal activa (si no, M-EM-02). El usuario debe ser único entre personal, clientes y cuentas eliminadas (409 M-AUT-03). Genera la contraseña con `crearContrasenaTemporal` y la guarda cifrada con `obtenerCifrador().cifrar`. Devuelve `{ empleado, contrasenaTemporal }`. |
| `reasignarSucursal` | Solo encargado o vendedor (si no, 400 en `campos.sucursalId`), y solo a una sucursal activa. |
| `eliminarEmpleado` | No a sí mismo ni a un admin (409 M-EM-03). Pone `activo=false` y llama a `RepositorioSesiones.revocarDeUsuario`. La cuenta se conserva para la bitácora. |
| `restablecerContrasena` | Exige ser admin antes de buscar la cuenta, para no revelar cuáles existen. Usa `generarContrasenaTemporal` (de 04), que vuelve a exigir `clientes.gestionar` o `empleados.gestionar`, y luego revoca las sesiones. Cuenta inexistente o inactiva → 404. |
| `listarClientes` | Primero llama a **`revisarVencimientos`** (de 07). Devuelve `ClienteResumen` (con `aClienteResumen` de 07) filtrados por F14 `buscar` y ordenados con los bloqueados primero. |
| `desbloquearCliente` | 6.7 con `desbloquear()` del dominio, dentro de una unidad de trabajo. Si el cliente no está bloqueado, no cambia nada. |

## 4. Endpoints (`api.md` §4.4)

| Ruta | Guardia | Notas |
|---|---|---|
| `GET /sucursales` | `requierePersonal` | `?activas=1`; `?detalle=1` (solo admin) agrega `listaModelos`. Respuesta sin caché. |
| `POST /sucursales` · `PATCH /sucursales/:id` | `requierePantalla('sucursales')` | El PATCH acepta `{ activa }` y/o `{ whatsapp }`; sin ninguno → 400. |
| `GET /empleados` | `requierePersonal` | Sin `?sucursal`, solo el admin (los demás reciben 403); con `?sucursal`, todo el personal. |
| `POST /empleados` · `PATCH`/`DELETE /empleados/:usuario` | `requierePantalla('empleados')` | El POST responde 201 sin caché; el DELETE responde 204. |
| `POST /usuarios/:usuario/contrasena-temporal` | `requierePersonal` + caso de uso | Responde `{ contrasenaTemporal, usuario, nombre, rol }` sin caché. |
| `GET /clientes` · `POST /clientes/:usuario/desbloqueo` | `requierePantalla('clientes')` | No choca con `POST /clientes` (registro, de 04). |

## 5. Pruebas

- **Unitarias (18).** Cubren:
  - sucursal duplicada con otra capitalización o espacios;
  - principal no desactivable;
  - **escenario 16**: El Inge inactiva desaparece del catálogo, de los filtros, de los destinos de F9, de "Trabajando en" y de empleados nuevos;
  - resumen y "También en";
  - WhatsApp;
  - **escenario 17**: contraseña de 8 caracteres sin ambiguos, guardada solo como hash bcrypt, que obliga a cambiarla;
  - empleado duplicado contra un cliente, contra el personal y contra una cuenta inactiva;
  - validación F11 completa;
  - lista de empleados y empleados de una sucursal;
  - reasignar;
  - eliminarse a sí mismo o a un admin; eliminar desactiva, revoca y conserva la cuenta;
  - contraseña temporal de empleado y de cliente;
  - **escenario 9**: el desbloqueo conserva el historial y el cliente puede apartar de nuevo;
  - revisión de vencimientos antes de listar, con orden y búsqueda;
  - permisos 403 para encargado, vendedor y cliente;
  - modelos de vista con los textos literales.
- **API y páginas (10).** Cubren:
  - 401 sin sesión y 403 para encargado, vendedor y cliente en los 9 endpoints del admin;
  - forma de las respuestas para personal y admin;
  - alta y PATCH de sucursales (400, 404, 409);
  - escenarios 9, 16 y 17 de punta a punta;
  - empleado eliminado: su sesión abierta da 401 y al volver a entrar recibe M-AUT-10;
  - contraseña temporal: la sesión abierta queda limitada a cambiarla y la contraseña anterior deja de servir;
  - K7, K8 y K9: 200 para el admin, "Acceso denegado" para los demás, "solo personal" sin sesión;
  - `/panel/inventario?nuevo=1&suc=3` → alta con la sucursal 3 marcada.
- **`npm test`: 322 pruebas, 322 correctas, 0 fallidas** (eran 294 antes de este agente).

### Criterios de aceptación
- [x] Escenarios 9 (desbloqueo), 16 y 17 pasan (pruebas unitarias, de API y en navegador).
- [x] La contraseña temporal se muestra una sola vez y nunca se guarda en texto plano: solo queda el hash; la respuesta es `no-store`; no aparece en listas ni en el HTML; se borra del DOM al cerrar el modal.
- [x] Un empleado eliminado no puede iniciar sesión (M-AUT-10) y su sesión abierta deja de funcionar (la guardia de 04 revisa `activo` en cada petición, y además se llama a `revocarDeUsuario`).
- [x] "Agregar producto" de una sucursal abre el alta de Inventario con esa sucursal marcada.

## 6. Pendientes y avisos para otros agentes

- **Backend/04:** en el modo simulado, `revocarDeUsuario` devuelve 0 porque las sesiones viven en memoria. Aun así, en este modo:
  - una cuenta eliminada se corta en la siguiente petición (la guardia revisa `activo`);
  - tras una contraseña temporal, la sesión abierta solo puede ir a `/cambiar-contrasena` (la guardia revisa `contrasenaTemporal`).

  La revocación real queda para PostgreSQL. Si el admin restablece **su propia** contraseña, con PostgreSQL perderá también su sesión: ve el modal y la siguiente petición lo manda a iniciar sesión.
- **11 Traspasos:** `listarEmpleadosDeSucursal` y `GET /api/v1/empleados?sucursal=:id` ya están listos para el campo "Para" de F9.
- **12 Informes:** al iniciar sesión, el admin va a `/panel/informes`, que todavía da 404.

## 7. Decisiones tomadas sin consultar

| # | Decisión | Motivo |
|---|---|---|
| A09-1 | `GET /sucursales?detalle=1` (solo admin) agrega `listaModelos`. Es una extensión compatible. | K9 necesita "Ver modelos" y "También en" al recargar sin recargar la página. Sin el parámetro, la respuesta es exactamente la del contrato. |
| A09-2 | En "También en" aparecen las sucursales inactivas con existencia, marcadas "(inactiva)". | La pantalla es de inventario interno: los pares siguen ahí. |
| A09-3 | "Historial: …" de K7 muestra los folios de los **incumplimientos**, incluidos los que ya no cuentan tras un desbloqueo. | La §8.2 lo condiciona a "si tiene incumplimientos" y la regla 6.7 dice que el historial se conserva. |
| A09-4 | `POST /usuarios/:usuario/contrasena-temporal` responde también `usuario`, `nombre` y `rol` (además de `contrasenaTemporal`). | El modal muestra el usuario. Son campos extra compatibles con el contrato. |
| A09-5 | Reasignar a un admin → 400 `campos.sucursalId`. Un empleado inexistente, inactivo o cliente → 404. | El contrato solo prevé 400/403/404 para este endpoint. |
| A09-6 | Desbloquear a un cliente que no está bloqueado no cambia nada (devuelve 200 con su resumen). | Así no se reinicia la base de incumplimientos de un cliente con 1 incumplimiento activo. |
| A09-7 | "Personal registrado" va ordenado por rol (admin, encargado, vendedor) y luego por nombre. | La especificación no fija el orden. |
| A09-8 | Hay 3 estilos en línea mínimos: `flex-basis`/`padding-top` en la fila de F10, y `transform`/`transition` en la flecha del desplegable. | No existe una clase de 03 para "fila apilada en < 420 px" ni para "ícono que gira". La CSP permite atributos `style`. **Propuesta a 03:** clases `.dd-fila-formulario` y `.dd-desplegable__icono[aria-expanded=true]`. |
| A09-9 | Toasts propios donde la §10 no fija texto: "Sucursal asignada" (literal de este agente), "<Sucursal> quedó inactiva" / "está activa", "WhatsApp actualizado" / "quitado", "Se eliminó el acceso de <usuario>" y "Contraseña copiada". Uso los de la §10 cuando existen ("Sucursal agregada", "Empleado creado", "Cliente desbloqueado"). | Toda acción confirma su resultado. |
| A09-10 | Corrí `npm install` porque no estaban instaladas las dependencias para las pruebas. Devolví `package-lock.json` a su estado original (npm lo había cambiado en una línea). | Fuera de mi territorio. |
