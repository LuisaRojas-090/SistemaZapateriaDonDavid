// Cálculos de fechas: plazos y periodos de reporte. Todas las fechas se guardan en ISO UTC.
import { ZONA_HORARIA } from './configuracion.js';

const DIA_MS = 24 * 60 * 60 * 1000;

export function aFecha(valor) {
  return valor instanceof Date ? valor : new Date(valor);
}

export function sumarDias(fechaISO, dias) {
  return new Date(aFecha(fechaISO).getTime() + dias * DIA_MS).toISOString();
}

export function diasEntre(desdeISO, hastaISO) {
  return (aFecha(hastaISO).getTime() - aFecha(desdeISO).getTime()) / DIA_MS;
}

/** Desfase (ms) de la zona de la operación respecto de UTC en ese instante. */
function desfase(instante) {
  const formato = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_HORARIA,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p = Object.fromEntries(formato.formatToParts(instante).map((x) => [x.type, x.value]));
  const comoUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return comoUtc - Math.floor(instante.getTime() / 1000) * 1000;
}

/** Medianoche local (zona de la operación) del día de `ahora`, como ISO UTC. */
export function inicioDelDia(ahora) {
  const instante = aFecha(ahora);
  const local = new Date(instante.getTime() + desfase(instante));
  const medianocheLocalComoUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const aproximado = new Date(medianocheLocalComoUtc);
  return new Date(medianocheLocalComoUtc - desfase(aproximado)).toISOString();
}

export const PERIODOS = Object.freeze({
  hoy: 'Hoy',
  7: 'Últimos 7 días',
  30: 'Últimos 30 días',
  todo: 'Todo el historial',
});

/**
 * Rango de un periodo de reporte (F12). `hasta` es exclusivo.
 * @param {'hoy'|'7'|'30'|'todo'} periodo
 * @param {Date|string} ahora
 * @returns {{ desde: string|null, hasta: string, etiqueta: string }}
 */
export function rangoPeriodo(periodo, ahora) {
  const fin = new Date(aFecha(ahora).getTime() + 1).toISOString();
  const clave = String(periodo);
  if (clave === 'hoy') return { desde: inicioDelDia(ahora), hasta: fin, etiqueta: PERIODOS.hoy };
  if (clave === '7' || clave === '30') {
    const dias = Number(clave);
    return { desde: sumarDias(inicioDelDia(ahora), -(dias - 1)), hasta: fin, etiqueta: PERIODOS[clave] };
  }
  return { desde: null, hasta: fin, etiqueta: PERIODOS.todo };
}

/** ¿La fecha cae en [desde, hasta)? `desde`/`hasta` nulos = sin límite. */
export function enRango(fechaISO, desde, hasta) {
  const t = aFecha(fechaISO).getTime();
  if (desde && t < aFecha(desde).getTime()) return false;
  if (hasta && t >= aFecha(hasta).getTime()) return false;
  return true;
}
