// Reglas 6.9, 6.12, 6.14–6.17: existencias, disponibilidad, matriz de tallas y fotos.
import { CONFIGURACION } from './configuracion.js';
import { mensaje } from '../mensajes.js';
import { MOTIVOS } from '../entidades/movimiento.js';
import { ErrorConflicto } from '../errores.js';

const mismo = (a, b) => String(a) === String(b);
const clave = (sucursalId, talla) => `${sucursalId}|${Number(talla)}`;

/** Suma de pares por sucursal: `{ [sucursalId]: pares }`. */
export function paresPorSucursal(existencias) {
  const total = {};
  for (const e of existencias) total[e.sucursalId] = (total[e.sucursalId] ?? 0) + e.pares;
  return total;
}

export function totalPares(existencias) {
  return existencias.reduce((s, e) => s + e.pares, 0);
}

/** Todas las tallas del modelo: las registradas en el producto y las de cualquier existencia. */
export function tallasDelModelo(producto, existencias = []) {
  const tallas = new Set([...(producto?.tallas ?? []), ...existencias.map((e) => Number(e.talla))]);
  return [...tallas].sort((a, b) => a - b);
}

/** Tallas con al menos un par en una sucursal. */
export function tallasDisponibles(existencias, sucursalId) {
  return [...new Set(existencias.filter((e) => mismo(e.sucursalId, sucursalId) && e.pares > 0).map((e) => e.talla))].sort(
    (a, b) => a - b,
  );
}

/** Pares de una talla en una sucursal (0 si no hay fila). */
export function existenciaDe(existencias, sucursalId, talla) {
  return existencias.find((e) => mismo(e.sucursalId, sucursalId) && Number(e.talla) === Number(talla))?.pares ?? 0;
}

export function sucursalesActivas(sucursales) {
  return sucursales.filter((s) => s.activa);
}

/** 6.9 / 6.16 Sucursales activas con al menos un par del modelo. */
export function sucursalesConExistencia(existencias, sucursales) {
  const porSucursal = paresPorSucursal(existencias);
  return sucursalesActivas(sucursales).filter((s) => (porSucursal[s.id] ?? 0) > 0);
}

/** 6.9 "Disponible" si alguna sucursal activa tiene al menos un par; si no, "Agotado". */
export function disponibleEnSucursalesActivas(existencias, sucursales) {
  return sucursalesConExistencia(existencias, sucursales).length > 0;
}

/**
 * 6.12 Stock crítico: modelo en una sucursal con 1 a 3 pares en total.
 * @returns {{ sku: string, sucursalId: any, pares: number }[]}
 */
export function stockCritico(existencias, maximo = CONFIGURACION.stockCriticoMaxPares) {
  const grupos = new Map();
  for (const e of existencias) {
    const k = `${e.sku}|${e.sucursalId}`;
    const g = grupos.get(k) ?? { sku: e.sku, sucursalId: e.sucursalId, pares: 0 };
    g.pares += e.pares;
    grupos.set(k, g);
  }
  return [...grupos.values()].filter((g) => g.pares >= 1 && g.pares <= maximo);
}

/**
 * 6.14 Diferencias por (sucursal, talla) entre dos listas de existencias de un modelo.
 * @returns {{ sucursalId, talla, antes, despues, diferencia, tipo: 'Entrada'|'Salida' }[]}
 */
export function diferenciasDeExistencias(antes, despues) {
  const mapaAntes = new Map(antes.map((e) => [clave(e.sucursalId, e.talla), e]));
  const mapaDespues = new Map(despues.map((e) => [clave(e.sucursalId, e.talla), e]));
  const claves = new Set([...mapaAntes.keys(), ...mapaDespues.keys()]);
  const cambios = [];
  for (const k of claves) {
    const a = mapaAntes.get(k);
    const d = mapaDespues.get(k);
    const base = a ?? d;
    const pa = a?.pares ?? 0;
    const pd = d?.pares ?? 0;
    if (pa === pd) continue;
    cambios.push({
      sucursalId: base.sucursalId,
      talla: Number(base.talla),
      antes: pa,
      despues: pd,
      diferencia: pd - pa,
      tipo: pd > pa ? 'Entrada' : 'Salida',
    });
  }
  return cambios.sort((x, y) => String(x.sucursalId).localeCompare(String(y.sucursalId)) || x.talla - y.talla);
}

/**
 * F5 Valida la matriz "Existencias por talla y sucursal" (M-PR-01 a M-PR-08).
 * @param {{ talla: any, pares: Record<string, any> }[]} filas
 * @param {{ id: any, nombre: string }[]} sucursalesMarcadas
 * @returns {{ valido: boolean, errores: string[], existencias: { sucursalId, talla, pares }[] }}
 */
