// K7 Clientes (agente 09): GET /clientes y POST /clientes/:usuario/desbloqueo (api.md §4.4).
// Antes de listar se aplica la revisión de vencimientos (6.6, de 07) para que los bloqueos estén al día.
// Desbloquear (6.7): incumplimientosBase = incumplimientos.length y motivo vacío; la lista de incumplimientos
// (el historial) se conserva.
import { ErrorNoEncontrado } from '../../../dominio/errores.js';
import { exigir } from '../../../dominio/permisos.js';
import { leerClientes } from '../../../dominio/reglas-campos/filtros-panel.js';
import { desbloquear } from '../../../dominio/reglas-negocio/clientes.js';
import { contieneTexto } from '../../../dominio/reglas-negocio/formato.js';
import { aClienteResumen, revisarVencimientos } from '../apartados/index.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import { mismo, obtenerCuentaCliente } from './_comun.js';

const ACCION = 'clientes.gestionar';

/** ¿El cliente coincide con la búsqueda por nombre, usuario o teléfono (con o sin espacios y guiones)? */
export function coincideCliente(c, buscar) {
  const texto = String(buscar ?? '').trim();
  if (!texto) return true;
  const digitos = texto.replace(/[\s-]/g, '');
  return contieneTexto(c.nombre, texto) || contieneTexto(c.usuario, texto) || (/^\d+$/.test(digitos) && c.telefono.includes(digitos));
}

/** Orden de K7: bloqueados primero, luego por nombre. */
export function ordenarClientes(lista) {
  return [...lista].sort((a, b) => Number(b.bloqueado) - Number(a.bloqueado) || a.nombre.localeCompare(b.nombre, 'es-MX'));
}

/**
 * @param {{ buscar?: string }} [filtros] F14 clientes
 * @returns {Promise<{ clientes: object[], total: number }>} `total` = clientes registrados (sin filtro)
 */
export async function listarClientes(contenedor, contexto, filtros = {}) {
  exigir(contexto?.rol, ACCION);
  await revisarVencimientos(contenedor);
  const { repos } = contenedor;
  const f = leerClientes(filtros ?? {});
  const [cuentas, clientes, apartados] = await Promise.all([repos.usuarios.listar({ roles: ['cliente'] }), repos.clientes.listar(), repos.apartados.listar({})]);
  const resumenes = cuentas.map((u) =>
    aClienteResumen(
      u,
      clientes.find((c) => mismo(c.usuarioId, u.id)),
      apartados.filter((a) => mismo(a.clienteId, u.id)),
    ),
  );
  return { clientes: ordenarClientes(resumenes.filter((c) => coincideCliente(c, f.buscar))), total: resumenes.length };
}

/**
 * Desbloqueo 6.7 (conserva el historial). Si el cliente no estaba bloqueado no cambia nada.
 * @returns {Promise<{ cliente: object }>}
 */
export async function desbloquearCliente(contenedor, contexto, { usuario } = {}) {
  exigir(contexto?.rol, ACCION);
  return ejecutar(contenedor, async (repos) => {
    const cuenta = await obtenerCuentaCliente(repos, usuario);
    let cliente = await repos.clientes.obtener(cuenta.id);
    if (!cliente) throw new ErrorNoEncontrado('M-GEN-09');
    if (cliente.bloqueado) cliente = await repos.clientes.actualizar(cuenta.id, desbloquear(cliente));
    const apartados = await repos.apartados.listar({ clienteId: cuenta.id });
    return { cliente: aClienteResumen(cuenta, cliente, apartados) };
  });
}
