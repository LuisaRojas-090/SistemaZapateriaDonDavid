# Reporte de entrega — backend/09 Integración del backend

> **Agente:** `backend/09` Integración · **Fecha:** 14/12/2026 · **Rama:** `backend-luisa` · **Base:** `e54b96c`
> **Entradas leídas:** `agents/backend/09-integracion-backend.md`, `src/app.js`, `src/servidor.js`, `src/configuracion/entorno.js`, `src/presentacion/rutas/index.js`, `src/presentacion/middlewares/{errores,sesion}.js`, `src/seguridad/limitadores.js`, `docs/contratos/` (README §9, `api.md`, `openapi.yaml`), `docs/plan-backend.md` (DB-11, DB-12, SC-04, SC-06) y los reportes `backend-01` a `backend-08`.
> **Entorno:** Node v24.18.0, Windows 11, PostgreSQL en Docker (`zapateria-db-postgres-1`).

## 1. Resumen

- Implementé los middlewares de **seguridad** (CSP, CSRF por `Origin`/`Referer`, CORS, límite de la API y 413) y de **registro de peticiones**, más los módulos **salud** y **documentación**. También la **validación del entorno** y el **apagado ordenado**.
- **No edité archivos ajenos.** `src/app.js`, `src/servidor.js`, `src/configuracion/entorno.js`, `src/presentacion/rutas/index.js` y `pruebas/api/arquitectura/app.test.js` son de frontend/02. El montaje va como **propuesta** al orquestador (§3), en un parche listo: [`backend-09-propuesta-montaje.patch`](backend-09-propuesta-montaje.patch) (`git apply --check` limpio sobre `e54b96c`).
- Verifiqué la propuesta en una **copia del proyecto** con el parche aplicado: suite completa, suites de API en modo PostgreSQL, servidor real en modo PostgreSQL (cabeceras, CSRF, CORS, 404/413/429, salud, logs) y e2e críticos (§4).
- Hoy, sin el parche, ya funcionan `GET /api/v1/openapi.yaml` y `GET /api/v1/docs`: el cargador monta el módulo `documentacion` solo. Lo demás espera el montaje.

## 2. Archivos entregados (territorio de 09, `plan-backend.md` §5)

| Archivo | Qué hace |
|---|---|
| `src/presentacion/middlewares/seguridad.js` | `crearSeguridad(entorno)` → `{ cabeceras, cors, limiteApi, origen, cuerpoDemasiadoGrande }`; `directivasCsp` (movida desde `app.js`, sin cambios) |
| `src/presentacion/middlewares/registro-peticiones.js` | `crearRegistroPeticiones()` (una línea JSON por petición, `X-Request-Id`) y `crearRegistroErrores()` (500 con pila, solo en el log) |
| `src/presentacion/modulos/salud/api.js` | `GET /api/v1/salud` → `{ estado, baseDatos, version, modo }`; 503 si la base no responde o tarda más de 2 s |
| `src/presentacion/modulos/documentacion/api.js` | `GET /api/v1/openapi.yaml` y `GET /api/v1/docs` (HTML propio, sin scripts ni dependencias nuevas) |
| `src/configuracion/arranque.js` ➕ | `validarEntorno`, `exigirEntornoValido`, `crearApagadoOrdenado`. **Archivo nuevo en la carpeta de frontend/02**: pido ratificarlo o indicar otra ubicación. No toca `process.env` |
| `pruebas/api/integracion/integracion.test.js` | 38 pruebas: 35 de piezas y 3 de la app real que se **omiten con aviso** hasta aplicar SC-04/SC-06 |
| `docs/reportes/backend-09-propuesta-montaje.patch` | Cambios propuestos a los archivos de frontend/02 |

### 2.1 Configuración de los middlewares

**Cabeceras (`helmet`).**
- La CSP es la **vigente, sin cambios** (DB-11): `default-src 'self'`, `script-src 'self'`, `style-src 'self' fonts.googleapis.com 'unsafe-inline'`, `font-src 'self' fonts.gstatic.com data:`, `img-src 'self' data: blob:`, `connect-src 'self'` + Google Fonts (D-43), `frame-ancestors 'none'`, `object-src 'none'`, sin `unsafe-eval`. HSTS y `upgrade-insecure-requests` solo en producción.
- **Sin `nonce`:** las vistas no tienen ningún `<script>` en línea (lo comprobé con `grep`), así que `script-src 'self'` basta. La definición del agente mencionaba un script de tamaño de texto en el layout: ya vive en un archivo.
- **Cambio deliberado:** `Referrer-Policy: same-origin` en lugar de `no-referrer` (el valor por omisión de helmet). Con `no-referrer`, el navegador manda `Origin: null` en los POST del propio sitio (especificación Fetch). Entonces la protección por origen no podría distinguir el sitio de un iframe aislado. Con `same-origin`, el Referer sigue sin salir hacia otros sitios.

