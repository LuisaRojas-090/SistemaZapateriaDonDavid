// Conexión de la cola con las pantallas (agente 13). No modifica archivos de otros agentes:
//   · Punto de venta (10): envuelve `enviarVenta` con `envolverEnviarVenta` (su punto de extensión publicado).
//   · Apartados (07): su pantalla llama `fetch` directamente y no publica un punto de extensión, así que se envuelve
//     `fetch` SOLO para POST /api/v1/apartados/:folio/(confirmacion|anticipo|entrega|extension|cancelacion) con
//     `idOperacion`. Si falla por red, la acción se encola y se responde 202 con el apartado actualizado de forma
//     optimista (la pantalla reemplaza la tarjeta como con una respuesta normal).
//   · Recarga tras sincronizar: usa el botón "Reintentar" (`data-dd-reintentar`, convención de componentes.md) que ya
//     escuchan la rejilla de K3 y la lista de K4.
import { envolverEnviarVenta, cuerpoDeVenta } from '/js/punto-de-venta/enviar-venta.js';
import { accionesPermitidas, aplicarAnticipo, extenderPlazo, saldo } from '/js/dominio/reglas-negocio/apartados.js';
import { dinero } from '/js/ui/formato.js';
import { avisar } from '/js/ui/toast.js';
import { TEXTOS_COLA, envolverEnvio, sesionActual } from './cola.js';

const textoPares = (n) => (Number(n) === 1 ? '1 par' : `${n} pares`);

// ───────────────────────── Punto de venta ─────────────────────────

/** Resumen de la venta para el panel de la cola: "2 pares · DD-1110 t27 ×1, DD-1045 t26 ×1 · Efectivo". */
export function resumenVenta(venta) {
  const partidas = venta.partidas ?? [];
  const pares = partidas.reduce((s, p) => s + Number(p.pares || 0), 0);
  const detalle = partidas.map((p) => `${p.sku} t${p.talla} ×${p.pares}`).join(', ');
  return [textoPares(pares), detalle, venta.formaPago].filter(Boolean).join(' · ');
}

let ventaConectada = false;
export function conectarPuntoDeVenta() {
  if (ventaConectada) return;
  ventaConectada = true;
  envolverEnviarVenta((siguiente) =>
    envolverEnvio(siguiente, 'venta', {
      operacion: (venta) => ({
        idOperacion: venta.idOperacion,
        datos: cuerpoDeVenta(venta),
        sucursalId: venta.sucursalId,
        resumen: resumenVenta(venta),
      }),
      // Lo que la pantalla de 10 espera de una venta guardada en la cola (enviar-venta.js, cabecera).
      provisional: (op, venta) => ({
        venta: { folio: op.folio, formaPago: venta.formaPago, partidas: cuerpoDeVenta(venta).partidas, sucursalId: venta.sucursalId },
        repetida: false,
        pendiente: true,
      }),
    }),
  );
}

// ───────────────────────── Apartados ─────────────────────────

const RUTA_ACCION = /^\/api\/v1\/apartados\/([^/]+)\/(confirmacion|anticipo|entrega|extension|cancelacion)$/;
const NOMBRE_ACCION = { confirmacion: 'Confirmar', anticipo: 'Anticipo', entrega: 'Entrega', extension: 'Extender plazo', cancelacion: 'Cancelar' };

/** Últimos apartados conocidos (datos de la página + respuestas de la API) para la actualización optimista. */
const apartados = new Map();
function recordar(lista) {
  for (const a of lista ?? []) if (a?.folio) apartados.set(a.folio, a);
}

