# Entrega del frontend al equipo de backend — Zapatería Don David

> **De:** agente 01 Orquestador (frontend) · **Para:** `agents/backend/01-orquestador-backend.md`
> **Fecha:** 13/12/2026 · **Rama:** `frontend-maricruz` · **Commit base:** `8d85dce` · **Decisión:** D-47
> Paso 8 del proceso del orquestador. Etapa A (datos simulados) terminada; empieza la etapa B (PostgreSQL).

## 1. Verificación de los criterios para pasar de fase

| Criterio | Resultado | Evidencia |
|---|---|---|
| Reporte de QA sin defectos **críticos ni altos** abiertos | ✅ Crítica 0 · Alta 0 abiertas (D-002 y D-007, ambas Altas, **Verificadas**) | `docs/reportes/frontend-14-qa.md` §1, §10, §11 |
| `npm test` sin errores | ✅ **414/414** (14 suites), repetido por el orquestador el 13/12/2026 | Ejecución propia |
| `npm run test:e2e` | ✅ 160 pruebas: 150 pasan, 1 falla **esperada** (D-008, `test.fail`), 9 omitidas por diseño, 0 fallos inesperados, 6,8 min | Reporte de QA §11.4 |
| Escenarios de la §15 | ✅ **23/23** en escritorio (1280×800) y celular (375×812) | `docs/qa/trazabilidad.md` |
| Cada agente entregó su reporte | ✅ `docs/reportes/frontend-01` a `frontend-14` | — |
| Estándar de calidad visual | ✅ Capturas regeneradas por rol y tamaño; sin desplazamiento horizontal, también al 130 %. Observación: D-008 (Media) | `docs/qa/capturas/**` |

**Decisión: se habilita la entrega al backend.** D-008 queda abierto con dueño (05) y no bloquea: no falla ningún escenario de la §15.

## 2. Reporte de QA

- Reporte: [`docs/reportes/frontend-14-qa.md`](frontend-14-qa.md) · Matriz: [`docs/qa/trazabilidad.md`](../qa/trazabilidad.md) · Defectos: `docs/qa/defectos/D-001.md` … `D-008.md`.

| ID | Severidad | Título | Dueño | Estado |
|---|---|---|---|---|
| D-001 | Baja | Texto del toast de K2 | 08 | Verificado |
| D-002 | **Alta** | Panel sin Montserrat ni íconos bajo el SW (CSP `connect-src`) | 02 y 13 | Verificado |
| D-003 | Media | "Saltar al contenido" invisible en P6–P8 | 04 | Verificado |
| D-004 | Baja | Texto de P8 fuera de la especificación | 04 | Verificado |
| D-005 | Baja | Layout provisional en P6–P8 | 04 | Verificado |
| D-006 | Baja | "Selecciona destino" cortado en K5 a 1280 px | 11 | Verificado |
| D-007 | **Alta** | Barra del admin a 1280 px en modo "Menú" | 05 | Verificado |
| D-008 | Media | Barra en modo "Menú" a 1536–1759 px (admin) y 1536 px (encargado) | 05 (`css/navegacion.css`) | **Abierto** |

### Lo que el backend debe saber del e2e (reporte de QA §6)
La suite e2e la vuelve a ejecutar el integrador (frontend/15) en modo `postgres`. Para que eso funcione, el backend debe tomar en cuenta lo siguiente:
1. **Reinicio de datos por archivo de prueba:** hoy cada archivo e2e usa un JSON nuevo (`RUTA_DATOS`). Con PostgreSQL hace falta una base o esquema por archivo, o `db:reiniciar` + `workers: 1`. → backend/03 y backend/11.
2. **E20 (sesión de 30 min):** se adelanta el reloj inyectable (`src/aplicacion/comun/reloj.js`). Si la expiración pasa a depender de `now()` de PostgreSQL o de `connect-pg-simple`, debe existir una forma de controlarla en pruebas. → backend/04.
3. **E13 y E19** (concurrencia e idempotencia): son los más importantes contra la base real (bloqueo de filas, `idOperacion` único). → backend/06, backend/08, backend/10.
4. **E18:** el CSV debe seguir con BOM y acentos al leer de PostgreSQL (codificación UTF-8 de la conexión). → backend/07.
5. **Folios** `AP-000001`, `V-000001`, `T-000001`: las pruebas suponen secuencias reiniciadas por archivo. → backend/03, backend/06.

Escenarios ★ (también los cubre backend/10 a nivel de API): **1, 2, 6–15 y 19**.

## 3. Contratos vigentes