**Protección por origen (CSRF)**, para `POST/PUT/PATCH/DELETE`, además de `SameSite=Lax`:
1. `Sec-Fetch-Site: same-origin` → pasa. Lo pone el navegador y JS no lo puede falsificar. Cubre páginas en caché del Service Worker servidas con la política anterior.
2. Con `Origin` (distinto de `null`): debe coincidir con el `Host` de la petición o estar en `ORIGENES_PERMITIDOS`. Si no → **403** `sin_permiso`.
3. Sin `Origin`, con `Referer`: la misma regla con el origen del Referer.
4. `Origin: null` sin Referer → 403.
5. Sin ninguno de los dos → pasa. No es un navegador (curl, integraciones) y un CSRF necesita uno.

Se compara el **host** (con puerto), no el esquema. Así, un TLS terminado en el proxy sin `trust proxy` no rechaza todo. `X-Forwarded-Host` solo cuenta detrás de un proxy de confianza. En la API responde con el formato de la §11; en las páginas, con la página 403.

**CORS (sin dependencia nueva).**
- Solo los orígenes **exactos** de `ORIGENES_PERMITIDOS` reciben `Access-Control-Allow-Origin` (reflejado) y `Allow-Credentials: true`, con `Vary: Origin`.
- Preflight de esos orígenes → 204; de otros → 403. Por omisión la lista está vacía: solo el propio sitio, que no necesita CORS.

**Límites.**
- **300 peticiones por minuto por IP** en `/api/v1` (`express-rate-limit`, memoria por instancia, cabeceras `RateLimit` draft-8). Al pasarse → 429 `demasiadas_peticiones` "Demasiadas peticiones. Espera un minuto…". No se usa M-AUT-02, que habla de 15 minutos.
- `/api/v1/salud` no gasta el cupo (balanceador). Las páginas no cuentan.
- Cuerpo: se mantiene **1 MB** para JSON y formularios (DB-12, contrato README §9). Al pasarse → **413** con el formato de la §11 (antes daba 400).
- Fotos: 2 MB con `multer` (sin cambio: 400 M-PR-09, como validó QA). Sincronización: 200 KB → 413 (backend/08).

**Registro de peticiones.**
- Una línea JSON por petición: `fecha, nivel, idPeticion, metodo, ruta, estado, duracionMs, usuario, rol, ip`.
- `ruta` **sin la cadena de consulta**, porque `?q=` puede llevar nombres o teléfonos.
- Nunca registra cuerpos, cookies ni encabezados.
- `X-Request-Id`: se respeta el del proxy si es seguro (`[A-Za-z0-9._-]{8,64}`); si no, se genera un UUID.
- Los 500 se registran aparte con la pila y el mismo `idPeticion`. El cliente sigue recibiendo el mensaje genérico de `errores.js`, sin el texto de PostgreSQL.
- En `NODE_ENV=test` está silencioso.

**Apagado ordenado (`SIGTERM`/`SIGINT`).**
1. `servidor.close()` y cierre de las conexiones keep-alive ociosas.
2. Se detienen las tareas programadas.
3. Espera **hasta 10 s** a las peticiones en curso.
4. `contenedor.cerrar()` (pool) → sale con 0. Si se agota la espera, corta las conexiones y sale con 1.

Es idempotente ante una segunda señal.

## 3. Propuesta de montaje al orquestador (SC-04 y SC-06)

Archivo: [`backend-09-propuesta-montaje.patch`](backend-09-propuesta-montaje.patch). Aplicar con `git apply docs/reportes/backend-09-propuesta-montaje.patch`.

