// Regla 6.7: incumplimientos, bloqueo y desbloqueo de clientes.
import { CONFIGURACION } from './configuracion.js';
import { aFecha } from './fechas.js';

/** Incumplimientos que todavía cuentan (los anteriores al último desbloqueo no). */
export function incumplimientosActivos(cliente) {
  return Math.max(cliente.incumplimientos.length - cliente.incumplimientosBase, 0);
}

/** Folios de los incumplimientos que cuentan. */
export function foliosActivos(cliente) {
  return cliente.incumplimientos.slice(cliente.incumplimientosBase);
}

export function debeBloquear(cliente) {
  return incumplimientosActivos(cliente) >= CONFIGURACION.incumplimientosParaBloqueo;
}

/** `2 apartados vencidos sin recoger (AP-x, AP-y)` */
export function motivoBloqueo(folios) {
  return `${folios.length} apartados vencidos sin recoger (${folios.join(', ')})`;
}

/**
 * Agrega un incumplimiento (una vez por folio) y bloquea si llega al límite.
 * @returns {object} cambios para el repositorio de clientes
 */
export function registrarIncumplimiento(cliente, folio, ahora) {
  const incumplimientos = cliente.incumplimientos.includes(folio)
    ? [...cliente.incumplimientos]
    : [...cliente.incumplimientos, folio];
  const siguiente = { ...cliente, incumplimientos };
  const cambios = { incumplimientos };
  if (!cliente.bloqueado && debeBloquear(siguiente)) {
    cambios.bloqueado = true;
    cambios.bloqueadoDesde = aFecha(ahora).toISOString();
    cambios.motivoBloqueo = motivoBloqueo(foliosActivos(siguiente));
  }
  return cambios;
}

/** Desbloqueo: los incumplimientos quedan en el historial pero dejan de contar. */
export function desbloquear(cliente) {
  return {
    bloqueado: false,
    bloqueadoDesde: null,
    motivoBloqueo: '',
    incumplimientosBase: cliente.incumplimientos.length,
  };
}

/** Texto "Incumplimientos activos x/2" de K7. */
export function textoIncumplimientos(cliente) {
  return `Incumplimientos activos ${incumplimientosActivos(cliente)}/${CONFIGURACION.incumplimientosParaBloqueo}`;
}
