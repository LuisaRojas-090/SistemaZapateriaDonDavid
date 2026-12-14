// K6 · GET /api/v1/movimientos (F12, regla 6.21, §7.3). Bitácora de SOLO LECTURA: aquí no hay casos de uso que
// creen, editen ni borren movimientos; solo los escribe `registrarMovimiento` dentro de otros casos de uso.
import { COLORES_TIPO_MOVIMIENTO } from '../../../dominio/entidades/movimiento.js';
import { ErrorSinPermiso } from '../../../dominio/errores.js';
import { MOVIMIENTOS_POR_PAGINA, leerMovimientos } from '../../../dominio/reglas-campos/filtros-panel.js';

const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);
const vacio = (v) => v === undefined || v === null || String(v).trim() === '';

/** Movimiento (§5) → representación de la API: + sucursal, destino (nombres) y color (7.3). */
export function aMovimiento(m, sucursales = []) {
  const nombre = (id) => (id === null ? '' : sucursales.find((s) => mismo(s.id, id))?.nombre ?? '');
  return { ...m, sucursal: nombre(m.sucursalId), destino: nombre(m.destinoId), color: COLORES_TIPO_MOVIMIENTO[m.tipo] ?? 'gris' };
}

/**
 * Movimientos de TODAS las sucursales (todo el personal, solo lectura), más reciente primero, 50 por página.
 * Filtros combinables: `sucursal` (coincide con el origen o el destino), `empleado` (usuarioId), `tipo`.
 * Un valor de filtro desconocido se ignora (vuelve a "Todas"/"Todos").
 * @param {object} contenedor
 * @param {object} contexto
 * @param {{ sucursal?, empleado?, tipo?, pagina? }} [consulta]
 * @returns {Promise<{ movimientos: object[], total: number, pagina: number, porPagina: number, hayMas: boolean,
 *   empleados: { id, usuario, nombre }[], sucursales: { id, nombre, activa }[], filtros: object }>}
 */
export async function listarMovimientos(contenedor, contexto, consulta = {}) {
  if (!contexto?.esPersonal) throw new ErrorSinPermiso('M-PERM-01', { rol: contexto?.rol ?? null });
  const { repos } = contenedor;
  const [sucursales, empleados] = await Promise.all([repos.sucursales.listar(), repos.movimientos.listarAutores()]);
  const filtros = leerMovimientos(consulta, { sucursales, empleados });
  const pagina = Number.isInteger(filtros.pagina) && filtros.pagina >= 1 ? filtros.pagina : 1;
  const { elementos, total } = await repos.movimientos.listar({
    sucursalId: vacio(filtros.sucursal) ? undefined : filtros.sucursal,
    usuarioId: vacio(filtros.empleado) ? undefined : filtros.empleado,
    tipo: vacio(filtros.tipo) ? undefined : filtros.tipo,
    limite: MOVIMIENTOS_POR_PAGINA,
    desplazamiento: (pagina - 1) * MOVIMIENTOS_POR_PAGINA,
  });
  return {
    movimientos: elementos.map((m) => aMovimiento(m, sucursales)),
    total,
    pagina,
    porPagina: MOVIMIENTOS_POR_PAGINA,
    hayMas: pagina * MOVIMIENTOS_POR_PAGINA < total,
    empleados: empleados.map((e) => ({ id: e.id, usuario: e.usuario, nombre: e.nombre })),
    sucursales: sucursales.map((s) => ({ id: s.id, nombre: s.nombre, activa: s.activa })),
    filtros: {
      sucursal: vacio(filtros.sucursal) ? '' : String(filtros.sucursal),
      empleado: vacio(filtros.empleado) ? '' : String(filtros.empleado),
      tipo: vacio(filtros.tipo) ? '' : filtros.tipo,
    },
  };
}
