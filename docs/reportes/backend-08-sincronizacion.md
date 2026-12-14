# Reporte de entrega — backend/08 Sincronización

> **Agente:** `backend/08` Sincronización · **Fecha:** 14/12/2026 · **Rama:** `backend-luisa`
> **Contrato publicado:** `docs/contratos/postgres.md` §14.5 (estrategia de idempotencia, limpieza y límites).
> **Entorno:** PostgreSQL en Docker (`zapateria-db-postgres-1`), base de pruebas `zapateria_pruebas`.
> **Entradas leídas:** `agents/backend/08-sincronizacion-backend.md`, `docs/reportes/frontend-13-sincronizacion-local.md`, especificación §12 y escenario 19, `docs/contratos/` (`puertos.md`, `esquema.md`, `postgres.md`, `api.md`).

## 1. Resumen

- `repos.operaciones` funciona en PostgreSQL. Pasa las **3 pruebas de contrato**; la suite completa de contrato da **33/33**.
- **Hallazgo principal (§4.1).** Con PostgreSQL, dos envíos **nuevos** y simultáneos del mismo `idOperacion` ejecutaban el trabajo dos veces. El segundo respondía un conflicto falso en lugar del resultado guardado.
  - Lo resolví en el repositorio con un **bloqueo consultivo por `idOperacion`**.
  - No toqué `ejecutarIdempotente` ni los casos de uso.
- **Segunda barrera:** un id que ya no está en `operaciones` pero sí en `ventas` o `anticipos` se responde como "aplicada" con su folio.
- **Limpieza diaria** de registros con más de 90 días. Usa bloqueo consultivo entre instancias.
- **Límite de 200 KB** por petición (413). El límite de 50 operaciones (400) ya lo tenía frontend/13.
- Las suites de sincronización de frontend/13 corren **sin cambios** contra PostgreSQL: 13/13.
- Mis pruebas nuevas pasan: **12/12**.
- `npm test`: **415 pruebas, 414 correctas, 0 fallidas, 1 omitida**.

## 2. Repositorio implementado y estrategia de idempotencia

Archivo: `src/infraestructura/postgres/repositorios/operaciones.js` (`crearRepositorioOperaciones`). Detalle y SQL en `postgres.md` §14.5.

| Método | Qué hace |
|---|---|
| `obtener(id)` | Dentro de una unidad de trabajo, primero toma `pg_advisory_xact_lock(0x4F50, hashtext(id))` y luego lee en una sentencia nueva. Si no hay registro, busca en `ventas` y `anticipos` (segunda barrera). Fuera de una unidad, solo lee. Si el id no es UUID → `null`. No distingue mayúsculas. |
| `registrar(op)` | `INSERT … COALESCE($4, now())`. Si el id se repite → `operaciones_pkey` → `ErrorConflicto('La operación ya se registró.')`. Nunca sobrescribe. |
| `limpiarAntiguas(dias = 90, ahora?)` | Borra lo que tiene más de `dias` días y devuelve cuántos registros borró. No es parte del puerto. |

**Cómo se cumple cada regla de la definición del agente**

- **Registro en la misma transacción.** `ejecutarIdempotente` llama a `obtener`, al trabajo y a `registrar('aplicada')` con los repositorios de la misma unidad de trabajo.
  - Si hay un error técnico, se revierte todo: no queda registro y la operación se puede reintentar.
  - Una prueba de 13 lo comprueba en PostgreSQL: "error técnico… rechazada interno".
- **Rechazos.**
  - Un rechazo por regla de negocio se guarda en una transacción aparte (`resultado = 'rechazada'`).
  - Esa segunda transacción vuelve a tomar el bloqueo, así que dos rechazos simultáneos dejan **un** solo registro.
- **Peticiones simultáneas.** Elegí el bloqueo consultivo y no `INSERT … ON CONFLICT DO NOTHING` al inicio. Así no hace falta cambiar `ejecutarIdempotente`, que es código de aplicación compartido con el simulado.
  - La segunda petición espera al `COMMIT` de la primera y devuelve el resultado que esta guardó.
  - El bloqueo es siempre el primero de la unidad y cada unidad toma uno solo, así que no hay ciclos con el orden de §14.3.
- **Segunda barrera.** `ventas_id_operacion_key` y `anticipos_id_operacion_key` siguen siendo únicas.
  - Si el registro de idempotencia ya no está (por la limpieza), `obtener` reconstruye la respuesta: venta `{ folio }`, entrega `{ folio, ventaFolio }`, anticipo `{ folio, anticipoId }`.
  - Así el caso de uso devuelve el folio existente en lugar de un conflicto.
- **Orden.** Lo garantiza `aplicarOperaciones` (13): procesa las operaciones en serie y un rechazo no detiene el lote. Lo comprobé con la base real (§3.2).
- **Límites.**
  - Más de 50 operaciones → 400 `campos.operaciones` (decisión A13-2 de 13, que se mantiene).
  - Más de 200 KB → **413** con un mensaje claro.

## 3. Pruebas

### 3.1 Contrato (`npm run test:contratos:postgres`): 33/33

