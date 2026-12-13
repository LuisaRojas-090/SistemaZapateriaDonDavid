// K5 · GET /api/v1/traspasos (historial) y datos del formulario F9 "Nuevo envío".
import { ESTADOS_TRASPASO } from '../../../dominio/entidades/traspaso.js';
import { leerTraspasos } from '../../../dominio/reglas-campos/filtros-panel.js';
import { aTraspaso, exigirPersonal, mismo } from './_comun.js';

/**
 * Historial de traspasos: TODOS (todo el personal ve todas las sucursales, §4.1), más reciente primero, con el
 * conteo de los que siguen en tránsito (sin importar el filtro).
 * @param {object} contenedor
 * @param {object} contexto
 * @param {{ estado?: string }} [filtro] F14: 'todos' (por omisión), 'En tránsito', 'Recibido' o 'Cancelado'
 * @returns {Promise<{ traspasos: object[], enTransito: number, filtros: { estado: string } }>}
 */
export async function listarTraspasos(contenedor, contexto, filtro = {}) {
  exigirPersonal(contexto);
  const { repos } = contenedor;
  const { estado } = leerTraspasos(filtro);
  const filtroEstado = ESTADOS_TRASPASO.includes(estado) ? estado : 'todos';
  const [todos, sucursales, usuarios] = await Promise.all([
    repos.traspasos.listar(),
    repos.sucursales.listar(),
    repos.usuarios.listar({ roles: ['admin', 'encargado', 'vendedor'] }),
  ]);
  const elegidos = filtroEstado === 'todos' ? todos : todos.filter((t) => t.estado === filtroEstado);
  return {
    traspasos: elegidos.map((t) => aTraspaso(t, { sucursales, usuarios, contexto })),
    enTransito: todos.filter((t) => t.estado === 'En tránsito').length,
    filtros: { estado: filtroEstado },
  };
}

/**
 * Datos para pintar F9:
 * - `origenes`: admin → todas las sucursales; encargado y vendedor → solo su sucursal de trabajo (fija).
 * - `destinos`: sucursales activas (la pantalla quita el origen elegido).
 * - `modelos[origenId]`: modelos con existencia en ese origen ("SKU · nombre") y sus tallas con pares > 0.
 * @returns {Promise<{ origenInicial, origenes: object[], destinos: object[], modelos: Record<string, object[]> }>}
 */
export async function prepararEnvio(contenedor, contexto) {
  exigirPersonal(contexto);
  const { repos } = contenedor;
  const sucursales = await repos.sucursales.listar();
  const esAdmin = contexto.rol === 'admin';
  const origenes = esAdmin ? sucursales : sucursales.filter((s) => mismo(s.id, contexto.sucursalTrabajo?.id));
  const origenInicial = esAdmin ? (sucursales.find((s) => s.principal && s.activa) ?? sucursales.find((s) => s.activa) ?? sucursales[0])?.id ?? null : origenes[0]?.id ?? null;

  const ids = origenes.map((s) => s.id);
  const [existencias, productos] = await Promise.all([repos.existencias.listar({ sucursalIds: ids, conPares: true }), repos.productos.listar()]);
  const nombres = new Map(productos.map((p) => [p.sku, p.nombre]));
  const modelos = {};
  for (const id of ids) modelos[String(id)] = [];
  for (const e of existencias) {
    if (!nombres.has(e.sku)) continue;
    const lista = modelos[String(e.sucursalId)];
    let modelo = lista.find((m) => m.sku === e.sku);
    if (!modelo) {
      modelo = { sku: e.sku, nombre: nombres.get(e.sku), tallas: [] };
      lista.push(modelo);
    }
    modelo.tallas.push({ talla: e.talla, pares: e.pares });
  }
  for (const lista of Object.values(modelos)) {
    lista.sort((a, b) => a.sku.localeCompare(b.sku));
    for (const m of lista) m.tallas.sort((a, b) => a.talla - b.talla);
  }
  const resumen = (s) => ({ id: s.id, nombre: s.nombre, activa: s.activa, principal: s.principal });
  return {
    origenInicial,
    origenes: origenes.map(resumen),
    destinos: sucursales.filter((s) => s.activa).map(resumen),
    modelos,
  };
}
