// Cola local de operaciones sin conexión (agente 13 · especificación §12).
// IndexedDB `dd-sincronizacion`: almacén `cola` (clave `idOperacion`) y `meta` (contadores de orden y folio provisional).
//
//   encolar({ idOperacion, tipo, datos, usuario, sucursalId, folio?, resumen? }) → operación guardada
//     tipo ∈ venta · apartado.confirmacion · apartado.anticipo · apartado.entrega · apartado.extension · apartado.cancelacion
//     guarda además creadaEn (ISO), orden (consecutivo del equipo) y estado "pendiente".
//   envolverEnvio(funcionEnvio, tipo, opciones?) → función con la misma firma que `funcionEnvio`:
//     intenta la petición normal; SOLO si falla por red (sin respuesta del servidor o navigator.onLine === false)
//     la encola y devuelve un resultado provisional. Los errores con respuesta (4xx, 5xx) se relanzan tal cual.
//   La cola es por usuario: listar/contar filtran por el usuario de la sesión (fijarSesion).
//
// Cada cambio emite `dd:cola-cambio` en window y en el BroadcastChannel `dd-sincronizacion` (otras pestañas).

export const NOMBRE_BD = 'dd-sincronizacion';
export const ALMACEN = 'cola';
const META = 'meta';

export const TIPOS = Object.freeze([
  'venta',
  'apartado.confirmacion',
  'apartado.anticipo',
  'apartado.entrega',
  'apartado.extension',
  'apartado.cancelacion',
]);

/** Tipo local → tipo del contrato de POST /api/v1/sincronizacion (api.md §4.9). */
export const TIPO_API = Object.freeze({
  venta: 'venta',
  'apartado.confirmacion': 'confirmacion',
  'apartado.anticipo': 'anticipo',
  'apartado.entrega': 'entrega',
  'apartado.extension': 'extension',
  'apartado.cancelacion': 'cancelacion',
});

export const NOMBRE_TIPO = Object.freeze({
  venta: 'Venta',
  'apartado.confirmacion': 'Confirmación de apartado',
  'apartado.anticipo': 'Anticipo de apartado',
  'apartado.entrega': 'Entrega de apartado',
  'apartado.extension': 'Extensión de plazo',
  'apartado.cancelacion': 'Cancelación de apartado',
});

export const ESTADOS = Object.freeze({ pendiente: 'Pendiente', enviando: 'Enviando', conflicto: 'Con conflicto' });

export const TEXTOS_COLA = Object.freeze({
  ventaSinConexion: 'Sin conexión: la venta se guardó en este equipo y se enviará al recuperar la red.',
  operacionSinConexion: 'Sin conexión: la operación se guardó en este equipo y se enviará al recuperar la red.',
});

// ───────────────────────── Sesión (la deja el indicador) ─────────────────────────

let sesion = { usuario: null, sucursalId: null, rol: null };
/** @param {{ usuario: string, sucursalId: number|string|null, rol: string }} datos */
export function fijarSesion(datos) {
  sesion = { ...sesion, ...datos };
}
export const sesionActual = () => ({ ...sesion });
const mismoUsuario = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

// ───────────────────────── IndexedDB ─────────────────────────

let promesaBd = null;
function abrir() {
  promesaBd ??= new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open(NOMBRE_BD, 1);
    peticion.onupgradeneeded = () => {
      const bd = peticion.result;
      if (!bd.objectStoreNames.contains(ALMACEN)) {
        const cola = bd.createObjectStore(ALMACEN, { keyPath: 'idOperacion' });
        cola.createIndex('usuario', 'usuario');
        cola.createIndex('orden', 'orden');
      }
      if (!bd.objectStoreNames.contains(META)) bd.createObjectStore(META);
    };
    peticion.onsuccess = () => {
      const bd = peticion.result;
      bd.onversionchange = () => { bd.close(); promesaBd = null; };
      resolver(bd);
    };
    peticion.onerror = () => { promesaBd = null; rechazar(peticion.error); };
  });
  return promesaBd;
}

