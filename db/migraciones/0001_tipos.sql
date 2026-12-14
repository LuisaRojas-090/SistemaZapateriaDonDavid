-- 0001 · Tipos enumerados (backend/03). Fuente: especificación §5 y §7; entidades de src/dominio/entidades/.
-- Los valores y su orden son exactamente los del dominio (ROLES, ESTADOS_APARTADO, ESTADOS_TRASPASO,
-- TIPOS_MOVIMIENTO, FORMAS_PAGO, ORIGENES_VENTA). Agregar un valor = migración nueva con ALTER TYPE … ADD VALUE.

CREATE TYPE rol_usuario AS ENUM ('admin', 'encargado', 'vendedor', 'cliente');

CREATE TYPE estado_apartado AS ENUM (
  'Registrada', 'WhatsApp abierto', 'Confirmada', 'Apartado', 'Recogido', 'Cancelado', 'Vencido'
);

CREATE TYPE estado_traspaso AS ENUM ('En tránsito', 'Recibido', 'Cancelado');

CREATE TYPE tipo_movimiento AS ENUM ('Entrada', 'Salida', 'Venta', 'Traspaso', 'Apartado');

CREATE TYPE forma_pago AS ENUM ('Efectivo', 'Tarjeta de débito', 'Tarjeta de crédito', 'Transferencia');

CREATE TYPE origen_venta AS ENUM ('Mostrador', 'Apartado');
