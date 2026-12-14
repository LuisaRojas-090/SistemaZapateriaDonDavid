# Esquema de PostgreSQL

> **Dueño:** agente `backend/03` Base de datos · **Versión:** 1.0 · **Fecha:** 14/12/2026 · **Rama:** `backend-pablo`
> **Fuentes:** especificación §5, §6, §7 y §14; `docs/datos-semilla.json`; `src/dominio/entidades/`; `docs/contratos/postgres.md` (convenciones §3, errores §9, semilla §11); decisiones DB-01, DB-04, DB-08, DB-10, DB-13, DB-17 y DB-20 de `docs/plan-backend.md`.
> **Regla de oro (DB-01):** si una restricción de aquí choca con una prueba de contrato (`pruebas/contratos/suites/`), gana el contrato. Las excepciones están marcadas con **⚠ contrato**.

---

## 1. Migraciones

| Archivo | Contenido |
|---|---|
| `0001_tipos.sql` | Enumerados `rol_usuario`, `estado_apartado`, `estado_traspaso`, `tipo_movimiento`, `forma_pago`, `origen_venta` (mismos valores y orden que el dominio) |
| `0002_sucursales_usuarios.sql` | `sucursales`, `usuarios`, `clientes`, `incumplimientos` |
| `0003_productos_existencias.sql` | `productos`, `fotos_producto`, `existencias` |
| `0004_operaciones.sql` | `ventas`, `partidas_venta`, `apartados`, `historial_apartado`, `anticipos`, `traspasos` |
| `0005_bitacora_sincronizacion.sql` | `movimientos` (+ disparador de solo inserción), `operaciones`, `folios` |
| `0006_sesiones.sql` | `sesiones` (connect-pg-simple) |
| `0007_indices.sql` | Índices de consulta (§5) |
| `0008_limites_intentos.sql` | `limites_intentos` (almacén persistente de express-rate-limit, DB-17) |

La tabla `migraciones` la crea `db/migrar.js` (02). Las migraciones publicadas **no se editan**: los cambios van en una migración nueva (`postgres.md` §10).

## 2. Comandos

| Comando | Qué hace |
|---|---|
| `docker compose -f docker-compose.db.yml up -d --wait` | PostgreSQL 16 local. Variables: `PG_CONTRASENA` (obligatoria), `PG_USUARIO` (`zapateria`), `PG_BASE` (`zapateria`), `PG_PUERTO` (`5432`). Al crear el volumen también crea `<PG_BASE>_pruebas`. |
| `npm run db:migrar` | Aplica las migraciones pendientes (`DATABASE_URL`). |
| `npm run db:sembrar` | Carga la semilla si la base está vacía; si ya hay datos, no hace nada. `node db/sembrar.js --forzar` vacía todas las tablas y vuelve a sembrar (se niega con `NODE_ENV=production`). |
| `npm run db:reiniciar` | `DROP SCHEMA public CASCADE`, migra y siembra. Tarda ≈ 1 s. Se niega con `NODE_ENV=production` y, si falta `CONTRASENA_SEMILLA`, termina antes de borrar nada. |
| `node db/verificar.js [--planes]` | Sobre `DATABASE_URL_PRUEBAS`: reinicia la base, compara la semilla con el modo simulado, comprueba los nombres de restricción (DB-20), prueba 41 datos inválidos y 6 válidos, y mide los planes de las consultas principales. Sale con 1 si algo falla. |

Gancho para pruebas (`postgres.md` §11): `import { sembrar } from 'db/sembrar.js'` → `sembrar(ejecutor, { semilla, hashContrasena })`. No abre transacción: inserta con una sentencia por tabla (`jsonb_to_recordset`).

## 3. Diagrama entidad-relación

