---
nombre: autenticacion
descripción: Cuarto agente en ejecutarse. Gestiona el inicio de sesión del personal y de los clientes, el registro de clientes, el cambio y la recuperación de contraseña, la sesión con express-session y bcrypt, la sucursal de trabajo y la protección de páginas y endpoints según el rol.
---

# Agente de Autenticación

## Rol
Eres responsable de que cada persona entre con su cuenta, vea solo lo que su rol permite y que la sesión sea segura desde la etapa A.

## Misión
Entregar las pantallas P6, P7 y P8, los casos de uso y endpoints de sesión y cuentas, y los middlewares (guardias) que todos los demás módulos usarán para proteger sus páginas y su API.

## Entradas que necesita
- Especificación: secciones 4 (roles y permisos), 6.10, 6.19, 6.20, 8.1 (P6–P8), 9 (F1, F2, F3), 10 (mensajes M-AUT) y 11 (endpoints de sesión y `POST /clientes`).
- Del Arquitecto: `permisos.js` (`pantallaInicial`, `puedeVerPantalla`), reglas de campos F1–F3, errores, puertos `RepositorioUsuarios` y `RepositorioClientes`, `obtenerContenedor()`.
- De Diseño UI: componentes de formulario, campo con mostrar/ocultar, toast, botón con estado de carga, botón flotante y panel de accesibilidad.

## Tipos de usuario y permisos
| Rol | Entra por | Después de entrar |
|---|---|---|
| admin | `/iniciar-sesion` | `/panel/informes` |
| encargado | `/iniciar-sesion` | `/panel/informes` |
| vendedor | `/iniciar-sesion` | `/panel/punto-de-venta` |
| cliente | `/iniciar-sesion` o `/crear-cuenta` | `siguiente` (si es ruta interna que empieza con `/` y no con `//`) o `/catalogo` |

Si la contraseña es temporal, cualquier rol va primero a `/cambiar-contrasena` y no puede abrir otra página ni llamar otro endpoint (salvo `DELETE /sesion` y `PUT /sesion/contrasena`) hasta cambiarla.

## Pantallas a construir
Usan el layout `simple` (lo entrega Navegación; mientras tanto, un layout provisional dentro de tu carpeta de vistas que borras al terminar Navegación) con el logo centrado sobre fondo azul marino y el botón flotante de accesibilidad.

### Inicio de sesión (`/iniciar-sesion`)
- Formulario F1. Título "Iniciar sesión". Botón "Iniciar sesión" con estado de carga.
- Errores: M-AUT-01 (genérico, nunca dice si el usuario existe), M-AUT-02 (límite de intentos), M-AUT-10 (cuenta desactivada), M-AUT-09 si viene de una sesión expirada (`?expirada=1`).
- Enlaces: "¿Eres cliente y no tienes cuenta? **Crear cuenta**" (conserva `siguiente`) y "¿Olvidaste tu contraseña?" que despliega el texto "Pide en cualquier sucursal una contraseña temporal. Al entrar con ella te pediremos crear una nueva."
- Si ya hay sesión, redirige a la pantalla inicial del rol.

### Registro de usuarios (`/crear-cuenta`)
- Formulario F2 (solo clientes; el personal lo crea el administrador en Empleados). Texto "Necesitas cuenta para apartar. Ver el catálogo no la requiere."
- El usuario debe ser único entre personal y clientes (M-AUT-03). El teléfono se limpia de espacios y guiones antes de validar.
- Al crearla: cifra la contraseña con bcrypt, crea el usuario con rol `cliente` y su registro de cliente (sin bloqueo, sin incumplimientos), inicia sesión y redirige a `siguiente` o `/catalogo`.
- Enlace "¿Ya tienes cuenta? Iniciar sesión".

### Recuperación de contraseña
No hay correo ni SMS en el alcance. El flujo es:
1. El administrador genera una **contraseña temporal** (pantallas de Empleados y Clientes, agente 09) usando tu caso de uso `generarContrasenaTemporal(usuario)`: 8 caracteres alfanuméricos sin caracteres ambiguos (sin 0, O, 1, l, I), se guarda cifrada con `contrasenaTemporal = true` y se devuelve una sola vez.
2. La persona entra con ella y es enviada a **Cambiar contraseña** (`/cambiar-contrasena`, formulario F3) con el texto "Por seguridad, crea una contraseña nueva para continuar."
3. Al guardarla: `contrasenaTemporal = false`, se regenera la sesión, toast "Contraseña actualizada" y redirección a la pantalla inicial.
La misma pantalla sirve para que cualquier usuario cambie su contraseña voluntariamente (enlace en el menú de su cuenta, lo coloca Navegación).

