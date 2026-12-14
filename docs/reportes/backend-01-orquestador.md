# Reporte del agente backend/01 — Orquestador del backend

> **Fecha:** 14/12/2026 · **Rama:** `backend-pablo` · **Base:** `c4d4cc8` · **Fase:** 0 (planeación)
> **Entregables:** [`docs/plan-backend.md`](../plan-backend.md) (nuevo) y sección **Backend** de [`docs/decisiones.md`](../decisiones.md) (DB-01 a DB-14). **No se escribió código.**

## 1. Entradas revisadas

| Entrada | Resultado |
|---|---|
| `docs/reportes/entrega-a-backend.md` (D-47) | Criterios de entrada cumplidos: QA sin defectos críticos ni altos abiertos (D-008 Media, no bloquea); `npm test` 414/414; 23/23 escenarios. **Se acepta la entrega.** |
| `docs/contratos/` (README §5, `puertos.md`, `api.md`, `openapi.yaml`, `guardias.md`, `CAMBIOS.md`) | Interfaz `crearInfraestructura(config)` y forma del contenedor claras. La API v1.1 sigue sin registrar (P-02) → SC-05. |
| `src/aplicacion/puertos/**` y `src/configuracion/contenedor.js` | 14 repositorios, 50 métodos; más `almacenFotos` (2) y `unidadDeTrabajo` (1). `faltantes()` impide arrancar si falta un método. |
| `pruebas/contratos/**` | 13 suites, **33 pruebas**; cada prueba crea su infraestructura con la semilla. |
| `docs/especificacion-funcional.md` §1–3, 5, 6, 11, 12, 14, 15 | Escenarios ★ para backend: 1, 2, 6–15 y 19. |
| `agents/backend/01` a `11` | Leídos todos. Hay diferencias con los puertos reales (§4). |

## 2. Puertos y métodos a implementar, con su agente

| Puerto | Métodos | Agente |
|---|---|---|
| `sucursales` | `listar`, `obtener`, `buscarPorNombre`, `crear`, `actualizar` | 05 |
| `usuarios` | `listar`, `obtener`, `buscarPorUsuario`, `crear`, `actualizar` | 04 |
| `clientes` | `listar`, `obtener`, `crear`, `actualizar` | 04 |
| `productos` | `listar`, `obtener`, `crear`, `actualizar` | 05 |
| `existencias` | `listar`, `obtener`, `fijar`, `sumar`, `descontar` | 05 |
| `ventas` | `crear`, `obtener`, `buscarPorIdOperacion`, `listar` | 06 |
| `anticipos` | `crear`, `listar` | 06 |
| `apartados` | `crear`, `obtener`, `actualizar`, `listar` | 06 |
| `traspasos` | `crear`, `obtener`, `actualizar`, `listar` | 06 |
| `movimientos` | `registrar`, `listar`, `listarAutores` | 06 |
| `operaciones` | `obtener`, `registrar` | 08 |
| `folios` | `siguiente`, `actual` | 06 |
| `informes` | `totalesVentas`, `rankingProductos`, `corteDeCaja`, `paresEnApartado`, `stockCritico` | 07 |
| `sesiones` | `revocarDeUsuario` | 04 |
| `almacenFotos` | `guardar`, `eliminar` | 05 |
| `unidadDeTrabajo` | `ejecutar` | 02 |
| Infraestructura | `crearInfraestructura`, `verificarConexion`, `cerrar` · `almacenSesiones` | 02 · 04 |

**Total:** 53 métodos de puertos + 3 piezas de infraestructura = **56**, en 18 filas de la tabla de avance (`plan-backend.md` §9). Las firmas, las garantías de cada contrato y la suite que las prueba están en `plan-backend.md` §2.

Carga por agente: 02 → 4 · 04 → 10 (+ almacén de sesiones y limitador) · 05 → 16 · 06 → 19 (+ tarea de vencimientos) · 07 → 5 · 08 → 2 (+ limpieza).

## 3. Plan publicado

- **Fases** (`plan-backend.md` §3): 0 Orquestador → 1 Arquitecto (02) → 2 Base de datos (03) → 3 Repositorios 04 → 05 → 06 → 07 → 08 → 4 Integración (09) → 5 Pruebas (10) → 6 Despliegue (11) → entrega a `frontend/15`. Cada fase tiene su condición de inicio y de cierre, y la tabla de escenarios §15 por agente (§3.1).
- **Encargos** (§4): qué construye cada agente, qué consume, qué publica y cómo se verifica.
- **Territorios** (§5): reemplazan los de `agents/backend/01` con 7 ajustes: `sesiones.js` → 04; `_comun.js`, `pruebas/contratos/postgres.test.js` y `pruebas/postgres/infra-de-prueba.js` → 02; `docker-compose.db.yml` → 03; `limpieza-operaciones.js` → 08; `.env.example` → 11. Sin traslapes.
- **Tabla de avance de puertos** (§9): 0/18 implementados · 0/33 pruebas de contrato contra PostgreSQL.