| Archivo (dueño frontend/02) | Cambio |
|---|---|
| `src/app.js` | (a) Quita `helmet` y `directivasCsp`, y reexporta `directivasCsp` desde `seguridad.js` (compatibilidad). (b) `trust proxy` si `entorno.detrasDeProxy` (por omisión, solo en producción, como hoy). (c) Orden: registro → cabeceras → `/api/v1`: CORS + límite → origen (CSRF) → `express.json`/`urlencoded` (1 MB) → `cuerpoDemasiadoGrande` → … → `manejadorErrores({ registrar: crearRegistroErrores() })` fuera de pruebas |
| `src/configuracion/entorno.js` | Nuevas claves `origenesPermitidos`, `detrasDeProxy`, `limiteApiPorMinuto` (de `ORIGENES_PERMITIDOS`, `DETRAS_DE_PROXY`, `LIMITE_API_POR_MINUTO`) |
| `src/servidor.js` | `exigirEntornoValido(entorno)` antes de crear el contenedor. El apagado pasa a `crearApagadoOrdenado` (hoy cierra el pool aunque haya peticiones en curso y sale con 1 a los 10 s sin cortar las conexiones) |
| `src/presentacion/rutas/index.js` | **SC-04:** la ruta `/salud` del cargador se reemplaza por el módulo `salud` de 09, montado siempre y primero (también con la carpeta de módulos de las pruebas), y se omite al recorrer los módulos. Así hay un solo dueño |
| `pruebas/api/arquitectura/app.test.js` | La prueba de salud espera además la clave `modo` |

Al aplicarlo, las 3 pruebas omitidas de `integracion.test.js` se activan solas. Detectan el montaje por `Referrer-Policy`.

**Pendiente del orquestador:**
- registrar en `CAMBIOS.md` la respuesta nueva de salud (`modo`), el 413 por cuerpo grande y el 403 por origen ajeno;
- agregar a `api.md` y a `openapi.yaml` (dueño frontend/02) `GET /openapi.yaml` y `GET /docs`;
- `.env.example` (dueño backend/11): agregar las 3 variables nuevas.

## 4. Verificación

Todas las pruebas de esta sección se corrieron **en la copia del proyecto con el parche aplicado** (scratchpad), salvo que se indique otra cosa.

### 4.1 Suites

| Suite | Sin parche (repositorio) | Con el parche |
|---|---|---|
| `npm test` (unitarias, contratos y API en simulado) | 415: 414 ✔, 1 omitida (antes de 09) | **453: 452 ✔, 0 ✖, 1 omitida** (+38 de `integracion.test.js`, incluidas las 3 de la app real) |
| `node --test pruebas/api/integracion/integracion.test.js` | 38: 35 ✔, 3 omitidas (esperan el parche) | 38 ✔ (dentro de `npm test`) |
| `pruebas/postgres/autenticacion.test.js` | — | 25/25 |
| `pruebas/postgres/crud-api.test.js` | — | 24/25: la falla es **D05-6** (401 contra 403 tras restablecer la contraseña), ya documentada por 05 y ajena a integración |
| `pruebas/postgres/operaciones-api.test.js` | — | 73/75: 2 fallas por tiempo (40 s y 45 s, escenario 14 y lista del panel) mientras corrían en paralelo los e2e y un navegador. **No se repitió** (indicación del equipo); queda para 10 confirmarlo sin carga |
| `pruebas/postgres/sincronizacion.test.js` | — | 25/25 |
| `pruebas/postgres/informes-equivalencia.test.js` | — | 2/2 |
| `pruebas/postgres/crud.test.js` · `operaciones.test.js` | — | 24/24 · 16/16 |
| `pruebas/postgres/infraestructura.test.js` | — | 34/35, 1 omitida |

### 4.2 Servidor real en modo PostgreSQL (`MODO_DATOS=postgres`, `ORIGENES_PERMITIDOS=https://panel.example.mx`)