```mermaid
erDiagram
    sucursales ||--o{ usuarios : "asigna (encargado, vendedor)"
    usuarios ||--o| clientes : "datos de cliente"
    clientes ||--o{ incumplimientos : "folios incumplidos"
    productos ||--o{ fotos_producto : "ranuras 0-3"
    productos ||--o{ existencias : "por talla"
    sucursales ||--o{ existencias : "inventario"
    sucursales ||--o{ ventas : "vende"
    usuarios ||--o{ ventas : "cobra"
    ventas ||--|{ partidas_venta : "renglones"
    productos ||--o{ partidas_venta : "modelo"
    productos ||--o{ apartados : "modelo"
    sucursales ||--o{ apartados : "recoge en"
    ventas |o--o| apartados : "venta_folio (al recoger)"
    apartados ||--o{ historial_apartado : "historial"
    sucursales ||--o{ anticipos : "cobra"
    usuarios ||--o{ anticipos : "recibe"
    sucursales ||--o{ traspasos : "origen / destino"
    productos ||--o{ traspasos : "modelo"
    usuarios |o--o{ traspasos : "para_usuario"
    usuarios |o--o{ movimientos : "autor (NULL = Sistema)"
    sucursales |o--o{ movimientos : "donde / destino"
    usuarios ||--o{ operaciones : "envía"

    sucursales {
        serial id PK
        text nombre "único normalizado"
        bool principal "una sola"
        bool activa
        char10 whatsapp "NULL = sin"
        timestamptz creada_en
    }
    usuarios {
        serial id PK
        text usuario "único, minúsculas"
        text nombre
        rol_usuario rol
        int sucursal_id FK "NULL admin/cliente"
        char10 telefono "solo clientes"
        text hash_contrasena
        bool contrasena_temporal
        bool activo
        timestamptz creado_en
    }
    clientes {
        int usuario_id PK, FK
        bool bloqueado
        timestamptz bloqueado_desde
        text motivo_bloqueo
        int incumplimientos_base
    }
    incumplimientos {
        int usuario_id PK, FK
        text apartado_folio PK
        timestamptz registrado_en
    }
    productos {
        text sku PK
        text nombre
        text marca
        text categoria
        text genero
        text material "NULL = sin"
        int precio_centavos
        text descripcion
        smallint_arr tallas "declaradas"
        bool mas_vendido_semilla
        timestamptz creado_en
        timestamptz actualizado_en
    }
    fotos_producto {
        text sku PK, FK
        smallint ranura PK "0-3"
        text ruta
        timestamptz actualizada_en
    }
    existencias {
        text sku PK, FK
        int sucursal_id PK, FK
        smallint talla PK "18-35"
        int pares ">= 0"
    }
    ventas {
        text folio PK "V-000001"
        int sucursal_id FK
        int usuario_id FK
        forma_pago forma_pago
        origen_venta origen
        text apartado_folio "sin FK"
        bigint total_centavos
        timestamptz fecha
        uuid id_operacion "único"
    }
    partidas_venta {
        text folio PK, FK
        smallint renglon PK
        text sku FK
        text nombre
        smallint talla
        int pares "> 0"
        int precio_unitario_centavos
        int subtotal_centavos
    }
    apartados {
        text folio PK "AP-000001"
        int cliente_id "sin FK"
        text sku FK
        text nombre
        smallint talla
        int pares "1-5"
        int sucursal_id FK
        int total_centavos
        int anticipo_sugerido_centavos
        int anticipo_pagado_centavos "<= total"
        estado_apartado estado
        timestamptz fecha_solicitud
        timestamptz fecha_limite "<= solicitud + 60 d"
        bool extendido
        bool pares_separados
        bool cuenta_incumplimiento
        text venta_folio FK
    }
    historial_apartado {
        text folio PK, FK
        smallint renglon PK
        timestamptz fecha
        text usuario
        text accion
    }
    anticipos {
        serial id PK
        text apartado_folio "sin FK"
        int sucursal_id FK
        int usuario_id FK
        int monto_centavos "> 0"
        forma_pago forma_pago
        timestamptz fecha
        uuid id_operacion "único"
    }
    traspasos {
        text folio PK "T-000001"
        int origen_id FK
        int destino_id FK "<> origen"
        text sku FK
        text nombre
        smallint talla
        int pares "> 0"
        text nota
        int para_usuario_id FK
        estado_traspaso estado
        text envio_usuario "+ nombre, sucursal_base, fecha"
        text recepcion_usuario "+ nombre, sucursal_base, fecha"
        text cancelacion_usuario "+ nombre, sucursal_base, fecha"
    }
    movimientos {
        bigserial id PK
        timestamptz fecha
        tipo_movimiento tipo
        int usuario_id FK "NULL = Sistema"
        text usuario
        text nombre
        text rol
        text sucursal_base
        int sucursal_id FK
        int destino_id FK
        text recibe
        text sku
        text nombre_producto
        smallint talla
        int pares
        text motivo
    }
    operaciones {
        uuid id_operacion PK
        text tipo
        int usuario_id FK
        timestamptz recibida_en
        text resultado
        jsonb detalle
    }
    folios {
        varchar2 tipo PK "V, AP, T"
        int ultimo
    }
    sesiones {
        varchar sid PK
        json sess
        timestamptz expire
    }
    limites_intentos {
        text clave PK "ip|usuario"
        int intentos
        timestamptz reinicia_en
    }
```

