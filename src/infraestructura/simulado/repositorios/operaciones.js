import { normalizarOperacionSincronizada } from '../../../dominio/entidades/operacion-sincronizada.js';
import { ErrorConflicto } from '../../../dominio/errores.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-operaciones.js').RepositorioOperaciones} */
export function crearRepositorioOperaciones(almacen) {
  const clave = (id) => String(id ?? '').toLowerCase();
  return {
    async obtener(idOperacion) {
      return almacen.leer((e) => e.operaciones.find((o) => o.idOperacion === clave(idOperacion)) ?? null);
    },
    async registrar(datos) {
      return almacen.escribir((e) => {
        const operacion = normalizarOperacionSincronizada(datos);
        if (e.operaciones.some((o) => o.idOperacion === operacion.idOperacion)) throw new ErrorConflicto('La operación ya se registró.');
        e.operaciones.push(operacion);
        return operacion;
      });
    },
  };
}
