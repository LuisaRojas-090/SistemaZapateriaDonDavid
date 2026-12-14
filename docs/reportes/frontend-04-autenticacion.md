# Reporte — Agente 04 Autenticación (frontend)

**Fecha:** 13/12/2026
**Rama:** `frontend-celeste`. Nada está en commit: todo queda como cambios locales para revisión.
**Estado:** terminado. Quedan 4 asuntos fuera de mi territorio para el orquestador (§8).

**Fuentes:**
- `agents/frontend/04-autenticacion.md`.
- `docs/especificacion-funcional.md`: §4, 6.10, 6.19, 6.20, 8.1 (P6–P8), 9 (F1–F3), 10 (M-AUT) y 11.
- `docs/contratos/`: `README.md` §7, `api.md` §4.1, `puertos.md` y `componentes.md`.
- `docs/plan.md` y `docs/decisiones.md` (D-05, D-13, D-18, D-23).

**Contrato publicado:** [`docs/contratos/guardias.md`](../contratos/guardias.md) (v1.0).

## Criterios de aceptación

| Criterio | Resultado | Evidencia |
|---|---|---|
| Escenarios 1, 2, 3, 17 (inicio con temporal) y 20 de la §15 | ✅ | Pruebas de API y de página (§4) y recorrido en Edge (§5) |
| Ningún endpoint devuelve el hash ni datos de otra cuenta | ✅ | `sesion.test.js`: "ninguna respuesta… incluye el hash"; casos de uso con `sinHash` |
| Usuario inexistente y contraseña incorrecta: mismo mensaje y mismo tiempo | ✅ | Mismo cuerpo `401` (prueba de API). Ambos caminos ejecutan una comparación bcrypt: un espía lo verifica y, medido con costo 8, la razón de tiempos queda entre 0.5 y 2 |
| `siguiente` no permite redirigir a otro dominio | ✅ | `https://…`, `//…`, `/\…` y `javascript:` → `/catalogo` (API, caso de uso y P6) |
| Las pantallas funcionan con teclado, a 360 px y con texto al 130 % | ✅ | Edge: 0 px de desplazamiento horizontal a 360, 768, 1280 y 1440 px y a 360 px con 130 %. Envío con Enter. Foco en el primer campo con error. Esc cierra el panel de accesibilidad y devuelve el foco |

**Verificación:**
- `npm test`: **196 de 196** pasan (125 anteriores + 71 nuevas: 30 unitarias y 41 de API), ~14 s.
- `npm run dev` con el `.env` local arranca. `GET /iniciar-sesion` = 200, `/crear-cuenta` = 200, `/cambiar-contrasena` sin sesión → 303 a P6, y `POST /api/v1/sesion` con contraseña mala → 401 M-AUT-01.
- No se modificó ningún archivo existente. Todos los archivos nuevos están en el territorio de 04 (plan §5).

## 1. Pantallas

Las tres usan el **layout provisional** `vistas/paginas/autenticacion/_simple-inicio.ejs` / `_simple-fin.ejs`: logo centrado sobre azul marino, tarjeta blanca y el botón flotante de accesibilidad en dorado (`sobreOscuro`). Se borra cuando 05 entregue `layouts/simple` (§8).

Los formularios usan **POST tradicional** y funcionan sin JS. `/js/autenticacion/formularios.js` conecta `conectarFormulario` con las reglas **F1, F2 y F3 del dominio** (`/js/dominio/`): valida al salir de cada campo y al enviar, pinta el resumen y pone el spinner en el botón.

| Pantalla | Ruta | Contenido |
|---|---|---|
| P6 Iniciar sesión | `/iniciar-sesion` | F1 (usuario y contraseña con Mostrar/Ocultar). Muestra M-AUT-01, M-AUT-02, M-AUT-10 y M-AUT-09 (`?expirada=1`). Enlace "Crear cuenta" que conserva `siguiente`. "¿Olvidaste tu contraseña?" es un `<details>` accesible por teclado. Con sesión, redirige a la pantalla inicial. |
| P7 Crear cuenta | `/crear-cuenta` | F2 con el texto "Necesitas cuenta para apartar…". Muestra todos los errores a la vez, incluido M-AUT-03 junto con los demás. Conserva lo capturado. Al crear la cuenta inicia sesión y va a `siguiente` o `/catalogo`. |
| P8 Cambiar contraseña | `/cambiar-contrasena` | F3. Si la contraseña es temporal: aviso "Por seguridad, crea una contraseña nueva para continuar.", ayuda "La temporal que te dieron" y botón "Cerrar sesión". Si es un cambio voluntario: botón "Cancelar". Al guardar: regenera la sesión, muestra el toast "Contraseña actualizada" y va a la pantalla inicial. |
| Cerrar sesión | `POST /cerrar-sesion` | El personal vuelve a `/iniciar-sesion` y el cliente a `/`. El botón del menú lo coloca 05. |

