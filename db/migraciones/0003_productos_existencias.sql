-- 0003 · Productos, fotos y existencias (backend/03).
-- Catálogos fijos de src/dominio/reglas-negocio/configuracion.js (CATEGORIAS, GENEROS). Cambiar un
-- catálogo = migración nueva que reemplace el check.

CREATE TABLE productos (
  sku                 text        NOT NULL,
  nombre              text        NOT NULL,
  marca               text        NOT NULL DEFAULT '',
  categoria           text        NOT NULL DEFAULT '',
  genero              text        NOT NULL DEFAULT '',
  material            text        NULL,                  -- NULL = sin material (la entidad usa '')
  precio_centavos     integer     NOT NULL,
  descripcion         text        NOT NULL DEFAULT '',
  -- Tallas declaradas del modelo (§5: "todas las tallas registradas"). Se guardan aunque no tengan
  -- existencia: la semilla declara tallas sin pares (DD-1110 talla 25, DD-1130 completo) y el
  -- contrato `productos` las espera. El repositorio (05) las une con las tallas de `existencias`.
  tallas              smallint[]  NOT NULL DEFAULT '{}',
  mas_vendido_semilla boolean     NOT NULL DEFAULT false,
  creado_en           timestamptz NOT NULL DEFAULT now(),
  actualizado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT productos_pkey PRIMARY KEY (sku),
  CONSTRAINT productos_sku_check     CHECK (sku ~ '^[A-Z0-9-]{3,20}$'),
  CONSTRAINT productos_nombre_check  CHECK (btrim(nombre) <> ''),
  CONSTRAINT productos_precio_check  CHECK (precio_centavos > 0 AND precio_centavos <= 9999900),
  -- '' se admite solo porque el contrato `productos` crea un modelo sin categoría ni género para
  -- probar el SKU duplicado (un CHECK se evalúa antes que la llave primaria; DB-01). F5 los exige.
  CONSTRAINT productos_categoria_check CHECK (categoria IN ('', 'Casual', 'Trabajo', 'Vaquera', 'Guarache', 'Fútbol')),
  CONSTRAINT productos_genero_check    CHECK (genero IN ('', 'Caballero', 'Dama', 'Unisex')),
  CONSTRAINT productos_tallas_check    CHECK (
    18 <= ALL (tallas) AND 35 >= ALL (tallas) AND array_position(tallas, NULL) IS NULL
  )
);

-- Ranuras 0 (principal) a 3. Sin fila = ranura vacía.
CREATE TABLE fotos_producto (
  sku            text        NOT NULL
    CONSTRAINT fotos_producto_sku_fkey REFERENCES productos (sku) ON DELETE RESTRICT,
  ranura         smallint    NOT NULL,
  ruta           text        NOT NULL,
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fotos_producto_pkey PRIMARY KEY (sku, ranura),
  CONSTRAINT fotos_producto_ranura_check CHECK (ranura BETWEEN 0 AND 3),
  CONSTRAINT fotos_producto_ruta_check   CHECK (btrim(ruta) <> '')
);

-- Clave (sku, sucursal, talla). Una fila con 0 pares conserva la talla (§5).
CREATE TABLE existencias (
  sku         text     NOT NULL
    CONSTRAINT existencias_sku_fkey REFERENCES productos (sku) ON DELETE RESTRICT,
  sucursal_id integer  NOT NULL
    CONSTRAINT existencias_sucursal_id_fkey REFERENCES sucursales (id) ON DELETE RESTRICT,
  talla       smallint NOT NULL,
  pares       integer  NOT NULL DEFAULT 0,
  CONSTRAINT existencias_pkey PRIMARY KEY (sku, sucursal_id, talla),
  -- Nunca negativos: errores.js lo traduce a "No hay existencia suficiente." (DB-20).
  CONSTRAINT existencias_pares_check CHECK (pares >= 0),
  CONSTRAINT existencias_talla_check CHECK (talla BETWEEN 18 AND 35)
);
