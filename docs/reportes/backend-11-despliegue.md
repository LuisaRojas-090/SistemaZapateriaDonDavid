# Reporte de entrega — backend/11 Despliegue

> **Agente:** `backend/11` Despliegue · **Fecha:** 14/12/2026 · **Rama:** `backend-luisa` · **Base:** `17f6c61`
> **Entradas leídas:** `agents/backend/11-despliegue-backend.md`, reportes `backend-02` a `backend-10`, `docker-compose.db.yml`, `db/docker/crear-base-pruebas.sql`, `db/{migrar,sembrar}.js`, `src/servidor.js`, `src/app.js`, `src/configuracion/{entorno,arranque}.js`, `playwright.config.js`, `pruebas/e2e/soporte/*`.
> **Entorno:** Windows 11, Docker 29.9.3 / Compose v5.7.0, Node v24.18.0 en el equipo (Node 20 en la imagen), Microsoft Edge (no hay Google Chrome). Equipo **en batería** durante las pruebas.

## 1. Resumen

| Criterio de aceptación | Estado | Evidencia |
|---|---|---|
| Desde un clon limpio, la aplicación funciona con un solo comando en < 3 min | ✅ **108 s** (con la imagen base `node:20-alpine` ya descargada; ver §3) | §3 |
| Ningún secreto versionado; el servidor no arranca sin las variables obligatorias | ✅ | §4 |
| Respaldo y restauración probados (base y fotos) | ✅ | §5 |
| La imagen corre sin privilegios y pasa su `HEALTHCHECK` | ✅ `uid=1000(node)`, `(healthy)` | §3 |
| La suite del frontend pasa contra el entorno desplegado (escenarios 1, 10, 12 y 19) | ❌ **15/24** — las 9 fallas son tiempos de espera agotados, ninguna funcional. **Pendiente de repetir** | §6 |

**Aviso de backend/10:** su reporte pide no empezar esta fase hasta cerrar **B-002** (montaje de seguridad de 09 sin aplicar) y **B-006** (el proceso se cae si se pierde la conexión con una transacción abierta). Ambos siguen **abiertos**; el despliegue se hizo porque el equipo lo pidió. Lo que hace este agente sobre ellos: compose ya pasa las variables de B-002 (sin efecto hasta aplicar el parche) y `restart: unless-stopped` levanta la app de nuevo si B-006 la tumba. No los corrige.

## 2. Archivos y comandos

| Archivo | Qué es |
|---|---|
| `Dockerfile` | 3 etapas: `dependencias` (`npm ci --omit=dev`), `desarrollo` (todas las dependencias, nodemon) y `final` (`node:20-alpine`, `NODE_ENV=production`, `USER node`, `HEALTHCHECK` a `/api/v1/salud` con el propio Node, `CMD` migra y luego `exec node src/servidor.js`). Copia solo `src/`, `db/`, `docs/contratos/`, `docs/datos-semilla.json` y `package*.json`. Código de root, solo lectura para `node`; la única carpeta con escritura es `almacen/fotos` |
| `.dockerignore` | Excluye `node_modules`, `.env*` (salvo `.env.example`), `datos/`, `almacen/`, `respaldos/`, `pruebas/`, `docs/qa/`, `docs/reportes/`, `.git`, `agents/` |
| `docker-compose.yml` | `db` (PostgreSQL 16-alpine, volumen `datos-postgres`, `pg_isready`, **sin puerto publicado**, crea `<db>_pruebas`), `app` (imagen `final`, espera a `db` sano, migra antes de arrancar, volumen `fotos` en `RUTA_FOTOS`, puerto `${PUERTO:-3000}`, `init`, `restart: unless-stopped`, 15 s de gracia). Perfil `desarrollo`: `db-puerto` (socat → `127.0.0.1:${PG_PUERTO}`) y `app-dev` (nodemon `-L`, `src/` y `db/` montados, `MODO_DATOS=postgres`, puerto `${PUERTO_DESARROLLO:-3001}`) |
| `.env.example` | Completo y comentado: `PUERTO`, `NODE_ENV`, `MODO_DATOS`, `SECRETO_SESION`, `CONTRASENA_SEMILLA`, `WHATSAPP_GENERAL`, `RUTA_FOTOS`, `ORIGENES_PERMITIDOS`, `DETRAS_DE_PROXY`, `LIMITE_API_POR_MINUTO`, `POSTGRES_USER/PASSWORD/DB`, `DATABASE_URL`, `DATABASE_URL_PRUEBAS` (A-04 de 02), `PG_PUERTO`, `PUERTO_DESARROLLO` y las `PG_*` de `docker-compose.db.yml`. Sin secretos |
| `scripts/_comun.js` | Lectura de `.env`, llamadas a `docker compose`, espera de salud. Solo módulos de Node: los scripts funcionan sin `npm install` |
| `scripts/levantar.js` | `npm run levantar [-- --desarrollo]` |
| `scripts/respaldar.js` · `scripts/restaurar.js` | `npm run db:respaldar` · `npm run db:restaurar -- <archivo>` |
| `scripts/generar-secreto.js` | `npm run secreto`: 48 bytes aleatorios en base64url (sirve para `SECRETO_SESION` y `POSTGRES_PASSWORD`) |
| `scripts/verificar-despliegue.js` | `npm run verificar:despliegue`: e2e contra el entorno levantado |
| `docs/despliegue.md` | Guía: requisitos, desarrollo, producción, Nginx con `X-Forwarded-Proto`, contraseñas semilla, respaldo (cron / Programador de tareas), restauración, actualización, verificación, OpenAPI y solución de problemas |
| `.gitignore` | + `respaldos/` |