Todas las llaves foráneas son `ON DELETE RESTRICT`: nada se borra en cascada. Sucursales y usuarios se desactivan; no se eliminan.

## 4. Tablas y restricciones

Convenciones (`postgres.md` §3): dinero en **centavos** enteros (`_centavos`), fechas `timestamptz` en UTC, nombres `<tabla>_<regla>_check`, `<tabla>_<col>_key`, `<tabla>_<col>_ci_key` (índice sobre la forma normalizada), `<tabla>_<cols>_idx`. Sin extensiones (DB-13). Las fechas de negocio **no tienen DEFAULT** (las pone el caso de uso con `contenedor.reloj`); solo las columnas técnicas usan `now()`.

### sucursales
| Restricción | Regla |
|---|---|
| `sucursales_nombre_ci_key` (índice único) | `lower(regexp_replace(btrim(nombre), '\s+', ' ', 'g'))`: "  EL   INGE " choca con "El Inge" (DB-10) |
| `sucursales_principal_key` (único parcial `WHERE principal`) | Una sola principal |
| `sucursales_principal_check` | `NOT principal OR activa`: la principal no se desactiva (6.16) |
| `sucursales_whatsapp_check` | `NULL` o 10 dígitos. La entidad usa `''`; el repositorio guarda `NULL` |
| `sucursales_nombre_check` | No vacío, ≤ 60 caracteres |

### usuarios
| Restricción | Regla |
|---|---|
| `usuarios_usuario_ci_key` (índice único sobre `lower(usuario)`) | Único global sin distinguir mayúsculas |
| `usuarios_usuario_check` | `^[a-z0-9._-]{3,30}$`. Se guarda en minúsculas (`normalizarUsuario`); un valor con mayúsculas sin normalizar se rechaza aquí |
| `usuarios_sucursal_check` | Encargado y vendedor **con** sucursal; admin y cliente **sin** sucursal |
| `usuarios_telefono_rol_check` | Solo los clientes tienen teléfono. **⚠ contrato:** no se obliga a que el cliente *tenga* teléfono (la suite `usuariosClientes` crea un cliente sin él); F2 lo exige en el caso de uso |
| `usuarios_telefono_check`, `usuarios_nombre_check`, `usuarios_hash_check` | 10 dígitos; nombre no vacío y ≤ 80; hash no vacío |

### clientes · incumplimientos
- `clientes_pkey (usuario_id)`: un usuario solo es cliente una vez. `incumplimientos_base >= 0`.
- `incumplimientos_pkey (usuario_id, apartado_folio)`: cada folio cuenta **una vez** (6.6). La entidad `Cliente.incumplimientos[]` se arma con estas filas, ordenadas por `registrado_en` (default `clock_timestamp()`, para que el orden se conserve aunque se inserten varias en una transacción). Sin FK a `apartados` (**⚠ contrato:** registra folios sueltos).

### productos · fotos_producto · existencias
| Restricción | Regla |
|---|---|
| `productos_pkey` | SKU único → M-PR-11 |
| `productos_sku_check` | `^[A-Z0-9-]{3,20}$` |
| `productos_precio_check` | `1 ≤ precio_centavos ≤ 9 999 900` |
| `productos_categoria_check` / `productos_genero_check` | Catálogos de `configuracion.js`. **⚠ contrato:** también se admite `''` (la suite `productos` crea un modelo sin categoría ni género para probar el SKU duplicado, y un CHECK se evalúa antes que la llave) |
| `productos_tallas_check` | `tallas smallint[]`, cada una entre 18 y 35, sin NULL. Son las tallas **declaradas** (la semilla tiene tallas sin existencia: DD-1110 talla 25, DD-1130). El repositorio (05) las une con las de `existencias` |
| `fotos_producto_ranura_check` | Ranura 0–3. Sin fila = ranura vacía |
| `existencias_pares_check` | **`pares >= 0`** → "No hay existencia suficiente." |
| `existencias_talla_check` | 18–35. Una fila con 0 pares conserva la talla (§5) |

