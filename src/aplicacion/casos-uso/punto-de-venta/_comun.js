// Piezas comunes de los casos de uso de Punto de venta (agente 10).
// Representación `Venta` de docs/contratos/api.md §3: §5 + sucursal (nombre) + registro (nombre de quien cobró).
import { ErrorNegocio, ErrorNoEncontrado, ErrorSinPermiso } from '../../../dominio/errores.js';

export const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

const vacio = (v) => v === undefined || v === null || String(v).trim() === '';

/**
 * Sucursales en las que el usuario puede vender (6.10, §4.1):
 * admin → todas las activas; encargado y vendedor → solo su sucursal de trabajo (aunque esté inactiva:
 * "Trabajando en" la conserva como opción).
 * @param {object} contexto req.contexto
 * @param {object[]} todas repos.sucursales.listar()
 */
export function sucursalesParaVender(contexto, todas) {
  if (contexto?.rol === 'admin') return todas.filter((s) => s.activa);
  const propia = contexto?.sucursalTrabajo;
  return propia ? todas.filter((s) => mismo(s.id, propia.id)) : [];
}

/**
 * Sucursal de la consulta o de la venta.
 * - Encargado y vendedor: su sucursal de trabajo; pedir otra → 403 (M-PERM-01).
 * - Admin: la pedida si existe y está activa (si no → 404); sin pedirla, la principal (o la primera activa).
 * @returns {object} Sucursal
 * @throws {ErrorSinPermiso|ErrorNoEncontrado}
 */
export function resolverSucursal(contexto, todas, pedida) {
  if (contexto?.rol !== 'admin') {
    const propia = contexto?.sucursalTrabajo;
    if (!propia || (!vacio(pedida) && !mismo(pedida, propia.id))) {
      throw new ErrorSinPermiso('M-PERM-01', { rol: contexto?.rol, sucursalId: pedida ?? null });
    }
    return todas.find((s) => mismo(s.id, propia.id)) ?? propia;
  }
  const activas = todas.filter((s) => s.activa);
  if (vacio(pedida)) {
    const porOmision = activas.find((s) => s.principal) ?? activas[0];
    if (!porOmision) throw new ErrorNoEncontrado('M-GEN-09');
    return porOmision;
  }
  const sucursal = activas.find((s) => mismo(s.id, pedida));
  if (!sucursal) throw new ErrorNoEncontrado('M-GEN-09');
  return sucursal;
}

/**
 * Venta (§5) → representación de la API.
 * @param {object} venta
 * @param {{ sucursales?: object[], usuarios?: object[] }} aux
 */
export function aVenta(venta, { sucursales = [], usuarios = [] } = {}) {
  return {
    ...venta,
    partidas: venta.partidas.map((p) => ({ ...p })),
    sucursal: sucursales.find((s) => mismo(s.id, venta.sucursalId))?.nombre ?? '',
    registro: usuarios.find((u) => mismo(u.id, venta.usuarioId))?.nombre ?? '',
  };
}

/** Lee una venta por folio y la representa con su sucursal y quien la registró. */
export async function representarVenta(repos, folio) {
  const venta = await repos.ventas.obtener(folio);
  if (!venta) throw new ErrorNoEncontrado('M-GEN-09');
  const [sucursal, usuario] = await Promise.all([repos.sucursales.obtener(venta.sucursalId), repos.usuarios.obtener(venta.usuarioId)]);
  return aVenta(venta, { sucursales: sucursal ? [sucursal] : [], usuarios: usuario ? [usuario] : [] });
}

/** Vuelve a lanzar el error guardado de una operación ya rechazada (misma respuesta al reenviar, api.md §1). */
export function errorGuardado(error) {
  return new ErrorNegocio(error?.tipo ?? 'interno', error?.mensaje ?? 'Ocurrió un error inesperado. Inténtalo de nuevo.', {
    campos: error?.campos ?? {},
  });
}
