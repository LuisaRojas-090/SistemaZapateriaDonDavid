# Contrato de sesión y guardias — Zapatería Don David

> Dueño: agente 04 Autenticación · Versión 1.0 · 13/12/2026.
> Código: `src/presentacion/middlewares/sesion.js` y `src/presentacion/middlewares/guardias.js`.
> Base: `docs/contratos/README.md` §7 (forma de la sesión y del contexto, de 02).
> Todo cambio a este contrato se pide al orquestador y se anota en `docs/contratos/CAMBIOS.md`.

## 1. Qué ya está montado (no hagas nada)

`app.js` (02) monta `crearMiddlewareSesion({ entorno, contenedor })` antes de todas las rutas. Devuelve tres middlewares, en este orden:

| # | Middleware | Qué hace |
|---|---|---|
| 1 | `express-session` | Cookie `dd.sid`: `HttpOnly`, `SameSite=Lax`, `Secure` en producción, `maxAge` 30 min con `rolling: true` (6.20). Almacén: `contenedor.almacenSesiones` si no es `null` (PostgreSQL, backend/04); si no, memoria. Sin `SECRETO_SESION` el servidor no arranca. |
| 2 | `contextoSesion` | En cada petición: vence la sesión tras 30 min sin actividad (con `contenedor.reloj`), verifica que la cuenta siga **activa** (si no, destruye la sesión y sigue como sin sesión), refresca nombre, rol, sucursal y `debeCambiarContrasena` desde el repositorio y deja `req.contexto` y `res.locals.*` (§2). |
| 3 | `exigirCambioContrasena` | **Global.** Con contraseña temporal solo se permite lo de §4. |

Los estáticos se sirven antes de la sesión: CSS, JS, imágenes y `/js/dominio/` nunca pasan por las guardias.

## 2. Qué deja en cada petición

```js
req.session.usuario = { id, usuario, nombre, rol, sucursalId, debeCambiarContrasena }; // README §7
req.session.sucursalTrabajoId;    // "Trabajando en" (6.10); se reinicia a sucursalId en cada inicio de sesión
req.session.ultimaActividad;      // ISO, para el vencimiento de 30 min

req.contexto = {                  // lo reciben TODOS los casos de uso
  usuario,                        // { id, usuario, nombre, rol, sucursalId, sucursalBase } o null
  rol, nombreRol, esPersonal,
  sucursalTrabajo,                // Sucursal o null (admin = "Todas las sucursales"; cliente)
  sucursalesVisibles, sucursalIdsVisibles,   // null = todas (admin)
  opcionesTrabajandoEn,           // Sucursal[]: activas + la actual (solo encargado y vendedor; [] para los demás)
  pantallas,                      // [{ clave, titulo, ruta, icono }] del rol, en el orden del menú (§4.1)
  pantallaInicial,                // '/panel/informes' · '/panel/punto-de-venta' · '/catalogo' · null
  debeCambiarContrasena,          // boolean
  cliente,                        // SOLO rol cliente: { bloqueado, motivoBloqueo }
};
req.sesionExpirada;               // true en la petición en que se detecta que la sesión venció

res.locals.sesion          = req.contexto si hay sesión, si no null   // para los layouts
res.locals.contexto        = req.contexto (siempre)
res.locals.sesionExpirada  = req.sesionExpirada
res.locals.aviso           = { texto, tono } | null                  // toast después de redirigir (§6)
```

**Vencimiento (escenario 20).** Hay dos caminos y los dos terminan igual:
- El navegador ya descartó `dd.sid` (30 min sin peticiones). Se detecta con la cookie `dd.activa` (HttpOnly, sin datos, 12 h), que se crea al iniciar sesión y se borra al cerrarla.
- El servidor ve que `ultimaActividad` tiene más de 30 min (relojes inyectados en pruebas).

En ambos casos `req.sesionExpirada = true` una sola vez. Una página protegida redirige a `/iniciar-sesion?expirada=1&siguiente=…` (P6 muestra M-AUT-09). La API responde `401 sesion_expirada`. Las páginas públicas siguen como visitante.

## 3. Guardias

```js
import { requiereSesion, requierePersonal, requiereCliente, requierePantalla, requiereAccion }
  from '../../middlewares/guardias.js';
```

