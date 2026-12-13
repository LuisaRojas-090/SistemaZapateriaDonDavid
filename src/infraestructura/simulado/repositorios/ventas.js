import { normalizarVenta } from '../../../dominio/entidades/venta.js';
import { ErrorConflicto } from '../../../dominio/errores.js';
import { enLista, enRangoFechas, masRecientePrimero } from './_util.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-ventas.js').RepositorioVentas} */
export function crearRepositorioVentas(almacen) {
  return {
    async crear(datos) {
      return almacen.escribir((e) => {
        const venta = normalizarVenta(datos);
        if (e.ventas.some((v) => v.folio === venta.folio)) throw new ErrorConflicto(`El folio ${venta.folio} ya existe.`);
        if (venta.idOperacion && e.ventas.some((v) => v.idOperacion === venta.idOperacion)) {
          throw new ErrorConflicto('La operación ya se registró.');
        }
        e.ventas.push(venta);
        return venta;
      });
    },
    async obtener(folio) {
      return almacen.leer((e) => e.ventas.find((v) => v.folio === folio) ?? null);
    },
    async buscarPorIdOperacion(idOperacion) {
      return almacen.leer((e) => e.ventas.find((v) => v.idOperacion && v.idOperacion === idOperacion) ?? null);
    },
    async listar({ desde, hasta, sucursalIds, origen } = {}) {
      return almacen.leer((e) =>
        e.ventas
          .filter((v) => enRangoFechas(v.fecha, desde, hasta) && enLista(sucursalIds, v.sucursalId))
          .filter((v) => !origen || v.origen === origen)
          .sort(masRecientePrimero('fecha', 'folio')),
      );
    },
  };
}
