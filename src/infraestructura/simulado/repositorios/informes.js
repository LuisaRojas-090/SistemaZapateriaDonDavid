// Consultas agregadas calculadas con las funciones del dominio (el modo PostgreSQL usa SQL).
import * as informes from '../../../dominio/reglas-negocio/informes.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-informes.js').RepositorioInformes} */
export function crearRepositorioInformes(almacen) {
  const filtro = ({ desde = null, hasta = null, sucursalIds = null } = {}) => ({ desde, hasta, sucursalIds });
  return {
    async totalesVentas(f) {
      return almacen.leer((e) => informes.totalesVentas(informes.filtrarPorPeriodo(e.ventas, filtro(f))));
    },
    async rankingProductos({ limite = 10, ...f } = {}) {
      return almacen.leer((e) => informes.rankingProductos(informes.filtrarPorPeriodo(e.ventas, filtro(f)), e.productos, limite));
    },
    async corteDeCaja(f) {
      return almacen.leer((e) =>
        informes.corteDeCaja(informes.filtrarPorPeriodo(e.ventas, filtro(f)), informes.filtrarPorPeriodo(e.anticipos, filtro(f))),
      );
    },
    async paresEnApartado({ sucursalIds = null, ahora } = {}) {
      return almacen.leer((e) => informes.paresEnApartado(e.apartados, ahora ?? new Date(), sucursalIds));
    },
    async stockCritico({ sucursalIds = null } = {}) {
      return almacen.leer((e) => informes.stockCriticoDetallado(e.existencias, e.productos, sucursalIds));
    },
  };
}
