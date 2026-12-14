// Reenvío de la cola (agente 13 · especificación §12).
// Se ejecuta al evento `online`, al cargar cualquier página del panel y cada 30 s si hay pendientes.
// Envía las pendientes del usuario EN ORDEN DE CREACIÓN a POST /api/v1/sincronizacion en lotes de hasta 50:
//   aplicada → se borra de la cola · rechazada → "Con conflicto" con su mensaje.
// Al final: toast "n operaciones sincronizadas" y evento `dd:sincronizacion-completada` (recarga de la pantalla).
// Si la sesión expiró (401) se detiene sin borrar nada y pide iniciar sesión.
import { TIPO_API, actualizarVarias, eliminar, listar, sesionActual } from './cola.js';

export const URL_SINCRONIZACION = '/api/v1/sincronizacion';
export const TAMANO_LOTE = 50;
export const INTERVALO_MS = 30_000;

export const TEXTOS_SINCRONIZADOR = Object.freeze({
  sincronizadas: (n) => (n === 1 ? '1 operación sincronizada' : `${n} operaciones sincronizadas`),
  conflictos: (n) =>
    n === 1 ? '1 operación quedó con conflicto. Ábrela en "pendientes" para reintentar o descartar.'
      : `${n} operaciones quedaron con conflicto. Ábrelas en "pendientes" para reintentar o descartar.`,
  sesion: 'Tu sesión terminó. Inicia sesión para enviar las operaciones pendientes; siguen guardadas en este equipo.',
  fallo: 'No se pudieron sincronizar las operaciones. Se volverá a intentar en unos segundos.',
});

let enCurso = null;
let detenido = false;
let temporizador = null;

const emitir = (nombre, detail) => window.dispatchEvent(new CustomEvent(nombre, { detail }));

/** Cuerpo de una operación para POST /sincronizacion (api.md §4.9). */
export function aOperacionApi(op) {
  return {
    idOperacion: op.idOperacion,
    tipo: TIPO_API[op.tipo],
    datos: { ...op.datos, idOperacion: op.idOperacion },
    creadaEn: op.creadaEn,
    usuario: op.usuario,
    sucursalId: op.sucursalId ?? undefined,
    ...(op.folio && op.tipo !== 'venta' ? { folio: op.folio } : {}),
  };
}

/** ¿Se detuvo por sesión vencida? (se reanuda al recargar la página tras iniciar sesión). */
export const estaDetenido = () => detenido;

/**
 * Envía las pendientes. Si ya hay un envío en curso (en esta pestaña) devuelve ese mismo.
 * @returns {Promise<{ omitida?: string, aplicadas: object[], rechazadas: object[] }>}
 */
export function sincronizar({ motivo = 'manual' } = {}) {
  enCurso ??= (async () => {
    try {
      // Entre pestañas: un solo envío a la vez (el servidor es idempotente de todos modos).
      if (navigator.locks?.request) {
        return await navigator.locks.request('dd-sincronizacion', { ifAvailable: true }, (candado) =>
          candado ? enviarPendientes(motivo) : { omitida: 'otra-pestana', aplicadas: [], rechazadas: [] },
        );
      }
      return await enviarPendientes(motivo);
    } finally {
      enCurso = null;
    }
  })();
  return enCurso;
}

async function enviarPendientes(motivo) {
  const vacio = { aplicadas: [], rechazadas: [] };
  if (detenido) return { ...vacio, omitida: 'sesion' };
  if (!sesionActual().usuario) return { ...vacio, omitida: 'sin-usuario' };
  if (navigator.onLine === false) return { ...vacio, omitida: 'sin-red' };
  // "enviando" que quedó de una pestaña cerrada a medio envío también se reenvía (idempotente).
  const pendientes = (await listar()).filter((o) => o.estado !== 'conflicto');
  if (!pendientes.length) return { ...vacio, omitida: 'nada' };

  const aplicadas = [];
  const rechazadas = [];
  emitir('dd:sincronizacion-estado', { enviando: true, motivo });
  try {
    for (let i = 0; i < pendientes.length; i += TAMANO_LOTE) {
      const lote = pendientes.slice(i, i + TAMANO_LOTE);
      const r = await enviarLote(lote);
      aplicadas.push(...r.aplicadas);
      rechazadas.push(...r.rechazadas);
      if (r.detener) return { aplicadas, rechazadas, omitida: r.detener };
    }
    return { aplicadas, rechazadas };
  } finally {
    emitir('dd:sincronizacion-estado', { enviando: false, motivo });
    if (aplicadas.length || rechazadas.length) {
      emitir('dd:sincronizacion-completada', {
        aplicadas,
        rechazadas,
        texto: aplicadas.length ? TEXTOS_SINCRONIZADOR.sincronizadas(aplicadas.length) : '',
      });
    }
  }
}