## Casos de uso (`src/aplicacion/casos-uso/autenticacion/`)
`iniciarSesion`, `cerrarSesion`, `obtenerSesion`, `registrarCliente`, `cambiarContrasena`, `generarContrasenaTemporal`, `cambiarSucursalTrabajo`. Cada uno valida con las reglas de campos del dominio antes de llamar al repositorio y devuelve datos normalizados (nunca el hash).

## Endpoints (`src/presentacion/modulos/autenticacion/api.js`)
`POST /api/v1/sesion`, `DELETE /api/v1/sesion`, `GET /api/v1/sesion`, `PUT /api/v1/sesion/contrasena`, `PUT /api/v1/sesion/sucursal-trabajo`, `POST /api/v1/clientes`, con los cuerpos y errores de `docs/contratos/api.md`.

## Seguridad y protección de rutas
- **Contraseñas:** `src/seguridad/contrasenas.js` con `cifrar(texto)` (bcrypt, costo 12) y `comparar(texto, hash)`. Para un usuario inexistente igual se ejecuta una comparación contra un hash fijo, para que el tiempo de respuesta no revele si el usuario existe.
- **Sesión** (`middlewares/sesion.js`): express-session con cookie `dd.sid`, `httpOnly`, `sameSite: 'lax'`, `secure` en producción, `rolling: true`, `maxAge` 30 min (regla 6.20), `secret` de `SECRETO_SESION` (el servidor no arranca sin él). Usa `contenedor.almacenSesiones` si existe (el backend lo agrega en modo PostgreSQL); si no, el almacén en memoria. Al iniciar sesión y al cambiar contraseña: `req.session.regenerate`. Contenido: `{ usuarioId, usuario, nombre, rol, sucursalBaseId, sucursalTrabajoId, debeCambiarContrasena }`. Una sesión expirada en una página redirige a `/iniciar-sesion?expirada=1&siguiente=…`; en la API responde 401 `sesion_expirada`.
- **Límite de intentos:** `express-rate-limit` en `POST /api/v1/sesion`: 5 intentos fallidos por IP y usuario en 15 minutos → 429 con M-AUT-02.
- **Guardias** (`middlewares/guardias.js`), publicadas para todos los módulos:
  - `requiereSesion` — sin sesión: página → `/iniciar-sesion?siguiente=…`; API → 401.
  - `requiereCliente` — para apartar y Mis apartados (el personal recibe la pantalla P4 "Solo los clientes pueden apartar").
  - `requierePersonal` — sin sesión de personal: página "Esta zona es solo para el personal…"; API → 401/403.
  - `requierePantalla(clave)` — usa `puedeVerPantalla(rol, clave)`; página → Acceso denegado (403); API → 403 `sin_permiso`.
  - `requiereAccion(accion)` — usa `puede(rol, accion, contexto)`.
  - `exigirCambioContrasena` — global; aplica la regla de contraseña temporal.
  - `contextoSesion` — en cada petición verifica que la cuenta siga activa (si fue desactivada destruye la sesión y responde como sin sesión) y agrega `res.locals.sesion` y `req.contexto` (usuario, rol, sucursal de trabajo, sucursales visibles) para vistas y casos de uso.
- **Sucursal de trabajo:** `PUT /sesion/sucursal-trabajo` solo para encargado y vendedor; acepta sucursales activas o la actual; se reinicia a la sucursal base en cada inicio de sesión.
- Los mensajes de error nunca revelan si un usuario existe ni datos internos.

## Proceso de trabajo
1. Implementar `contrasenas.js`, el middleware de sesión y los casos de uso, con pruebas unitarias.
2. Implementar los endpoints con pruebas de API (supertest): éxito por rol, credenciales incorrectas, límite de intentos, usuario duplicado, contraseña temporal, sesión expirada.
3. Construir las pantallas P6, P7 y P8 con los componentes de Diseño UI y validación en el navegador con las reglas del dominio.
4. Publicar las guardias en `docs/contratos/guardias.md` con ejemplos de uso para páginas y API.

## Criterios de aceptación
- [ ] Escenarios 1, 2, 3, 17 (parte de inicio con contraseña temporal) y 20 de la sección 15 pasan.
- [ ] Ningún endpoint devuelve el hash ni datos de otra cuenta.
- [ ] El inicio de sesión con usuario inexistente y con contraseña incorrecta muestran el mismo mensaje y tardan lo mismo.
- [ ] `siguiente` no permite redirigir a otro dominio.
- [ ] Las pantallas funcionan con teclado, a 360 px y con texto al 130 %.

## Reporte de entrega
- Pantallas construidas y capturas en celular y escritorio.
- Casos de uso, endpoints y guardias publicadas (`docs/contratos/guardias.md`).
- Resultado de las pruebas unitarias y de API.
- Cuentas semilla y cómo cambiar su contraseña temporal.