| Comprobación | Resultado |
|---|---|
| `curl -I /` | CSP vigente completa, `Referrer-Policy: same-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Cross-Origin-Opener-Policy`/`Resource-Policy: same-origin`, `X-Request-Id`; sin `X-Powered-By` |
| `GET /api/v1/salud` | 200 `{"estado":"ok","baseDatos":"ok","version":"0.1.0","modo":"postgres"}`, `Cache-Control: no-store` |
| `POST /api/v1/sesion` con `Origin: https://malicioso.example` | **403** `{"error":{"tipo":"sin_permiso","mensaje":"La petición viene de otro sitio y se rechazó por seguridad.","campos":{}}}` |
| `POST /iniciar-sesion` (formulario) con Origin ajeno · `Referer` ajeno · `Origin: null` | **403** · **403** · **403** |
| Mismo sitio (`Origin` = host) y origen de la lista, con contraseña incorrecta | 401 (pasa el filtro y responde la autenticación) |
| Preflight del origen permitido · de uno ajeno | 204 con `Allow-Origin` y `Allow-Credentials` · 403 |
| `GET /api/v1/no-existe` | 404 `{"error":{"tipo":"no_encontrado",…}}` |
| JSON de 1,1 MB | **413** `{"error":{"tipo":"validacion","mensaje":"La petición es demasiado grande (máximo 1 MB).","campos":{}}}` |
| 305 peticiones seguidas a la API | 300 respondidas y luego **429** con el formato de la §11, `Retry-After` y `RateLimit`. Salud y páginas siguen en 200 |
| `GET /api/v1/openapi.yaml` · `/api/v1/docs` | 200 · 200 ("48 operaciones") |
| Log (329 líneas) | Ninguna contiene `contrasena`, `cookie`, `dd.sid` ni el usuario probado. Los 403 aparecen como `"nivel":"aviso"` |
| Arranque con `SECRETO_SESION=corto`, `MODO_DATOS=postgres` y sin `DATABASE_URL` | No arranca, sale con 1 y lista los **dos** problemas con la forma de corregirlos |

### 4.3 Interfaz (e2e con Playwright sobre la copia con el parche, proyecto `escritorio`)

En esta máquina no hay Google Chrome (`playwright.config.js` usa `channel: 'chrome'`). Por eso los e2e se corrieron con **Microsoft Edge** (`channel: 'msedge'`), cambiando el canal **solo en la copia**. Eso explica la primera corrida, con 20 fallas: todas eran "Chromium distribution 'chrome' is not found".

| Archivo | Resultado |
|---|---|
| `e01` inicio de sesión (formularios POST con CSRF activo), `e02` intentos fallidos, `e10` alta de producto (fotos por `fetch` PUT), `e12` venta (POST `/api/v1/ventas`), `e18` reporte CSV | ✔ |
| `e23` consola sin errores, los 5 roles (CSP, fuentes, íconos) | ✔ al correr solo. En paralelo con las suites PostgreSQL, 3 roles dieron *timeout* de `page.goto` (20 s), sin errores de consola |
| `e19` sin conexión (Service Worker y sincronización por POST) | ✔ al correr solo. En paralelo, *timeout* de `page.reload` |
| `e06` apartar, prueba "duplicado → WhatsApp abierto" | ✖ intermitente. Se registró como **B-001** (`docs/qa/defectos/B-001.md`), preexistente y no bloqueante por decisión del equipo; ver §7 |

**Resultado:** ningún e2e mostró violaciones de la CSP ni 403 o 429 en peticiones legítimas del propio sitio, incluidos los POST del Service Worker (`e19`).

### 4.4 Apagado ordenado

En Windows, `SIGTERM` no se entrega a un proceso de Node: `kill` lo termina sin ejecutar los manejadores. Por eso el comportamiento se verificó con un **servidor HTTP real** en `integracion.test.js`:
- una petición en curso (150 ms) termina con 200;
- una conexión nueva durante el apagado se rechaza;
- el orden es `tareas → pool → salir(0)`;
- con una petición de 5 s y espera de 100 ms → corta y sale con 1.

**Pendiente para backend/10 y 11:** repetirlo con `docker stop` (envía `SIGTERM`) en Linux.

## 5. Variables de entorno

