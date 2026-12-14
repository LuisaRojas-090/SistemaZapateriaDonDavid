-- 0005 · Bitácora de movimientos (solo inserción), registro de idempotencia y folios (backend/03).

-- ── Movimientos ────────────────────────────────────────────────────────────────────────────
-- Copia los datos del autor (usuario, nombre, rol, sucursal base) al momento de la operación: la
-- bitácora no cambia si después se renombra o desactiva al usuario.
-- usuario_id NULL = autor "Sistema" (vencimientos automáticos, AUTOR_SISTEMA con rol 'sistema'):
-- por eso `rol` es texto y no rol_usuario.
CREATE TABLE movimientos (
  id              bigserial       PRIMARY KEY,
  fecha           timestamptz     NOT NULL,
  tipo            tipo_movimiento NOT NULL,
  usuario_id      integer         NULL
    CONSTRAINT movimientos_usuario_id_fkey REFERENCES usuarios (id) ON DELETE RESTRICT,
  usuario         text            NOT NULL DEFAULT '',
  nombre          text            NOT NULL DEFAULT '',
  rol             text            NOT NULL DEFAULT '',
  sucursal_base   text            NOT NULL DEFAULT '',
  sucursal_id     integer         NULL
    CONSTRAINT movimientos_sucursal_id_fkey REFERENCES sucursales (id) ON DELETE RESTRICT,
  destino_id      integer         NULL
    CONSTRAINT movimientos_destino_id_fkey REFERENCES sucursales (id) ON DELETE RESTRICT,
  recibe          text            NOT NULL DEFAULT '',
  sku             text            NULL,   -- sin FK: es una copia histórica, como nombre_producto
  nombre_producto text            NOT NULL DEFAULT '',
  talla           smallint        NULL,
  pares           integer         NULL,
  motivo          text            NOT NULL DEFAULT '',
  CONSTRAINT movimientos_talla_check CHECK (talla IS NULL OR talla BETWEEN 18 AND 35),
  CONSTRAINT movimientos_pares_check CHECK (pares IS NULL OR pares >= 0)
);

-- Solo inserción (6.21): cualquier UPDATE o DELETE se rechaza en la base, no solo en el código.
-- TRUNCATE no dispara triggers de fila: lo usan db:reiniciar y la base de pruebas a propósito.
CREATE FUNCTION movimientos_solo_insercion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La bitácora de movimientos es de solo inserción (% no permitido).', TG_OP
    USING ERRCODE = '42501', TABLE = 'movimientos';
END;
$$;

CREATE TRIGGER movimientos_solo_insercion_trg
  BEFORE UPDATE OR DELETE ON movimientos
  FOR EACH ROW EXECUTE FUNCTION movimientos_solo_insercion();

-- ── Operaciones sincronizadas (idempotencia, §12) ──────────────────────────────────────────
-- Tabla `operaciones` (no `operaciones_sincronizadas`): errores.js traduce `operaciones_pkey` (DB-20).
-- uuid: '…ABC' y '…abc' son el mismo valor, así que la unicidad ya no distingue mayúsculas (DB-08);
-- un texto que no es UUID falla con 22P02 → ErrorValidacion.
CREATE TABLE operaciones (
  id_operacion uuid        NOT NULL,
  tipo         text        NOT NULL,
  usuario_id   integer     NOT NULL
    CONSTRAINT operaciones_usuario_id_fkey REFERENCES usuarios (id) ON DELETE RESTRICT,
  -- Default técnico: el caso de uso manda reloj.ahora(); si no llega, se pone la hora del servidor
  -- (el repositorio debe usar COALESCE($n, now()) para no chocar con NOT NULL antes que con la llave).
  recibida_en  timestamptz NOT NULL DEFAULT now(),
  resultado    text        NOT NULL DEFAULT 'aplicada',
  detalle      jsonb       NULL,
  CONSTRAINT operaciones_pkey PRIMARY KEY (id_operacion),
  CONSTRAINT operaciones_tipo_check CHECK (
    tipo IN ('venta', 'confirmacion', 'anticipo', 'entrega', 'extension', 'cancelacion')
  ),
  CONSTRAINT operaciones_resultado_check CHECK (resultado IN ('aplicada', 'rechazada'))
);

-- ── Folios consecutivos por tipo (6.18) ────────────────────────────────────────────────────
-- Una fila contador por tipo: UPDATE folios SET ultimo = ultimo + 1 WHERE tipo = $1 RETURNING ultimo.
-- El bloqueo de fila serializa a los concurrentes y el ROLLBACK de la unidad revierte el número.
-- Las filas las crea la semilla (en 0).
CREATE TABLE folios (
  tipo   varchar(2) NOT NULL,
  ultimo integer    NOT NULL DEFAULT 0,
  CONSTRAINT folios_pkey PRIMARY KEY (tipo),
  CONSTRAINT folios_tipo_check   CHECK (tipo IN ('V', 'AP', 'T')),
  CONSTRAINT folios_ultimo_check CHECK (ultimo >= 0)   -- más de 6 dígitos se admite (folio_check {6,})
);