async function enviarLote(lote) {
  const volverAPendiente = () => actualizarVarias(Object.fromEntries(lote.map((o) => [o.idOperacion, { estado: 'pendiente' }])));
  await actualizarVarias(Object.fromEntries(lote.map((o) => [o.idOperacion, { estado: 'enviando', error: null }])));

  let respuesta;
  try {
    respuesta = await fetch(URL_SINCRONIZACION, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ operaciones: lote.map(aOperacionApi) }),
    });
  } catch {
    await volverAPendiente();
    return { aplicadas: [], rechazadas: [], detener: 'sin-red' };
  }

  let cuerpo = null;
  try { cuerpo = await respuesta.json(); } catch { /* sin JSON */ }

  if (respuesta.status === 401) {
    await volverAPendiente();
    detenido = true;
    detenerTemporizador();
    emitir('dd:sincronizacion-sesion', { texto: TEXTOS_SINCRONIZADOR.sesion, error: cuerpo?.error ?? null });
    return { aplicadas: [], rechazadas: [], detener: 'sesion' };
  }
  if (!respuesta.ok || !Array.isArray(cuerpo)) {
    await volverAPendiente();
    emitir('dd:sincronizacion-fallo', { texto: cuerpo?.error?.mensaje || TEXTOS_SINCRONIZADOR.fallo, estado: respuesta.status });
    return { aplicadas: [], rechazadas: [], detener: 'fallo' };
  }

  const porId = new Map(cuerpo.map((r) => [String(r.idOperacion).toLowerCase(), r]));
  const aplicadas = [];
  const rechazadas = [];
  const cambios = {};
  for (const op of lote) {
    const r = porId.get(op.idOperacion.toLowerCase());
    if (r?.resultado === 'aplicada') aplicadas.push({ ...op, folioDefinitivo: r.folio ?? null, ventaFolio: r.ventaFolio ?? null });
    else if (r?.resultado === 'rechazada') {
      rechazadas.push({ ...op, error: r.error });
      cambios[op.idOperacion] = { estado: 'conflicto', error: r.error ?? { mensaje: TEXTOS_SINCRONIZADOR.fallo } };
    } else cambios[op.idOperacion] = { estado: 'pendiente' };
  }
  if (aplicadas.length) await eliminar(aplicadas.map((o) => o.idOperacion));
  if (Object.keys(cambios).length) await actualizarVarias(cambios);
  return { aplicadas, rechazadas };
}

function detenerTemporizador() {
  if (temporizador) clearInterval(temporizador);
  temporizador = null;
}

/**
 * Arranca el reenvío automático: ahora (carga de la página), al evento `online` y cada 30 s si hay pendientes.
 * @returns {() => void} función para detenerlo
 */
export function iniciarSincronizador() {
  const alVolverLaRed = () => sincronizar({ motivo: 'online' });
  window.addEventListener('online', alVolverLaRed);
  detenerTemporizador();
  temporizador = setInterval(async () => {
    if (detenido || navigator.onLine === false) return;
    const hay = (await listar()).some((o) => o.estado !== 'conflicto');
    if (hay) sincronizar({ motivo: 'intervalo' });
  }, INTERVALO_MS);
  sincronizar({ motivo: 'carga' });
  return () => {
    window.removeEventListener('online', alVolverLaRed);
    detenerTemporizador();
  };
}
