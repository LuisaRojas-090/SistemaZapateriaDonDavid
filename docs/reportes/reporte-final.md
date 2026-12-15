# Reporte final del proyecto — Zapatería Don David

> **De:** agente 01 Orquestador (frontend) · **Paso 9** del proceso de trabajo
> **Fecha:** 14/12/2026 · **Rama:** `backend-luisa` · **Último commit:** `1ce0049` (integración con PostgreSQL)
> **Entradas:** `frontend-01` a `frontend-15`, `entrega-a-backend.md`, `backend-01` a `backend-11`, `backend-final.md`, `docs/decisiones.md` (D-01 a D-47, DB-01 a DB-21).

## 1. Resumen

| Criterio | Estado |
|---|---|
| Etapa A (datos simulados): 23/23 escenarios de la §15 en escritorio y celular; `npm test` 414/414 | ✅ |
| Etapa B (PostgreSQL): contratos 33/33, escenarios ★ de API 12/12, concurrencia, sincronización, recuperación y equivalencia simulado ↔ PostgreSQL | ✅ |
| Defectos críticos o altos abiertos | ✅ Ninguno |
| Suite e2e completa contra PostgreSQL | ⚠️ Pendiente: corrida parcial (2/3) detenida por indicación del equipo; tiempos de espera agotados (DB-21) |

**Veredicto:** la aplicación funciona en los dos modos con solo cambiar variables de entorno. Se entrega **con observaciones**: falta repetir la suite e2e completa en modo PostgreSQL, medir el p95 y cerrar B-009 y D-008 (ambos Media).

## 2. Agentes y su estado

### 2.1 Frontend

| # | Agente | Reporte | Estado |
|---|---|---|---|
| 01 | Orquestador | `frontend-01-orquestador.md`, `entrega-a-backend.md`, este reporte | ✅ Aprobado |
| 02 | Arquitecto | `frontend-02-arquitecto.md` | ⚠️ Con observaciones: falta registrar la v1.1 de la API (P-02) y M-TR-06 (P-03) |
| 03 | Diseño UI | `frontend-03-diseno-ui.md` | ⚠️ Con observaciones: botón flotante en celular (P-05) y clases por publicar (P-06) |
| 04 | Autenticación | `frontend-04-autenticacion.md` | ✅ Aprobado (D-003, D-004, D-005 verificados) |
| 05 | Navegación | `frontend-05-navegacion.md` | ⚠️ Con observaciones: **D-008 abierto** (Media) |
| 06 | Catálogo | `frontend-06-catalogo.md` | ⚠️ Con observaciones: falta `tarjeta-producto.md` (P-04) |
| 07 | Apartados | `frontend-07-apartados.md` | ⚠️ Con observaciones: O-1/O-2 de 13 (P-07) |
| 08 | CRUD | `frontend-08-crud.md` | ✅ Aprobado (D-001 verificado) |
| 09 | Administración | `frontend-09-administracion.md` | ✅ Aprobado |
| 10 | Punto de venta | `frontend-10-punto-de-venta.md` | ✅ Aprobado |
| 11 | Traspasos y movimientos | `frontend-11-traspasos-movimientos.md` | ✅ Aprobado (D-006 verificado) |
| 12 | Dashboard | `frontend-12-dashboard.md` | ✅ Aprobado |
| 13 | Sincronización local | `frontend-13-sincronizacion-local.md` | ✅ Aprobado (D-002 verificado) |
| 14 | QA | `frontend-14-qa.md` | ✅ Aprobado: 23/23 escenarios, 0 críticos/altos abiertos |
| 15 | Integrador de API | `frontend-15-integrador.md` | ⚠️ Con observaciones: e2e en PostgreSQL parcial; abrió B-009 |

### 2.2 Backend (según `backend-final.md`)

| # | Agente | Estado |
|---|---|---|
| 01 | Orquestador backend | ✅ Aprobado (cierre DB-21) |
| 02 | Arquitecto backend | ✅ Aprobado (DB-15); B-006 cerrado |
| 03 | Base de datos | ✅ Aprobado |
| 04 | Autenticación backend | ✅ Aprobado |
| 05 | CRUD backend | ✅ Aprobado |
| 06 | Operaciones backend | ✅ Aprobado |
| 07 | Dashboard backend | ✅ Aprobado |
| 08 | Sincronización backend | ✅ Aprobado |
| 09 | Integración backend | ⚠️ Con observaciones: **B-009 abierto** (Media) |
| 10 | Pruebas backend | ✅ Aprobado: contratos 33/33 |
| 11 | Despliegue backend | ⚠️ Con observaciones: p95 pendiente y tiempos de la suite e2e (DB-21) |

## 3. Contratos publicados

| Contrato | Dueño | Versión | Estado |
|---|---|---|---|
| `docs/contratos/README.md` (capas, contenedor, §5 conectar PostgreSQL, sesión, errores, CSP) | frontend/02 | 1.0 | Aprobado |
| `docs/contratos/puertos.md` (14 repositorios, `AlmacenFotos`, `UnidadDeTrabajo`, `reloj`) | frontend/02 · backend/02 | 1.0 | Aprobado |
| `pruebas/contratos/**` (33 pruebas, simulado y PostgreSQL) | frontend/02 · backend/10 | 1.0 | Aprobado: 33/33 en ambos modos |
| `docs/contratos/api.md` + `openapi.yaml` (48 operaciones, servido por la API) | frontend/02 | 1.0 (+ extensiones v1.1 sin registrar, P-02) | Aprobado |
| `docs/contratos/guardias.md` | frontend/04 | 1.0 | Aprobado (D-25) |
| `docs/contratos/rutas.md` · `layouts.md` | frontend/05 | 1.0 | Aprobado (D-29) |
| `docs/contratos/componentes.md` (incluye §8 Tarjeta de producto) | frontend/03 · 06 | 1.0 | Aprobado |
| `docs/contratos/postgres.md` | backend/02 | 1.0 | Aprobado |
| `docs/contratos/esquema.md` | backend/03 | 1.0 | Aprobado |
| `docs/contratos/CAMBIOS.md` (vistas en arreglo D-23; `connect-src` D-43; salud con `modo`, 413, 403 por origen) | frontend/01 · backend/01 | — | Vigente |
| `src/configuracion/contenedor.js` (punto único de datos, `MODO_DATOS`) | frontend/02 | 1.0 | Aprobado |

