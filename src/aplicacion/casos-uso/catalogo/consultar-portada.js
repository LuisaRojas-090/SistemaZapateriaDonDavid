// P1 Portada: "Más vendidos" (6.13), "Sugerencias" y chips de categoría. Público (solo página, sin endpoint).
import { opcionesDeFiltro, sugerencias as elegirSugerencias } from '../../../dominio/reglas-negocio/catalogo.js';
import { aProductoCatalogo, cargarDatosPublicos, existenciasPorSku } from './_comun.js';

export const CANTIDAD_SUGERENCIAS = 4;

const tiempo = (iso) => (iso ? new Date(iso).getTime() || 0 : 0);

/**
 * @returns {Promise<{ masVendidos: object[], sugerencias: object[], categorias: { valor, conteo }[] }>}
 *   masVendidos: ProductoCatalogo[] en orden de ranking (6.13).
 *   sugerencias: 4 modelos disponibles (6.9) que no son más vendidos, más recientes primero (empate: orden del repositorio).
 *   categorias: solo las que tienen productos, con su conteo.
 */
export async function consultarPortada(contenedor, _contexto) {
  const datos = await cargarDatosPublicos(contenedor);
  const porSku = existenciasPorSku(datos.existencias);
  const catalogo = (p) => aProductoCatalogo(p, porSku.get(p.sku) ?? [], datos.activas, datos.masVendidos);

  const masVendidos = datos.masVendidos.map((sku) => datos.productos.find((p) => p.sku === sku)).filter(Boolean);
  const recientes = [...datos.productos]
    .sort((a, b) => tiempo(b.creadoEn) - tiempo(a.creadoEn))
    .map((p) => ({ ...p, existencias: porSku.get(p.sku) ?? [] }));
  const sugeridos = elegirSugerencias(recientes, datos.masVendidos, datos.sucursales, CANTIDAD_SUGERENCIAS);

  return {
    masVendidos: masVendidos.map(catalogo),
    sugerencias: sugeridos.map((p) => catalogo(datos.productos.find((x) => x.sku === p.sku))),
    categorias: opcionesDeFiltro(datos.productos).categorias,
  };
}
