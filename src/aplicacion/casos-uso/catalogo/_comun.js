// Piezas comunes de los casos de uso del catálogo público (agente 06).
// Arman la representación pública ProductoCatalogo de docs/contratos/api.md §3:
//   Producto (§5) + masVendido + disponible (6.9) + sucursales: ExistenciaSucursal[] (solo activas con al menos un par).
// Nunca incluyen sucursales inactivas (6.16).
import { masVendidos as calcularMasVendidos } from '../../../dominio/reglas-negocio/catalogo.js';
import { DIAS_MAS_VENDIDOS } from '../../../dominio/reglas-negocio/configuracion.js';
import { claveNombreSucursal } from '../../../dominio/entidades/sucursal.js';

const DIA_MS = 24 * 60 * 60 * 1000;
const mismo = (a, b) => String(a) === String(b);

/**
 * Lee de los repositorios todo lo que necesita el catálogo público.
 * @param {import('../../puertos/index.js').Contenedor} contenedor
 * @returns {Promise<{ sucursales: object[], activas: object[], productos: object[], existencias: object[], masVendidos: string[], ahora: Date }>}
 */
export async function cargarDatosPublicos(contenedor) {
  const { repos, reloj } = contenedor;
  const ahora = reloj.ahora();
  const desde = new Date(ahora.getTime() - DIAS_MAS_VENDIDOS * DIA_MS).toISOString();
  const [sucursales, productos, existencias, ventas] = await Promise.all([
    repos.sucursales.listar(),
    repos.productos.listar(),
    repos.existencias.listar({ conPares: true }),
    repos.ventas.listar({ desde }),
  ]);
  const activas = sucursales.filter((s) => s.activa);
  // 6.13: los 3 de los últimos 30 días (todas las sucursales), completados con masVendidoSemilla.
  const masVendidos = calcularMasVendidos(ventas, productos, ahora).map((p) => p.sku);
  return { sucursales, activas, productos, existencias, masVendidos, ahora };
}

/**
 * ExistenciaSucursal[] del modelo: solo sucursales activas con al menos un par, en el orden de `activas`
 * (principal primero). `tallas` solo lleva las tallas con pares.
 */
export function existenciasPublicas(existenciasDelModelo, activas) {
  const resultado = [];
  for (const s of activas) {
    const tallas = existenciasDelModelo
      .filter((e) => mismo(e.sucursalId, s.id) && e.pares > 0)
      .map((e) => ({ talla: e.talla, pares: e.pares }))
      .sort((a, b) => a.talla - b.talla);
    const pares = tallas.reduce((suma, t) => suma + t.pares, 0);
    if (pares > 0) resultado.push({ sucursalId: s.id, nombre: s.nombre, activa: true, pares, tallas });
  }
  return resultado;
}

/** Producto (§5) → ProductoCatalogo (api.md §3). */
export function aProductoCatalogo(producto, existenciasDelModelo, activas, masVendidosSkus) {
  const sucursales = existenciasPublicas(existenciasDelModelo, activas);
  return {
    ...producto,
    tallas: [...producto.tallas],
    fotos: [...producto.fotos],
    masVendido: masVendidosSkus.includes(producto.sku),
    disponible: sucursales.length > 0, // 6.9
    sucursales,
  };
}

/** Agrupa las existencias por SKU. */
export function existenciasPorSku(existencias) {
  const mapa = new Map();
  for (const e of existencias) {
    if (!mapa.has(e.sku)) mapa.set(e.sku, []);
    mapa.get(e.sku).push(e);
  }
  return mapa;
}

/**
 * Busca una sucursal por id o por nombre (sin distinguir mayúsculas ni espacios extra).
 * Los enlaces del catálogo llevan el **nombre** (`?suc=Her-Vaz`); la API también acepta el id.
 * @returns {object|null}
 */
export function resolverSucursal(sucursales, valor) {
  if (valor === undefined || valor === null || String(valor).trim() === '') return null;
  const texto = String(valor).trim();
  return (
    sucursales.find((s) => mismo(s.id, texto)) ??
    sucursales.find((s) => claveNombreSucursal(s.nombre) === claveNombreSucursal(texto)) ??
    null
  );
}

/** Varias sucursales (ids o nombres) → sucursales activas encontradas, sin repetir. Las demás se ignoran (D-18.2). */
export function resolverSucursalesActivas(activas, valores = []) {
  const encontradas = [];
  for (const v of valores) {
    const s = resolverSucursal(activas, v);
    if (s && !encontradas.includes(s)) encontradas.push(s);
  }
  return encontradas;
}
