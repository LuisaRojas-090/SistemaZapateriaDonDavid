// Reglas 6.1–6.8 y tabla 7.1: anticipos, plazos, vencimientos y acciones de un apartado.
import { CONFIGURACION } from './configuracion.js';
import { sumarDias, aFecha } from './fechas.js';
import { numero, redondearDinero, pares as textoPares } from './formato.js';
import { ESTADOS_VIVOS } from '../entidades/apartado.js';
import { ErrorConflicto } from '../errores.js';

const centavos = (pesos) => Math.round(redondearDinero(pesos) * 100);

/** Total del apartado: precio × pares. */
export function totalApartado(precio, pares) {
  return redondearDinero((centavos(precio) * Number(pares)) / 100);
}

/** 6.1 Anticipo sugerido = redondear(precio × pares × 15 %) al peso. */
export function anticipoSugerido(precio, pares) {
  return Math.round((centavos(precio) * Number(pares) * CONFIGURACION.anticipoSugeridoPct) / 10000);
}

/** 6.1 Anticipo mínimo = techo(total × 10 %) al peso. */
export function anticipoMinimo(total) {
  return Math.ceil((centavos(total) * CONFIGURACION.anticipoMinimoPct) / 10000);
}

/**
 * 6.1 Valida el monto de un anticipo.
 * @returns {{ codigo: string, datos: object } | null} null si es válido
 */
export function validarMontoAnticipo(monto, total) {
  const n = Number(monto);
  if (!Number.isFinite(n)) return { codigo: 'M-GEN-04', datos: {} };
  const minimo = anticipoMinimo(total);
  if (n < minimo) return { codigo: 'M-AP-03', datos: { min: numero(minimo) } };
  if (redondearDinero(n) > redondearDinero(total)) return { codigo: 'M-AP-09', datos: { max: numero(total) } };
  return null;
}

/** 6.2 Fecha límite = fecha de solicitud + 30 días. */
export function fechaLimite(fechaSolicitud) {
  return sumarDias(fechaSolicitud, CONFIGURACION.plazoDias);
}

/**
 * 6.2 Extender plazo: +30 días una sola vez, sin pasar de 60 días desde la solicitud.
 * @returns {{ fechaLimite: string, extendido: true }}
 * @throws {ErrorConflicto} M-AP-08 si ya se extendió
 */
export function extenderPlazo(apartado) {
  if (apartado.extendido) throw new ErrorConflicto('M-AP-08');
  const propuesta = sumarDias(apartado.fechaLimite, CONFIGURACION.plazoDias);
  const tope = sumarDias(apartado.fechaSolicitud, CONFIGURACION.plazoMaximoDias);
  const nueva = aFecha(propuesta) > aFecha(tope) ? tope : propuesta;
  return { fechaLimite: nueva, extendido: true };
}

export function estaVivo(estado) {
  return ESTADOS_VIVOS.includes(estado);
}

/** 6.6 ¿El apartado vivo ya pasó su fecha límite? */
export function debeVencer(apartado, ahora) {
  return estaVivo(apartado.estado) && Boolean(apartado.fechaLimite) && aFecha(apartado.fechaLimite) < aFecha(ahora);
}

/** 6.6 Al vencer, solo cuentan los que estaban en Confirmada o Apartado (una vez por folio). */
export function cuentaComoIncumplimiento(apartado) {
  return !apartado.cuentaIncumplimiento && (apartado.estado === 'Confirmada' || apartado.estado === 'Apartado');
}

/**
 * 6.6 / 6.5 Cambios para cerrar un apartado como Vencido o Cancelado.
 * @param {'Vencido'|'Cancelado'} estadoFinal
 * @returns {{ cambios: object, devolverPares: boolean, incumplimiento: boolean }}
 */
export function cerrarApartado(apartado, estadoFinal) {
  verificarAccion(apartado, estadoFinal === 'Vencido' ? 'vencer' : 'cancelar');
  const incumplimiento = estadoFinal === 'Vencido' && cuentaComoIncumplimiento(apartado);
  return {
    cambios: {
      estado: estadoFinal,
      paresSeparados: false,
      cuentaIncumplimiento: apartado.cuentaIncumplimiento || incumplimiento,
    },
    devolverPares: apartado.paresSeparados,
    incumplimiento,
  };
}

/** Acciones del panel y los estados desde los que se pueden aplicar (7.1). */
export const ACCIONES_APARTADO = Object.freeze({
  whatsapp: ['Registrada', 'WhatsApp abierto'],
  confirmar: ['Registrada', 'WhatsApp abierto'],
  anticipo: ['Registrada', 'WhatsApp abierto', 'Confirmada'],
  entregar: [...ESTADOS_VIVOS],
  extender: [...ESTADOS_VIVOS],
  cancelar: [...ESTADOS_VIVOS],
  vencer: [...ESTADOS_VIVOS],
  vencerSimulado: [...ESTADOS_VIVOS],
});

