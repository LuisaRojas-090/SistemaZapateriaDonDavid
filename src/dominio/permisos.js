// Matriz de permisos de las secciones 4.1 y 4.2 como datos. Los casos de uso la validan
// en el servidor aunque la interfaz oculte el botón.
import { NOMBRES_ROL, ROLES_PERSONAL } from './entidades/usuario.js';
import { ErrorSinPermiso } from './errores.js';

const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

/**
 * Pantallas del panel en el orden del menú (4.1). `alcance` describe qué datos ve cada rol.
 * @type {ReadonlyArray<{ clave: string, titulo: string, ruta: string, icono: string, roles: string[], alcance: Record<string,string> }>}
 */
export const PANTALLAS = Object.freeze(
  [
    { clave: 'informes', titulo: 'Informes', ruta: '/panel/informes', icono: 'bar_chart', roles: ['admin', 'encargado'], alcance: { admin: 'todas', encargado: 'su-sucursal' } },
    { clave: 'inventario', titulo: 'Inventario', ruta: '/panel/inventario', icono: 'inventory_2', roles: ['admin', 'encargado'], alcance: { admin: 'todas', encargado: 'su-sucursal' } },
    { clave: 'punto-de-venta', titulo: 'Punto de venta', ruta: '/panel/punto-de-venta', icono: 'point_of_sale', roles: ['admin', 'encargado', 'vendedor'], alcance: { admin: 'elige', encargado: 'su-sucursal', vendedor: 'su-sucursal' } },
    { clave: 'apartados', titulo: 'Apartados', ruta: '/panel/apartados', icono: 'bookmark_added', roles: ['admin', 'encargado', 'vendedor'], alcance: { admin: 'todas', encargado: 'su-sucursal', vendedor: 'su-sucursal' } },
    { clave: 'movimientos', titulo: 'Movimientos', ruta: '/panel/movimientos', icono: 'history', roles: ['admin', 'encargado', 'vendedor'], alcance: { admin: 'todas', encargado: 'todas-lectura', vendedor: 'todas-lectura' } },
    { clave: 'traspasos', titulo: 'Traspasos', ruta: '/panel/traspasos', icono: 'local_shipping', roles: ['admin', 'encargado', 'vendedor'], alcance: { admin: 'todas', encargado: 'todas', vendedor: 'todas' } },
    { clave: 'clientes', titulo: 'Clientes', ruta: '/panel/clientes', icono: 'group', roles: ['admin'], alcance: { admin: 'todas' } },
    { clave: 'empleados', titulo: 'Empleados', ruta: '/panel/empleados', icono: 'badge', roles: ['admin'], alcance: { admin: 'todas' } },
    { clave: 'sucursales', titulo: 'Sucursales', ruta: '/panel/sucursales', icono: 'store', roles: ['admin'], alcance: { admin: 'todas' } },
  ].map((p) => Object.freeze({ ...p, roles: Object.freeze(p.roles), alcance: Object.freeze(p.alcance) })),
);

const soloPersonal = ['admin', 'encargado', 'vendedor'];

/**
 * Acciones de la 4.2. `condicion(contexto)` se evalúa solo si el rol está en `roles`.
 * Contexto admitido: { sucursalTrabajoId, sucursalId, origenId, destinoId, bloqueado, produccion }.
 */
export const ACCIONES = Object.freeze({
  'fotos.gestionar': { roles: ['admin'], descripcion: 'Subir o quitar fotos de producto' },
  'productos.gestionar': {
    roles: ['admin', 'encargado'],
    descripcion: 'Alta, edición y baja de productos y existencias',
    // admin: todas las sucursales; encargado: solo su sucursal de trabajo
    condicion: (c, rol) => rol === 'admin' || c.sucursalId === undefined || mismo(c.sucursalId, c.sucursalTrabajoId),
  },
  'ventas.crear': {
    roles: soloPersonal,
    descripcion: 'Vender en mostrador',
    condicion: (c, rol) => rol === 'admin' || c.sucursalId === undefined || mismo(c.sucursalId, c.sucursalTrabajoId),
  },
  'apartados.operar': { roles: soloPersonal, descripcion: 'Confirmar apartado, recibir anticipo, entregar' },
  'apartados.extender': { roles: ['admin', 'encargado'], descripcion: 'Extender plazo' },
  'apartados.cancelar': { roles: ['admin', 'encargado'], descripcion: 'Cancelar apartado' },
  'apartados.vencerSimulado': {
    roles: ['admin', 'encargado'],
    descripcion: 'Simular vencimiento (solo fuera de producción)',
    condicion: (c) => !c.produccion,
  },
  'traspasos.enviar': {
    roles: soloPersonal,
    descripcion: 'Enviar traspaso',
    condicion: (c, rol) => rol === 'admin' || c.origenId === undefined || mismo(c.origenId, c.sucursalTrabajoId),
  },
  'traspasos.recibir': {
    roles: soloPersonal,
    descripcion: 'Confirmar recepción de traspaso',
    condicion: (c, rol) => rol === 'admin' || mismo(c.destinoId, c.sucursalTrabajoId),
  },
  'traspasos.cancelar': {
    roles: soloPersonal,
    descripcion: 'Cancelar traspaso en tránsito',
    condicion: (c, rol) => rol === 'admin' || mismo(c.origenId, c.sucursalTrabajoId),
  },
  'sucursales.gestionar': { roles: ['admin'], descripcion: 'Crear, activar y desactivar sucursales' },
  'empleados.gestionar': { roles: ['admin'], descripcion: 'Crear, reasignar y eliminar empleados; contraseñas temporales' },
  'clientes.gestionar': { roles: ['admin'], descripcion: 'Desbloquear clientes; contraseña temporal de cliente' },
  'sucursalTrabajo.cambiar': { roles: ['encargado', 'vendedor'], descripcion: 'Cambiar "Trabajando en"' },
  'apartados.crear': { roles: ['cliente'], descripcion: 'Apartar', condicion: (c) => !c.bloqueado },
  'empleados.listarDeSucursal': { roles: soloPersonal, descripcion: 'Ver empleados de una sucursal (F9, solo nombre y rol)' },
});