### Capturas (`docs/reportes/capturas/frontend-04/`)

| Pantalla | Celular (360 px) | Escritorio (1280 px) |
|---|---|---|
| P6 | `iniciar-sesion-360.png` · `iniciar-sesion-360-130.png` (texto al 130 %) · `iniciar-sesion-errores-navegador-360.png` · `iniciar-sesion-credenciales-360.png` (M-AUT-01) · `iniciar-sesion-olvidaste-360.png` · `iniciar-sesion-accesibilidad-360.png` | `iniciar-sesion-1280.png` |
| P7 | `crear-cuenta-360.png` · `crear-cuenta-errores-360.png` (M-AUT-03 desde el servidor) | `crear-cuenta-1280.png` |
| P8 | `cambiar-contrasena-360.png` · `cambiar-contrasena-360-130.png` | `cambiar-contrasena-1280.png` · `cambiar-contrasena-errores-1280.png` (M-AUT-08) |

## 2. Casos de uso (`src/aplicacion/casos-uso/autenticacion/`)

Firma común: `(contenedor, contexto, datos, opciones?)`. Cada caso valida con F1, F2 o F3 del dominio antes de tocar el repositorio y nunca devuelve el hash.

| Caso de uso | Qué hace |
|---|---|
| `iniciarSesion` | F1 → busca el usuario → compara con bcrypt (contra un hash fijo si no existe) → M-AUT-01. Si la contraseña es correcta y la cuenta está desactivada → M-AUT-10. Devuelve `redireccion` (temporal → `/cambiar-contrasena`; si no, `pantallaInicial(rol, siguiente)`) y `sesion` (la sucursal de trabajo se reinicia a la base). |
| `cerrarSesion` | Decide a dónde ir después de cerrar. |
| `obtenerSesion` | Representación `Sesion` de `api.md` §3. |
| `registrarCliente` | F2 (el teléfono se limpia de espacios y guiones) → usuario único → bcrypt → Usuario `cliente` + Cliente (sin bloqueo ni incumplimientos) en **una unidad de trabajo**. Dos registros simultáneos → uno recibe 409. |
| `cambiarContrasena` | F3 → la actual debe coincidir (`campos.actual` = M-AUT-01) → nuevo hash y `contrasenaTemporal = false`. Conserva "Trabajando en". |
| `generarContrasenaTemporal` | Solo admin. 8 caracteres del alfabeto sin `0 O 1 l I`, con Web Crypto y **sin sesgo de módulo** (descarta bytes). Se guarda cifrada con `contrasenaTemporal = true` y se devuelve una sola vez. |
| `cambiarSucursalTrabajo` | Solo encargado y vendedor. Acepta una sucursal activa o la actual; si no, `campos.sucursalId`. |

## 3. Endpoints, sesión y guardias

**Endpoints** (`src/presentacion/modulos/autenticacion/api.js`), exactamente como `api.md` §4.1:

| Endpoint | Respuesta |
|---|---|
| `POST /api/v1/sesion` | 200 · 400 · 401 M-AUT-01 · 403 M-AUT-10 · 429 M-AUT-02 |
| `DELETE /api/v1/sesion` | 204 |
| `GET /api/v1/sesion` | `Sesion` |
| `PUT /api/v1/sesion/contrasena` | `{ mensaje, redireccion }` |
| `PUT /api/v1/sesion/sucursal-trabajo` | `Sesion` · 400 · 403 |
| `POST /api/v1/clientes` | 201 · 400 · 409 `campos.usuario` |

**Seguridad:**
- `src/seguridad/contrasenas.js`: `cifrar` / `comparar` con bcrypt costo 12 y hash fijo para usuarios inexistentes.
- `src/seguridad/limitadores.js`: express-rate-limit, 5 intentos **fallidos** por IP + usuario en 15 min (D-05). La API y P6 comparten el mismo conteo.

**Sesión y guardias:** `middlewares/sesion.js` y `middlewares/guardias.js`. El detalle completo, con ejemplos para páginas y API, está en `docs/contratos/guardias.md`:
- Cookie `dd.sid` y vencimiento de 30 min.
- La cuenta desactivada se revisa en cada petición.
- `exigirCambioContrasena` es global.
- Guardias: `requiereSesion`, `requierePersonal`, `requiereCliente` (D-13), `requierePantalla` y `requiereAccion`.
- Contexto extendido y toast después de redirigir.