## 4. Diferencias encontradas entre las definiciones de los agentes y los puertos

Todas se resolvieron a favor del puerto (DB-01) y quedaron registradas en `docs/decisiones.md` § Backend:

| Agente | La definición dice | El puerto o el contrato dice | Decisión |
|---|---|---|---|
| 05 | `reemplazar`, `ponerEnCero`; filtros del catálogo en SQL | `fijar`; `productos.listar({skus})`; los filtros los resuelve el caso de uso | DB-02 |
| 04 | El hash solo sale en un método de verificación | `usuarios` devuelve `hashContrasena`; lo quita `usuarioPublico` | DB-03 |
| 06 | Movimientos paginados por cursor; `listarPorVencer`; "buscar duplicado vivo" | `limite` + `desplazamiento`; `apartados.listar({estados})` | DB-04, DB-05 |
| 06 | "Obtener con bloqueo" | `obtener(folio)` sin parámetro de bloqueo | DB-06: `FOR UPDATE` cuando el repositorio está ligado a la transacción |
| 07 | 8 consultas (`indicadoresDelDia`, `reporteVentas`…), periodo "N días hacia atrás desde ahora" | 5 métodos; periodos en días calendario (`rangoPeriodo`, D-41) | DB-07 |
| 08 | `limpiarAntiguas` en el repositorio | No está en el puerto | DB-08 (función interna + tarea) |
| 09 | CSP sin `'unsafe-inline'` en estilos y `connect-src 'self'`; JSON de 200 KB global | CSP vigente con D-43; 1 MB de cuerpo (README §9) | DB-11, DB-12 |
| 01 | `informes` "si el frontend lo publicó" | El puerto ya existe (`repositorio-informes.js`) | Territorio de 07 confirmado |
| 09 | Dueño de `modulos/salud/**` | `GET /salud` ya lo da el cargador de frontend/02 | SC-04 |

## 5. Solicitudes al orquestador del frontend (por enviar)

SC-01 dependencias y scripts de `package.json` (**bloquea la fase 1**) · SC-02 confirmar `pruebas/contratos/postgres.test.js` · SC-03 tarea de vencimientos con ejecución exclusiva · SC-04 un solo dueño de `/salud` · SC-05 API v1.1 (P-02, P-03) · SC-06 montaje en `app.js` y límite de sincronización · SC-07 inactividad de sesión con el reloj inyectable (E20) · SC-08 cómo recibe `limitadores.js` el almacén persistente. Detalle en `plan-backend.md` §7.

## 6. Riesgos principales

RB-2 (velocidad del reinicio por prueba de contrato, DB-09), RB-3 (e2e con base por archivo), RB-4 (concurrencia real en E13 y E19), RB-6 (regresión de la CSP / D-002), RB-8 (API v1.1 sin registrar), RB-9 (rendimiento del catálogo sin filtros en SQL). Tabla completa en `plan-backend.md` §8. Pendientes del equipo humano que afectan al backend: H-2, H-3 y H-4, que se implementan con el valor provisional (DB-14).

## 7. Estado y siguiente paso

| Fase | Estado |
|---|---|
| 0 Orquestador | **Cerrada** (este reporte) |
| 1 backend/02 Arquitecto | **Habilitada**; arranca cuando frontend/02 aplique SC-01 |
| 2 a 6 y entrega a `frontend/15` | Pendientes |

Siguiente paso: enviar SC-01 a SC-08 al orquestador del frontend y lanzar `agents/backend/02-arquitecto-backend.md` con el encargo de `plan-backend.md` §4 y la tabla §2 como lista de puertos de `docs/contratos/postgres.md`.

## 8. Verificación de este entregable

- Conteo de métodos tomado de `METODOS` de cada archivo de `src/aplicacion/puertos/` (53) y de las 13 suites de `pruebas/contratos/suites/` (33 pruebas con `test(`).
- No se modificó código, pruebas ni archivos del frontend. Archivos tocados: `docs/plan-backend.md` (nuevo), `docs/decisiones.md` (solo la sección Backend) y este reporte. No se hizo commit.
