import { normalizarCliente } from '../../../dominio/entidades/cliente.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { mismo, reemplazar } from './_util.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-clientes.js').RepositorioClientes} */
export function crearRepositorioClientes(almacen) {
  return {
    async listar() {
      return almacen.leer((e) => [...e.clientes]);
    },
    async obtener(usuarioId) {
      return almacen.leer((e) => e.clientes.find((c) => mismo(c.usuarioId, usuarioId)) ?? null);
    },
    async crear(datos) {
      return almacen.escribir((e) => {
        if (!e.usuarios.some((u) => mismo(u.id, datos.usuarioId))) throw new ErrorNoEncontrado('M-GEN-09');
        if (e.clientes.some((c) => mismo(c.usuarioId, datos.usuarioId))) throw new ErrorConflicto('M-AUT-03');
        const cliente = normalizarCliente(datos);
        e.clientes.push(cliente);
        return cliente;
      });
    },
    async actualizar(usuarioId, cambios) {
      return almacen.escribir((e) => {
        const i = e.clientes.findIndex((c) => mismo(c.usuarioId, usuarioId));
        if (i === -1) throw new ErrorNoEncontrado('M-GEN-09');
        return reemplazar(e.clientes, i, normalizarCliente({ ...e.clientes[i], ...cambios, usuarioId: e.clientes[i].usuarioId }));
      });
    },
  };
}
