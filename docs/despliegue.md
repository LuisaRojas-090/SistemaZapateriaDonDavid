# Despliegue — Zapatería Don David

> Dueño: backend/11. Archivos: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.env.example`, `scripts/`.
> La aplicación completa son dos contenedores: **`app`** (Node 20 + Express) y **`db`** (PostgreSQL 16).

## 1. Requisitos

| Qué | Versión | Para qué |
|---|---|---|
| Docker Desktop (Windows/macOS) o Docker Engine + plugin Compose (Linux) | Compose v2 o superior | Construir y correr los contenedores |
| Node.js | 20 o superior | Solo para los comandos `npm run …` (no hace falta `npm install` para levantar) |
| Git | — | Descargar y actualizar el código |

Puertos del equipo: **3000** (aplicación). En el perfil de desarrollo, además **3001** (app con recarga) y **5432** (PostgreSQL, solo en `127.0.0.1`). Se cambian en `.env` con `PUERTO`, `PUERTO_DESARROLLO` y `PG_PUERTO`.

## 2. Primer arranque (un solo comando)

```bash
git clone https://github.com/LuisaRojas-090/SistemaZapateriaDonDavid.git
cd SistemaZapateriaDonDavid
cp .env.example .env            # Windows (cmd): copy .env.example .env
npm run secreto                 # cópialo en SECRETO_SESION
npm run secreto                 # otro distinto, en POSTGRES_PASSWORD
# en .env: CONTRASENA_SEMILLA=<contraseña temporal> y WHATSAPP_GENERAL=<10 dígitos>
npm run levantar
```

`npm run levantar`:
1. Revisa `.env` (sin `SECRETO_SESION` de 32+ caracteres o sin `POSTGRES_PASSWORD` no sigue; `docker compose` también se niega).
2. `docker compose up -d --build`: construye la imagen y levanta `db` y `app`. La app espera a que la base esté sana y aplica las migraciones pendientes (`node db/migrar.js`) antes de escuchar.
3. Espera a que `GET /api/v1/salud` responda 200.
4. Si la base está vacía, carga la semilla (4 sucursales, 9 modelos y las cuentas `admin`, `encargado` y `vendedor` con la contraseña de `CONTRASENA_SEMILLA`). Si ya tiene datos, no toca nada.

Al terminar muestra la dirección: **http://localhost:3000**.

| Comando | Qué hace |
|---|---|
| `npm run levantar` | Construye, levanta, espera la salud y siembra si hace falta. Se puede repetir sin riesgo |
| `npm run levantar -- --desarrollo` | Perfil de desarrollo (§3) |
| `npm run detener` | Detiene y quita los contenedores. **Los datos y las fotos se conservan** (volúmenes) |
| `npm run logs` | Registros en vivo de todos los servicios (Ctrl+C para salir) |
| `npm run db:respaldar` | Respaldo de la base y de las fotos en `respaldos/` (§6) |
| `npm run db:restaurar -- <archivo>` | Restaura un respaldo, con confirmación (§6) |
| `npm run secreto` | Imprime un secreto aleatorio de 48 bytes |
| `npm run verificar:despliegue` | Suite e2e del frontend contra el entorno levantado (§8) |

> **Borrar todo** (base, fotos y sesiones): `docker compose --profile desarrollo down -v`. No tiene vuelta atrás: respalda antes.

## 3. Desarrollo

```bash
npm run levantar -- --desarrollo
```

- `app-dev` en **http://localhost:3001** con `MODO_DATOS=postgres`, `NODE_ENV=development` y **nodemon**: `src/` y `db/` están montados, así que cada cambio reinicia el servidor.
- PostgreSQL publicado en `127.0.0.1:${PG_PUERTO}` (servicio `db-puerto`). Desde tu equipo funcionan `npm run db:migrar`, `npm run db:reiniciar` y `npm run test:backend` con `DATABASE_URL` / `DATABASE_URL_PRUEBAS` apuntando a `localhost:${PG_PUERTO}` (la base `<POSTGRES_DB>_pruebas` se crea sola).
- Sin Docker sigue funcionando el modo de siempre: `MODO_DATOS=simulado` y `npm run dev`.
- `docker-compose.db.yml` (backend/03) levanta **solo** la base, con sus variables `PG_*`. No lo uses a la vez que el perfil de desarrollo si los dos publican el mismo `PG_PUERTO`.

## 4. Producción

### 4.1 Variables

En el servidor, `.env` con `NODE_ENV=production` y:

| Variable | Obligatoria | Nota |
|---|---|---|
| `SECRETO_SESION` | Sí | 32+ caracteres (`npm run secreto`). Cambiarla cierra todas las sesiones |
| `POSTGRES_PASSWORD` | Sí | Solo letras, números, `-` y `_` (va dentro de la URL de conexión) |
| `POSTGRES_USER`, `POSTGRES_DB` | No | `zapateria` por omisión |
| `CONTRASENA_SEMILLA` | Solo el primer arranque | Bórrala de `.env` en cuanto se cambien las contraseñas (§5) |
| `WHATSAPP_GENERAL` | Recomendada | 10 dígitos |
| `DETRAS_DE_PROXY` | No | Vacía = automático (sí en producción) |
| `ORIGENES_PERMITIDOS` | No | Solo si otro dominio consume la API |
| `PUERTO` | No | Puerto del equipo donde escucha la app (3000) |

`DATABASE_URL` y `RUTA_FOTOS` **no** se usan dentro de Docker: compose arma la conexión a `db` con las `POSTGRES_*` y las fotos van al volumen `fotos`.

En producción la base **no publica ningún puerto**: solo `app` la alcanza, por la red interna de compose.

> Variables `ORIGENES_PERMITIDOS`, `DETRAS_DE_PROXY` y `LIMITE_API_POR_MINUTO`: las lee el montaje de seguridad de backend/09 (`docs/reportes/backend-09-propuesta-montaje.patch`). Mientras ese parche no esté aplicado (defecto B-002), no tienen efecto; compose ya las pasa a la app.

### 4.2 Detrás de un proxy con HTTPS (obligatorio en producción)

Con `NODE_ENV=production` la cookie de sesión es `Secure` y el Service Worker (modo sin conexión) exige HTTPS. **Por `http://` simple no se puede iniciar sesión.** El proxy termina TLS y le dice a la app que la petición original era HTTPS con `X-Forwarded-Proto`.