| Contrato | Dueño | Versión | Estado | Lo consume en backend |
|---|---|---|---|---|
| [`docs/contratos/README.md`](../contratos/README.md): capas, contenedor, **§5 cómo conectar PostgreSQL**, módulos, sesión, errores, CSP | 02 | 1.0 | Aprobado | 01, 02, 09, 11 |
| [`docs/contratos/puertos.md`](../contratos/puertos.md): 14 repositorios, `AlmacenFotos`, `UnidadDeTrabajo`, `reloj` | 02 | 1.0 | Aprobado | 02–08 |
| `pruebas/contratos/**` (33 pruebas de contrato, `ejecutar-contrato.js`) | 02 | 1.0 | Aprobado | 02, 10 (**regla de oro**: deben pasar igual con PostgreSQL) |
| [`docs/contratos/api.md`](../contratos/api.md) + [`openapi.yaml`](../contratos/openapi.yaml): 48 operaciones, 24 esquemas, errores §11 | 02 | 1.0 (+ extensiones sin registrar, ver §5 P-02) | Aprobado | 09, 10 |
| [`docs/contratos/guardias.md`](../contratos/guardias.md): sesión, `req.contexto`, 5 guardias, contraseña temporal | 04 | 1.0 | Aprobado (D-25) | 04, 09 |
| [`docs/contratos/rutas.md`](../contratos/rutas.md) · [`layouts.md`](../contratos/layouts.md) | 05 | 1.0 | Aprobado (D-29) | 09 (solo lectura) |
| [`docs/contratos/componentes.md`](../contratos/componentes.md) | 03 | 1.0 | Aprobado | — |
| [`docs/contratos/CAMBIOS.md`](../contratos/CAMBIOS.md): 2 cambios (vistas en arreglo, D-23; `connect-src` de Google Fonts, D-43) | 01 | — | Vigente | Todos |
| `/js/dominio/` (dominio servido al navegador) | 02 | 1.0 | Aprobado | — (no se edita) |
| `src/configuracion/contenedor.js`: **punto único de datos**, cambia solo con `MODO_DATOS` | 02 | 1.0 | Aprobado | 02 |
| `docs/contratos/postgres.md` · `esquema.md` | backend/02 · backend/03 | — | **Por publicar** | — |

Puntos del contrato que el backend debe respetar (decisiones ya tomadas):
- **Interfaz de infraestructura:** `src/infraestructura/postgres/index.js` exporta `crearInfraestructura({ databaseUrl, rutaFotos, rutaSemilla, contrasenaSemilla, entorno })` con `repos` (14), `unidadDeTrabajo`, `almacenFotos`, `almacenSesiones`, `modo: 'postgres'`, `verificarConexion`, `cerrar` (README §5). El contenedor no arranca si falta un método de algún puerto.
- **Dinero:** pesos con 2 decimales en la API y en las entidades; centavos solo dentro del repositorio (D-18.5).
- **Fechas:** filtros con `desde` inclusivo y `hasta` exclusivo (D-18.4); periodos de 7 y 30 días = hoy + N−1 días calendario en `America/Mexico_City` (`rangoPeriodo`, D-41 A12-6, pendiente de confirmar).
- **Límite de intentos:** clave IP + usuario, 5 en 15 min (D-05).
- **"Top 3" de Informes = todo el historial; "Más vendidos" de la portada = 30 días** (D-06). No unificar.
- **Semilla:** 3 sucursales, idéntica a `docs/datos-semilla.json`; Her-Vaz sin personal (D-07). Sin `CONTRASENA_SEMILLA` no se crea la semilla (D-18.6).
- **Idempotencia:** `idOperacion` obligatorio en `POST /ventas`; 403 no se guarda; 400/404/409 se guardan como `rechazada` (D-37 A10-1/A10-2).
- **Definición de indicadores de Informes** para backend/07: `docs/reportes/frontend-12-dashboard.md`.
- **Cambio de dueño por etapa** (plan §5.1, D-09): `.env.example` → backend/11; `limitadores.js` → backend/04; montaje de middlewares en `app.js` → backend/09 con autorización; tarea de vencimientos → backend/06; `docs/qa/defectos/B-*.md` → backend/10.
- **Dependencias:** `pg` y `connect-pg-simple` se piden y se registran en `docs/decisiones.md`, sección Backend (D-10, D-14). Ninguna otra sin aprobación.
- **Los archivos del frontend no se editan.** Cualquier cambio a un caso de uso, puerto o contrato se pide a este orquestador, que lo asigna a su dueño y lo anota en `CAMBIOS.md`.

## 4. Plan y decisiones

- [`docs/plan.md`](../plan.md): inventario (§1), F13 y F14 provisionales (§2.2–2.3), territorios (§5) y cambio de dueño (§5.1), escenarios por responsable (§6) y estado de las fases (§9).
- [`docs/decisiones.md`](../decisiones.md): D-01 a D-47 en la sección Frontend; la sección **Backend** queda reservada para backend/01.

## 5. Pendientes

### 5.1 Frontend (con dueño; no bloquean al backend)

