// Envío de una venta de mostrador (K3, agente 10) — punto de extensión para el agente 13 (cola sin conexión).
//
// ── Contrato para el agente 13 ────────────────────────────────────────────────────────────────────────────
//
//   import { enviarVenta, envolverEnviarVenta, enviarVentaAlServidor, cuerpoDeVenta, nuevoIdOperacion }
//     from '/js/punto-de-venta/enviar-venta.js';
//
//   enviarVenta(venta) → Promise<ResultadoEnvio>
//     venta = { sucursalId, formaPago, partidas: [{ sku, talla, pares }], idOperacion }   (cuerpo de POST /api/v1/ventas)
//     ResultadoEnvio = { venta, repetida: boolean, pendiente: boolean }
//       · venta      → representación `Venta` de api.md §3 (folio, total, formaPago, partidas, sucursal, registro…)
//       · repetida   → true si el servidor respondió 200 (ese idOperacion ya estaba aplicado)
//       · pendiente  → false aquí; la envoltura de 13 devuelve true cuando guarda la venta en la cola
//     Rechaza con ErrorApi (/js/ui/formularios.js): { tipo, message, campos, estado }
//       · tipo 'sin_conexion', estado 0 → la petición no llegó (fetch falló). ÚNICO caso que va a la cola (§12).
//       · 400 validacion · 401 no_autenticado/sesion_expirada · 403 sin_permiso · 404 no_encontrado
//       · 409 conflicto (M-VE-02, `campos.partidas`) · 500 interno
//
//   envolverEnviarVenta((siguiente) => async (venta) => { … }) → void
//     Reemplaza el envío que usa la pantalla por la envoltura; `siguiente` es el envío anterior (por omisión
//     `enviarVentaAlServidor`). Los módulos ES son únicos por URL, así que basta con que el script de 13 importe
//     este archivo y llame `envolverEnviarVenta` (antes o después de que cargue la pantalla).
//     Ejemplo:
//       envolverEnviarVenta((siguiente) => async (venta) => {
//         try { return await siguiente(venta); }
//         catch (e) {
//           if (e.tipo !== 'sin_conexion') throw e;
//           const folio = await encolar({ idOperacion: venta.idOperacion, tipo: 'venta', datos: cuerpoDeVenta(venta), … });
//           return { venta: { folio, total, formaPago: venta.formaPago, partidas, sucursalId: venta.sucursalId }, repetida: false, pendiente: true };
//         }
//       });
//
//   Lo que hace la pantalla con el resultado:
//     · pendiente = false → "Venta realizada. Folio V-000123 · $X · <forma de pago>", toast, ticket vacío y
//       recarga de existencias desde el servidor.
//     · pendiente = true  → aviso ámbar "Sin conexión: la venta se guardó en este equipo y se enviará al
//       recuperar la red." (con el folio provisional si viene), ticket vacío y descuento optimista de las
//       existencias mostradas (no recarga: no hay red). Para el total del aviso usa `venta.total` si viene; si
//       no, el total que calculó la pantalla.
//     · En ambos casos emite en `document` el evento `dd:venta-registrada` con
//       `detail = { venta, pendiente, repetida, idOperacion }`.
//     · ErrorApi 4xx → la pantalla genera un idOperacion NUEVO en el siguiente intento (el rechazo ya quedó
//       guardado con el anterior). Sin conexión o 5xx → conserva el mismo idOperacion para reintentar sin duplicar.
//     · El ticket NUNCA se vacía ante un error.
//
//   Precios: el cuerpo solo lleva SKU, talla y pares (cuerpoDeVenta quita cualquier otro campo). El servidor toma
//   el precio vigente y asigna el folio definitivo (6.18).
// ──────────────────────────────────────────────────────────────────────────────────────────────────────────
import { ErrorApi } from '/js/ui/formularios.js';
import { mensaje } from '/js/dominio/mensajes.js';

export const URL_VENTAS = '/api/v1/ventas';

/** UUID v4 (idOperacion). `crypto.randomUUID` solo existe en contextos seguros; si falta, se arma a mano. */
export function nuevoIdOperacion() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Cuerpo exacto de POST /api/v1/ventas (F13): sin precios ni datos de pantalla. */
export function cuerpoDeVenta(venta) {
  return {
    sucursalId: venta.sucursalId,
    formaPago: venta.formaPago,
    partidas: (venta.partidas ?? []).map((p) => ({ sku: p.sku, talla: Number(p.talla), pares: Number(p.pares) })),
    idOperacion: venta.idOperacion,
  };
}

/**
 * Envío directo al servidor (sin cola).
 * @param {{ sucursalId, formaPago, partidas: { sku, talla, pares }[], idOperacion: string }} venta
 * @returns {Promise<{ venta: object, repetida: boolean, pendiente: false }>}
 * @throws {ErrorApi}
 */
export async function enviarVentaAlServidor(venta) {
  let respuesta;
  try {
    respuesta = await fetch(URL_VENTAS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(cuerpoDeVenta(venta)),
    });
  } catch {
    throw new ErrorApi({ tipo: 'sin_conexion', mensaje: mensaje('M-GEN-05') }, 0);
  }
  let datos = null;
  try { datos = await respuesta.json(); } catch { /* cuerpo vacío o no JSON */ }
  if (!respuesta.ok) throw new ErrorApi(datos?.error ?? {}, respuesta.status);
  if (!datos?.venta) throw new ErrorApi({}, respuesta.status);
  return { venta: datos.venta, repetida: respuesta.status === 200, pendiente: false };
}

let envioActual = enviarVentaAlServidor;

/**
 * Envuelve el envío (agente 13).
 * @param {(siguiente: typeof enviarVentaAlServidor) => (venta: object) => Promise<object>} envoltura
 */
export function envolverEnviarVenta(envoltura) {
  const siguiente = envioActual;
  const nuevo = envoltura(siguiente);
  if (typeof nuevo !== 'function') throw new TypeError('La envoltura debe devolver una función (venta) => Promise.');
  envioActual = nuevo;
}

/**
 * Envía una venta con el envío vigente (directo o envuelto por 13). Es la función que usa la pantalla.
 * @param {{ sucursalId, formaPago, partidas: { sku, talla, pares }[], idOperacion: string }} venta
 * @returns {Promise<{ venta: object, repetida: boolean, pendiente: boolean }>}
 * @throws {ErrorApi}
 */
export function enviarVenta(venta) {
  return envioActual(venta);
}