export function puedeVerPantalla(rol, pantalla) {
  const p = PANTALLAS.find((x) => x.clave === pantalla || x.ruta === pantalla);
  return Boolean(p && p.roles.includes(rol));
}

export function pantallasDelRol(rol) {
  return PANTALLAS.filter((p) => p.roles.includes(rol));
}

/**
 * @param {string} rol
 * @param {string} accion clave de ACCIONES
 * @param {object} [contexto]
 */
export function puede(rol, accion, contexto = {}) {
  const definicion = ACCIONES[accion];
  if (!definicion || !definicion.roles.includes(rol)) return false;
  return definicion.condicion ? Boolean(definicion.condicion(contexto, rol)) : true;
}

/** @throws {ErrorSinPermiso} M-PERM-01 */
export function exigir(rol, accion, contexto = {}) {
  if (!puede(rol, accion, contexto)) throw new ErrorSinPermiso('M-PERM-01', { rol, accion });
}

/** @throws {ErrorSinPermiso} con `datos.pantalla` y `datos.rol` para la vista "Acceso denegado" */
export function exigirPantalla(rol, pantalla) {
  if (!puedeVerPantalla(rol, pantalla)) {
    const p = PANTALLAS.find((x) => x.clave === pantalla || x.ruta === pantalla);
    throw new ErrorSinPermiso('M-PERM-01', { rol, nombreRol: NOMBRES_ROL[rol] ?? rol, pantalla: p?.titulo ?? pantalla });
  }
}

/** Ruta interna segura para `siguiente` (empieza con una sola `/`). */
export function rutaSiguienteSegura(siguiente) {
  if (typeof siguiente !== 'string') return null;
  if (!siguiente.startsWith('/') || siguiente.startsWith('//') || siguiente.startsWith('/\\')) return null;
  return siguiente;
}

/** Pantalla inicial (sección 4). Para clientes respeta `siguiente` si es interna. */
export function pantallaInicial(rol, siguiente = null) {
  if (rol === 'admin' || rol === 'encargado') return '/panel/informes';
  if (rol === 'vendedor') return '/panel/punto-de-venta';
  return rutaSiguienteSegura(siguiente) ?? '/catalogo';
}

/**
 * 6.10 Sucursales cuyos datos ve el usuario en las pantallas "su sucursal":
 * admin → todas; encargado y vendedor → su sucursal de trabajo.
 * @param {{ rol: string }} usuario
 * @param {object|any|null} sucursalTrabajo sucursal o su id
 * @param {object[]} sucursales
 */
export function sucursalesVisibles(usuario, sucursalTrabajo, sucursales) {
  if (usuario?.rol === 'admin') return [...sucursales];
  if (!ROLES_PERSONAL.includes(usuario?.rol)) return [];
  const idTrabajo = sucursalTrabajo?.id ?? sucursalTrabajo;
  return sucursales.filter((s) => mismo(s.id, idTrabajo));
}

/** 6.10 Opciones de "Trabajando en": sucursales activas más la actual. */
export function opcionesTrabajandoEn(sucursalTrabajo, sucursales) {
  const idTrabajo = sucursalTrabajo?.id ?? sucursalTrabajo;
  return sucursales.filter((s) => s.activa || mismo(s.id, idTrabajo));
}

/** Nombre de la sucursal base para la bitácora: "Todas" para el admin. */
export function sucursalBase(usuario, sucursales) {
  if (usuario?.rol === 'admin') return 'Todas';
  return sucursales.find((s) => mismo(s.id, usuario?.sucursalId))?.nombre ?? '';
}