## 4. Pruebas

| Archivo | Pruebas | Cubre |
|---|---|---|
| `pruebas/unitarias/autenticacion/contrasenas.test.js` | 7 | bcrypt (costo, hash fijo, hash inválido), tiempos iguales, formato y alfabeto de la temporal, sin sesgo |
| `pruebas/unitarias/autenticacion/casos-uso.test.js` | 23 | Los 7 casos de uso: éxito por rol, `siguiente` seguro, temporal, mismo error, M-AUT-10, F1, F2 y F3 con todos los errores, M-AUT-03 sin distinguir mayúsculas, registro simultáneo, admin único para temporales, "Trabajando en" |
| `pruebas/api/autenticacion/sesion.test.js` | 20 | Escenario 1 (por rol), atributos de la cookie y regeneración, mismo 401, F1, M-AUT-10, **escenario 2** (5 fallos → 429; la página comparte el conteo; otro usuario no queda bloqueado), los fallos en la página también cuentan, los éxitos no cuentan, `siguiente` externo, GET y DELETE de sesión, **temporal: solo DELETE y PUT** (escenarios 1 y 17), temporal generada por el admin (17), **escenario 20** (29 + 29 min se renueva, 31 min → `sesion_expirada` una vez), expiración en el navegador (marca), cuenta desactivada a media sesión, sucursal de trabajo, **escenario 3** (API), 409 y 400 de `POST /clientes`, sin hash |
| `pruebas/api/autenticacion/paginas-guardias.test.js` | 21 | P6, P7 y P8 (contenido, errores, redirecciones, toast que se consume una vez, `?expirada=1`, escenarios 3 y 20 en página), cerrar sesión con temporal, las 5 guardias (incluida la parte de guardias del **escenario 15**) y `res.locals.sesion` |

Las pruebas de API montan una app con los módulos reales `dev` y `autenticacion` más un módulo `demo` en una carpeta temporal, con páginas y endpoints protegidos por cada guardia. El vencimiento se prueba con un reloj inyectado en el contenedor (`opciones.reloj`), sin esperar 30 minutos.

## 5. Recorrido en el navegador (Playwright con Edge)

Servidor en memoria con la semilla (cuentas con temporal, salvo `admin`):

- **Desplazamiento horizontal:** 0 px en P6, P7 y P8 a 360, 768, 1280 y 1440 px, y a 360 px con texto al 130 % (`font-size` raíz 20.8 px).
- **Validación en el navegador:** P6 vacío → "Este campo es obligatorio." en los dos campos y el foco va a `usuario`. P7 con usuario repetido → M-AUT-03 desde el servidor, pintado en el campo y en el resumen.
- **Teclado:** el orden de Tab es usuario → contraseña → Mostrar contraseña → Iniciar sesión → Crear cuenta → ¿Olvidaste tu contraseña? → Saltar al contenido → Accesibilidad. Con Enter en la contraseña entra a `/panel/informes`.
- **Recorridos completos:** encargado con temporal → `/cambiar-contrasena`. Vendedor: confirmación distinta → M-AUT-08; al guardar → `/panel/punto-de-venta`. Crear cuenta → `/catalogo`.
- **Consola:** 0 errores de las pantallas de 04. Los únicos son los 404 de `/panel/informes`, `/panel/punto-de-venta` y `/catalogo`, que todavía no existen (módulos 06, 10 y 12).

## 6. Cuentas semilla y cómo cambiar su contraseña temporal

| Usuario | Rol | Sucursal | Pantalla inicial |
|---|---|---|---|
| `admin` | Administrador | Todas | `/panel/informes` |
| `encargado` | Encargado | Don David | `/panel/informes` |
| `vendedor` | Vendedor | El Inge | `/panel/punto-de-venta` |

1. La contraseña inicial de las tres es el valor de `CONTRASENA_SEMILLA` de tu `.env`. No se anota aquí (D-19). Queda como **temporal** (6.19).
2. Entra en `/iniciar-sesion`. El sistema te lleva a `/cambiar-contrasena` y no deja abrir otra página.
3. Escribe la temporal en "Contraseña actual" y una nueva de al menos 6 caracteres, distinta de la actual, dos veces. Al guardar verás "Contraseña actualizada" y entrarás a tu pantalla inicial.
4. Si alguien olvida su contraseña, el admin genera una temporal desde Empleados o Clientes (09, con `generarContrasenaTemporal`) y se repite el paso 2.
5. Para empezar de cero: detén el servidor y ejecuta `npm run datos:reiniciar`.

