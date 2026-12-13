import { normalizarApartado } from '../../../dominio/entidades/apartado.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { enLista, masRecientePrimero, mismo, reemplazar } from './_util.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-apartados.js').RepositorioApartados} */
export function crearRepositorioApartados(almacen) {
  return {
    async crear(datos) {
      return almacen.escribir((e) => {
        const apartado = normalizarApartado(datos);
        if (e.apartados.some((a) => a.folio === apartado.folio)) throw new ErrorConflicto(`El folio ${apartado.folio} ya existe.`);
        e.apartados.push(apartado);
        return apartado;
      });
    },
    async obtener(folio) {
      return almacen.leer((e) => e.apartados.find((a) => a.folio === folio) ?? null);
    },
    async actualizar(folio, cambios) {
      return almacen.escribir((e) => {
        const i = e.apartados.findIndex((a) => a.folio === folio);
        if (i === -1) throw new ErrorNoEncontrado('M-GEN-09');
        return reemplazar(e.apartados, i, normalizarApartado({ ...e.apartados[i], ...cambios, folio }));
      });
    },
    async listar({ clienteId, sucursalIds, estados } = {}) {
      return almacen.leer((e) =>
        e.apartados
          .filter((a) => clienteId === undefined || mismo(a.clienteId, clienteId))
          .filter((a) => enLista(sucursalIds, a.sucursalId))
          .filter((a) => !estados || estados.includes(a.estado))
          .sort(masRecientePrimero('fechaSolicitud', 'folio')),
      );
    },
  };
}