Pasan las 3 pruebas de `RepositorioOperaciones`:
- registrar y obtener, sin repetir el id;
- la misma operación dos veces se aplica una vez;
- un rechazo se guarda sin dejar cambios.

### 3.2 API en modo PostgreSQL (`pruebas/postgres/sincronizacion.test.js`): 25/25

```bash
node --experimental-test-module-mocks --import dotenv/config --test --test-concurrency=1 pruebas/postgres/sincronizacion.test.js
```

**Suites de frontend/13 sin cambios (13/13).** `mock.module` cambia el contenedor por el de PostgreSQL, igual que en `operaciones-api.test.js`. Incluyen:
- `pruebas/api/sincronizacion/sincronizacion.test.js` (5): escenario 19 por API;
- `pruebas/unitarias/sincronizacion/aplicar-operaciones.test.js` (8).

**Pruebas de backend/08 (12/12).** Cada una revisa los conteos con SQL directo: ventas, partidas, movimientos, anticipos, operaciones, folio V y pares.

| # | Escenario | Resultado |
|---|---|---|
| 1 | Lote de 3 ventas + confirmación + anticipo de un apartado | Las 5 quedan aplicadas y en orden. Folios V consecutivos en el orden del lote. El apartado queda en `Apartado`. Se guardan 5 registros. |
| 2 | Reenvío del mismo lote (2 veces, y además con los ids en MAYÚSCULAS) | Respuestas idénticas. **Ningún conteo cambia**, tampoco el folio V ni las existencias. |
| 3 | Dos peticiones simultáneas con el mismo lote **nuevo** (misma instancia) | Las dos respuestas son iguales: +3 ventas, +1 anticipo, +5 registros, +3 folios. |
| 4 | **Dos servidores** (dos pools), 4 envíos simultáneos de 2 ventas nuevas, 5 rondas | En cada ronda, las 4 respuestas son iguales y hay exactamente 2 ventas, 2 registros y −2 pares. |
| 5 | La misma venta por `POST /ventas` y por `/sincronizacion` a la vez, en dos instancias | Una sola venta, con el mismo folio en las dos respuestas. |
| 6 | Venta del último par que otra caja ya vendió, en medio de un lote de 3 | Esa queda `rechazada` (M-VE-02, "Ya no hay existencia suficiente de … talla 27."). Las otras 2 se aplican con folios consecutivos: el rechazo no consume folio. Si se reenvía después de que llegue mercancía, sigue el **mismo** rechazo. |
| 7 | Carrera por el último par: cola contra `POST /ventas` en otra instancia, 5 rondas | Gana exactamente una (la otra recibe 409 o `rechazada · conflicto`). Existencia 0, nunca negativa. |
| 8 | Dos envíos simultáneos de la misma operación sin existencia | Mismo rechazo en los dos y **un** solo registro `rechazada`. |
| 9 | Operación de un usuario distinto al de la sesión | `rechazada · sin_permiso`, sin aplicarse ni guardarse. La siguiente operación del lote sí se aplica. Su dueño puede sincronizarla después, y otro usuario ya no puede reutilizar el id. |
| 10 | Límites | 51 operaciones → 400. 5 operaciones con 225 KB → **413** con el mensaje, sin aplicar nada. 50 ventas normales → 200, con 50 aplicadas. |
| 11 | Limpieza | Registros de 120 y 91 días → se borran. De 89 y 0 días → se quedan. Si otra instancia tiene el bloqueo, la vuelta se omite. Reenviar la venta cuyo registro se borró devuelve el mismo folio, sin venta nueva (segunda barrera). La tarea del módulo es diaria y corre al iniciar. |
| 12 | Segunda barrera de anticipos; validación de `limpiarAntiguas(0)` | `{ folio, anticipoId }` como "aplicada"; `RangeError`. |

### 3.3 Las pruebas detectan el error que buscan

Desactivé temporalmente el bloqueo de `obtener` y corrí las pruebas de concurrencia (3, 4, 5 y 8): **fallan las 4**. Con el bloqueo pasan las 4. Después restauré el archivo.

### 3.4 Otras suites de PostgreSQL relacionadas

Ahora usan mi repositorio real: el sustituto de `apoyo-operaciones.js` se desactiva solo cuando existe el archivo.

| Suite | Resultado |
|---|---|
| `npm run test:infra:postgres` | 34 correctas y 1 omitida. La omitida es la prueba de "repositorio no implementado", que se salta porque ya están los 14. |
| `pruebas/postgres/operaciones.test.js` (06) | 16/16 |
| `pruebas/postgres/operaciones-api.test.js` (06) | 75/75 |

### 3.5 `npm test` completo (una vez, al terminar)

**415 pruebas: 414 correctas, 0 fallidas, 1 omitida.** La omitida es `pruebas/contratos/postgres.test.js`, porque `npm test` no carga `.env`; esa suite corrió aparte (§3.1).

### Criterios de aceptación

- [x] El escenario 19 pasa en modo PostgreSQL por API: la suite de 13 sin cambios y las pruebas 1, 2, 6 y 7.
- [x] Ninguna operación se aplica dos veces, ni al reenviarla ni con peticiones simultáneas, aun entre dos instancias: pruebas 2, 3, 4, 5 y 8, y §3.3.
- [x] Un rechazo no detiene el resto del lote: pruebas 6 y 9.
- [x] La limpieza no afecta operaciones recientes: prueba 11.

