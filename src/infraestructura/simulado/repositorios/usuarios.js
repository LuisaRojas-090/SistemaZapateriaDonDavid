import { normalizarUsuario } from '../../../dominio/entidades/usuario.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { mismo, reemplazar } from './_util.js';

const clave = (u) => String(u ?? '').trim().toLowerCase();

/** @returns {import('../../../aplicacion/puertos/repositorio-usuarios.js').RepositorioUsuarios} */
export function crearRepositorioUsuarios(almacen) {
  return {
    async listar({ roles, sucursalId, activo } = {}) {
      return almacen.leer((e) =>
        e.usuarios
          .filter((u) => !roles || roles.includes(u.rol))
          .filter((u) => sucursalId === undefined || mismo(u.sucursalId, sucursalId))
          .filter((u) => activo === undefined || u.activo === activo)
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')),
      );
    },
    async obtener(id) {
      return almacen.leer((e) => e.usuarios.find((u) => mismo(u.id, id)) ?? null);
    },
    async buscarPorUsuario(usuario) {
      return almacen.leer((e) => e.usuarios.find((u) => u.usuario === clave(usuario)) ?? null);
    },
    async crear(datos) {
      return almacen.escribir((e) => {
        if (e.usuarios.some((u) => u.usuario === clave(datos.usuario))) {
          throw new ErrorConflicto('M-AUT-03', {}, { usuario: 'Ese usuario ya existe. Elige otro.' });
        }
        e.secuencias.usuarios += 1;
        const usuario = normalizarUsuario({ ...datos, id: e.secuencias.usuarios });
        e.usuarios.push(usuario);
        return usuario;
      });
    },
    async actualizar(id, cambios) {
      return almacen.escribir((e) => {
        const i = e.usuarios.findIndex((u) => mismo(u.id, id));
        if (i === -1) throw new ErrorNoEncontrado('M-GEN-09');
        const actual = e.usuarios[i];
        return reemplazar(e.usuarios, i, normalizarUsuario({ ...actual, ...cambios, id: actual.id, usuario: actual.usuario }));
      });
    },
  };
}
