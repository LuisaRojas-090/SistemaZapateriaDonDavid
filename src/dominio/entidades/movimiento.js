import { congelarProfundo, enteroONull, fecha, id, texto, textoONull } from './_comun.js';

export const TIPOS_MOVIMIENTO = Object.freeze(['Entrada', 'Salida', 'Venta', 'Traspaso', 'Apartado']);
export const COLORES_TIPO_MOVIMIENTO = Object.freeze({
  Entrada: 'verde',
  Salida: 'rojo',
  Venta: 'dorado',
  Traspaso: 'azul',
  Apartado: 'gris',
});

/** Motivos fijos de la §6 (los que llevan folio se arman con la función). */
export const MOTIVOS = Object.freeze({
  alta: 'Alta / entrada de mercancía',
  ajusteEdicion: 'Ajuste desde edición',
  bajaEnSucursal: 'Baja en sucursal (desde edición)',
  bajaProducto: 'Baja de producto',
  ventaMostrador: 'Venta en mostrador',
  apartadoSeparado: (folio) => `Apartado ${folio}`,
  apartadoRecogido: (folio) => `Apartado recogido ${folio}`,
  apartadoCancelado: (folio) => `Apartado cancelado ${folio}`,
  apartadoVencido: (folio) => `Apartado vencido ${folio}`,
  confirmoApartado: (folio, cliente) => `Confirmó el apartado ${folio} (cliente ${cliente})`,
  recibioAnticipo: (montoTexto, folio, cliente) => `Recibió anticipo de ${montoTexto} del apartado ${folio} (cliente ${cliente})`,
  entregoApartado: (folio, cliente) => `Entregó al cliente el apartado ${folio} (cliente ${cliente})`,
  extendioPlazo: (folio, cliente) => `Extendió el plazo del apartado ${folio} (cliente ${cliente})`,
  canceloApartado: (folio, cliente) => `Canceló el apartado ${folio} (cliente ${cliente})`,
  envioTraspaso: (folio, origen, destino) => `Envío ${folio}: sale de ${origen} hacia ${destino}`,
  recepcionTraspaso: (folio, destino, origen) => `Recepción ${folio}: llegó a ${destino} desde ${origen}`,
  cancelacionTraspaso: (folio, origen) => `Cancelación ${folio}: regresan a ${origen}`,
});

/**
 * Bitácora de solo inserción.
 * @typedef {Object} Movimiento
 * @property {number|string} id
 * @property {string|null} fecha ISO
 * @property {'Entrada'|'Salida'|'Venta'|'Traspaso'|'Apartado'} tipo
 * @property {number|string} usuarioId
 * @property {string} usuario
 * @property {string} nombre
 * @property {string} rol
 * @property {string} sucursalBase "Todas" para admin
 * @property {number|string|null} sucursalId dónde
 * @property {number|string|null} destinoId
 * @property {string} recibe
 * @property {string|null} sku
 * @property {string} nombreProducto
 * @property {number|null} talla
 * @property {number|null} pares
 * @property {string} motivo
 */

/** @returns {Readonly<Movimiento>} */
export function normalizarMovimiento(datos = {}) {
  const sku = textoONull(datos.sku);
  return congelarProfundo({
    id: id(datos.id),
    fecha: fecha(datos.fecha),
    tipo: TIPOS_MOVIMIENTO.includes(datos.tipo) ? datos.tipo : 'Entrada',
    usuarioId: id(datos.usuarioId),
    usuario: texto(datos.usuario),
    nombre: texto(datos.nombre),
    rol: texto(datos.rol),
    sucursalBase: texto(datos.sucursalBase),
    sucursalId: id(datos.sucursalId),
    destinoId: id(datos.destinoId),
    recibe: texto(datos.recibe),
    sku: sku ? sku.toUpperCase() : null,
    nombreProducto: texto(datos.nombreProducto),
    talla: enteroONull(datos.talla),
    pares: enteroONull(datos.pares),
    motivo: texto(datos.motivo),
  });
}
