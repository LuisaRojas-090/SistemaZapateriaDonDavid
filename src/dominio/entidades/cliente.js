import { booleano, congelarProfundo, entero, fecha, id, lista, texto } from './_comun.js';

/**
 * Datos extra del usuario con rol cliente.
 * @typedef {Object} Cliente
 * @property {number|string} usuarioId
 * @property {boolean} bloqueado
 * @property {string|null} bloqueadoDesde ISO
 * @property {string} motivoBloqueo
 * @property {string[]} incumplimientos folios de apartados incumplidos (histórico completo)
 * @property {number} incumplimientosBase cuántos ya no cuentan tras desbloquear
 */

/** @returns {Readonly<Cliente>} */
export function normalizarCliente(datos = {}) {
  const incumplimientos = [...new Set(lista(datos.incumplimientos).map((f) => texto(f)).filter(Boolean))];
  return congelarProfundo({
    usuarioId: id(datos.usuarioId),
    bloqueado: booleano(datos.bloqueado, false),
    bloqueadoDesde: fecha(datos.bloqueadoDesde),
    motivoBloqueo: texto(datos.motivoBloqueo),
    incumplimientos,
    incumplimientosBase: Math.min(Math.max(entero(datos.incumplimientosBase, 0), 0), incumplimientos.length),
  });
}
