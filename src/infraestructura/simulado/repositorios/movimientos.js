import { normalizarMovimiento } from '../../../dominio/entidades/movimiento.js';
import { enRangoFechas, mismo, tiempo } from './_util.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-movimientos.js').RepositorioMovimientos} */
export function crearRepositorioMovimientos(almacen) {
  return {
    async registrar(datos) {
      return almacen.escribir((e) => {
        e.secuencias.movimientos += 1;
        const movimiento = normalizarMovimiento({ ...datos, id: e.secuencias.movimientos });
        e.movimientos.push(movimiento);
        return movimiento;
      });
    },
    async listar({ sucursalId, usuarioId, tipo, desde, hasta, limite, desplazamiento = 0 } = {}) {
      return almacen.leer((e) => {
        const filtrados = e.movimientos
          .filter((m) => sucursalId === undefined || sucursalId === null || sucursalId === '' || mismo(m.sucursalId, sucursalId) || mismo(m.destinoId, sucursalId))
          .filter((m) => usuarioId === undefined || usuarioId === null || usuarioId === '' || mismo(m.usuarioId, usuarioId))
          .filter((m) => !tipo || m.tipo === tipo)
          .filter((m) => enRangoFechas(m.fecha, desde, hasta))
          .sort((a, b) => tiempo(b.fecha) - tiempo(a.fecha) || Number(b.id) - Number(a.id));
        const inicio = Math.max(Number(desplazamiento) || 0, 0);
        const elementos = limite ? filtrados.slice(inicio, inicio + limite) : filtrados.slice(inicio);
        return { elementos, total: filtrados.length };
      });
    },
    async listarAutores() {
      return almacen.leer((e) => {
        const mapa = new Map();
        for (const m of e.movimientos) if (!mapa.has(String(m.usuarioId))) mapa.set(String(m.usuarioId), { id: m.usuarioId, usuario: m.usuario, nombre: m.nombre });
        return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX'));
      });
    },
  };
}
