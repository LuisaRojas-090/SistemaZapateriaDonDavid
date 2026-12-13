// Casos de uso de Administración (agente 09): Sucursales (K9), Empleados (K8) y Clientes (K7).
// Firma: (contenedor, contexto, datos, opciones?). Todos exigen rol admin, salvo `listarSucursales`
// (todo el personal; el admin recibe el resumen) y `listarEmpleadosDeSucursal` (todo el personal, para F9).
export { listarSucursales, crearSucursal, cambiarEstadoSucursal, actualizarWhatsappSucursal, resumirSucursales, ordenarSucursales } from './sucursales.js';
export {
  listarEmpleados,
  listarEmpleadosDeSucursal,
  crearEmpleado,
  reasignarSucursal,
  eliminarEmpleado,
  restablecerContrasena,
} from './empleados.js';
export { listarClientes, desbloquearCliente, coincideCliente, ordenarClientes } from './clientes.js';
export { aEmpleado, TODAS_LAS_SUCURSALES } from './_comun.js';
