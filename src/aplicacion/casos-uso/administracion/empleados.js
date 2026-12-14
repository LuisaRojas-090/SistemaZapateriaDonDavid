// K8 Empleados (agente 09): GET/POST /empleados, PATCH/DELETE /empleados/:usuario y
// POST /usuarios/:usuario/contrasena-temporal (api.md §4.4).
// - Alta F11: usuario único entre personal y clientes (M-AUT-03), sucursal activa (M-EM-02), contraseña temporal
//   de 8 caracteres que se devuelve UNA vez y se guarda solo cifrada (6.19).
// - Eliminar = desactivar (`activo = false`) + revocar sesiones; la guardia de sesión (04) rechaza cuentas
//   inactivas en la siguiente petición. La cuenta sigue existiendo, así que la bitácora conserva su nombre.
import { ErrorConflicto, ErrorNoEncontrado, ErrorValidacion } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { exigir } from '../../../dominio/permisos.js';
import * as F11 from '../../../dominio/reglas-campos/empleado.js';
import { crearContrasenaTemporal, generarContrasenaTemporal, obtenerCifrador } from '../autenticacion/index.js';
import { aEmpleado, claveUsuario, mismo, obtenerEmpleado, ordenarPersonal } from './_comun.js';

const ACCION = 'empleados.gestionar';
const PERSONAL = ['admin', 'encargado', 'vendedor'];
const CON_SUCURSAL = ['encargado', 'vendedor'];

/**
 * "Personal registrado" (solo cuentas activas).
 * @returns {Promise<{ empleados: object[] }>}
 */
export async function listarEmpleados(contenedor, contexto) {
  exigir(contexto?.rol, ACCION);
  const { repos } = contenedor;
  const [usuarios, sucursales] = await Promise.all([repos.usuarios.listar({ roles: PERSONAL, activo: true }), repos.sucursales.listar()]);
  return { empleados: ordenarPersonal(usuarios).map((u) => aEmpleado(u, sucursales)) };
}

/**
 * Empleados activos (encargado y vendedor) de una sucursal, solo `{ id, nombre, rol }`. La usa Traspasos (F9
 * "Para") y está permitida a todo el personal.
 * @returns {Promise<{ empleados: { id: any, nombre: string, rol: string }[] }>}
 */
export async function listarEmpleadosDeSucursal(contenedor, contexto, { sucursalId } = {}) {
  exigir(contexto?.rol, 'empleados.listarDeSucursal');
  const { repos } = contenedor;
  const sucursal = sucursalId === undefined || sucursalId === null || sucursalId === '' ? null : await repos.sucursales.obtener(sucursalId);
  if (!sucursal) throw new ErrorNoEncontrado('M-GEN-09');
  const usuarios = await repos.usuarios.listar({ roles: CON_SUCURSAL, sucursalId: sucursal.id, activo: true });
  return { empleados: usuarios.map((u) => ({ id: u.id, nombre: u.nombre, rol: u.rol })) };
}

/**
 * F11 Nuevo empleado.
 * @param {{ nombre, usuario, rol, sucursal }} datos
 * @param {{ cifrador?: object, aleatorio?: Function }} [opciones]
 * @returns {Promise<{ empleado: object, contrasenaTemporal: string }>}
 * @throws {ErrorValidacion} F11 / M-EM-02 · {ErrorConflicto} M-AUT-03 en `campos.usuario`
 */