/** @throws {ErrorConflicto} M-AP-07 si el estado no admite la acción */
export function verificarAccion(apartado, accion) {
  const permitidos = ACCIONES_APARTADO[accion] ?? [];
  if (!permitidos.includes(apartado.estado)) {
    throw new ErrorConflicto('M-AP-07', { estado: apartado.estado });
  }
}

/**
 * Tabla 7.1: botones que el panel muestra para un apartado.
 * @param {object} apartado
 * @param {string} rol
 * @param {Date|string} ahora
 * @param {{ produccion?: boolean }} [opciones]
 * @returns {string[]} subconjunto ordenado de confirmar, anticipo, entregar, extender, cancelar, vencerSimulado
 */
export function accionesPermitidas(apartado, rol, ahora, { produccion = false } = {}) {
  if (!['admin', 'encargado', 'vendedor'].includes(rol)) return [];
  if (!estaVivo(apartado.estado) || debeVencer(apartado, ahora)) return [];
  const gestiona = rol === 'admin' || rol === 'encargado';
  const acciones = [];
  for (const accion of ['confirmar', 'anticipo', 'entregar']) {
    if (ACCIONES_APARTADO[accion].includes(apartado.estado)) acciones.push(accion);
  }
  if (gestiona && !apartado.extendido) acciones.push('extender');
  if (gestiona) acciones.push('cancelar');
  if (gestiona && !produccion) acciones.push('vencerSimulado');
  return acciones;
}

/**
 * 6.3 Cambios al registrar un anticipo (deja el estado en Apartado).
 * @returns {{ cambios: object, separarPares: boolean }}
 */
export function aplicarAnticipo(apartado, monto) {
  verificarAccion(apartado, 'anticipo');
  return {
    cambios: { anticipoPagado: redondearDinero(monto), estado: 'Apartado', paresSeparados: true },
    separarPares: !apartado.paresSeparados,
  };
}

/** 6.4 Saldo = total − anticipo pagado. */
export function saldo(apartado) {
  return redondearDinero(Math.max(apartado.total - (apartado.anticipoPagado || 0), 0));
}

/**
 * 6.4 Datos de la entrega: partida de la venta y si hay que descontar existencias.
 * @returns {{ saldo: number, partida: object, descontarPares: boolean, cambios: object }}
 */
export function prepararEntrega(apartado) {
  verificarAccion(apartado, 'entregar');
  const porCobrar = saldo(apartado);
  return {
    saldo: porCobrar,
    descontarPares: !apartado.paresSeparados,
    partida: {
      sku: apartado.sku,
      nombre: apartado.nombre,
      talla: apartado.talla,
      pares: apartado.pares,
      precioUnitario: redondearDinero(porCobrar / apartado.pares),
      subtotal: porCobrar,
    },
    cambios: { estado: 'Recogido', paresSeparados: false },
  };
}

/** 6.8 Busca una solicitud viva del mismo SKU, talla y sucursal del cliente. */
export function buscarDuplicado(apartadosDelCliente, { sku, talla, sucursalId }) {
  return (
    apartadosDelCliente.find(
      (a) =>
        estaVivo(a.estado) &&
        String(a.sku).toUpperCase() === String(sku).toUpperCase() &&
        Number(a.talla) === Number(talla) &&
        String(a.sucursalId) === String(sucursalId),
    ) ?? null
  );
}

/** Entrada del historial del apartado. */
export function entradaHistorial(fecha, usuario, accion) {
  return { fecha: aFecha(fecha).toISOString(), usuario, accion };
}

/**
 * P4 Mensaje de WhatsApp de la solicitud.
 * `Hola, soy <nombre> (<usuario>). Quiero apartar: <modelo> (<SKU>), talla <N>, <n> par(es), sucursal <sucursal>. Folio <AP-…>. Anticipo 15%: $<X>.`
 */
export function mensajeWhatsApp({ nombre, usuario, modelo, sku, talla, pares, sucursal, folio, anticipo }) {
  return (
    `Hola, soy ${nombre} (${usuario}). Quiero apartar: ${modelo} (${sku}), talla ${talla}, ` +
    `${textoPares(pares)}, sucursal ${sucursal}. Folio ${folio}. ` +
    `Anticipo ${CONFIGURACION.anticipoSugeridoPct}%: $${numero(anticipo)}.`
  );
}

/**
 * URL de WhatsApp. Usa el número de la sucursal o, si no tiene, `WHATSAPP_GENERAL`.
 * @returns {string|null} null si no hay ningún número de 10 dígitos
 */
export function urlWhatsApp(whatsappSucursal, whatsappGeneral, texto) {
  const numeroDestino = [whatsappSucursal, whatsappGeneral]
    .map((n) => String(n ?? '').replace(/\D/g, ''))
    .find((n) => n.length === 10);
  if (!numeroDestino) return null;
  return `https://wa.me/52${numeroDestino}?text=${encodeURIComponent(texto)}`;
}
