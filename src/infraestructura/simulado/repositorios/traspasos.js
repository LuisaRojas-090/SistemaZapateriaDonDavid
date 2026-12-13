import { normalizarTraspaso } from '../../../dominio/entidades/traspaso.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { enLista, reemplazar } from './_util.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-traspasos.js').RepositorioTraspasos} */
export function crearRepositorioTraspasos(almacen) {
  return {
    async crear(datos) {
      return almacen.escribir((e) => {
        const traspaso = normalizarTraspaso(datos);
        if (e.traspasos.some((t) => t.folio === traspaso.folio)) throw new ErrorConflicto(`El folio ${traspaso.folio} ya existe.`);
        e.traspasos.push(traspaso);
        return traspaso;
      });
    },
    async obtener(folio) {
      return almacen.leer((e) => e.traspasos.find((t) => t.folio === folio) ?? null);
    },
    async actualizar(folio, cambios) {
      return almacen.escribir((e) => {
        const i = e.traspasos.findIndex((t) => t.folio === folio);
        if (i === -1) throw new ErrorNoEncontrado('M-GEN-09');
        return reemplazar(e.traspasos, i, normalizarTraspaso({ ...e.traspasos[i], ...cambios, folio }));
      });
    },
    async listar({ sucursalIds, estado } = {}) {
      return almacen.leer((e) =>
        e.traspasos
          .filter((t) => !sucursalIds || enLista(sucursalIds, t.origenId) || enLista(sucursalIds, t.destinoId))
          .filter((t) => !estado || t.estado === estado)
          .sort((a, b) => b.folio.localeCompare(a.folio)),
      );
    },
  };
}