/** Apartado como quedaría tras la acción (mismas reglas del dominio que el servidor). */
export function apartadoOptimista(a, accion, cuerpo, { rol, ahora = new Date() } = {}) {
  if (!a) return null;
  let nuevo = { ...a };
  try {
    if (accion === 'confirmacion') nuevo.estado = 'Confirmada';
    else if (accion === 'anticipo') nuevo = { ...nuevo, ...aplicarAnticipo(a, Number(cuerpo.monto)).cambios };
    else if (accion === 'entrega') nuevo = { ...nuevo, estado: 'Recogido', paresSeparados: false };
    else if (accion === 'extension') nuevo = { ...nuevo, ...extenderPlazo(a) };
    else if (accion === 'cancelacion') nuevo = { ...nuevo, estado: 'Cancelado', paresSeparados: false };
  } catch {
    // La regla no lo permitiría (p. ej. M-AP-07): se deja como estaba; el servidor decidirá y la cola lo mostrará.
    nuevo = { ...a };
  }
  nuevo.estadoVisible = nuevo.estado;
  nuevo.saldo = saldo(nuevo);
  // Sin "Vencer (simulación)": es una prueba que solo tiene sentido con el servidor.
  nuevo.acciones = accionesPermitidas(nuevo, rol, ahora).filter((x) => x !== 'vencerSimulado');
  nuevo.pendienteSincronizacion = true;
  return nuevo;
}

function resumenApartado(folio, accion, cuerpo) {
  const a = apartados.get(folio);
  const partes = [folio, a ? `${a.nombre} · talla ${a.talla} × ${a.pares}` : null];
  if (accion === 'anticipo') partes.push(`${dinero(Number(cuerpo.monto))} · ${cuerpo.formaPago}`);
  if (accion === 'entrega') partes.push(`saldo ${a ? dinero(saldo(a)) : ''} · ${cuerpo.formaPago}`.trim());
  return partes.filter(Boolean).join(' · ');
}

function leerCuerpo(init) {
  try {
    return typeof init?.body === 'string' ? JSON.parse(init.body) : null;
  } catch {
    return null;
  }
}

let fetchConectado = false;
export function conectarApartados() {
  if (fetchConectado) return;
  fetchConectado = true;
  const nodo = document.getElementById('dd-datos-apartados');
  if (nodo) {
    try { recordar(JSON.parse(nodo.dataset.json || '{}').apartados); } catch { /* sin datos */ }
  }
  const original = window.fetch.bind(window);

  window.fetch = async function fetchConCola(entrada, init) {
    const url = new URL(typeof entrada === 'string' || entrada instanceof URL ? entrada : entrada.url, location.href);
    const metodo = String(init?.method ?? (entrada instanceof Request ? entrada.method : 'GET')).toUpperCase();
    const coincide = metodo === 'POST' && url.origin === location.origin ? url.pathname.match(RUTA_ACCION) : null;
    const cuerpo = coincide ? leerCuerpo(init) : null;

    if (!coincide || !cuerpo?.idOperacion) {
      const r = await original(entrada, init);
      if (metodo === 'GET' && url.pathname === '/api/v1/apartados' && r.ok) r.clone().json().then((d) => recordar(d.apartados)).catch(() => {});
      return r;
    }

    const folio = decodeURIComponent(coincide[1]).toUpperCase();
    const accion = coincide[2];
    const enviar = envolverEnvio(
      async () => {
        const r = await original(entrada, init);
        if (r.ok) r.clone().json().then((d) => recordar([d.apartado])).catch(() => {});
        return r;
      },
      `apartado.${accion}`,
      {
        operacion: () => ({
          idOperacion: cuerpo.idOperacion,
          datos: { ...cuerpo, folio },
          folio,
          sucursalId: apartados.get(folio)?.sucursalId ?? sesionActual().sucursalId,
          resumen: resumenApartado(folio, accion, cuerpo),
        }),
        provisional: (op) => {
          const apartado = apartadoOptimista(apartados.get(folio), accion, cuerpo, { rol: sesionActual().rol });
          if (apartado) recordar([apartado]);
          avisar(TEXTOS_COLA.operacionSinConexion, 'advertencia');
          return new Response(JSON.stringify({ apartado, pendiente: true, idOperacion: op.idOperacion, accion: NOMBRE_ACCION[accion] }), {
            status: 202,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          });
        },
      },
    );
    return enviar();
  };
}

// ───────────────────────── Recarga tras sincronizar ─────────────────────────

/** Pide a la pantalla que recargue sus datos (K3: rejilla; K4: lista) con su propio "Reintentar". */
export function recargarPantalla() {
  for (const contenedor of document.querySelectorAll('[data-dd-pdv-rejilla], [data-dd-lista-apartados]')) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.hidden = true;
    boton.dataset.ddReintentar = '';
    contenedor.append(boton);
    boton.click();
    boton.remove();
  }
}
