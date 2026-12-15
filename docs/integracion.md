# Integración con PostgreSQL — Zapatería Don David

> Dueño: frontend/15 (Integrador de API). Fecha: 14/12/2026. Detalle de Docker, respaldos y producción: `docs/despliegue.md`.

## 1. Cambiar de modo

El único punto de cambio es `MODO_DATOS` (`src/configuracion/contenedor.js` lo lee). Conectar a PostgreSQL **solo requirió variables de entorno**; no se tocó código de la aplicación.

| Modo | `.env` | Arranque |
|---|---|---|
| Simulado (sin base) | `MODO_DATOS=simulado` | `npm run dev` |
| PostgreSQL local | `MODO_DATOS=postgres`, `DATABASE_URL=postgres://<usuario>:<clave>@localhost:5432/zapateria` | `npm run dev` o `npm start` |
| PostgreSQL con Docker (todo) | `SECRETO_SESION`, `POSTGRES_PASSWORD`, `CONTRASENA_SEMILLA`, `WHATSAPP_GENERAL` | `npm run levantar` |

## 2. Ejecutar en local (PostgreSQL)

```bash
copy .env.example .env            # y llena las variables de la tabla de abajo
docker compose -f docker-compose.db.yml up -d     # solo la base (o: npm run levantar -- --desarrollo)
npm install
npm run db:migrar
npm run db:sembrar                # solo si la base está vacía
npm run dev                       # http://localhost:3000
```

Comprobación: `GET /api/v1/salud` → `{"estado":"ok","baseDatos":"ok",…}` y el registro de arranque dice `(datos: postgres, development)`. (El campo `modo` aún no aparece en la salud: defecto B-009.)

## 3. Producción

`npm run levantar` con `NODE_ENV=production`, detrás de un proxy HTTPS (Nginx con `X-Forwarded-Proto`). Ver `docs/despliegue.md` §4. Después del primer inicio, cambiar las contraseñas semilla y borrar `CONTRASENA_SEMILLA`.

## 4. Variables de entorno

| Variable | Uso |
|---|---|
| `MODO_DATOS` | `simulado` \| `postgres` |
| `DATABASE_URL` | Conexión de la app (fuera de Docker) |
| `DATABASE_URL_PRUEBAS` | Base que vacían las pruebas (nombre con "prueba"/"test") |
| `SECRETO_SESION` | 32+ caracteres (`npm run secreto`) |
| `CONTRASENA_SEMILLA` | Contraseña temporal de `admin`, `encargado`, `vendedor` al sembrar |
| `NODE_ENV` | `development` en local; `production` solo con HTTPS |
| `WHATSAPP_GENERAL` | 10 dígitos |
| `RUTA_FOTOS`, `PUERTO` | Opcionales |

## 5. Restaurar la semilla

| Qué | Comando |
|---|---|
| Vaciar y volver a sembrar (conserva el esquema) | `node db/sembrar.js --forzar` |
| Borrar esquema, migrar y sembrar | `npm run db:reiniciar` |
| Con Docker | `docker compose exec -T app node db/sembrar.js --forzar` |
| Restaurar un respaldo | `npm run db:restaurar -- respaldos/<archivo>.sql.gz` |

Todos se niegan con `NODE_ENV=production`.

## 6. Pruebas en modo PostgreSQL

| Suite | Comando |
|---|---|
| Contratos de puertos | `npm run test:contratos:postgres` |
| Backend completo | `npm run test:backend` |
| e2e (QA) contra PostgreSQL | `E2E_MODO_DATOS=postgres npx playwright test` (`E2E_CANAL=msedge` si no hay Chrome) |
| e2e contra el despliegue Docker | `npm run verificar:despliegue` |

Con `E2E_MODO_DATOS=postgres` cada archivo e2e arranca su propio servidor con `MODO_DATOS=postgres` contra `DATABASE_URL_PRUEBAS` (o `E2E_DATABASE_URL`), que se reinicia con la semilla antes del archivo; corre con 1 trabajador y conserva el reloj desplazable (escenarios 9 y 20). Sin la variable, la suite sigue en modo simulado como antes.
