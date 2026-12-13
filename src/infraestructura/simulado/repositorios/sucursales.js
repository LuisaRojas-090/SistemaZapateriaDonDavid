import { claveNombreSucursal, normalizarSucursal } from '../../../dominio/entidades/sucursal.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { mismo, reemplazar } from './_util.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-sucursales.js').RepositorioSucursales} */
export function crearRepositorioSucursales(almacen) {
  const nombreRepetido = (estado, nombre, exceptoId = null) =>
    estado.sucursales.some((s) => !mismo(s.id, exceptoId) && claveNombreSucursal(s.nombre) === claveNombreSucursal(nombre));
  const conflicto = () => new ErrorConflicto('M-SU-02', {}, { nombre: 'Esa sucursal ya existe.' });

  return {
    async listar({ activas } = {}) {
      return almacen.leer((e) =>
        e.sucursales
          .filter((s) => (activas ? s.activa : true))
          .sort((a, b) => Number(b.principal) - Number(a.principal) || a.nombre.localeCompare(b.nombre, 'es-MX')),
      );
    },
    async obtener(id) {
      return almacen.leer((e) => e.sucursales.find((s) => mismo(s.id, id)) ?? null);
    },
    async buscarPorNombre(nombre) {
      return almacen.leer((e) => e.sucursales.find((s) => claveNombreSucursal(s.nombre) === claveNombreSucursal(nombre)) ?? null);
    },
    async crear(datos) {
      return almacen.escribir((e) => {
        if (nombreRepetido(e, datos.nombre)) throw conflicto();
        e.secuencias.sucursales += 1;
        const sucursal = normalizarSucursal({ ...datos, id: e.secuencias.sucursales });
        e.sucursales.push(sucursal);
        return sucursal;
      });
    },
    async actualizar(id, cambios) {
      return almacen.escribir((e) => {
        const i = e.sucursales.findIndex((s) => mismo(s.id, id));
        if (i === -1) throw new ErrorNoEncontrado('M-GEN-09');
        if (cambios.nombre !== undefined && nombreRepetido(e, cambios.nombre, id)) throw conflicto();
        return reemplazar(e.sucursales, i, normalizarSucursal({ ...e.sucursales[i], ...cambios, id: e.sucursales[i].id }));
      });
    },
  };
}
