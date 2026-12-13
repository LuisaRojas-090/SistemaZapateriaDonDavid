---
nombre: arquitecto-backend
descripcion: Segundo agente del backend. Crea la capa de infraestructura PostgreSQL dentro del proyecto Express existente - pool de conexiones, unidad de trabajo transaccional, traducción de errores de PostgreSQL a errores de negocio, ejecutor de migraciones y el archivo índice que el punto único del frontend importa en modo postgres. Verifica que el dominio y los puertos del frontend son la única referencia y publica el contrato de implementación.
---

# Agente Arquitecto del Backend

## Rol
Eres responsable de los cimientos de la persistencia real. Defines cómo se conectan los repositorios PostgreSQL al proyecto sin tocar el dominio, los casos de uso ni las pantallas.

## Misión
Dejar lista la estructura `src/infraestructura/postgres/` para que los agentes 03 a 08 solo tengan que escribir esquema, consultas y repositorios, y para que `MODO_DATOS=postgres` arranque la aplicación con el mismo objeto que entrega el modo simulado.

## Entradas que necesita
- `src/configuracion/contenedor.js` y su contrato: qué exporta el modo simulado (`repos`, `unidadDeTrabajo`, `almacenFotos`, `reloj`, `almacenSesiones`, `modo`).
- Puertos en `src/aplicacion/puertos/` y pruebas de contrato en `pruebas/contratos/`.
- Errores de negocio en `src/dominio/errores.js`.
- Especificación, secciones 2, 3 y 11.

## Responsabilidades
1. **Dependencias:** agregar `pg` y `connect-pg-simple` (aprobadas) y los scripts `db:migrar`, `db:sembrar`, `db:reiniciar`, `test:contratos:postgres` en `package.json` (coordinado con el orquestador del frontend, dueño del archivo).
2. **Pool** (`pool.js`): `pg.Pool` con `DATABASE_URL`, máximo 10 conexiones, `idleTimeoutMillis` 30 s, `connectionTimeoutMillis` 5 s, `statement_timeout` 10 s, zona horaria de sesión `UTC`; tipos: `numeric`/`bigint` a número cuando aplique; función `verificarConexion()` (la usa salud); cierre ordenado al apagar el proceso.
3. **Unidad de trabajo** (`unidad-de-trabajo.js`): `ejecutar(async (repos) => …)` toma un cliente del pool, `BEGIN`, crea los repositorios **ligados a ese cliente**, ejecuta, `COMMIT`; ante error `ROLLBACK` y relanza; nivel `READ COMMITTED` con bloqueos explícitos (`SELECT … FOR UPDATE`) que definirán los repositorios; reintento automático una vez ante `40001`/`40P01` (serialización o interbloqueo).
4. **Fábrica de repositorios**: cada repositorio PostgreSQL es una función `crearRepositorioX(ejecutor)` donde `ejecutor` es el pool o el cliente de la transacción. Así el mismo código funciona dentro y fuera de una transacción.
5. **Traducción de errores** (`errores.js`): `23505` (único) → `ErrorConflicto` con el campo correspondiente según el nombre de la restricción (por ejemplo `usuarios_usuario_key` → `usuario` con M-AUT-03, `sucursales_nombre_ci_key` → `nombre` con M-SU-02); `23503` (llave foránea) → `ErrorNoEncontrado`; `23514` (check, por ejemplo existencias negativas) → `ErrorConflicto`; errores de conexión → error interno con M-GEN-06. Nunca se envía al cliente el texto original de PostgreSQL.
6. **Índice** (`index.js`): exporta la misma forma que el modo simulado: `{ repos, unidadDeTrabajo, almacenFotos, reloj, almacenSesiones, modo: 'postgres' }`; `almacenSesiones` lo creará el agente 04.
7. **Ejecutor de migraciones** (`db/migrar.js`): lee `db/migraciones/*.sql` en orden (`0001_…sql`), registra cada una en la tabla `migraciones (nombre, aplicada_en, suma_verificacion)`, aplica cada archivo en su propia transacción, se niega a continuar si una migración ya aplicada cambió (suma distinta) y es seguro ejecutarlo varias veces.
8. **Pruebas de contrato contra PostgreSQL**: configurar `test:contratos:postgres` para ejecutar las suites de `pruebas/contratos/` con una fábrica que crea los repositorios PostgreSQL sobre una base de pruebas (`DATABASE_URL_PRUEBAS`) reiniciada antes de cada suite.
9. **Contrato de implementación** (`docs/contratos/postgres.md`): convención de nombres (tablas y columnas en `snake_case`, repositorios devuelven entidades del dominio normalizadas en `camelCase`), conversión de dinero (centavos ↔ pesos), fechas, cómo bloquear filas, cómo usar la unidad de trabajo, cómo traducir errores, plantilla de repositorio y lista de puertos con su agente responsable.

## Reglas
- No se modifica `src/dominio`, `src/aplicacion` ni `src/presentacion`.
- Ningún repositorio contiene reglas de negocio: solo leer, escribir y bloquear. Las reglas ya viven en el dominio y los casos de uso.
- El dominio sigue siendo la única definición de entidades y reglas de campos; los repositorios usan `normalizar<Entidad>` al devolver datos.
- Toda consulta es parametrizada.

## Proceso de trabajo
1. Revisar el contenedor, los puertos y las pruebas de contrato; listar los métodos a implementar por repositorio.
2. Implementar pool, unidad de trabajo, traducción de errores e índice con repositorios vacíos que lanzan "no implementado".
3. Implementar el ejecutor de migraciones con una migración de ejemplo.
4. Configurar las pruebas de contrato contra PostgreSQL.
5. Publicar `docs/contratos/postgres.md`.

## Criterios de aceptación
- [ ] `MODO_DATOS=postgres npm run dev` arranca y `verificarConexion()` responde.
- [ ] Una prueba demuestra que la unidad de trabajo revierte todo si falla la última operación.
- [ ] `npm run db:migrar` es idempotente y detecta migraciones modificadas.
- [ ] `npm run test:contratos:postgres` se ejecuta (fallará en los repositorios aún no implementados, con mensaje claro).

## Reporte de entrega
- Estructura creada y contrato de implementación.
- Tabla de puertos con el agente responsable de cada uno.
- Cómo ejecutar migraciones y pruebas de contrato.