| Guardia | Página (sin cumplir) | API (sin cumplir) |
|---|---|---|
| `requiereSesion` | `303` → `/iniciar-sesion?siguiente=<url>` (`&expirada=1` si venció) | `401 no_autenticado` (`sesion_expirada` si venció) |
| `requierePersonal` | Sin sesión: vista **solo personal** (401) "Esta zona es solo para el personal…"; si venció, `303` a iniciar sesión con `expirada=1`. Cliente: vista solo personal (401). | Sin sesión `401`; cliente `403 sin_permiso` |
| `requierePantalla(clave)` | Como `requierePersonal` y, si el rol no la tiene (`puedeVerPantalla`), **Acceso denegado** (403): "Tu rol (Vendedor) no tiene permiso para ver Inventario." | Como `requierePersonal` y `403 sin_permiso` |
| `requiereAccion(accion, fn?)` | Sin sesión como `requiereSesion`; sin permiso `403` (vista de error) | `401` / `403 sin_permiso` M-PERM-01 |
| `requiereCliente` | **No corta** (D-13): deja `req.guardiaCliente` / `res.locals.guardiaCliente` = `{ caso, expirada, bloqueado, motivo, urlIniciarSesion }` con `caso` = `'sin-sesion'` · `'personal'` · `'bloqueado'` · `null` (cliente que puede apartar). La página de 07 pinta la tarjeta. | Sin sesión `401`; personal `403`. **No** corta al cliente bloqueado (Mis apartados se puede ver): el caso de uso de apartar lo rechaza con M-AP-06. |

- `clave` de `requierePantalla` acepta la clave (`'inventario'`) o la ruta (`'/panel/inventario'`) de `PANTALLAS`.
- `requiereAccion` arma el contexto de `puede()` con `{ sucursalTrabajoId, produccion }` y le agrega lo que devuelva `fn(req)`: `{ sucursalId, origenId, destinoId, bloqueado }`.
- `siguiente` solo se agrega en peticiones `GET`. P6 y los casos de uso lo filtran con `rutaSiguienteSegura`: debe empezar con una sola `/`, así que `//x`, `/\x` y `https://…` se ignoran.
- **Las guardias no reemplazan el permiso del caso de uso.** Cada caso de uso vuelve a llamar `exigir(...)` (plantilla de 02). Las guardias deciden la respuesta HTTP correcta (página o JSON) antes de trabajar.

### 3.1 Ejemplos — páginas (`modulos/<m>/rutas.js`)

```js
import { requierePantalla, requiereCliente } from '../../middlewares/guardias.js';

export default function (router, { contenedor }) {
  // K2: vendedor → 403 "Acceso denegado"; sin sesión → "solo personal"
  router.get('/panel/inventario', requierePantalla('inventario'), async (req, res, next) => {
    try {
      const datos = await listarInventario(contenedor, req.contexto);
      res.render('paginas/inventario/inventario', datos);
    } catch (e) { next(e); }
  });

  // P4 (07): la guardia solo anota el caso; la vista decide qué tarjeta mostrar
  router.get('/apartar/:sku', requiereCliente, async (req, res, next) => {
    const g = req.guardiaCliente;      // { caso: 'sin-sesion'|'personal'|'bloqueado'|null, motivo, urlIniciarSesion }
    // caso 'sin-sesion' → botón a g.urlIniciarSesion ("Inicia sesión para apartar")
    // caso 'personal'   → "Solo los clientes pueden apartar" + botón "Cerrar sesión" (§5)
    // caso 'bloqueado'  → "Tu cuenta está bloqueada para apartar" · "Motivo: " + g.motivo
  });
}
```

### 3.2 Ejemplos — API (`modulos/<m>/api.js`)

```js
import { requierePantalla, requiereAccion, requierePersonal, requiereCliente } from '../../middlewares/guardias.js';

router.post('/productos', requierePantalla('inventario'), manejar(...));            // escenario 15 → 403
router.put('/productos/:sku/fotos/:ranura', requiereAccion('fotos.gestionar'), manejar(...));
router.post('/traspasos/:folio/recepcion', requierePersonal, manejar(...));         // la condición destino = sucursal de trabajo la valida el caso de uso
router.post('/apartados', requiereCliente, manejar(...));                           // 401 / 403; bloqueado → M-AP-06 en el caso de uso
router.post('/demo/:destino', requiereAccion('traspasos.recibir', (req) => ({ destinoId: req.params.destino })), manejar(...));
```

## 4. Contraseña temporal (`exigirCambioContrasena`, global)

Mientras `req.contexto.debeCambiarContrasena` sea `true`, solo se permite:

| Método | Ruta |
|---|---|
| GET, POST | `/cambiar-contrasena` |
| POST | `/cerrar-sesion` |
| DELETE | `/api/v1/sesion` |
| PUT | `/api/v1/sesion/contrasena` |
| GET | `/api/v1/salud` |

Cualquier otra **página** responde `303` → `/cambiar-contrasena`. Cualquier otro **endpoint** responde `403 sin_permiso` con "Por seguridad, crea una contraseña nueva para continuar."

## 5. Rutas de Autenticación (para enlazar desde otros módulos)

