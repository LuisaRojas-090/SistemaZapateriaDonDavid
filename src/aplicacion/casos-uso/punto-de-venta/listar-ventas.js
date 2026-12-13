// GET /api/v1/ventas (api.md §4.5): ventas de las sucursales visibles, más reciente primero.
import { ROLES_PERSONAL } from '../../../dominio/entidades/usuario.js';
import { ErrorSinPermiso, ErrorValidacion } from '../../../dominio/errores.js';
import { puedeVerPantalla } from '../../../dominio/permisos.js';
import { aVenta, mismo } from './_comun.js';

const vacio = (v) => v === undefined || v === null || String(v).trim() === '';

/** ISO de un texto de fecha, `undefined` si viene vacío, `null` si no es una fecha. */
function leerFecha(valor) {
  if (vacio(valor)) return undefined;
  const d = new Date(String(valor));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Admin y encargado (los mismos que ven Informes). "Sucursales visibles" = todas para el admin; la de trabajo
 * para el encargado (6.10). Pedir una sucursal no visible → 403.
 *
 * @param {object} contenedor
 * @param {object} contexto req.contexto
 * @param {{ desde?: string, hasta?: string, sucursal?: number|string }} [filtros] ISO; `hasta` exclusivo
 * @returns {Promise<{ ventas: object[] }>} representación Venta (api.md §3)
 */
export async function listarVentas(contenedor, contexto, { desde, hasta, sucursal } = {}) {
  if (!puedeVerPantalla(contexto?.rol, 'informes')) throw new ErrorSinPermiso('M-PERM-01', { rol: contexto?.rol });

  const filtro = { desde: leerFecha(desde), hasta: leerFecha(hasta) };
  const campos = {};
  if (filtro.desde === null) campos.desde = 'Escribe una fecha válida.';
  if (filtro.hasta === null) campos.hasta = 'Escribe una fecha válida.';
  if (Object.keys(campos).length) throw new ErrorValidacion(campos);

  const visibles = contexto.sucursalIdsVisibles; // null = todas (admin)
  if (!vacio(sucursal)) {
    if (visibles !== null && !(visibles ?? []).some((id) => mismo(id, sucursal))) {
      throw new ErrorSinPermiso('M-PERM-01', { rol: contexto.rol, sucursalId: sucursal });
    }
    filtro.sucursalIds = [sucursal];
  } else if (visibles !== null) {
    filtro.sucursalIds = visibles ?? [];
  }

  const { repos } = contenedor;
  const [ventas, sucursales, usuarios] = await Promise.all([
    repos.ventas.listar(filtro),
    repos.sucursales.listar(),
    repos.usuarios.listar({ roles: [...ROLES_PERSONAL] }),
  ]);
  return { ventas: ventas.map((v) => aVenta(v, { sucursales, usuarios })) };
}
