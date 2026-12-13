import { booleano, congelarProfundo, dinero, entero, fecha, id, lista, texto, textoONull } from './_comun.js';
import { normalizarSku } from './producto.js';

export const ESTADOS_APARTADO = Object.freeze([
  'Registrada',
  'WhatsApp abierto',
  'Confirmada',
  'Apartado',
  'Recogido',
  'Cancelado',
  'Vencido',
]);

/** Estados "vivos" (6.6, 6.8). */
export const ESTADOS_VIVOS = Object.freeze(['Registrada', 'WhatsApp abierto', 'Confirmada', 'Apartado']);

/** Color de la insignia (7.1). */
export const COLORES_ESTADO_APARTADO = Object.freeze({
  Registrada: 'gris',
  'WhatsApp abierto': 'gris',
  Confirmada: 'azul',
  Apartado: 'verde',
  Recogido: 'verde-oscuro',
  Cancelado: 'rojo',
  Vencido: 'rojo',
});

/**
 * @typedef {Object} EntradaHistorial
 * @property {string} fecha ISO
 * @property {string} usuario quién hizo la acción
 * @property {string} accion
 */

/**
 * @typedef {Object} Apartado
 * @property {string} folio AP-000001
 * @property {number|string} clienteId usuarioId del cliente
 * @property {string} sku
 * @property {string} nombre nombre del modelo
 * @property {number} talla
 * @property {number} pares 1–5
 * @property {number|string} sucursalId
 * @property {number} total
 * @property {number} anticipoSugerido
 * @property {number} anticipoPagado 0 si no hay
 * @property {string} estado uno de ESTADOS_APARTADO
 * @property {string|null} fechaSolicitud
 * @property {string|null} fechaLimite
 * @property {boolean} extendido
 * @property {boolean} paresSeparados
 * @property {boolean} cuentaIncumplimiento
 * @property {string|null} ventaFolio
 * @property {EntradaHistorial[]} historial
 */

/** @returns {Readonly<Apartado>} */
export function normalizarApartado(datos = {}) {
  return congelarProfundo({
    folio: texto(datos.folio),
    clienteId: id(datos.clienteId),
    sku: normalizarSku(datos.sku),
    nombre: texto(datos.nombre),
    talla: entero(datos.talla, 0),
    pares: entero(datos.pares, 1),
    sucursalId: id(datos.sucursalId),
    total: dinero(datos.total),
    anticipoSugerido: dinero(datos.anticipoSugerido),
    anticipoPagado: dinero(datos.anticipoPagado, 0),
    estado: ESTADOS_APARTADO.includes(datos.estado) ? datos.estado : 'Registrada',
    fechaSolicitud: fecha(datos.fechaSolicitud),
    fechaLimite: fecha(datos.fechaLimite),
    extendido: booleano(datos.extendido, false),
    paresSeparados: booleano(datos.paresSeparados, false),
    cuentaIncumplimiento: booleano(datos.cuentaIncumplimiento, false),
    ventaFolio: textoONull(datos.ventaFolio),
    historial: lista(datos.historial).map((h) => ({
      fecha: fecha(h?.fecha),
      usuario: texto(h?.usuario),
      accion: texto(h?.accion),
    })),
  });
}