## 7. Decisiones tomadas (para `docs/decisiones.md`, si el orquestador las aprueba)

1. **Forma de la sesión:** se sigue el contrato publicado de 02 (`README.md` §7: `req.session.usuario = { id, usuario, nombre, rol, sucursalId, debeCambiarContrasena }` + `req.session.sucursalTrabajoId`) y no la lista de mi definición (`usuarioId`, `sucursalBaseId`…). Son los mismos datos con nombres distintos, y `crearContexto` de 02 ya lee la forma del README.
2. **Contexto extendido:** `req.contexto` agrega `opcionesTrabajandoEn`, `pantallas`, `pantallaInicial` y `debeCambiarContrasena` (README §7 los promete, pero `armarContexto` no los calcula), más `cliente: { bloqueado, motivoBloqueo }` para el rol cliente. Así `requiereCliente` y los casos de uso de 07 no repiten la consulta.
3. **Cifrador inyectado:** la capa de aplicación no puede importar bcrypt (`capas.test.js`). El cifrador se registra con `fijarCifrador()` al crear el middleware, o se pasa en `opciones.cifrador`. Con `NODE_ENV=test` se usa costo 4, igual que los hashes de la semilla de pruebas, para que el hash fijo cueste lo mismo.
4. **Detección de "sesión expirada":** con `rolling` + `maxAge`, el navegador borra `dd.sid` y el servidor no podría distinguir "expiró" de "nunca entró". Por eso se agrega la cookie `dd.activa` (HttpOnly, sin datos, 12 h) y se guarda `ultimaActividad` en la sesión (verificable con el reloj inyectado).
5. **Formularios de página con 200:** P6, P7 y P8 vuelven a pintar sus errores con **200**, no con 4xx. Un documento 4xx hace que el navegador escriba "Failed to load resource" en la consola, y eso incumple el escenario 23. El limitador cuenta el intento con `res.locals.intentoFallido` en lugar del código HTTP. La API no cambia (§11).
6. **`requierePersonal` con sesión de cliente, en página:** se muestra la vista "solo personal" (401), porque el manejador de 02 solo la asocia a `no_autenticado`. En la API responde 403.
7. **Contraseña temporal:** con ella se permite además `GET /api/v1/salud` y `POST /cerrar-sesion` (página). `GET /api/v1/sesion` queda bloqueado, como pide mi definición.
8. **M-AUT-10:** solo se informa si la contraseña era correcta, para no revelar que la cuenta existe.

## 8. Pendientes que debe atender el orquestador

| # | Para | Asunto |
|---|---|---|
| P-1 | **03 Diseño UI** (defecto) | En `componentes.css`, la regla de celular `.dd-accesibilidad { position: static; }` (línea ~565) anula a `.dd-accesibilidad--flotante`. En < 768 px el botón flotante queda arriba a la **izquierda** y en el flujo, no "flotante arriba a la derecha" (§13.5). Se ve en `iniciar-sesion-360.png`. Arreglo sugerido: dentro de esa media query, `.dd-accesibilidad--flotante { position: fixed; }`. No lo toqué porque no es mi territorio. |
| P-2 | **05 Navegación** | (a) Crear `layouts/simple` y avisarme para borrar `_simple-inicio.ejs` y `_simple-fin.ejs`. (b) Pintar `res.locals.aviso` como `<div hidden data-dd-toast>` en los 3 layouts; sin eso, "Contraseña actualizada" no se ve en la pantalla inicial. (c) "Cerrar sesión" = `POST /cerrar-sesion` con `data-dd-confirmar`. (d) "Trabajando en" con `PUT /api/v1/sesion/sucursal-trabajo`. (e) Enlace "Cambiar contraseña" en el menú de la cuenta. (f) Botón "Entrar" con `?siguiente=` (escenario 3). Todo está en `guardias.md` §5–§6. |
| P-3 | **05** (escenario 23) | Las vistas 403 / 404 / solo personal responden 4xx. El navegador escribirá "Failed to load resource" en la consola al abrirlas, igual que pasó con mis formularios (decisión 5). Hay que decidir si el escenario 23 tolera esos mensajes en las páginas de error o si se aplica otro criterio. |
| P-4 | **09 Administración** | Usar `generarContrasenaTemporal(contenedor, contexto, { usuario })` (o `crearContrasenaTemporal` + `obtenerCifrador().cifrar`) para que la temporal no se guarde ni se registre en claro. |

Además, para backend/04 (etapa B): `crearLimitadorInicioSesion({ store })` ya acepta un almacén externo, y la sesión usa `contenedor.almacenSesiones` sin cambios.