`package.json` (dueño frontend/02, previsto por la definición del agente): `levantar`, `detener`, `logs`, `secreto`, `db:respaldar`, `db:restaurar`, `verificar:despliegue`.

**Cambios en archivos de otros agentes** (mínimos y opcionales; no cambian el comportamiento por omisión):
- `playwright.config.js` (frontend/14): `channel: process.env.E2E_CANAL || 'chrome'`, para correr con Edge en equipos sin Chrome (09 y 10 tuvieron que editar copias por esto).
- `pruebas/e2e/soporte/servidor.js` (frontend/14): modo **entorno externo**. Solo con `E2E_URL_BASE`, `arrancarServidor` no lanza un servidor: ejecuta `E2E_REINICIAR_CMD` (vuelve a sembrar la base) y usa esa URL. Sin la variable, todo es igual que antes. Se pide a frontend/14 ratificarlo.

**Decisiones**
- **D11-1:** `bcrypt` 6 trae binario para musl: la imagen **no** instala compiladores. Con `apk add python3 make g++` la primera construcción pasaba de 10 min en esta red; sin ellos, 108 s.
- **D11-2:** La base solo se publica en el perfil `desarrollo` y por un servicio aparte (`db-puerto`, socat, ligado a `127.0.0.1`), porque compose no puede publicar un puerto "según el perfil" en el mismo servicio.
- **D11-3:** `app-dev` usa el puerto 3001 para no chocar con `app` si alguien levanta el perfil completo.
- **D11-4:** La semilla la decide `levantar.js` (consulta `sucursales` en la base), no `db/sembrar.js`: este último pide `CONTRASENA_SEMILLA` incluso cuando la base ya tiene datos. `CONTRASENA_SEMILLA` se pasa con `docker compose exec -e CONTRASENA_SEMILLA` (sin valor en la línea de comandos) y **no** queda en el entorno de la app.
- **D11-5:** `POSTGRES_PASSWORD` se limita a `[A-Za-z0-9_-]` porque compose la mete dentro de `DATABASE_URL`. Si falta, compose acepta `PG_CONTRASENA` (compatibilidad con el `.env` de `docker-compose.db.yml`).
- **D11-6:** Restaurar = `DROP DATABASE … WITH (FORCE)` + `CREATE DATABASE` + `psql` con `ON_ERROR_STOP`, con la app detenida. Más predecible que un volcado con `--clean`.
- **D11-7:** La verificación e2e se niega con `NODE_ENV=production`: vacía la base antes de cada archivo, y `sembrar --forzar` ya se niega en producción.

## 3. Prueba desde un clon limpio

`git clone` del repositorio en una carpeta temporal + los archivos de esta entrega (sin `.env`, sin `node_modules`). Luego `cp .env.example .env`, dos `npm run secreto`, `CONTRASENA_SEMILLA` y `WHATSAPP_GENERAL`, y:

```
npm run levantar
✔ Zapatería Don David lista en 105 s  (versión 0.1.0, datos: postgres, base: ok)      → 108 s con npm
```

| Comprobación | Resultado |
|---|---|
| `docker ps` | `zapateria-app-1 Up (healthy) 0.0.0.0:3000->3000` · `zapateria-db-1 Up (healthy) 5432/tcp` (**sin** publicar) |
| Usuario en la imagen | `uid=1000(node)`; `touch /app/src/x` → *Permission denied*; `almacen/fotos` sí escribible |
| Semilla | "3 sucursales, 3 usuarios, 9 productos, 49 existencias (245 pares)", solo en la primera vez; la segunda dice "La base ya tiene datos: no se siembra" |
| `GET /api/v1/salud` | 200 `{"estado":"ok","baseDatos":"ok","version":"0.1.0"}` (sin `modo`: llega con el parche de 09, B-002) |
| `GET /api/v1/openapi.yaml` | 200, **idéntico byte a byte** a `docs/contratos/openapi.yaml` (`cmp`) |
| `GET /api/v1/docs` · `GET /` | 200 · 200 |
| Inicio de sesión `admin` con la contraseña semilla | 200, `contrasenaTemporal: true`, cookie `dd.sid` `HttpOnly; SameSite=Lax` |
| Segundo `levantar` tras `down -v` (imagen ya construida) | 46 s |