Ejemplo de Nginx (con certificado de Let's Encrypt / certbot):

```nginx
server {
    listen 80;
    server_name zapateriadondavid.mx;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name zapateriadondavid.mx;

    ssl_certificate     /etc/letsencrypt/live/zapateriadondavid.mx/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/zapateriadondavid.mx/privkey.pem;

    client_max_body_size 5m;   # fotos de productos (la API recibe hasta 4 MB por foto)

    location / {
        proxy_pass         http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;     # imprescindible: cookie Secure
        proxy_set_header   X-Forwarded-Host  $host;
        proxy_set_header   X-Request-Id      $request_id;
        proxy_read_timeout 60s;
    }
}
```

- Si Nginx corre en el mismo servidor, publica la app solo en local: en `docker-compose.yml`, `"127.0.0.1:${PUERTO:-3000}:3000"`.
- La app confía en **un** proxy (`trust proxy = 1`). Si hay dos (p. ej. Cloudflare + Nginx), avisa a backend/09.
- Comprobación: `curl -I https://zapateriadondavid.mx/api/v1/salud` → `200` con `Strict-Transport-Security`; al iniciar sesión, la cookie `dd.sid` lleva `Secure; HttpOnly; SameSite=Lax`.

### 4.3 Arranque y reinicios

`npm run levantar` igual que en §2. Los dos servicios tienen `restart: unless-stopped`: vuelven solos tras reiniciar el servidor o si el proceso termina (mitiga el defecto **B-006**: una conexión perdida a mitad de una transacción tumba el proceso; Docker lo vuelve a levantar en segundos). Docker Desktop debe iniciar con Windows (Configuración → General → *Start Docker Desktop when you sign in*).

## 5. Contraseñas de las cuentas semilla (primer inicio)

1. Entra a la aplicación con `admin` y la contraseña de `CONTRASENA_SEMILLA`. El sistema obliga a cambiarla antes de mostrar cualquier pantalla.
2. Haz lo mismo con `encargado` y `vendedor` (o desactívalas en *Empleados* si no se usan).
3. Borra el valor de `CONTRASENA_SEMILLA` en `.env` (en producción el servidor avisa en los registros mientras siga ahí). La semilla nunca se vuelve a cargar sobre una base con datos.

## 6. Respaldo y restauración

### Respaldar

```bash
npm run db:respaldar            # base + fotos
npm run db:respaldar -- --sin-fotos
```

Crea en `respaldos/` (ignorada por git):
- `AAAA-MM-DD-HHMM.sql.gz` — `pg_dump` comprimido de la base;
- `AAAA-MM-DD-HHMM-fotos.tar.gz` — el volumen de fotos.

La base debe estar arriba. Copia `respaldos/` **fuera del equipo** (USB, nube); un respaldo en el mismo disco no protege de una falla del disco.

**Programarlo diario**

- Linux (cron), todos los días a las 23:30, guardando 30 días:
  ```cron
  30 23 * * * cd /opt/SistemaZapateriaDonDavid && npm run db:respaldar >> respaldos/respaldo.log 2>&1 && find respaldos -name '*.gz' -mtime +30 -delete
  ```
- Windows (Programador de tareas), en PowerShell como el usuario que usa Docker Desktop:
  ```powershell
  $accion = New-ScheduledTaskAction -Execute "cmd.exe" -Argument '/c cd /d C:\ZapateriaDonDavid && npm run db:respaldar >> respaldos\respaldo.log 2>&1'
  $hora   = New-ScheduledTaskTrigger -Daily -At 23:30
  Register-ScheduledTask -TaskName "Respaldo Zapateria" -Action $accion -Trigger $hora
  ```
  Docker Desktop debe estar abierto a esa hora.

### Restaurar

```bash
npm run db:restaurar -- respaldos/2026-12-14-2330.sql.gz
```

Pide escribir `RESTAURAR` (`--si` lo omite, para scripts). Levanta la base, detiene la app, **borra y vuelve a crear** la base, carga el respaldo, reemplaza las fotos si existe el `-fotos.tar.gz` del mismo nombre (`--sin-fotos` para no tocarlas) y arranca la app. Lo registrado después del respaldo se pierde: respalda antes de restaurar.

Funciona también en un equipo nuevo o tras borrar los volumenes: `cp .env.example .env` (mismas `POSTGRES_*` o nuevas), `npm run levantar`, y luego `npm run db:restaurar -- <archivo>`.

## 7. Actualizar a una versión nueva

```bash
npm run db:respaldar
git pull
npm run levantar
```

`levantar` reconstruye la imagen, aplica las migraciones nuevas y no vuelve a sembrar. Si algo sale mal: `git checkout <versión anterior>`, `npm run levantar` y, si las migraciones ya cambiaron la base, `npm run db:restaurar -- <respaldo de antes>`.

## 8. Verificación con la interfaz (e2e)

Con el entorno levantado **en `NODE_ENV=development`** (en tu equipo, nunca en producción):

```bash
npm install                                 # una vez: Playwright y sus dependencias
npm run verificar:despliegue                # escenarios 1, 10, 12 y 19, escritorio y celular
npm run verificar:despliegue -- e01 e15     # otros escenarios
E2E_CANAL=msedge npm run verificar:despliegue   # si el equipo no tiene Google Chrome
```

No arranca servidores propios: usa `E2E_URL_BASE=http://localhost:${PUERTO}` y, antes de cada archivo, **vacía y vuelve a sembrar la base** con la contraseña de la suite (`semilla-e2e-01`). Al terminar, la base queda con esa semilla: vuelve a sembrar con la tuya (`docker compose exec -T app node db/sembrar.js --forzar` con tu `CONTRASENA_SEMILLA`) o restaura un respaldo. Equivale a `E2E_URL_BASE=… npm run test:e2e -- --workers=1`. Los escenarios que mueven el reloj del servidor (vencimientos, sesión que expira) no aplican a este modo.

## 9. Especificación de la API

- `GET /api/v1/openapi.yaml` — el contrato (`docs/contratos/openapi.yaml`, copiado en la imagen).
- `GET /api/v1/docs` — la misma especificación en HTML.
- `GET /api/v1/salud` — `{ estado, baseDatos, version, modo }`; 503 si la base no responde.

## 10. Solución de problemas

| Síntoma | Causa y solución |
|---|---|
| `required variable SECRETO_SESION is missing a value` | Falta la variable en `.env` (o no existe `.env`). `npm run secreto` y pégalo |
| `Bind for 0.0.0.0:3000 failed: port is already allocated` | Otro programa usa el puerto. Cambia `PUERTO` en `.env` o detén el otro (`npm run dev` local, otro contenedor) |
| `Bind for 127.0.0.1:5432 failed` (desarrollo) | Ya corre otra base en 5432 (p. ej. `docker-compose.db.yml`). Cambia `PG_PUERTO` o detén la otra |
| `password authentication failed for user "zapateria"` | Cambiaste `POSTGRES_PASSWORD` después de crear la base: la contraseña se fija la primera vez. Vuelve a la original o respalda, `docker compose down -v` y restaura |
| `levantar` se queda esperando la salud | `npm run logs`. Lo común: una migración falló o la base no arrancó |
| La página carga pero no deja iniciar sesión | `NODE_ENV=production` sin HTTPS: la cookie `Secure` no viaja por `http://`. Usa el proxy de §4.2 o `NODE_ENV=development` en local |
| `La base está vacía y falta CONTRASENA_SEMILLA` | Primer arranque: agrega `CONTRASENA_SEMILLA` a `.env` y repite `npm run levantar` |
| Las fotos no aparecen tras mover el servidor | Las fotos están en el volumen `fotos`, no en la base: restaura también el `-fotos.tar.gz` |
| `docker: command not found` / `cannot connect to the Docker daemon` | Docker Desktop no está abierto (Windows/macOS) o el servicio no corre (`sudo systemctl start docker`) |
| La app se reinicia sola de vez en cuando | Ver `npm run logs`. Si dice que se perdió la conexión con la base, es B-006 (abierto); `restart: unless-stopped` la recupera |
