# Reporte final del backend (etapa B) — backend/01 Orquestador

Fecha: 14/12/2026 · Rama `backend-luisa` · Etiqueta `etapa-b-backend` · Decisión de cierre: DB-21.

Para: integrador del frontend.

## 1. Estado de los agentes

| # | Agente | Reporte | Estado |
|---|---|---|---|
| 02 | Arquitecto backend | `backend-02-arquitecto.md` | ✅ Aprobado (DB-15); B-006 corregido |
| 03 | Base de datos | `backend-03-base-de-datos.md` | ✅ Entregado |
| 04 | Autenticación backend | `backend-04-autenticacion.md` | ✅ Entregado |
| 05 | CRUD backend | `backend-05-crud.md` | ✅ Entregado |
| 06 | Operaciones backend | `backend-06-operaciones.md` | ✅ Entregado; B-006 corregido en `vencimientos.js` |
| 07 | Dashboard backend | `backend-07-dashboard.md` | ✅ Entregado |
| 08 | Sincronización backend | `backend-08-sincronizacion.md` | ✅ Entregado |
| 09 | Integración backend | `backend-09-integracion.md` | ✅ Entregado; montaje aplicado (B-002 cerrado) |
| 10 | Pruebas backend | `backend-10-pruebas.md` | ✅ Contratos 33/33; pendientes solo defectos bajos |
| 11 | Despliegue backend | `backend-11-despliegue.md` | ⚠️ Entregado; p95 y tiempos de la suite e2e como limitación (DB-21) |

## 2. Estado de los puertos (PostgreSQL)

| Puerto | Implementa | Estado |
|---|---|---|
| `sucursales` | 05 | ✅ |
| `usuarios`, `clientes`, `sesiones` | 04 | ✅ |
| `productos`, `existencias` | 05 | ✅ |
| `ventas`, `anticipos`, `apartados`, `traspasos`, `movimientos`, `folios` | 06 | ✅ |
| `informes` | 07 | ✅ |
| `operaciones` | 08 | ✅ |
| `unidadDeTrabajo`, `verificarConexion`/`cerrar` | 02 | ✅ (sobrevive a la pérdida de conexión, B-006) |
| `almacenSesiones`, `almacenLimites` | 04 | ✅ |
| `almacenFotos`, `reloj` | frontend (sin cambio) | ✅ |

Las pruebas de contrato de los puertos pasan contra PostgreSQL (33/33, backend/10).

## 3. Contratos publicados

- `docs/contratos/postgres.md`, `docs/contratos/esquema.md`, `docs/contratos/puertos.md`.
- `docs/contratos/openapi.yaml`, servido por la API.
- Cambios de contrato registrados en `docs/contratos/CAMBIOS.md` (salud con `modo`, 413, 403 por origen).

## 4. Comandos

| Acción | Comando |
|---|---|
| Levantar todo (Docker: PostgreSQL + app) | `npm run levantar` |
| Detener / ver registros | `npm run detener` / `npm run logs` |
| Migrar | `npm run db:migrar` |
| Sembrar / reiniciar la base | `npm run db:sembrar` / `npm run db:reiniciar` |
| Respaldar / restaurar | `npm run db:respaldar` / `npm run db:restaurar` |
| Desarrollo local / producción | `npm run dev` / `npm start` (con `MODO_DATOS=postgres`) |
| Pruebas del frontend (simulado) | `npm test` |
| Pruebas del backend | `npm run test:backend`, `npm run test:contratos:postgres`, `npm run test:infra:postgres` |
| Verificar despliegue con el frontend | `npm run verificar:despliegue` |

Detalle en `docs/despliegue.md`.

## 5. Variables de entorno (`.env.example`)

- App: `PUERTO`, `NODE_ENV`, `MODO_DATOS` (`simulado` | `postgres`), `SECRETO_SESION`, `CONTRASENA_SEMILLA`, `WHATSAPP_GENERAL`, `RUTA_FOTOS`.
- Seguridad: `ORIGENES_PERMITIDOS`, `DETRAS_DE_PROXY`, `LIMITE_API_POR_MINUTO`.
- Base: `DATABASE_URL`, `DATABASE_URL_PRUEBAS` (solo pruebas; base distinta cuyo nombre contenga "prueba" o "test").
- Docker Compose: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `PG_PUERTO`, `PUERTO_DESARROLLO`, `PG_USUARIO`, `PG_CONTRASENA`, `PG_BASE`.

No se versiona ningún valor secreto (`.env` está fuera del repositorio).

## 6. Defectos

| Defecto | Severidad | Estado |
|---|---|---|
| B-002 Montaje de seguridad (CSRF por origen, 413, límite de la API) | Alta | Cerrado |
| B-006 El proceso termina si se pierde PostgreSQL en una transacción | Alta | Cerrado |
| B-001, B-003, B-004, B-005, B-007, B-008 | Baja | Abiertos: limitación aceptada (DB-21) |

## 7. Limitaciones conocidas (no bloquean el cierre, DB-21)

1. Defectos bajos B-001, B-003, B-004, B-005, B-007 y B-008 abiertos (ver `docs/qa/defectos/`).
2. Medición del p95 pendiente.
3. `verificar:despliegue`: 15 pasan y 9 fallan, todas por tiempo de espera agotado (ninguna respuesta incorrecta, 4xx/5xx ni violación de la CSP). El equipo estaba en batería (backend-11 §6). Repetir con el equipo conectado a la corriente.
4. Las pruebas anotadas como limitación en el commit `6764813` (backend/11).

No se repitieron pruebas de carga ni de despliegue para este cierre.
