// Tono de insignia por estado (especificación §7). Sin dependencias: se usa en el navegador
// (import desde /js/ui/estados.js) y en el servidor (EJS, vía modulos/dev/ayudantes-ui.js, que además
// verifica al arrancar que estos mapas cubren ESTADOS_APARTADO, ESTADOS_TRASPASO y TIPOS_MOVIMIENTO del dominio).

/** Tonos válidos de `insignia.ejs` y `.dd-insignia--<tono>`. */
export const TONOS = Object.freeze(['neutro', 'exito', 'exito-fuerte', 'info', 'advertencia', 'peligro', 'acento']);

/** Color del dominio (entidades: COLORES_*) → tono visual. */
export const TONO_POR_COLOR = Object.freeze({
  gris: 'neutro',
  azul: 'info',
  verde: 'exito',
  'verde-oscuro': 'exito-fuerte',
  rojo: 'peligro',
  ambar: 'advertencia',
  dorado: 'acento',
});

/** §7.1 Apartado. */
export const TONO_ESTADO_APARTADO = Object.freeze({
  Registrada: 'neutro',
  'WhatsApp abierto': 'neutro',
  Confirmada: 'info',
  Apartado: 'exito',
  Recogido: 'exito-fuerte',
  Cancelado: 'peligro',
  Vencido: 'peligro',
});

/** §7.2 Traspaso. */
export const TONO_ESTADO_TRASPASO = Object.freeze({
  'En tránsito': 'advertencia',
  Recibido: 'exito',
  Cancelado: 'peligro',
});

/** §7.3 Movimiento. */
export const TONO_TIPO_MOVIMIENTO = Object.freeze({
  Entrada: 'exito',
  Salida: 'peligro',
  Venta: 'acento',
  Traspaso: 'info',
  Apartado: 'neutro',
});

/** Otros estados de pantalla (K7, K9, catálogo). */
export const TONO_OTROS = Object.freeze({
  Activo: 'exito',
  Activa: 'exito',
  Bloqueado: 'peligro',
  Inactiva: 'neutro',
  Principal: 'info',
  Disponible: 'exito',
  Agotado: 'peligro',
  'Más vendido': 'acento',
  'Sin conexión': 'advertencia',
  'Con conflicto': 'peligro',
});

const MAPAS = Object.freeze({
  apartado: TONO_ESTADO_APARTADO,
  traspaso: TONO_ESTADO_TRASPASO,
  movimiento: TONO_TIPO_MOVIMIENTO,
  otros: TONO_OTROS,
});

export const tonoApartado = (estado) => TONO_ESTADO_APARTADO[estado] ?? 'neutro';
export const tonoTraspaso = (estado) => TONO_ESTADO_TRASPASO[estado] ?? 'neutro';
export const tonoMovimiento = (tipo) => TONO_TIPO_MOVIMIENTO[tipo] ?? 'neutro';

/**
 * Tono de cualquier estado.
 * @param {string} texto estado o tipo
 * @param {'apartado'|'traspaso'|'movimiento'|'otros'} [grupo] si se omite, busca en todos (apartado primero)
 */
export function tonoDe(texto, grupo) {
  if (grupo) return MAPAS[grupo]?.[texto] ?? 'neutro';
  for (const mapa of Object.values(MAPAS)) if (mapa[texto]) return mapa[texto];
  return 'neutro';
}
