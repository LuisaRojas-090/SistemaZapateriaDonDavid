// Piezas comunes de Administración (agente 09): representaciones `Empleado` y `SucursalResumen`
// (docs/contratos/api.md §3) y búsqueda de cuentas por `usuario`.
import { NOMBRES_ROL, ROLES_PERSONAL } from '../../../dominio/entidades/usuario.js';
import { ErrorNoEncontrado } from '../../../dominio/errores.js';

export const TODAS_LAS_SUCURSALES = 'Todas las sucursales';

export const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

/** Orden de "Personal registrado": administradores, encargados y vendedores; luego por nombre. */
const ORDEN_ROL = Object.freeze({ admin: 0, encargado: 1, vendedor: 2 });

export function ordenarPersonal(lista) {
  return [...lista].sort((a, b) => (ORDEN_ROL[a.rol] ?? 9) - (ORDEN_ROL[b.rol] ?? 9) || a.nombre.localeCompare(b.nombre, 'es-MX'));
}

/**
 * Usuario del personal → `Empleado` (api.md §3). Nunca incluye `hashContrasena`.
 * @param {object} u Usuario (§5)
 * @param {object[]} sucursales
 */
export function aEmpleado(u, sucursales = []) {
  const sucursal = u.rol === 'admin' ? TODAS_LAS_SUCURSALES : (sucursales.find((s) => mismo(s.id, u.sucursalId))?.nombre ?? '');
  return {
    id: u.id,
    usuario: u.usuario,
    nombre: u.nombre,
    rol: u.rol,
    nombreRol: NOMBRES_ROL[u.rol] ?? u.rol,
    sucursalId: u.sucursalId ?? null,
    sucursal,
    activo: u.activo,
    contrasenaTemporal: u.contrasenaTemporal,
  };
}

/** Normaliza el `usuario` recibido en la ruta (se guarda en minúsculas). */
export const claveUsuario = (usuario) => String(usuario ?? '').trim().toLowerCase();

/**
 * Cuenta activa del personal por `usuario`; 404 si no existe, es cliente o ya fue eliminada.
 * @returns {Promise<object>}
 */
export async function obtenerEmpleado(repos, usuario) {
  const cuenta = await repos.usuarios.buscarPorUsuario(claveUsuario(usuario));
  if (!cuenta || !ROLES_PERSONAL.includes(cuenta.rol) || !cuenta.activo) throw new ErrorNoEncontrado('M-GEN-09');
  return cuenta;
}

/** Cuenta de cliente por `usuario`; 404 si no existe o no es cliente. */
export async function obtenerCuentaCliente(repos, usuario) {
  const cuenta = await repos.usuarios.buscarPorUsuario(claveUsuario(usuario));
  if (!cuenta || cuenta.rol !== 'cliente') throw new ErrorNoEncontrado('M-GEN-09');
  return cuenta;
}
