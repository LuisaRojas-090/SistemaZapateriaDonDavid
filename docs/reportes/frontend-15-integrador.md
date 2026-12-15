# Reporte de entrega — frontend/15 Integrador de API

> Fecha: 14/12/2026 · Rama `backend-luisa` · Entradas: `backend-final.md`, `backend-10-pruebas.md`, `backend-11-despliegue.md`, `docs/despliegue.md`, `docs/contratos/`, `frontend-14-qa.md`, `docs/decisiones.md` (DB-21).
> Entorno: Windows 11, Node 24, PostgreSQL 16 en Docker (`zapateria-db-postgres-1`), Edge (sin Chrome), equipo conectado a la corriente.

## 1. Resumen

| Criterio | Estado | Evidencia |
|---|---|---|
| Conectar solo con variables de entorno | ✅ | `.env` con `MODO_DATOS=postgres`; ningún cambio en `src/` |
| Pruebas de contrato contra PostgreSQL | ✅ **33/33** | Ejecutadas en esta integración |
| Salud en modo PostgreSQL | ⚠️ 200 `estado: ok`, `baseDatos: ok`; **sin `modo`** | B-009 (Media). El arranque registra `datos: postgres` |
| 23 escenarios e2e en PostgreSQL, escritorio y celular | ⚠️ **Parcial** | §2 |
| Resultados idénticos simulado ↔ PostgreSQL | ✅ (verificado por backend/10) | Equivalencia 2/2, 0 diferencias en 40 operaciones y 65 lecturas; informes 2/2 |
| Persistencia, concurrencia, sincronización y recuperación | ✅ (verificado por backend/10) | §3 |

## 2. Suite de QA (e2e) en modo PostgreSQL

Se agregó a la suite el modo `E2E_MODO_DATOS=postgres` (`pruebas/e2e/soporte/servidor.js`, `playwright.config.js`; ver `docs/integracion.md` §6), como propuso frontend/14 en su §6. No cambia el modo simulado.

La corrida completa (160 pruebas, 1 trabajador, ~35 s por prueba) se **detuvo por indicación del equipo** después de 3 pruebas: 2 pasan y 1 falla por **tiempo de espera agotado** (A11y admin, 1,9 min). Ninguna respuesta incorrecta. Queda como **limitación conocida** (DB-21 punto 3: tiempos de espera de la suite del frontend contra PostgreSQL en este equipo) y como pendiente repetirla.

Cobertura de los escenarios a nivel de API contra PostgreSQL (backend/10): escenarios ★ 1, 2, 6–15 y 19 **12/12**; matriz rol × endpoint 254/255 (la diferencia es un dato de prueba); manipuladas 10/10; validación 15/15. Contra el despliegue Docker (backend/11): e01, e10, e12, e19 → 15/24, las 9 fallas por tiempo (DB-21).

## 3. Verificaciones de integración (resultados de backend/10, no repetidos)

Por indicación del equipo no se volvieron a ejecutar pruebas ni comandos de Docker; se toman los resultados ya verificados:

| Verificación | Resultado |
|---|---|
| Existencias, folios, ventas, anticipos, movimientos y traspasos (escenarios 7, 8, 10, 12, 14) | ✅ Escenarios ★ 12/12 y `operaciones-api` 75/75 contra PostgreSQL |
| Concurrencia real (escenario 13, último par) | ✅ 6/6 con 2 instancias × 5 rondas |
| Sincronización (escenario 19: sin conexión, duplicado, conflicto) | ✅ `sincronizacion` 25/25; idempotencia en contratos |
| Sesiones persistentes (almacén en PostgreSQL) | ✅ `autenticacion` 25/25; tabla `sesiones` (DB-17) |
| Fotos tras reiniciar / restaurar | ✅ backend/11 §5 (mismo MD5 tras `down -v` + restaurar) |
| Base detenida y vuelta a levantar | ✅ `recuperacion` 5/5 con `RECUPERACION_DOCKER=1`; B-006 cerrado (DB-21) |
| Simulado ↔ PostgreSQL (informes, corte, ranking, CSV) | ✅ 0 diferencias |

## 4. Defectos

| ID | Severidad | Dueño | Estado |
|---|---|---|---|
| [B-009](../qa/defectos/B-009.md) Salud sin `modo` ni límite de 2 s (la ruta en línea de `rutas/index.js` tapa a `salud/api.js`) | Media | backend/09 | **Nuevo, abierto** |
| B-001, B-003, B-004, B-005, B-007, B-008 | Baja | backend (ver `docs/qa/defectos/`) | Abiertos, limitación aceptada (DB-21) |
| D-008 Barra "Menú" a 1536–1759 px | Media | frontend/05 | Abierto (frontend-14) |

**No hay defectos críticos ni altos abiertos.**

## 5. Limitaciones conocidas (DB-21)

1. Defectos bajos B-001, B-003, B-004, B-005, B-007 y B-008.
2. Medición del p95 pendiente.
3. Tiempos de espera agotados de la suite e2e contra PostgreSQL (despliegue 15/24; esta integración, corrida parcial 2/3).
4. Pruebas anotadas como limitación en el commit `6764813`.

## 6. Pendientes

- Repetir `E2E_MODO_DATOS=postgres E2E_CANAL=msedge npx playwright test` completa (≈ 1,5 h con 1 trabajador) cuando el equipo lo autorice.
- backend/09: cerrar B-009 aplicando el hunk de `rutas/index.js` del parche de montaje.
- Se creó la base vacía `zapateria_integracion_test` (pruebas aisladas, sin usar); se puede borrar.

## 7. Confirmación

La aplicación funciona con PostgreSQL con solo cambiar variables de entorno: contratos 33/33 y escenarios de API, concurrencia, sincronización, equivalencia y recuperación verificados por backend/10. **No se puede afirmar todavía "al 100 %"** mientras la suite e2e completa en modo PostgreSQL siga pendiente (limitación DB-21).
