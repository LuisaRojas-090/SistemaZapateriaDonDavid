-- 0004 · Ventas, partidas, apartados, historial, anticipos y traspasos (backend/03).
-- Dinero en centavos enteros (postgres.md §6). Fechas de negocio sin DEFAULT: las pone el caso de uso
-- con contenedor.reloj (las pruebas mueven el reloj).
--
-- Llaves foráneas que NO existen a propósito (regla de oro DB-01: el contrato las viola a propósito):
--   apartados.cliente_id      el contrato crea apartados con clienteId 50, 51 y 9, que no existen.
--   ventas.apartado_folio     el contrato crea una venta de origen Apartado con AP-000001 inexistente.
--   anticipos.apartado_folio  ídem (anticipos de AP-000001 y AP-000002 sin apartado).
-- La integridad de esas referencias la garantizan los casos de uso dentro de la unidad de trabajo.

-- ── Ventas ─────────────────────────────────────────────────────────────────────────────────
CREATE TABLE ventas (
  folio          text         NOT NULL,
  sucursal_id    integer      NOT NULL
    CONSTRAINT ventas_sucursal_id_fkey REFERENCES sucursales (id) ON DELETE RESTRICT,
  usuario_id     integer      NOT NULL
    CONSTRAINT ventas_usuario_id_fkey REFERENCES usuarios (id) ON DELETE RESTRICT,
  forma_pago     forma_pago   NOT NULL DEFAULT 'Efectivo',
  origen         origen_venta NOT NULL DEFAULT 'Mostrador',
  apartado_folio text         NULL,
  total_centavos bigint       NOT NULL,
  fecha          timestamptz  NOT NULL,
  id_operacion   uuid         NULL,   -- uuid: la comparación ya no distingue mayúsculas
  CONSTRAINT ventas_pkey PRIMARY KEY (folio),
  CONSTRAINT ventas_id_operacion_key UNIQUE (id_operacion),
  CONSTRAINT ventas_folio_check CHECK (folio ~ '^V-[0-9]{6,}$'),
  CONSTRAINT ventas_total_check CHECK (total_centavos >= 0),
  CONSTRAINT ventas_apartado_check CHECK (
    (origen = 'Apartado' AND apartado_folio IS NOT NULL) OR (origen = 'Mostrador' AND apartado_folio IS NULL)
  )
);

CREATE TABLE partidas_venta (
  folio                    text     NOT NULL
    CONSTRAINT partidas_venta_folio_fkey REFERENCES ventas (folio) ON DELETE RESTRICT,
  renglon                  smallint NOT NULL,
  sku                      text     NOT NULL
    CONSTRAINT partidas_venta_sku_fkey REFERENCES productos (sku) ON DELETE RESTRICT,
  nombre                   text     NOT NULL,
  talla                    smallint NOT NULL,
  pares                    integer  NOT NULL,
  precio_unitario_centavos integer  NOT NULL,
  -- Sin check subtotal = precio × pares: en la entrega de un apartado precioUnitario = saldo / pares
  -- se redondea a centavos y el subtotal es el saldo exacto (6.4).
  subtotal_centavos        integer  NOT NULL,
  CONSTRAINT partidas_venta_pkey PRIMARY KEY (folio, renglon),
  CONSTRAINT partidas_venta_renglon_check  CHECK (renglon >= 1),
  CONSTRAINT partidas_venta_pares_check    CHECK (pares > 0),
  CONSTRAINT partidas_venta_talla_check    CHECK (talla BETWEEN 18 AND 35),
  CONSTRAINT partidas_venta_precio_check   CHECK (precio_unitario_centavos >= 0),
  CONSTRAINT partidas_venta_subtotal_check CHECK (subtotal_centavos >= 0)
);

-- ── Apartados ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE apartados (
  folio                      text            NOT NULL,
  cliente_id                 integer         NOT NULL,   -- sin FK: ver encabezado
  sku                        text            NOT NULL
    CONSTRAINT apartados_sku_fkey REFERENCES productos (sku) ON DELETE RESTRICT,
  nombre                     text            NOT NULL,
  talla                      smallint        NOT NULL,
  pares                      integer         NOT NULL,
  sucursal_id                integer         NOT NULL
    CONSTRAINT apartados_sucursal_id_fkey REFERENCES sucursales (id) ON DELETE RESTRICT,
  total_centavos             integer         NOT NULL,
  anticipo_sugerido_centavos integer         NOT NULL DEFAULT 0,
  anticipo_pagado_centavos   integer         NOT NULL DEFAULT 0,
  estado                     estado_apartado NOT NULL DEFAULT 'Registrada',
  fecha_solicitud            timestamptz     NOT NULL,
  fecha_limite               timestamptz     NOT NULL,
  extendido                  boolean         NOT NULL DEFAULT false,
  pares_separados            boolean         NOT NULL DEFAULT false,
  cuenta_incumplimiento      boolean         NOT NULL DEFAULT false,
  venta_folio                text            NULL
    CONSTRAINT apartados_venta_folio_fkey REFERENCES ventas (folio) ON DELETE RESTRICT,
  CONSTRAINT apartados_pkey PRIMARY KEY (folio),
  CONSTRAINT apartados_folio_check    CHECK (folio ~ '^AP-[0-9]{6,}$'),
  CONSTRAINT apartados_pares_check    CHECK (pares BETWEEN 1 AND 5),
  CONSTRAINT apartados_talla_check    CHECK (talla BETWEEN 18 AND 35),
  CONSTRAINT apartados_total_check    CHECK (total_centavos > 0),
  CONSTRAINT apartados_sugerido_check CHECK (anticipo_sugerido_centavos >= 0),
  -- 6.1: el anticipo no puede ser mayor que el total.
  CONSTRAINT apartados_pagado_check   CHECK (anticipo_pagado_centavos BETWEEN 0 AND total_centavos),
  -- 6.2: plazo máximo de 60 días en total (30 + una extensión de 30). Sin límite inferior: "Vencer
  -- (simulación)" pone la fecha límite 1 s antes de "ahora". En horas y no en días: el dominio suma
  -- días exactos de 24 h (sumarDias) y '60 days' dependería de la zona horaria de la sesión.
  CONSTRAINT apartados_plazo_check    CHECK (fecha_limite <= fecha_solicitud + interval '1440 hours'),
  CONSTRAINT apartados_venta_check    CHECK (venta_folio IS NULL OR estado = 'Recogido'),
  -- 6.6: solo un apartado vencido puede contar como incumplimiento.
  CONSTRAINT apartados_incumplimiento_check CHECK (NOT cuenta_incumplimiento OR estado = 'Vencido')
);

