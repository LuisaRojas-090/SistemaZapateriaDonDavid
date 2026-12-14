// RepositorioSesiones en PostgreSQL (dueño: backend/04). Puerto: src/aplicacion/puertos/repositorio-sesiones.js.
//
// Las sesiones de express-session viven en la tabla `sesiones` (connect-pg-simple, ver
// ../almacen-sesiones.js). `sess` es el JSON de la sesión y `sess.usuario.id` el dueño
// (lo escribe abrirSesion en src/presentacion/middlewares/sesion.js, README §7).
// La usan eliminarEmpleado y restablecerContrasena (administracion/empleados.js).
import { id as aId } from '../../../dominio/entidades/_comun.js';
import { ejecutarConteo } from './_comun.js';

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @returns {import('../../../aplicacion/puertos/repositorio-sesiones.js').RepositorioSesiones}
 */
export function crearRepositorioSesiones(ejecutor) {
  return {
    /** Borra todas las sesiones del usuario (vigentes o no). @returns {Promise<number>} cuántas borró */
    async revocarDeUsuario(usuarioId) {
      const n = aId(usuarioId);
      if (n === null) return 0;
      // `->>` devuelve el id como texto ("3"), igual para ids numéricos y de texto.
      return ejecutarConteo(ejecutor, `DELETE FROM sesiones WHERE sess -> 'usuario' ->> 'id' = $1`, [String(n)]);
    },
  };
}