## Correcciones

Encargos C-1, C-2 y C-3 de D-24 / D-31a (`docs/plan.md` §9.4) y defectos de QA D-003, D-004 y D-005. No se tocó `guardias.md`, la API ni archivos fuera del territorio de 04. Sin dependencias nuevas. Las secciones 1 y 4 anteriores describen la primera entrega; esta sección manda sobre ellas.

| Encargo / defecto | Qué cambió | Por qué |
|---|---|---|
| **C-1** (D-24) | `pruebas/unitarias/autenticacion/contrasenas.test.js`: se quitó la prueba que medía tiempos de reloj. En su lugar hay dos pruebas deterministas: (a) con costo 4, 8 y 12, el hash fijo empieza con `$2b$<costo>$`, `bcrypt.getRounds` da el costo del cifrador e iguala al de un hash real, y se calcula una sola vez; (b) `comparar(texto, null)` y `comparar(texto, 'texto-plano')` comparan contra ese hash fijo y siempre dan `false`. Para eso, `src/seguridad/contrasenas.js` expone `hashFijo()`, un acceso de solo lectura (no cambia `cifrar` ni `comparar`). Se conserva la prueba del espía de `casos-uso.test.js` (los dos caminos llaman a `comparar`). | La prueba anterior fallaba de forma intermitente cuando `node --test` corría los archivos en paralelo. El tiempo de `bcrypt.compare` depende solo del costo del hash, así que comprobar que el costo es el mismo demuestra lo que pide el criterio sin depender de la carga de la máquina. |
| **C-2** (D-24) · **D-004** | `cambiar-contrasena.ejs`: se quitó el párrafo "Escribe tu contraseña actual y la nueva." del cambio voluntario (el `<h1>` pasa de `mb-2` a `mb-3` para conservar el espacio). La prueba de P8 voluntario comprueba que el texto ya no aparece. | No está en la §8 ni en la definición del agente. No pido texto de reemplazo: las etiquetas de F3 ya explican cada campo. |
| **C-3** (D-31a) · **D-005** | `iniciar-sesion.ejs`, `crear-cuenta.ejs` y `cambiar-contrasena.ejs` usan `<% usarLayout('simple', { titulo }) %>` y `<% agregarScript('/js/autenticacion/formularios.js') %>`. Se borraron `_simple-inicio.ejs` y `_simple-fin.ejs`. `pruebas/api/autenticacion/_app.js` monta el módulo `navegacion` (`reexportar(dir, 'navegacion', 'rutas.js')`). | Las tres pantallas comparten ahora el layout `simple` de 05: el mismo `<head>`, el favicon, el toast común y un solo botón de accesibilidad. |
| **D-003** | Se corrige con C-3: el layout `simple` incluye `parciales/inicio-cuerpo.ejs`, cuyo enlace "Saltar al contenido" usa `dd-saltar` (visible al recibir el foco) en lugar de `dd-visualmente-oculto`. | El enlace era el primero en el orden de Tab, pero medía 1×1 px con el foco (WCAG 2.4.7). |

**Pruebas nuevas o ajustadas** (`paginas-guardias.test.js`): "P6, P7 y P8 usan el layout simple". Revisa en las tres pantallas, y en P6 repintada con error: título, `dd-layout-simple`, **un** `dd-accesibilidad--flotante`, **un** logo, el enlace `<a class="dd-saltar" href="#contenido">`, un solo `<main>`, `formularios.js` una sola vez y sin scripts en línea. La prueba de P8 voluntario ahora también revisa la ausencia del texto de C-2.

**Evidencia:**
- `npm test` ejecutado **10 veces seguidas**: **414/414** en cada corrida y 0 fallos (412 antes: la prueba de tiempos se reemplazó por 2 y se sumó la prueba del layout). Pruebas de autenticación: 73/73.
- El servidor arranca en modo simulado (`node src/servidor.js`, el mismo que lanza `npm run dev`). Usé variables de entorno temporales del proceso: `PUERTO`, `RUTA_DATOS` en una carpeta temporal y `CONTRASENA_SEMILLA` desechable, sin `.env` (D-19). `GET /api/v1/salud` → 200; `/iniciar-sesion` y `/crear-cuenta` → 200, cada una con 1 `dd-saltar`, 1 `dd-layout-simple`, 1 botón de accesibilidad y 1 logo; `/cambiar-contrasena` sin sesión → 303.
- No volví a ejecutar `pruebas/e2e/accesibilidad-teclado.spec.js` (Playwright, de QA). El paso a "Verificado" de D-003 a D-005 le toca a 14 QA.