const esperar = (peticion) =>
  new Promise((resolver, rechazar) => {
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => rechazar(peticion.error);
  });

/** Ejecuta `trabajo(almacenes)` en una transacción y espera a que se confirme. */
async function transaccion(modo, trabajo) {
  const bd = await abrir();
  const tx = bd.transaction([ALMACEN, META], modo);
  const fin = new Promise((resolver, rechazar) => {
    tx.oncomplete = () => resolver();
    tx.onerror = () => rechazar(tx.error);
    tx.onabort = () => rechazar(tx.error ?? new Error('Transacción cancelada'));
  });
  const resultado = await trabajo({ cola: tx.objectStore(ALMACEN), meta: tx.objectStore(META) });
  await fin;
  return resultado;
}

async function siguiente(meta, clave) {
  const n = ((await esperar(meta.get(clave))) ?? 0) + 1;
  await esperar(meta.put(n, clave));
  return n;
}

// ───────────────────────── Avisos de cambio ─────────────────────────

const canal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('dd-sincronizacion') : null;
function avisarCambio(origen = 'local') {
  window.dispatchEvent(new CustomEvent('dd:cola-cambio', { detail: { origen } }));
  if (origen === 'local') canal?.postMessage({ tipo: 'cola-cambio' });
}
canal?.addEventListener('message', (e) => {
  if (e.data?.tipo === 'cola-cambio') avisarCambio('otra-pestana');
});

// ───────────────────────── Operaciones de la cola ─────────────────────────

/**
 * Guarda una operación pendiente.
 * @param {{ idOperacion: string, tipo: string, datos: object, usuario?: string, sucursalId?: number|string, folio?: string, resumen?: string, conFolioProvisional?: boolean }} op
 * @returns {Promise<object>} la operación guardada (con `folio` = V-PEND-n si es venta)
 */
export async function encolar({ idOperacion, tipo, datos, usuario = sesion.usuario, sucursalId = sesion.sucursalId, folio = null, resumen = '' }) {
  if (!TIPOS.includes(tipo)) throw new TypeError(`Tipo de operación no válido: ${tipo}`);
  if (!idOperacion) throw new TypeError('La operación necesita idOperacion.');
  const guardada = await transaccion('readwrite', async ({ cola, meta }) => {
    const existente = await esperar(cola.get(idOperacion));
    if (existente) return existente; // mismo idOperacion: es un reintento de la misma operación
    const op = {
      idOperacion,
      tipo,
      datos: JSON.parse(JSON.stringify(datos ?? {})),
      usuario,
      sucursalId: sucursalId ?? null,
      creadaEn: new Date().toISOString(),
      orden: await siguiente(meta, 'orden'),
      estado: 'pendiente',
      error: null,
      folio: tipo === 'venta' ? `V-PEND-${await siguiente(meta, 'folioProvisional')}` : folio,
      resumen,
    };
    await esperar(cola.put(op));
    return op;
  });
  avisarCambio();
  return guardada;
}

/** Operaciones del usuario (por omisión el de la sesión), en orden de creación. */
export async function listar({ usuario = sesion.usuario, todas = false } = {}) {
  const ops = await transaccion('readonly', ({ cola }) => esperar(cola.getAll()));
  return ops.filter((o) => todas || mismoUsuario(o.usuario, usuario)).sort((a, b) => a.orden - b.orden);
}

/** @returns {Promise<{ total: number, pendientes: number, enviando: number, conflictos: number }>} */
export async function contar(opciones) {
  const ops = await listar(opciones);
  return {
    total: ops.length,
    pendientes: ops.filter((o) => o.estado === 'pendiente').length,
    enviando: ops.filter((o) => o.estado === 'enviando').length,
    conflictos: ops.filter((o) => o.estado === 'conflicto').length,
  };
}

export async function obtener(idOperacion) {
  return transaccion('readonly', ({ cola }) => esperar(cola.get(idOperacion)));
}