| # | Pendiente | Dueño | Ref. | ¿Afecta al backend? |
|---|---|---|---|---|
| P-01 | **D-008**: barra en modo "Menú" a 1536–1759 px. Al corregir, revisar que 1280 px conserve su holgura; QA quita `test.fail` y repite la suite | 05 → 14 | QA §11.2 | No |
| P-02 | Registrar la **v1.1 de la API** (compatible) en `api.md`, `openapi.yaml` y `CAMBIOS.md`: `?detalle=1` en `GET /sucursales` y respuesta de contraseña temporal (D-35); códigos de `POST/GET /ventas` (D-37); `generado`, `ventasHoy[].fecha`, `linea`, `desde`, `hasta` de Informes (D-41d); 400 por > 50 operaciones, `ventaFolio` y `usuario` opcional en sincronización (D-44a). **Hoy no está registrada** | 02 | D-35, D-37, D-41d, D-44a | **Sí**: backend/09 y backend/10 deben probar contra la v1.1. Mientras tanto, la fuente es el código y los reportes de 09, 10, 12 y 13 |
| P-03 | M-TR-06 → "Este traspaso ya fue {estado}." y F9 con M-TR-05 cuando los pares superan la existencia; después 11 quita su validación local | 02 → 11 | D-39 | Sí (texto del 409 en traspasos) |
| P-04 | `docs/contratos/tarjeta-producto.md` está en el índice de contratos, pero **no existe** | 06 | README §1 | No |
| P-05 | D-27: el botón de accesibilidad flotante en celular sigue `position: static` (la regla de la media query de `componentes.css` gana a `--flotante`) | 03 | D-27 | No |
| P-06 | Clases que faltan publicar: `dd-fijo-sobre-barra-inferior` (05), `.dd-fila-formulario`, `.dd-desplazable-lg`, `.dd-flotante--extendido`, `.dd-columna-fija`, número de posición (03); ocultar la barra al imprimir en `navegacion.css` (05). Después, 09, 10 y 12 quitan sus estilos en línea | 03, 05 → 09, 10, 12 | D-31c, D-34, D-37, D-41a/b | No |
| P-07 | Observaciones de 13 (O-1 a O-8): doble toast en K4 sin red (07), punto de extensión de acciones (07), evento `dd:sincronizacion-completada` en K3 (10), `GET /panel/sin-conexion` en `rutas.md` (05) | 07, 10, 05 | D-44, D-46 | No |
| P-08 | Huecos de la matriz e2e (cubiertos por pruebas unitarias o de API): "Extender plazo" y "Cancelar" en K4, stock crítico, fotos, contraseña temporal de cliente en K7, editar WhatsApp en K9 | 14 | QA §3 | Sí: backend/10 puede cubrirlos a nivel de API |
| P-09 | axe-core / Lighthouse sin ejecutar (sería dependencia nueva); revisión manual: CSV en Excel, impresión de K1, lector de pantalla en P4/K3/K4 | 14 / equipo | D-14, QA §4 | No |
| P-10 | El equipo confirma el estado de las revisiones de 06, 07 y 08 (integradas con el PR #6 sin registro en el plan) | Equipo humano | Plan §9 | No |

### 5.2 Decisiones provisionales pendientes del equipo humano

| # | Pregunta | Ref. | ¿Afecta al backend? |
|---|---|---|---|
| H-1 | ¿Se aprueban F13 y F14 para la §9 de la especificación? | D-03, R1 | Poco (las reglas viven en el dominio) |
| H-2 | ¿3 o 4 sucursales? La semilla tiene 3 | D-02c, R2 | **Sí**: la semilla de backend/03 debe ser idéntica |
| H-3 | ¿Se confirma la clave IP + usuario del límite de intentos? | D-05, R7 | **Sí**: backend/04 |
| H-4 | ¿Periodos de 7 y 30 días en días calendario o N×24 h? | D-41 A12-6 | **Sí**: backend/07 |
| H-5 | ¿"1 par" / "n pares" en WhatsApp? | D-18.1 | No |
| H-6 | Textos de extensión fuera de la §8/§10 (D-16, D-25, D-30.5, D-34, D-37, D-39, D-41, D-44) | — | Solo los mensajes de error de la API |
| H-7 | Borde de campo `#CFC6B0` (1.70:1) o `#8A7F66` (3.96:1) | D-22, R10 | No |

## 6. Cómo arrancar lo entregado

```bash
npm install
cp .env.example .env            # llenar SECRETO_SESION y CONTRASENA_SEMILLA (no se versiona, D-19)
npm run dev                     # http://localhost:3000, MODO_DATOS=simulado
npm test                        # 414 pruebas: unitarias + contratos + API
npm run test:e2e                # Playwright con Chrome del sistema, ~7 min
npm run datos:reiniciar         # restaura datos/simulado.json desde la semilla
```

Para PostgreSQL: README de contratos §5 (`MODO_DATOS=postgres`, `DATABASE_URL`, `pruebas/contratos/postgres.test.js` con `DATABASE_URL_PRUEBAS`).

## 7. Siguiente paso

1. **backend/01** lee este documento, los contratos y las pruebas de contrato, y lanza su fase 1 (backend/02).
2. **Frontend en paralelo:** P-01 (05) y P-02/P-03 (02); al terminar, QA repite la suite. Todo cambio de contrato se avisa a backend/01 por `CAMBIOS.md`.
3. Cuando backend/11 entregue su reporte final, el orquestador lanza la **fase 7 (frontend/15 Integrador)**.