| Ruta | Para qué | Quién la enlaza |
|---|---|---|
| `GET /iniciar-sesion?siguiente=<ruta interna>` | P6 | 05 (botón "Entrar" con la página actual), 07 (P4/P5) |
| `GET /crear-cuenta?siguiente=…` | P7 | P6 (ya lo hace), 05 |
| `GET /cambiar-contrasena` | P8 (obligatoria o voluntaria) | 05: enlace en el menú de la cuenta |
| `POST /cerrar-sesion` | Cierra y redirige (personal → `/iniciar-sesion`, cliente → `/`) | 05: `<form method="post" action="/cerrar-sesion">` con botón `data-dd-confirmar="¿Estás seguro de cerrar sesión?"`; 07 en P4 "Solo los clientes pueden apartar" |
| `PUT /api/v1/sesion/sucursal-trabajo` `{ sucursalId }` | "Trabajando en" | 05: selector con `req.contexto.opcionesTrabajandoEn`; responde la `Sesion` nueva |

## 6. Utilidades publicadas (`middlewares/sesion.js`)

| Función | Uso |
|---|---|
| `abrirSesion(req, res, datos, { ahora })` | Regenera el id de sesión (6.20) y guarda `datos` (`resultado.sesion` de los casos de uso). Solo la usa 04. |
| `cerrarSesionEnPeticion(req, res)` | Destruye la sesión y borra `dd.sid` y `dd.activa`. |
| `avisarTrasRedirigir(req, texto, tono)` | Toast para la **siguiente** página: queda en `res.locals.aviso` y se consume una vez. **05 lo pinta en los 3 layouts:** `<div hidden data-dd-toast="<%= aviso.texto %>" data-dd-toast-tono="<%= aviso.tono %>">` (lo muestra `iniciar.js`). Se usa para "Contraseña actualizada" al ir a la pantalla inicial. |
| `recalcularContexto(req, res, contenedor)` | Vuelve a armar `req.contexto` si la sesión cambió en la misma petición. |
| `urlIniciarSesion(req, { expirada })` (en `guardias.js`) | URL de P6 que regresa a la página actual. |

## 7. Casos de uso de Autenticación para otros agentes

`src/aplicacion/casos-uso/autenticacion/index.js`, con la firma `(contenedor, contexto, datos, opciones?)`.

| Caso de uso | Lo usa | Devuelve |
|---|---|---|
| `generarContrasenaTemporal(contenedor, contexto, { usuario })` | **09** (K7 "Contraseña temporal", K8 "Contraseña temporal" y alta de empleado) | `{ usuario, nombre, rol, contrasenaTemporal }`: 8 caracteres sin `0 O 1 l I`, guardada cifrada con `contrasenaTemporal = true`. **Se muestra una sola vez y no se guarda en claro.** Solo admin (`empleados.gestionar` / `clientes.gestionar`); si no, `ErrorSinPermiso`; usuario inexistente → `ErrorNoEncontrado`. |
| `crearContrasenaTemporal()` | 09, si crea el empleado en su propia unidad de trabajo | El texto en claro. Cífralo con `obtenerCifrador().cifrar(t)` |
| `obtenerSesion(contenedor, contexto)` | 05, 13 | Representación `Sesion` de `api.md` §3 |
| `iniciarSesion`, `registrarCliente`, `cambiarContrasena`, `cambiarSucursalTrabajo`, `cerrarSesion` | 04 | — |

**Cifrador.** La capa de aplicación no importa paquetes (§3.3). Por eso bcrypt (`src/seguridad/contrasenas.js`, costo 12) se registra con `fijarCifrador()` al crear el middleware de sesión. En pruebas, pasa `{ cifrador: crearCifrador({ costo: 4 }) }` como `opciones`.

## 8. Seguridad (lo que garantiza este contrato)

- bcrypt costo 12. Un usuario inexistente se compara contra un hash fijo del mismo costo. Inexistente y contraseña mala dan el mismo `401` M-AUT-01 y tardan lo mismo.
- M-AUT-10 (cuenta desactivada) solo se dice a quien escribió la contraseña correcta.
- Límite de intentos (`src/seguridad/limitadores.js`): 5 **fallidos** por IP + usuario en 15 min → `429` M-AUT-02 (D-05). La API y la página P6 comparten el conteo; los inicios correctos no cuentan.
- La sesión se regenera al iniciar sesión, al crear cuenta y al cambiar la contraseña.
- Ninguna respuesta incluye `hashContrasena` (`UsuarioPublico` = `usuarioPublico()` + `nombreRol`).
- Los formularios de P6–P8 vuelven a pintarse con **200** y el error en la página. Así el navegador no escribe "Failed to load resource" en la consola (escenario 23). La API usa siempre los códigos de la §11.

## 9. Etapa B (backend)

| Pieza | Qué cambia |
|---|---|
| `contenedor.almacenSesiones` | backend/04 lo entrega (`connect-pg-simple`); `sesion.js` lo usa sin cambios |
| `src/seguridad/limitadores.js` | Pasa a backend/04 (plan §5.1): `crearLimitadorInicioSesion({ store })` acepta un almacén compartido |
| `repos.sesiones.revocarDeUsuario` | Ya no hace falta para desactivar cuentas: `contextoSesion` revisa `activo` en cada petición |