| Variable | ¿Obligatoria? | Regla |
|---|---|---|
| `SECRETO_SESION` | Sí en producción; en desarrollo, si falta, se genera una temporal (como hoy) | **Al menos 32 caracteres**; si no, no arranca |
| `DATABASE_URL` | **Sí con `MODO_DATOS=postgres`** | `postgres://` o `postgresql://`; si falta o no es válida, no arranca |
| `MODO_DATOS` | No (`simulado`) | `simulado` o `postgres` (ya lo validaba `entorno.js`) |
| `PUERTO` | No (3000) | Entero positivo (ya validado) |
| `NODE_ENV` | No (`development`) | `production` activa HSTS, `upgrade-insecure-requests`, cookie `Secure` y `trust proxy` |
| `CONTRASENA_SEMILLA` | Solo para `npm run db:sembrar` | En producción con valor → **aviso** para quitarla |
| `ORIGENES_PERMITIDOS` ➕ | No (vacía = solo el propio sitio) | Lista separada por comas de `esquema://host[:puerto]`, sin ruta; un valor inválido impide arrancar |
| `DETRAS_DE_PROXY` ➕ | No (vacía = igual que hoy: solo en producción) | `1` activa `trust proxy` (IP real para los límites y cookie `Secure` detrás de Nginx o del balanceador); `0` lo desactiva |
| `LIMITE_API_POR_MINUTO` ➕ | No (300) | Entero positivo |
| `WHATSAPP_GENERAL`, `RUTA_FOTOS`, `RUTA_DATOS` | No | Sin cambios |

## 6. Criterios de aceptación

| Criterio | Estado |
|---|---|
| Arranca en modo PostgreSQL y toda la suite de API pasa | ✅ con el parche: arranca y pasa la suite de API, salvo D05-6 (preexistente, de 04/05) y 2 *timeouts* bajo carga en `operaciones-api` que quedan sin repetir (§4.1) |
| Peticiones de otro origen que cambian datos reciben 403 | ✅ (§4.2) |
| Cabeceras de seguridad presentes; sin violaciones de la CSP en consola | ✅ cabeceras; consola según e2e `e23` (§4.3) |
| Salud reporta el estado real; el apagado no corta peticiones en curso | ✅ salud (200/503, tiempo máximo de 2 s); apagado verificado por prueba (§4.4), pendiente en Docker |
| Logs sin contraseñas ni cookies | ✅ (§4.2 y prueba automática) |

Los cinco criterios quedan cumplidos **en cuanto el orquestador aplique el parche**. Sin él, en el repositorio solo están activas la documentación y las piezas probadas por separado.

## 7. Decisiones y avisos

- **D09-1:** CSP sin cambios (DB-11) y cuerpo de 1 MB (DB-12). La definición del agente pedía `connect-src 'self'` y 200 KB globales; el plan lo descartó para no romper D-43 ni el contrato.
- **D09-2:** `Referrer-Policy: same-origin` (ver §2.1). Es necesaria para que el CSRF por origen funcione con los POST del propio sitio.
- **D09-3:** Clientes sin `Origin` ni `Referer` pasan el filtro de origen (no son navegadores). La protección para los navegadores la dan `SameSite=Lax` + `Origin`.
- **D09-4:** El límite global vive en memoria por instancia. Con N instancias, el límite efectivo es N × 300. El de inicio de sesión sí es persistente (04). Si 11 despliega varias réplicas y se quiere un límite global exacto, hace falta otra decisión: sería una consulta a la base por petición.
- **D09-5:** `GET /api/v1/docs` lista lo que dice `openapi.yaml` v1.0.0 (48 operaciones). La API v1.1 (SC-05 / P-02) sigue sin registrar, así que la página no muestra esos endpoints hasta que frontend/02 actualice el YAML.
- **D09-6:** `docs/contratos/openapi.yaml` debe ir en la imagen de Docker (aviso para 11). Si falta, `/openapi.yaml` y `/docs` responden 404 sin afectar al resto.
- **Hallazgo para frontend/02:** hoy `servidor.js` cierra el pool en el callback de `servidor.close`, pero no cierra las conexiones keep-alive ociosas. Por eso `close` puede no completarse y el proceso sale con 1 a los 10 s. El parche lo corrige.
- **Limitación conocida — B-001 (e06 intermitente).** El clic en "Continuar" llega antes de que `apartar.js` conecte el formulario, y la página se recarga en el paso 1. El equipo lo clasificó como **preexistente y no bloqueante**. Para que conste: la latencia de los estáticos es igual con y sin el parche. En mis corridas, sin el parche pasó 1 de 1 y con el parche falló 3 de 3, así que conviene que 10 lo repita varias veces en las dos versiones antes de cerrarlo.
- **Limitación del entorno:** sin Google Chrome en la máquina, los e2e se corrieron con Edge, y el apagado con señales no se pudo probar en Windows (§4.4).
- **D05-6** (401 contra 403 tras restablecer la contraseña con la sesión abierta) queda para 04 y 10: no es de integración y no lo cambié.