## 4. Hallazgos

### 4.1 Doble ejecución con envíos simultáneos de una operación nueva

- **El problema.** En READ COMMITTED, las dos transacciones hacían `obtener` sin ver nada y ejecutaban el trabajo las dos. Las dos descontaban existencias o esperaban la fila; la segunda fallaba al final con `ventas_id_operacion_key` / `operaciones_pkey`, o con M-VE-02 si se agotaba la existencia.
- **Por qué importaba.** Esos errores son de negocio, así que el cliente recibía "rechazada" para una operación que **sí** se aplicó. El navegador la mostraría "Con conflicto" y el usuario podría "Reintentar" con un id nuevo, y entonces sí se vendería dos veces.
- **Por qué no se vio antes.** La prueba de 13 con envíos "en paralelo" reenviaba un lote que **ya estaba aplicado**, y el simulado serializa todo en memoria.
- **Solución.** El bloqueo de §2, sin tocar código de otros agentes en la capa de aplicación.

### 4.2 Repositorio congelado

La prueba "error técnico" de 13 reemplaza `repos.operaciones.obtener` para provocar una falla. Por eso el repositorio devuelve un objeto **sin** `Object.freeze`, igual que el simulado. El contenedor `repos` sigue congelado.

## 5. Decisiones y desviaciones

| # | Decisión | Motivo |
|---|---|---|
| B08-1 | Bloqueo consultivo de transacción por `idOperacion` dentro de `obtener`, y no `INSERT … ON CONFLICT DO NOTHING` al inicio. | La definición permite cualquiera de los dos. Este no cambia `ejecutarIdempotente` ni el simulado, y cubre también `POST /ventas` y las acciones de apartado. |
| B08-2 | Tabla `operaciones` (no `operaciones_sincronizadas`). | Así está en el esquema de 03 (DB-20). |
| B08-3 | Más de 50 operaciones → **400**, no 413. | Ya era contrato de 13 (A13-2) y su prueba lo exige. El 413 queda para el tamaño en bytes. |
| B08-4 | El límite de 200 KB se revisa en la ruta, con `Content-Length` (o el tamaño del JSON si no viene), después de `requierePersonal`. | El analizador global de `app.js` (02) admite 1 MB para toda la app. Sin sesión se sigue respondiendo 401. |
| B08-5 | `limpiarAntiguas` fuera del puerto, y la tarea crea su propio repositorio sobre el pool. | El puerto es `obtener` y `registrar` (puertos.md). La limpieza solo existe en PostgreSQL; en el simulado no hace nada. |
| B08-6 | La segunda barrera vive en `obtener`, no en el caso de uso. | Es una consulta de infraestructura. Los casos de uso de 10 y 07 no cambian. |

## 6. Solicitudes y avisos

- **02 Arquitecto.**
  - Registrar en `api.md` §4.9 y `openapi.yaml` la respuesta **413** de `POST /sincronizacion`, con el mensaje de §2.
  - También el 400 por más de 50 operaciones, que 13 ya había pedido.
  - Toqué 2 líneas de su territorio, igual que hizo 06 con vencimientos: `src/infraestructura/postgres/index.js` (`tareas.limpiezaOperaciones`) y `src/configuracion/contenedor.js` (el ejecutor por omisión).
- **13 Sincronización local.**
  - Agregué a su módulo: `limitarTamano` en `api.js` y el archivo nuevo `tareas.js` (limpieza diaria). No cambié su lógica.
  - El navegador debería tratar un 413 como "lote demasiado grande" y partir el lote en lotes más chicos. Con 50 operaciones normales hay mucha holgura: el lote de la prueba 10 mide bastante menos de 200 KB.
  - Queda pendiente verificar con 13, por medio del orquestador, la interfaz con la base real: conflictos y folios definitivos (paso 3 del proceso). Por API ya está cubierto con su propia suite.
- **01 Orquestador.** `pruebas/postgres/apoyo-operaciones.js` (06) ya no usa el sustituto de `repos.operaciones`. Se puede quitar cuando 06 lo vea conveniente.

## 7. Archivos

| Archivo | Cambio |
|---|---|
| `src/infraestructura/postgres/repositorios/operaciones.js` | **Nuevo**: repositorio |
| `src/infraestructura/tareas/limpieza-operaciones.js` | **Nuevo**: tarea con bloqueo consultivo |
| `src/presentacion/modulos/sincronizacion/tareas.js` | **Nuevo**: programación diaria |
| `src/presentacion/modulos/sincronizacion/api.js` | 413 por más de 200 KB |
| `src/infraestructura/postgres/index.js`, `src/configuracion/contenedor.js` | Exponen `tareas.limpiezaOperaciones` |
| `pruebas/postgres/sincronizacion.test.js` | **Nuevo**: 25 pruebas |
| `docs/contratos/postgres.md` | §14.5 |
| `docs/reportes/backend-08-sincronizacion.md` | Este reporte |
