// Regla 6.11: envío, recepción y cancelación de traspasos.
import { mensaje } from '../mensajes.js';
import { ErrorConflicto } from '../errores.js';

const mismo = (a, b) => a !== null && a !== undefined && String(a) === String(b);

/**
 * Valida un envío (F9) contra sucursales y existencia del origen.
 * @param {{ origenId, destinoId, sku, talla, pares }} envio
 * @param {{ sucursales: object[], existenciaOrigen: number|null }} contexto existenciaOrigen = pares de esa talla en el origen
 * @returns {{ valido: boolean, campos: Record<string,string> }}
 */
export function validarEnvio(envio, { sucursales = [], existenciaOrigen = null } = {}) {
  const campos = {};
  const origen = sucursales.find((s) => mismo(s.id, envio.origenId));
  const destino = sucursales.find((s) => mismo(s.id, envio.destinoId));
  if (!origen) campos.origen = mensaje('M-GEN-01');
  if (envio.destinoId === undefined || envio.destinoId === null || envio.destinoId === '' || !destino || !destino.activa) {
    campos.destino = mensaje('M-TR-01');
  } else if (mismo(envio.origenId, envio.destinoId)) {
    campos.destino = mensaje('M-TR-02');
  }
  if (!envio.sku || envio.talla === undefined || envio.talla === null || envio.talla === '' || existenciaOrigen === null || existenciaOrigen < 1) {
    campos.sku = mensaje('M-TR-03');
  }
  const pares = Number(envio.pares);
  if (!Number.isInteger(pares) || pares < 1) {
    campos.pares = mensaje('M-TR-04');
  } else if (!campos.sku && pares > existenciaOrigen) {
    campos.pares = mensaje('M-TR-05', { n: existenciaOrigen, sucursal: origen?.nombre ?? '' });
  }
  return { valido: Object.keys(campos).length === 0, campos };
}

/** ¿Este usuario, trabajando en esa sucursal, puede confirmar la recepción? (4.2) */
export function puedeRecibir(traspaso, usuario, sucursalTrabajo) {
  if (traspaso.estado !== 'En tránsito') return false;
  if (usuario?.rol === 'admin') return true;
  if (usuario?.rol !== 'encargado' && usuario?.rol !== 'vendedor') return false;
  return mismo(sucursalTrabajo?.id ?? sucursalTrabajo, traspaso.destinoId);
}

/** ¿Puede cancelar el envío? Admin, o la sucursal de trabajo es el origen (4.2). */
export function puedeCancelar(traspaso, usuario, sucursalTrabajo) {
  if (traspaso.estado !== 'En tránsito') return false;
  if (usuario?.rol === 'admin') return true;
  if (usuario?.rol !== 'encargado' && usuario?.rol !== 'vendedor') return false;
  return mismo(sucursalTrabajo?.id ?? sucursalTrabajo, traspaso.origenId);
}

/** @throws {ErrorConflicto} M-TR-06 si el traspaso ya no está en tránsito */
export function verificarEnTransito(traspaso) {
  if (traspaso.estado !== 'En tránsito') throw new ErrorConflicto('M-TR-06', { estado: traspaso.estado });
}

/** Firma (usuario, nombre, sucursal base, fecha) para envio/recepcion/cancelacion. */
export function firma(usuario, sucursalBase, fecha) {
  return {
    usuario: usuario.usuario,
    nombre: usuario.nombre,
    sucursalBase,
    fecha: new Date(fecha).toISOString(),
  };
}
