// "Trabajando en" (6.10) / PUT /sesion/sucursal-trabajo. Solo encargado y vendedor.
// Acepta una sucursal activa o la actual. La presentación guarda `sucursalTrabajoId` en la sesión.
import { ErrorValidacion } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { exigir, opcionesTrabajandoEn } from '../../../dominio/permisos.js';

/**
 * @param {object} contenedor
 * @param {object} contexto req.contexto
 * @param {{ sucursalId: number|string }} datos
 * @returns {Promise<{ sucursalTrabajoId: number|string, sucursalTrabajo: object }>}
 * @throws {ErrorSinPermiso} admin o cliente · {ErrorValidacion} `campos.sucursalId`
 */
export async function cambiarSucursalTrabajo(contenedor, contexto, datos = {}) {
  exigir(contexto?.rol, 'sucursalTrabajo.cambiar');
  const crudo = datos.sucursalId;
  if (crudo === undefined || crudo === null || String(crudo).trim() === '') {
    throw new ErrorValidacion({ sucursalId: mensaje('M-GEN-01') });
  }
  const sucursales = await contenedor.repos.sucursales.listar();
  const permitidas = opcionesTrabajandoEn(contexto.sucursalTrabajo, sucursales);
  const elegida = permitidas.find((s) => String(s.id) === String(crudo).trim());
  if (!elegida) throw new ErrorValidacion({ sucursalId: mensaje('M-GEN-08') });
  return { sucursalTrabajoId: elegida.id, sucursalTrabajo: elegida };
}