-- historial[] del apartado. El repositorio lo reemplaza completo en actualizar (renglon 1..n).
CREATE TABLE historial_apartado (
  folio   text        NOT NULL
    CONSTRAINT historial_apartado_folio_fkey REFERENCES apartados (folio) ON DELETE RESTRICT,
  renglon smallint    NOT NULL,
  fecha   timestamptz NULL,
  usuario text        NOT NULL DEFAULT '',   -- la entidad guarda el nombre de usuario, no su id
  accion  text        NOT NULL,
  CONSTRAINT historial_apartado_pkey PRIMARY KEY (folio, renglon),
  CONSTRAINT historial_apartado_renglon_check CHECK (renglon >= 1)
);

-- ── Anticipos (ingreso de caja) ────────────────────────────────────────────────────────────
CREATE TABLE anticipos (
  id             serial      PRIMARY KEY,
  apartado_folio text        NOT NULL,   -- sin FK: ver encabezado
  sucursal_id    integer     NOT NULL
    CONSTRAINT anticipos_sucursal_id_fkey REFERENCES sucursales (id) ON DELETE RESTRICT,
  usuario_id     integer     NOT NULL
    CONSTRAINT anticipos_usuario_id_fkey REFERENCES usuarios (id) ON DELETE RESTRICT,
  monto_centavos integer     NOT NULL,
  forma_pago     forma_pago  NOT NULL DEFAULT 'Efectivo',
  fecha          timestamptz NOT NULL,
  id_operacion   uuid        NULL,
  CONSTRAINT anticipos_id_operacion_key UNIQUE (id_operacion),
  CONSTRAINT anticipos_monto_check CHECK (monto_centavos > 0),
  CONSTRAINT anticipos_folio_check CHECK (apartado_folio ~ '^AP-[0-9]{6,}$')
);

-- ── Traspasos ──────────────────────────────────────────────────────────────────────────────
-- Las firmas (envío, recepción, cancelación) son 4 columnas cada una; todas NULL = sin firma.
CREATE TABLE traspasos (
  folio                     text            NOT NULL,
  origen_id                 integer         NOT NULL
    CONSTRAINT traspasos_origen_id_fkey REFERENCES sucursales (id) ON DELETE RESTRICT,
  destino_id                integer         NOT NULL
    CONSTRAINT traspasos_destino_id_fkey REFERENCES sucursales (id) ON DELETE RESTRICT,
  sku                       text            NOT NULL
    CONSTRAINT traspasos_sku_fkey REFERENCES productos (sku) ON DELETE RESTRICT,
  nombre                    text            NOT NULL DEFAULT '',
  talla                     smallint        NOT NULL,
  pares                     integer         NOT NULL,
  nota                      text            NOT NULL DEFAULT '',
  para_usuario_id           integer         NULL
    CONSTRAINT traspasos_para_usuario_id_fkey REFERENCES usuarios (id) ON DELETE RESTRICT,
  estado                    estado_traspaso NOT NULL DEFAULT 'En tránsito',
  envio_usuario             text            NULL,
  envio_nombre              text            NULL,
  envio_sucursal_base       text            NULL,
  envio_fecha               timestamptz     NULL,
  recepcion_usuario         text            NULL,
  recepcion_nombre          text            NULL,
  recepcion_sucursal_base   text            NULL,
  recepcion_fecha           timestamptz     NULL,
  cancelacion_usuario       text            NULL,
  cancelacion_nombre        text            NULL,
  cancelacion_sucursal_base text            NULL,
  cancelacion_fecha         timestamptz     NULL,
  CONSTRAINT traspasos_pkey PRIMARY KEY (folio),
  CONSTRAINT traspasos_folio_check   CHECK (folio ~ '^T-[0-9]{6,}$'),
  CONSTRAINT traspasos_destino_check CHECK (origen_id <> destino_id),
  CONSTRAINT traspasos_pares_check   CHECK (pares > 0),
  CONSTRAINT traspasos_talla_check   CHECK (talla BETWEEN 18 AND 35),
  CONSTRAINT traspasos_nota_check    CHECK (char_length(nota) <= 120),
  -- 7.2: Recibido lleva firma de recepción; Cancelado, de cancelación; nunca las dos.
  CONSTRAINT traspasos_estado_check  CHECK (
    (estado = 'En tránsito' AND recepcion_usuario IS NULL AND cancelacion_usuario IS NULL)
    OR (estado = 'Recibido' AND recepcion_usuario IS NOT NULL AND cancelacion_usuario IS NULL)
    OR (estado = 'Cancelado' AND cancelacion_usuario IS NOT NULL AND recepcion_usuario IS NULL)
  )
);
