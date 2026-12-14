-- 0002 · Sucursales, usuarios, clientes e incumplimientos (backend/03).
-- Nombres de restricción obligatorios: DB-20 y docs/contratos/postgres.md §3/§9 (errores.js traduce por nombre).
-- Nada se borra en cascada: sucursales y usuarios se desactivan (ON DELETE RESTRICT).

-- ── Sucursales ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE sucursales (
  id         serial      PRIMARY KEY,
  nombre     text        NOT NULL,
  principal  boolean     NOT NULL DEFAULT false,
  activa     boolean     NOT NULL DEFAULT true,
  whatsapp   char(10)    NULL,                         -- NULL = sin WhatsApp propio (la entidad usa '')
  creada_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sucursales_nombre_check    CHECK (btrim(nombre) <> '' AND char_length(nombre) <= 60),
  CONSTRAINT sucursales_whatsapp_check  CHECK (whatsapp IS NULL OR whatsapp ~ '^[0-9]{10}$'),
  -- 6.16: la sucursal principal no se puede desactivar.
  CONSTRAINT sucursales_principal_check CHECK (NOT principal OR activa)
);

-- Único sin distinguir mayúsculas ni espacios extra (DB-10): "  EL   INGE " choca con "El Inge".
CREATE UNIQUE INDEX sucursales_nombre_ci_key
  ON sucursales (lower(regexp_replace(btrim(nombre), '\s+', ' ', 'g')));

-- Solo una principal (índice único parcial: todas las filas con principal = true comparten la clave).
CREATE UNIQUE INDEX sucursales_principal_key ON sucursales (principal) WHERE principal;

-- ── Usuarios (personal y clientes) ─────────────────────────────────────────────────────────
CREATE TABLE usuarios (
  id                  serial      PRIMARY KEY,
  usuario             text        NOT NULL,
  nombre              text        NOT NULL,
  rol                 rol_usuario NOT NULL,
  sucursal_id         integer     NULL
    CONSTRAINT usuarios_sucursal_id_fkey REFERENCES sucursales (id) ON DELETE RESTRICT,
  telefono            char(10)    NULL,
  hash_contrasena     text        NOT NULL,
  contrasena_temporal boolean     NOT NULL DEFAULT false,
  activo              boolean     NOT NULL DEFAULT true,
  creado_en           timestamptz NOT NULL DEFAULT now(),
  -- Se guarda en minúsculas (normalizarUsuario); el formato es el de F2/F11 con 3–30 caracteres.
  CONSTRAINT usuarios_usuario_check   CHECK (usuario ~ '^[a-z0-9._-]{3,30}$'),
  CONSTRAINT usuarios_nombre_check    CHECK (btrim(nombre) <> '' AND char_length(nombre) <= 80),
  CONSTRAINT usuarios_telefono_check  CHECK (telefono IS NULL OR telefono ~ '^[0-9]{10}$'),
  CONSTRAINT usuarios_hash_check      CHECK (hash_contrasena <> ''),
  -- Solo encargado y vendedor tienen sucursal asignada (tieneSucursalAsignada).
  CONSTRAINT usuarios_sucursal_check  CHECK (
    (rol IN ('encargado', 'vendedor') AND sucursal_id IS NOT NULL)
    OR (rol IN ('admin', 'cliente') AND sucursal_id IS NULL)
  ),
  -- Solo los clientes tienen teléfono. (Que el cliente TENGA teléfono lo exige F2; el contrato
  -- `usuariosClientes` crea clientes sin teléfono, así que la base no lo obliga: DB-01.)
  CONSTRAINT usuarios_telefono_rol_check CHECK (telefono IS NULL OR rol = 'cliente')
);

-- Único global sin distinguir mayúsculas (DB-20: no basta un UNIQUE simple).
CREATE UNIQUE INDEX usuarios_usuario_ci_key ON usuarios (lower(usuario));

-- ── Clientes (datos extra del usuario con rol cliente) ─────────────────────────────────────
CREATE TABLE clientes (
  usuario_id           integer     NOT NULL
    CONSTRAINT clientes_usuario_id_fkey REFERENCES usuarios (id) ON DELETE RESTRICT,
  bloqueado            boolean     NOT NULL DEFAULT false,
  bloqueado_desde      timestamptz NULL,
  motivo_bloqueo       text        NOT NULL DEFAULT '',
  incumplimientos_base integer     NOT NULL DEFAULT 0,
  CONSTRAINT clientes_pkey PRIMARY KEY (usuario_id),
  CONSTRAINT clientes_incumplimientos_base_check CHECK (incumplimientos_base >= 0)
);

-- Historial completo de folios incumplidos (6.6/6.7). La llave primaria hace que un folio cuente
-- una sola vez por cliente. Sin llave foránea a apartados: el contrato registra folios sueltos.
CREATE TABLE incumplimientos (
  usuario_id     integer     NOT NULL
    CONSTRAINT incumplimientos_usuario_id_fkey REFERENCES clientes (usuario_id) ON DELETE RESTRICT,
  apartado_folio text        NOT NULL,
  registrado_en  timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT incumplimientos_pkey PRIMARY KEY (usuario_id, apartado_folio),
  CONSTRAINT incumplimientos_folio_check CHECK (apartado_folio ~ '^AP-[0-9]{6,}$')
);