**Sobre el tiempo:** los 108 s **no** incluyen descargar `node:20-alpine` (≈ 45 MB): ya se había bajado en el primer intento (D11-1). En esta red esa descarga tomó ~40 s, así que en un equipo nuevo el total esperado es ≈ 2,5 min, todavía bajo los 3 min. `postgres:16-alpine` ya estaba en el equipo.

**Producción** (`NODE_ENV=production` en el mismo clon):

| Comprobación | Resultado |
|---|---|
| Inicio de sesión con `X-Forwarded-Proto: https` (como lo envía Nginx) | 200, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `dd.sid …; HttpOnly; Secure; SameSite=Lax` |
| Inicio de sesión por `http://` simple | Sin cookie de sesión (esperado: por eso producción exige el proxy con HTTPS, `docs/despliegue.md` §4.2) |
| `docker compose stop app` (envía **SIGTERM**, pendiente de 09 y 10) | `SIGTERM: cerrando…`, sale con **código 0** en 2,7 s |

## 4. Variables y secretos

- `git status` no muestra `.env` ni `node_modules` (ya estaban en `.gitignore`); se agregó `respaldos/`. `.dockerignore` deja `.env` fuera de la imagen.
- Sin `SECRETO_SESION`: `npm run levantar` → "✖ Revisa .env: SECRETO_SESION falta o tiene menos de 32 caracteres". `docker compose` directo → `required variable SECRETO_SESION is missing a value`. Igual para `POSTGRES_PASSWORD`.
- En la app, `entorno.js` también se niega a arrancar en producción sin `SECRETO_SESION` (04/09).
- `ORIGENES_PERMITIDOS`, `DETRAS_DE_PROXY` y `LIMITE_API_POR_MINUTO` quedan en `.env.example` y en compose (pedido de 09), pero **no tienen efecto** hasta aplicar su parche (B-002). Vacías equivalen al valor por omisión del parche.

## 5. Respaldo y restauración

1. Marca en la base (`UPDATE productos SET descripcion='MARCA-RESPALDO-11' …`) y una foto `prueba-respaldo.png` (MD5 `207042d5…0c57`) en el volumen.
2. `npm run db:respaldar` → `respaldos/2026-12-14-1927.sql.gz` (7,0 KB) y `…-fotos.tar.gz` (88,4 KB).
3. `docker compose down -v` (**borra los dos volúmenes**) y `npm run levantar` → base nueva con la semilla; marca: 0 filas; carpeta de fotos vacía.
4. `npm run db:restaurar` contestando "no" → "Cancelado: no se cambió nada".
5. `npm run db:restaurar -- respaldos/2026-12-14-1927.sql.gz --si` → 31 s.

| Después de restaurar | Resultado |
|---|---|
| Marca en la base | 1 fila ✅ |
| Productos / migraciones registradas | 9 / 8 ✅ |
| Foto | Mismo MD5 `207042d5…0c57`, dueño `node` ✅; `GET /fotos/prueba-respaldo.png` → 200 |
| Salud | 200 ✅ |

## 6. Verificación con el frontend

`E2E_CANAL=msedge npm run verificar:despliegue` sobre el entorno del clon (`NODE_ENV=development`, PostgreSQL): escenarios 1, 10, 12 y 19, escritorio y celular, `--workers=1`, base sembrada de nuevo antes de cada archivo. **19,6 min.**

**Resultado: 15 pasan, 9 fallan.**

| Escenario | Escritorio | Celular |
|---|---|---|
| E01 admin (temporal → cambio → pantalla inicial) | ✘ clic "Iniciar sesión" > 10 s | ✘ clic "Guardar contraseña" > 10 s |
| E01 encargado · vendedor · cliente · F1 | ✔ ✔ ✔ ✔ | ✔ ✔ ✔ ✔ |
| E10 alta → catálogo → editar → baja | ✔ | ✔ |
| E10 F5 (validaciones, SKU que suma, eliminar) | ✔ | ✘ `page.goto` > 20 s |
| E10 D-001 (toast "Producto guardado") | ✘ toast no apareció en 4 s (el diálogo seguía guardando) | ✘ igual |
| E12 vendedor vende 2 modelos → V-000001 | ✘ `POST /sesion` > 10 s (en el paso de Informes) | ✘ `GET /movimientos` > 10 s |
| E12 K3 admin cambia de sucursal con ticket | ✔ | ✘ `PUT /sesion/contrasena` > 10 s |
| E19 venta sin red → sincroniza una vez → conflicto | ✔ | ✘ botón de sincronizar no disponible en 10 s |
| E19 sitio público fuera del Service Worker | ✔ | ✔ |