### ventas · partidas_venta · anticipos
| Restricción | Regla |
|---|---|
| `ventas_pkey`, `ventas_folio_check` | Folio único `^V-[0-9]{6,}$`. Los folios provisionales `V-PEND-n` nunca llegan a la base |
| `ventas_id_operacion_key` | `uuid` único (el tipo `uuid` ya no distingue mayúsculas, DB-08) |
| `ventas_apartado_check` | `origen = 'Apartado'` ⇔ `apartado_folio` no nulo |
| `ventas_total_check` | `total_centavos >= 0` |
| `partidas_venta_*_check` | `renglon >= 1`, `pares > 0`, talla 18–35, precio y subtotal ≥ 0. Sin `subtotal = precio × pares`: en la entrega de un apartado, el precio se redondea y el subtotal es el saldo exacto (6.4) |
| `anticipos_monto_check`, `anticipos_id_operacion_key`, `anticipos_folio_check` | Monto > 0; `uuid` único; folio `AP-…` |
| Sin FK | `ventas.apartado_folio` y `anticipos.apartado_folio` (**⚠ contrato:** la suite `ventasAnticipos` usa AP-000001 y AP-000002 inexistentes). La integridad la da la unidad de trabajo |

### apartados · historial_apartado
| Restricción | Regla |
|---|---|
| `apartados_pkey`, `apartados_folio_check` | Folio único `^AP-[0-9]{6,}$` |
| `apartados_pares_check` | **1 a 5 pares** |
| `apartados_pagado_check` | `0 ≤ anticipo_pagado ≤ total` (6.1) |
| `apartados_plazo_check` | `fecha_limite ≤ fecha_solicitud + 1440 h` (60 días de 24 h, como `sumarDias`; en horas para que no dependa de la zona horaria). Sin límite inferior: "Vencer (simulación)" deja la fecha límite en el pasado |
| `apartados_venta_check` | `venta_folio` solo si el estado es `Recogido` |
| `apartados_incumplimiento_check` | `cuenta_incumplimiento` solo si el estado es `Vencido` (6.6) |
| `apartados_total_check`, `apartados_sugerido_check`, `apartados_talla_check` | Total > 0, sugerido ≥ 0, talla 18–35 |
| Sin FK | `cliente_id` (**⚠ contrato:** usa los clientes 50, 51 y 9, que no existen) |
| `historial_apartado_pkey (folio, renglon)` | `historial[]` en orden; `actualizar` lo reemplaza completo. `usuario` guarda el nombre de usuario (o `sistema`) |

### traspasos
`traspasos_destino_check` (origen ≠ destino), `traspasos_pares_check` (> 0), `traspasos_talla_check`, `traspasos_nota_check` (≤ 120 caracteres) y `traspasos_estado_check` (7.2): `En tránsito` sin firma de recepción ni de cancelación; `Recibido` con firma de recepción; `Cancelado` con firma de cancelación; nunca las dos. Cada firma (envío, recepción, cancelación) son 4 columnas `<firma>_usuario|_nombre|_sucursal_base|_fecha`; todas NULL = sin firma.

### movimientos (bitácora)
- **Solo inserción en la base:** el disparador `movimientos_solo_insercion_trg` (BEFORE UPDATE OR DELETE, por fila) lanza SQLSTATE `42501` → `ErrorBaseDatos` (500). `TRUNCATE` sí se permite, a propósito: lo usan `db:reiniciar` y la base de pruebas.
- `usuario_id` admite NULL: es el autor "Sistema" de los vencimientos (`AUTOR_SISTEMA`, `rol: 'sistema'`). Por eso `rol` es `text` y no `rol_usuario`.
- `sku` sin FK: es una copia histórica, como `nombre_producto`. Checks: talla 18–35 y `pares >= 0` (ambos opcionales).

### operaciones (idempotencia) · folios
- Tabla `operaciones` (y no `operaciones_sincronizadas`) porque `errores.js` traduce `operaciones_pkey` (DB-20). `id_operacion uuid` PK: la unicidad no distingue mayúsculas y un valor que no es UUID falla con `22P02` (→ validación). `tipo` ∈ `TIPOS_OPERACION`; `resultado` ∈ {`aplicada`, `rechazada`}; `detalle jsonb`.
- `recibida_en` tiene `DEFAULT now()`. **Para 08:** escribe `COALESCE($n, now())`. Si mandas `NULL` explícito, el `NOT NULL` falla **antes** que la llave primaria, y el contrato espera `conflicto` al repetir un `idOperacion` sin `recibidaEn`.
- `folios (tipo varchar(2) PK ∈ {V, AP, T}, ultimo >= 0)`: la semilla crea las tres filas en 0. Se usa con `UPDATE folios SET ultimo = ultimo + 1 WHERE tipo = $1 RETURNING ultimo` (bloqueo de fila; se revierte con la unidad de trabajo y no deja huecos: verificado).

