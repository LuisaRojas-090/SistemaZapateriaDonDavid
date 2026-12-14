-- 0007 · Índices para las consultas de la aplicación (backend/03). Nombres: <tabla>_<columnas>_idx.
-- Las llaves primarias ya cubren: existencias (sku, …), partidas_venta (folio, …),
-- historial_apartado (folio, …), fotos_producto (sku, …).

-- Inventario y disponibilidad por sucursal (solo filas con pares).
CREATE INDEX existencias_sucursal_id_idx ON existencias (sucursal_id) WHERE pares > 0;

-- Catálogo: búsqueda y orden por nombre.
CREATE INDEX productos_nombre_idx ON productos (lower(nombre));

-- Usuarios por rol (lista de personal / clientes).
CREATE INDEX usuarios_rol_idx ON usuarios (rol);

-- Ventas e ingresos por periodo (informes, corte de caja, más vendidos).
CREATE INDEX ventas_fecha_idx             ON ventas (fecha);
CREATE INDEX ventas_sucursal_id_fecha_idx ON ventas (sucursal_id, fecha);
CREATE INDEX anticipos_fecha_idx          ON anticipos (fecha);
CREATE INDEX anticipos_sucursal_id_fecha_idx ON anticipos (sucursal_id, fecha);

-- Apartados: del cliente, por sucursal y estado, y vencimientos (estado vivo + fecha límite).
CREATE INDEX apartados_cliente_id_idx         ON apartados (cliente_id);
CREATE INDEX apartados_sucursal_id_estado_idx ON apartados (sucursal_id, estado);
CREATE INDEX apartados_estado_fecha_limite_idx ON apartados (estado, fecha_limite);

-- Traspasos pendientes.
CREATE INDEX traspasos_estado_idx ON traspasos (estado);

-- Bitácora: más reciente primero con desempate por id (DB-04) y filtros.
CREATE INDEX movimientos_fecha_id_idx    ON movimientos (fecha DESC, id DESC);
CREATE INDEX movimientos_sucursal_id_idx ON movimientos (sucursal_id);
CREATE INDEX movimientos_destino_id_idx  ON movimientos (destino_id);
CREATE INDEX movimientos_usuario_id_idx  ON movimientos (usuario_id);
CREATE INDEX movimientos_tipo_idx        ON movimientos (tipo);

-- Limpieza de operaciones antiguas (DB-08).
CREATE INDEX operaciones_recibida_en_idx ON operaciones (recibida_en);
