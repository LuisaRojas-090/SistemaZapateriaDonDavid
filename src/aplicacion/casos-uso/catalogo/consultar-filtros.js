// GET /api/v1/catalogo/filtros (api.md §4.2) y opciones del panel de filtros de P2. Público.
import { opcionesDeFiltro } from '../../../dominio/reglas-negocio/catalogo.js';
import { TALLAS_FILTRO_CATALOGO } from '../../../dominio/reglas-negocio/configuracion.js';
import { cargarDatosPublicos } from './_comun.js';

/**
 * @returns {Promise<{ marcas, categorias, generos, materiales: { valor, conteo }[], tallas: number[],
 *   sucursales: { id, nombre }[], precioMin: number, precioMax: number }>}
 *   `tallas` son las del filtro F6 (22–30); `sucursales` solo las activas (6.16), principal primero.
 */
export async function consultarFiltros(contenedor, _contexto) {
  const datos = await cargarDatosPublicos(contenedor);
  const opciones = opcionesDeFiltro(datos.productos);
  return {
    marcas: opciones.marcas,
    categorias: opciones.categorias,
    generos: opciones.generos,
    materiales: opciones.materiales,
    tallas: [...TALLAS_FILTRO_CATALOGO],
    sucursales: datos.activas.map((s) => ({ id: s.id, nombre: s.nombre })),
    precioMin: opciones.precioMin,
    precioMax: opciones.precioMax,
  };
}
