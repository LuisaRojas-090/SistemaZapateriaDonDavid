// Regla 6.21: toda operación que cambie existencias, apartados o traspasos escribe al menos un
// movimiento con quién la hizo (usuario, nombre, rol, sucursal base: "Todas" para admin).
import { normalizarMovimiento } from '../../dominio/entidades/movimiento.js';
import { reloj } from './reloj.js';

async function sucursalBaseDe(repos, usuario) {
  if (usuario.sucursalBase) return usuario.sucursalBase;
  if (usuario.rol === 'admin') return 'Todas';
  if (usuario.sucursalId === null || usuario.sucursalId === undefined) return '';
  return (await repos.sucursales.obtener(usuario.sucursalId))?.nombre ?? '';
}

/**
 * Arma y guarda un movimiento con los datos de quién lo hizo.
 * @param {import('../puertos/index.js').Repositorios} repos los de la unidad de trabajo
 * @param {{ id, usuario, nombre, rol, sucursalId?, sucursalBase? }} usuarioSesion `contexto.usuario`
 * @param {{ tipo: 'Entrada'|'Salida'|'Venta'|'Traspaso'|'Apartado', sucursalId?, destinoId?, recibe?,
 *           sku?, nombreProducto?, talla?, pares?, motivo: string, fecha?: Date|string }} datos
 * @returns {Promise<import('../../dominio/entidades/movimiento.js').Movimiento>}
 */
export async function registrarMovimiento(repos, usuarioSesion, datos) {
  const movimiento = normalizarMovimiento({
    ...datos,
    fecha: datos.fecha ?? reloj.ahora(),
    usuarioId: usuarioSesion.id,
    usuario: usuarioSesion.usuario,
    nombre: usuarioSesion.nombre,
    rol: usuarioSesion.rol,
    sucursalBase: await sucursalBaseDe(repos, usuarioSesion),
  });
  return repos.movimientos.registrar(movimiento);
}

/** Registra varios movimientos con el mismo autor (por ejemplo, uno por partida de una venta). */
export async function registrarMovimientos(repos, usuarioSesion, lista) {
  const guardados = [];
  for (const datos of lista) guardados.push(await registrarMovimiento(repos, usuarioSesion, datos));
  return guardados;
}
