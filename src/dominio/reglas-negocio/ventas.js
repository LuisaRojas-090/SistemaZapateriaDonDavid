// Punto de venta (K3, F13): ticket, totales y validación contra existencias.
import { redondearDinero } from './formato.js';
import { mensaje } from '../mensajes.js';

/** Junta partidas del mismo SKU y talla (agregar el mismo SKU y talla suma la cantidad). */
export function agruparPartidas(partidas) {
  const mapa = new Map();
  for (const p of partidas) {
    const k = `${String(p.sku).toUpperCase()}|${Number(p.talla)}`;
    const previo = mapa.get(k);
    if (previo) previo.pares += Number(p.pares);
    else mapa.set(k, { ...p, sku: String(p.sku).toUpperCase(), talla: Number(p.talla), pares: Number(p.pares) });
  }
  return [...mapa.values()];
}

/** Subtotal de una partida. */
export function subtotalPartida(partida) {
  return redondearDinero(Math.round(redondearDinero(partida.precioUnitario) * 100) * partida.pares / 100);
}

/** Total del ticket: suma de precioUnitario × pares. */
export function totalTicket(partidas) {
  const centavos = partidas.reduce((s, p) => s + Math.round(subtotalPartida(p) * 100), 0);
  return redondearDinero(centavos / 100);
}

/**
 * Arma las partidas de la venta a partir de lo capturado y los productos.
 * @param {{ sku, talla, pares }[]} capturadas
 * @param {Map<string, object>|object[]} productos
 */
export function construirPartidas(capturadas, productos) {
  const buscar = (sku) =>
    productos instanceof Map ? productos.get(sku) : productos.find((p) => p.sku === sku);
  return agruparPartidas(capturadas).map((p) => {
    const producto = buscar(p.sku);
    const precioUnitario = redondearDinero(producto?.precio ?? 0);
    const partida = { sku: p.sku, nombre: producto?.nombre ?? p.sku, talla: p.talla, pares: p.pares, precioUnitario };
    return { ...partida, subtotal: subtotalPartida(partida) };
  });
}

/**
 * M-VE-01 (ticket vacío) y M-VE-02 (existencia insuficiente).
 * @param {{ sku, nombre?, talla, pares }[]} partidas
 * @param {{ sku, talla, pares }[]} existencias existencias de la sucursal de la venta
 * @returns {{ valido: boolean, errores: { sku?, talla?, codigo, mensaje }[] }}
 */
export function validarTicketContraExistencias(partidas, existencias) {
  if (!partidas || partidas.length === 0) {
    return { valido: false, errores: [{ codigo: 'M-VE-01', mensaje: mensaje('M-VE-01') }] };
  }
  const errores = [];
  for (const p of agruparPartidas(partidas)) {
    const disponible =
      existencias.find((e) => String(e.sku).toUpperCase() === p.sku && Number(e.talla) === p.talla)?.pares ?? 0;
    if (!Number.isInteger(p.pares) || p.pares < 1 || p.pares > disponible) {
      errores.push({
        sku: p.sku,
        talla: p.talla,
        codigo: 'M-VE-02',
        mensaje: mensaje('M-VE-02', { modelo: p.nombre ?? p.sku, t: p.talla }),
      });
    }
  }
  return { valido: errores.length === 0, errores };
}

/** Disponibles para el selector "Talla N (n disp)": existencia − pares ya en el ticket. */
export function disponiblesConTicket(existencias, ticket, sku) {
  return existencias
    .filter((e) => e.sku === sku)
    .map((e) => {
      const enTicket = ticket
        .filter((p) => p.sku === sku && Number(p.talla) === Number(e.talla))
        .reduce((s, p) => s + p.pares, 0);
      return { talla: e.talla, disponibles: Math.max(e.pares - enTicket, 0) };
    })
    .filter((t) => t.disponibles > 0)
    .sort((a, b) => a.talla - b.talla);
}