**Lectura:** las 9 fallas son **tiempos de espera agotados** (10 s por acción o petición, 20 s por navegación, 4 s el toast). Ninguna es una respuesta incorrecta, un 4xx/5xx o una violación de la CSP. Cada flujo pasó completo en al menos un proyecto, salvo E01-admin, E12-venta del vendedor y D-001, que tropezaron en los dos.

Contexto medido al terminar: en reposo, `salud` 13–190 ms, `/catalogo` 0,27–1,5 s e inicio de sesión (bcrypt costo 12) 0,8–1,0 s. Durante la suite la app estuvo cerca del 95 % de CPU y la base cerca del 70 %. El equipo estaba **en batería**. backend/05 ya había registrado ese modo con la CPU limitada a 1,2 GHz. Cada prueba tardó 30–80 s, contra 6,6 min de la suite completa (150 pruebas) que registró frontend/14 en modo simulado.

Siguiendo la regla del equipo (rendimiento fuera de límite = limitación; no repetir corridas pesadas sin permiso), **no** se repitió ni se optimizó nada. **El criterio queda pendiente.** Propuesta: repetir `npm run verificar:despliegue` con el equipo conectado a la corriente (o en otro equipo); si persisten, abrir un defecto de rendimiento para 02/05 con los tiempos de inicio de sesión e inventario en PostgreSQL.

Al terminar, la base de esa prueba quedó con la semilla de la suite (`semilla-e2e-01`), como dice `docs/despliegue.md` §8.

## 7. Perfil de desarrollo

`npm run levantar -- --desarrollo` en el mismo clon (`PG_PUERTO=55440`, porque el 5432 lo ocupa el contenedor de backend/03): **205 s**, casi todo en construir la etapa `desarrollo` (`npm ci` con las dependencias de desarrollo).

| Comprobación | Resultado |
|---|---|
| Servicios | `app-dev` en `0.0.0.0:3001`, `db-puerto` en `127.0.0.1:55440` (solo local) |
| Salud en 3001 | 200, `baseDatos: ok` |
| Semilla | "La base ya tiene datos: no se siembra" (comparte la base con `app`) |
| Recarga | Cambiar `src/servidor.js` en el equipo → nodemon reinicia el servidor dentro del contenedor (~24 s en este equipo; `-L` sondea por los montajes de Windows) |
| PostgreSQL desde el equipo | Conexión TCP a `127.0.0.1:55440` abierta |

## 8. Para el integrador (frontend/15)

- Levantar: `npm run levantar` → **http://localhost:3000**.
- Especificación: **`GET http://localhost:3000/api/v1/openapi.yaml`** (idéntica a `docs/contratos/openapi.yaml`, v1.0.0, 48 operaciones) y **`/api/v1/docs`**. Recordatorio D09-5: la API v1.1 (SC-05 / P-02) aún no está en el YAML.
- Salud: `GET /api/v1/salud`.
- e2e contra el entorno: `npm run verificar:despliegue [-- e01 e12 …]` o `E2E_URL_BASE=http://localhost:3000 npm run test:e2e -- --workers=1`.

## 9. Pendientes

| # | Para | Qué |
|---|---|---|
| P11-1 | Equipo | Repetir la verificación e2e (§6) con el equipo conectado a la corriente y confirmar 1, 10, 12 y 19 |
| P11-2 | backend/01 + frontend/02 | B-002: aplicar el parche de 09. Después, `salud` incluye `modo` y las variables de seguridad tienen efecto (no hay que cambiar compose) |
| P11-3 | backend/02 | B-006 sigue abierto; en Docker lo mitiga `restart: unless-stopped` |
| P11-4 | frontend/14 | Ratificar `E2E_CANAL` en `playwright.config.js` y el modo `E2E_URL_BASE` de `soporte/servidor.js` |
| P11-5 | backend/01 | Registrar en `CAMBIOS.md` los scripts nuevos de `package.json` |
| P11-6 | Operación | En producción: certificado y Nginx (§4.2 de la guía), respaldo diario programado y copia fuera del equipo |
| P11-7 | Equipo | No se probó en Linux nativo ni en un servidor real: solo Docker Desktop sobre Windows |