## 4. Defectos y su estado

| ID | Severidad | Título | Responsable | Estado |
|---|---|---|---|---|
| D-001 | Baja | Texto del toast de K2 | frontend/08 | Verificado |
| D-002 | Alta | Panel sin Montserrat ni íconos bajo el SW (CSP) | frontend/02 y 13 | Verificado |
| D-003 | Media | "Saltar al contenido" invisible en P6–P8 | frontend/04 | Verificado |
| D-004 | Baja | Texto de P8 fuera de la especificación | frontend/04 | Verificado |
| D-005 | Baja | Layout provisional en P6–P8 | frontend/04 | Verificado |
| D-006 | Baja | "Selecciona destino" cortado en K5 a 1280 px | frontend/11 | Verificado |
| D-007 | Alta | Barra del admin a 1280 px en modo "Menú" | frontend/05 | Verificado |
| **D-008** | Media | Barra en modo "Menú" a 1536–1759 px | frontend/05 | **Abierto** |
| B-002 | Alta | Montaje de seguridad (CSRF por origen, 413, límite de la API) | backend/09 | Cerrado |
| B-006 | Alta | El proceso termina si se pierde PostgreSQL en una transacción | backend/02 · 06 | Cerrado |
| B-001, B-003, B-004, B-005, B-007, B-008 | Baja | Ver `docs/qa/defectos/` | backend | Abiertos, limitación aceptada (DB-21) |
| **B-009** | Media | Salud sin `modo` ni límite de 2 s (la ruta de `rutas/index.js` tapa a `salud/api.js`) | backend/09 | **Abierto** (hunk listo en `backend-09-propuesta-montaje.patch`) |

**Totales:** Crítica 0 · Alta 4 (todas cerradas) · Media 3 (2 abiertas) · Baja 10 (6 abiertas como limitación aceptada).

## 5. Limitaciones y pendientes

1. Repetir la suite e2e completa en modo PostgreSQL (`E2E_MODO_DATOS=postgres E2E_CANAL=msedge npx playwright test`, ≈ 1,5 h con 1 trabajador) con autorización del equipo y el equipo conectado a la corriente.
2. Medir el p95 (backend/11).
3. Cerrar B-009 (backend/09) y D-008 (frontend/05; después QA quita `test.fail` de "E22 · D-008").
4. Registrar la v1.1 de la API (P-02) y los pendientes P-03 a P-10 de `entrega-a-backend.md` §5.1.
5. Decisiones del equipo humano H-1 a H-7 (`entrega-a-backend.md` §5.2).
6. Se puede borrar la base vacía `zapateria_integracion_test`.

## 6. Cómo ejecutar la aplicación

Requisitos: Node 24 y, para el modo PostgreSQL, Docker (PostgreSQL 16).

```bash
npm install
cp .env.example .env        # llenar SECRETO_SESION y CONTRASENA_SEMILLA (no se versiona)
```

### 6.1 Modo simulado (sin base de datos)

```bash
# .env: MODO_DATOS=simulado
npm run dev                 # http://localhost:3000
npm run datos:reiniciar     # restaura datos/simulado.json desde la semilla
npm test                    # unitarias + contratos + API (414)
npm run test:e2e            # Playwright, escritorio y celular (~7 min)
```

### 6.2 Modo PostgreSQL

```bash
# .env: MODO_DATOS=postgres
#       DATABASE_URL=postgres://<usuario>:<contraseña>@localhost:<PG_PUERTO>/<base>
#       POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB, PG_PUERTO
npm run levantar            # Docker: PostgreSQL + app
npm run db:migrar
npm run db:sembrar          # requiere CONTRASENA_SEMILLA
npm run dev                 # o npm start en producción
```

Otros comandos: `npm run detener`, `npm run logs`, `npm run db:reiniciar`, `npm run db:respaldar`, `npm run db:restaurar`.

Pruebas contra PostgreSQL (`DATABASE_URL_PRUEBAS` apunta a una base distinta cuyo nombre contenga "prueba" o "test"):

```bash
npm run test:contratos:postgres
npm run test:infra:postgres
npm run test:backend
npm run verificar:despliegue
E2E_MODO_DATOS=postgres E2E_CANAL=msedge npx playwright test
```

### 6.3 Conectar a la API

- Base: `http://localhost:3000/api/v1`. Especificación en `docs/contratos/api.md` y `openapi.yaml` (servido por la API).
- Salud: `GET /api/v1/salud` → `{ estado, baseDatos, version }` (falta `modo` hasta cerrar B-009; el arranque registra `datos: postgres`).
- Autenticación por sesión (cookie) según `docs/contratos/guardias.md`; las peticiones que cambian datos deben venir de un origen en `ORIGENES_PERMITIDOS` (403 si no).
- Variables de seguridad: `ORIGENES_PERMITIDOS`, `DETRAS_DE_PROXY`, `LIMITE_API_POR_MINUTO`.
- Cambiar de modo **solo** requiere `MODO_DATOS` y `DATABASE_URL`; no se toca `src/`.

Detalle en `docs/despliegue.md` y `docs/integracion.md`.