export function validarMatrizExistencias(filas = [], sucursalesMarcadas = []) {
  const errores = [];
  const agregar = (codigo, datos) => {
    const texto = mensaje(codigo, datos);
    if (!errores.includes(texto)) errores.push(texto);
  };
  if (sucursalesMarcadas.length === 0) agregar('M-PR-05');
  if (filas.length === 0) agregar('M-PR-04');

  const vistas = new Set();
  const totalPorSucursal = Object.fromEntries(sucursalesMarcadas.map((s) => [s.id, 0]));
  const existencias = [];

  for (const fila of filas) {
    const textoTalla = String(fila.talla ?? '').trim();
    const talla = Number(textoTalla);
    const tallaValida =
      textoTalla !== '' && Number.isInteger(talla) && talla >= CONFIGURACION.tallaMin && talla <= CONFIGURACION.tallaMax;
    if (!tallaValida) {
      agregar('M-PR-01');
      continue;
    }
    if (vistas.has(talla)) {
      agregar('M-PR-02', { t: talla });
      continue;
    }
    vistas.add(talla);

    let totalFila = 0;
    let filaValida = true;
    for (const sucursal of sucursalesMarcadas) {
      const crudo = fila.pares?.[sucursal.id];
      const textoPares = crudo === undefined || crudo === null ? '' : String(crudo).trim();
      const pares = textoPares === '' ? 0 : Number(textoPares);
      if (!Number.isInteger(pares) || pares < 0 || pares > 999) {
        agregar('M-PR-08', { t: talla, sucursal: sucursal.nombre });
        filaValida = false;
        continue;
      }
      totalFila += pares;
      totalPorSucursal[sucursal.id] += pares;
      if (pares > 0) existencias.push({ sucursalId: sucursal.id, talla, pares });
    }
    if (filaValida && totalFila === 0) agregar('M-PR-03', { t: talla });
  }

  // M-PR-06 solo se evalúa si las filas son válidas (con filas erróneas los totales no son confiables).
  const filasValidas = errores.length === 0;
  for (const sucursal of sucursalesMarcadas) {
    if (filasValidas && totalPorSucursal[sucursal.id] === 0) agregar('M-PR-06', { sucursal: sucursal.nombre });
  }
  return { valido: errores.length === 0, errores, existencias };
}

/**
 * 6.14 Existencias finales y movimientos de un alta (suma) o una edición (reemplazo).
 * Solo toca las sucursales manejables por el usuario.
 * @param {{ actuales: object[], capturadas: object[], sucursalesMarcadas: any[], sucursalesManejables: any[], modo: 'alta'|'edicion' }} p
 * @returns {{ existencias: { sucursalId, talla, pares }[], movimientos: object[] }}
 */
export function existenciasResultantes({ actuales, capturadas, sucursalesMarcadas, sucursalesManejables, modo }) {
  const manejable = (id) => sucursalesManejables.some((m) => mismo(m, id));
  const marcada = (id) => sucursalesMarcadas.some((m) => mismo(m, id));
  const antes = actuales.filter((e) => manejable(e.sucursalId)).map((e) => ({ ...e }));
  const final = new Map(antes.map((e) => [clave(e.sucursalId, e.talla), { sucursalId: e.sucursalId, talla: e.talla, pares: e.pares }]));
  const motivoDe = new Map();

  if (modo === 'alta') {
    for (const c of capturadas.filter((x) => manejable(x.sucursalId))) {
      const k = clave(c.sucursalId, c.talla);
      const previo = final.get(k)?.pares ?? 0;
      final.set(k, { sucursalId: c.sucursalId, talla: Number(c.talla), pares: previo + c.pares });
      motivoDe.set(k, MOTIVOS.alta);
    }
  } else {
    // Reemplazo: todo lo manejable parte de 0; las desmarcadas quedan en 0 (baja en sucursal).
    for (const [k, e] of final) {
      e.pares = 0;
      motivoDe.set(k, marcada(e.sucursalId) ? MOTIVOS.ajusteEdicion : MOTIVOS.bajaEnSucursal);
    }
    for (const c of capturadas.filter((x) => manejable(x.sucursalId) && marcada(x.sucursalId))) {
      const k = clave(c.sucursalId, c.talla);
      final.set(k, { sucursalId: c.sucursalId, talla: Number(c.talla), pares: c.pares });
      motivoDe.set(k, MOTIVOS.ajusteEdicion);
    }
  }

  const existencias = [...final.values()];
  const movimientos = diferenciasDeExistencias(antes, existencias).map((d) => ({
    ...d,
    motivo: motivoDe.get(clave(d.sucursalId, d.talla)) ?? MOTIVOS.ajusteEdicion,
  }));
  return { existencias, movimientos };
}

/** 6.15 Baja de producto: pone en 0 las sucursales manejables. */
export function bajaDeProducto(actuales, sucursalesManejables) {
  const antes = actuales.filter((e) => sucursalesManejables.some((m) => mismo(m, e.sucursalId)));
  const existencias = antes.map((e) => ({ sucursalId: e.sucursalId, talla: e.talla, pares: 0 }));
  const movimientos = diferenciasDeExistencias(antes, existencias).map((d) => ({ ...d, motivo: MOTIVOS.bajaProducto }));
  return { existencias, movimientos };
}

/** 6.16 La sucursal principal no se puede desactivar. */
export function validarCambioActiva(sucursal, activa) {
  if (sucursal.principal && activa === false) throw new ErrorConflicto('M-SU-03');
}

/** 6.17 Fotos de producto. */
export const FOTOS = Object.freeze({
  maximo: 4,
  tiposPermitidos: Object.freeze(['image/jpeg', 'image/png', 'image/webp']),
  bytesMaximos: 2 * 1024 * 1024,
  ladoMaximo: 800,
  calidadJpeg: 0.8,
});

/** @returns {string|null} 'M-PR-09' si la foto no cumple, null si es válida */
export function validarFoto({ tipoMime, tamano }) {
  if (!FOTOS.tiposPermitidos.includes(tipoMime)) return 'M-PR-09';
  if (!Number.isFinite(tamano) || tamano <= 0 || tamano > FOTOS.bytesMaximos) return 'M-PR-09';
  return null;
}
