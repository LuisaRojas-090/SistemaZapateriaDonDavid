import { normalizarAnticipo } from '../../../dominio/entidades/anticipo.js';
import { enLista, enRangoFechas, masRecientePrimero } from './_util.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-anticipos.js').RepositorioAnticipos} */
export function crearRepositorioAnticipos(almacen) {
  return {
    async crear(datos) {
      return almacen.escribir((e) => {
        e.secuencias.anticipos += 1;
        const anticipo = normalizarAnticipo({ ...datos, id: e.secuencias.anticipos });
        e.anticipos.push(anticipo);
        return anticipo;
      });
    },
    async listar({ desde, hasta, sucursalIds, apartadoFolio } = {}) {
      return almacen.leer((e) =>
        e.anticipos
          .filter((a) => enRangoFechas(a.fecha, desde, hasta) && enLista(sucursalIds, a.sucursalId))
          .filter((a) => !apartadoFolio || a.apartadoFolio === apartadoFolio)
          .sort(masRecientePrimero('fecha', 'id')),
      );
    },
  };
}