### sesiones · limites_intentos
- `sesiones (sid PK, sess json, expire timestamptz)` + `sesiones_expire_idx`. Son las columnas de connect-pg-simple con `tableName: 'sesiones'` (no uses `createTableIfMissing`). Si `revocarDeUsuario` filtra por el usuario dentro de `sess`, 04 puede pedir un índice de expresión.
- `limites_intentos (clave PK, intentos >= 0, reinicia_en)` + `limites_intentos_reinicia_en_idx`. Las sentencias sugeridas para `increment`, `decrement`, `resetKey` y la limpieza están en el encabezado de `0008`.

## 5. Índices (`0007`)

| Índice | Consulta que atiende |
|---|---|
| `existencias_sucursal_id_idx` (`WHERE pares > 0`) | Inventario de una sucursal, stock crítico |
| `productos_nombre_idx` (`lower(nombre)`) | Catálogo ordenado por nombre |
| `usuarios_rol_idx` | Listas de personal y clientes |
| `ventas_fecha_idx`, `ventas_sucursal_id_fecha_idx` | Informes, corte de caja, más vendidos |
| `anticipos_fecha_idx`, `anticipos_sucursal_id_fecha_idx` | Corte de caja |
| `apartados_cliente_id_idx`, `apartados_sucursal_id_estado_idx`, `apartados_estado_fecha_limite_idx` | Mis apartados, panel por sucursal, vencimientos |
| `traspasos_estado_idx` | Traspasos en tránsito |
| `movimientos_fecha_id_idx` (`fecha DESC, id DESC`, DB-04) + `_sucursal_id_idx`, `_destino_id_idx`, `_usuario_id_idx`, `_tipo_idx` | Bitácora paginada y sus filtros |
| `operaciones_recibida_en_idx` | Limpieza de operaciones antiguas (DB-08) |

Las llaves primarias ya cubren `existencias (sku, …)`, `partidas_venta (folio, …)`, `historial_apartado (folio, …)` y `fotos_producto (sku, …)`.

## 6. Restricción → error (DB-20)

Lo traduce `src/infraestructura/postgres/errores.js`. Lo comprueba `db/verificar.js` (secciones 2 y 3).

| Restricción | SQLSTATE | Error que recibe el caso de uso |
|---|---|---|
| `usuarios_usuario_ci_key` | 23505 | `ErrorConflicto('M-AUT-03')`, `campos.usuario` |
| `clientes_pkey` | 23505 | `ErrorConflicto('M-AUT-03')` |
| `sucursales_nombre_ci_key` | 23505 | `ErrorConflicto('M-SU-02')`, `campos.nombre` |
| `productos_pkey` | 23505 | `ErrorConflicto('M-PR-11', { sku })`, `campos.sku` |
| `existencias_pares_check` | 23514 | `ErrorConflicto('No hay existencia suficiente.')` |
| `ventas_pkey`, `apartados_pkey`, `traspasos_pkey` | 23505 | `ErrorConflicto('El folio <folio> ya existe.')` |
| `ventas_id_operacion_key`, `operaciones_pkey` | 23505 | `ErrorConflicto('La operación ya se registró.')` |
| Cualquier otra única (`sucursales_principal_key`, `incumplimientos_pkey`, `anticipos_id_operacion_key`…) | 23505 | `ErrorConflicto('El registro ya existe.')` |
| Cualquier otro check | 23514 | `ErrorConflicto('Los datos no cumplen una regla del sistema.')` |
| FK al insertar / al borrar | 23503 | `ErrorNoEncontrado('M-GEN-09')` / `ErrorConflicto('El registro está en uso…')` |
| Enumerado o uuid inválido | 22P02 | `ErrorValidacion` |
| Disparador de `movimientos` | 42501 | `ErrorBaseDatos` (500, M-GEN-06) |

Alias que `errores.js` acepta pero el esquema **no** crea, a propósito: `usuarios_usuario_key` y `sucursales_nombre_key` (se usa la forma normalizada `_ci_key`) y `operaciones_id_operacion_ci_key` (el tipo `uuid` ya no distingue mayúsculas).

## 7. Notas para los repositorios (04–08)

- **Orden de evaluación:** PostgreSQL revisa los `CHECK` y los `NOT NULL` **antes** que la unicidad. Normaliza primero (usuario en minúsculas, SKU en mayúsculas, `''` → `NULL` en `whatsapp`, `telefono` y `material`) para que un duplicado llegue como `*_key` y no como `*_check`.
- **Dinero:** `aCentavos` / `aPesos` (`postgres.md` §6). `precio_centavos` e `int` de apartados son `integer`; `ventas.total_centavos` es `bigint` (el pool lo entrega como Number).
- **Ids:** la semilla inserta `sucursales.id` y `usuarios.id` explícitos (1..n, igual que el simulado) y ajusta las secuencias.