/** Cambia campos de varias operaciones a la vez: `cambios` = { [idOperacion]: { estado, error, … } }. */
export async function actualizarVarias(cambios) {
  await transaccion('readwrite', async ({ cola }) => {
    for (const [id, c] of Object.entries(cambios)) {
      const op = await esperar(cola.get(id));
      if (op) await esperar(cola.put({ ...op, ...c, idOperacion: op.idOperacion }));
    }
  });
  avisarCambio();
}

export const actualizar = (idOperacion, cambios) => actualizarVarias({ [idOperacion]: cambios });

/** Borra operaciones (aplicadas o descartadas). */
export async function eliminar(...ids) {
  await transaccion('readwrite', async ({ cola }) => {
    for (const id of ids.flat()) await esperar(cola.delete(id));
  });
  avisarCambio();
}

/**
 * "Reintentar" un conflicto: el servidor guardó el rechazo con ese idOperacion (reenviarlo devolvería el mismo
 * error), así que la operación vuelve a "pendiente" con un id NUEVO. Es seguro: una rechazada nunca se aplicó.
 * Conserva `orden` (sigue en su lugar de la fila) y anota `idAnterior`.
 */
export async function reintentar(idOperacion, nuevoId = nuevoIdOperacion()) {
  const op = await transaccion('readwrite', async ({ cola }) => {
    const actual = await esperar(cola.get(idOperacion));
    if (!actual) return null;
    await esperar(cola.delete(idOperacion));
    const nueva = {
      ...actual,
      idOperacion: nuevoId,
      idAnterior: idOperacion,
      datos: { ...actual.datos, ...(actual.datos?.idOperacion ? { idOperacion: nuevoId } : {}) },
      estado: 'pendiente',
      error: null,
    };
    await esperar(cola.put(nueva));
    return nueva;
  });
  avisarCambio();
  return op;
}

// ───────────────────────── Envoltorio de envío ─────────────────────────

/** UUID v4 (crypto.randomUUID solo existe en contextos seguros). */
export function nuevoIdOperacion() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * ¿El error es por red? Solo si el servidor NO respondió: ErrorApi `sin_conexion`/estado 0, TypeError de fetch,
 * o cualquier error sin estado HTTP con navigator.onLine === false. Un 4xx o 5xx (hubo respuesta) nunca lo es.
 */
export function esFallaDeRed(error) {
  const estado = Number(error?.estado ?? error?.status ?? 0);
  if (estado > 0) return false;
  if (error?.tipo === 'sin_conexion' || error instanceof TypeError) return true;
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Envuelve un envío para que, si falla por red, la operación vaya a la cola.
 * @param {(...args) => Promise<any>} funcionEnvio envío normal
 * @param {string} tipo uno de TIPOS
 * @param {{
 *   operacion?: (...args) => { idOperacion, datos, sucursalId?, folio?, resumen? },   // por omisión: args[0] es el cuerpo con idOperacion
 *   provisional?: (op, ...args) => any,                                            // resultado que se devuelve al encolar
 *   alEncolar?: (op, ...args) => void,
 * }} [opciones]
 */
export function envolverEnvio(funcionEnvio, tipo, opciones = {}) {
  if (!TIPOS.includes(tipo)) throw new TypeError(`Tipo de operación no válido: ${tipo}`);
  const operacion = opciones.operacion ?? ((cuerpo) => ({ idOperacion: cuerpo?.idOperacion, datos: cuerpo }));
  const provisional = opciones.provisional ?? ((op) => ({ pendiente: true, operacion: op }));
  return async (...args) => {
    try {
      return await funcionEnvio(...args);
    } catch (error) {
      if (!esFallaDeRed(error)) throw error;
      const datosOp = operacion(...args);
      if (!datosOp?.idOperacion) throw error; // sin idOperacion no hay idempotencia: no se encola
      const op = await encolar({ tipo, ...datosOp });
      opciones.alEncolar?.(op, ...args);
      return provisional(op, ...args);
    }
  };
}