export async function crearEmpleado(contenedor, contexto, datos = {}, opciones = {}) {
  exigir(contexto?.rol, ACCION);
  const { repos } = contenedor;
  const sucursales = await repos.sucursales.listar();
  const v = F11.validar({ nombre: datos.nombre, usuario: datos.usuario, rol: datos.rol || 'vendedor', sucursal: datos.sucursal ?? datos.sucursalId }, { sucursales });
  if (!v.valido) throw new ErrorValidacion(v.campos);
  // M-AUT-03: único entre personal y clientes (incluidas las cuentas eliminadas, que siguen en la bitácora).
  if (await repos.usuarios.buscarPorUsuario(v.valores.usuario)) {
    throw new ErrorConflicto('M-AUT-03', {}, { usuario: mensaje('M-AUT-03') });
  }
  const contrasenaTemporal = crearContrasenaTemporal(opciones.aleatorio);
  const hashContrasena = await obtenerCifrador(opciones).cifrar(contrasenaTemporal);
  const cuenta = await repos.usuarios.crear({
    usuario: v.valores.usuario,
    nombre: v.valores.nombre,
    rol: v.valores.rol,
    sucursalId: v.valores.sucursal,
    telefono: '',
    hashContrasena,
    contrasenaTemporal: true,
    activo: true,
    creadoEn: contenedor.reloj.ahora().toISOString(),
  });
  return { empleado: aEmpleado(cuenta, sucursales), contrasenaTemporal };
}

/**
 * Reasigna la sucursal de un encargado o vendedor (F11.sucursal: activa).
 * @returns {Promise<{ empleado: object }>}
 */
export async function reasignarSucursal(contenedor, contexto, { usuario, sucursalId } = {}) {
  exigir(contexto?.rol, ACCION);
  const { repos } = contenedor;
  const cuenta = await obtenerEmpleado(repos, usuario);
  if (!CON_SUCURSAL.includes(cuenta.rol)) {
    throw new ErrorValidacion({ sucursalId: 'Solo los encargados y vendedores tienen sucursal asignada.' });
  }
  const sucursales = await repos.sucursales.listar();
  const v = F11.validarSucursal({ sucursal: sucursalId }, { sucursales });
  if (!v.valido) throw new ErrorValidacion({ sucursalId: v.campos.sucursal });
  const actualizada = mismo(cuenta.sucursalId, v.valores.sucursal) ? cuenta : await repos.usuarios.actualizar(cuenta.id, { sucursalId: v.valores.sucursal });
  return { empleado: aEmpleado(actualizada, sucursales) };
}

/**
 * Elimina el acceso: `activo = false` y revoca sus sesiones. No a sí mismo ni a un admin (M-EM-03, 409).
 * @returns {Promise<{ empleado: object, sesionesRevocadas: number }>}
 */
export async function eliminarEmpleado(contenedor, contexto, { usuario } = {}) {
  exigir(contexto?.rol, ACCION);
  const { repos } = contenedor;
  const cuenta = await obtenerEmpleado(repos, usuario);
  if (cuenta.rol === 'admin' || mismo(cuenta.id, contexto.usuario?.id)) throw new ErrorConflicto('M-EM-03');
  const desactivada = await repos.usuarios.actualizar(cuenta.id, { activo: false });
  const sesionesRevocadas = await repos.sesiones.revocarDeUsuario(cuenta.id);
  return { empleado: aEmpleado(desactivada, await repos.sucursales.listar()), sesionesRevocadas };
}

/**
 * "Contraseña temporal" de un empleado (K8) o cliente (K7). Usa `generarContrasenaTemporal` (04, guarda solo
 * el hash y marca `contrasenaTemporal = true`, que obliga a cambiarla) y revoca las sesiones abiertas.
 * @returns {Promise<{ usuario: string, nombre: string, rol: string, contrasenaTemporal: string }>}
 */
export async function restablecerContrasena(contenedor, contexto, { usuario } = {}, opciones = {}) {
  // Ambas acciones son solo del admin: se exige antes de buscar para no revelar qué cuentas existen.
  // generarContrasenaTemporal vuelve a exigir la acción que corresponde (clientes.gestionar o empleados.gestionar).
  exigir(contexto?.rol, ACCION);
  const { repos } = contenedor;
  const cuenta = await repos.usuarios.buscarPorUsuario(claveUsuario(usuario));
  if (!cuenta || !cuenta.activo) throw new ErrorNoEncontrado('M-GEN-09');
  const r = await generarContrasenaTemporal(contenedor, contexto, { usuarioId: cuenta.id }, opciones);
  await repos.sesiones.revocarDeUsuario(cuenta.id);
  return r;
}
