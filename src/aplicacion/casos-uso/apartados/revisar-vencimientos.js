// 6.6 y 6.7: revisión de vencimientos. Idempotente (un apartado vencido ya no está vivo y cada folio cuenta
// una sola vez como incumplimiento). Se llama al iniciar el servidor, cada hora (tareas.js) y antes de leer
// apartados o clientes (api.md §1).
import { ESTADOS_VIVOS } from '../../../dominio/entidades/apartado.js';
import { cerrarApartado, debeVencer, entradaHistorial } from '../../../dominio/reglas-negocio/apartados.js';
import { registrarIncumplimiento } from '../../../dominio/reglas-negocio/clientes.js';
import { MOTIVOS } from '../../../dominio/entidades/movimiento.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import { ACCIONES_HISTORIAL, AUTOR_SISTEMA, MOTIVOS_APARTADO, movimientoApartado, usuarioDelCliente } from './_comun.js';

/**
 * Vence, dentro de una unidad de trabajo ya abierta, los apartados vivos cuya fecha límite pasó.
 * @param {object} repos los de la unidad de trabajo
 * @param {{ ahora: Date, autor?: object, folios?: string[] }} opciones `folios` limita la revisión
 * @returns {Promise<{ vencidos: string[], incumplimientos: string[], bloqueados: (number|string)[] }>}
 */
export async function vencerPendientes(repos, { ahora, autor = AUTOR_SISTEMA, folios = null }) {
  const vivos = await repos.apartados.listar({ estados: [...ESTADOS_VIVOS] });
  const resultado = { vencidos: [], incumplimientos: [], bloqueados: [] };
  for (const apartado of vivos) {
    if (folios && !folios.includes(apartado.folio)) continue;
    if (!debeVencer(apartado, ahora)) continue;
    const { cambios, devolverPares, incumplimiento } = cerrarApartado(apartado, 'Vencido');
    const cuenta = await usuarioDelCliente(repos, apartado);
    const fecha = ahora;

    // Pares separados regresan al inventario (Entrada "Apartado vencido AP-x").
    if (devolverPares) {
      await repos.existencias.sumar(apartado.sku, apartado.sucursalId, apartado.talla, apartado.pares);
      await movimientoApartado(repos, autor, apartado, MOTIVOS.apartadoVencido(apartado.folio), { tipo: 'Entrada', fecha });
    } else {
      await movimientoApartado(repos, autor, apartado, MOTIVOS_APARTADO.vencido(apartado.folio, cuenta.usuario), { fecha });
    }

    await repos.apartados.actualizar(apartado.folio, {
      ...cambios,
      historial: [...apartado.historial, entradaHistorial(fecha, autor.usuario, ACCIONES_HISTORIAL.vencer)],
    });
    resultado.vencidos.push(apartado.folio);

    // 6.7: incumplimiento (una vez por folio) y bloqueo con 2 activos.
    if (incumplimiento) {
      const cliente = await repos.clientes.obtener(apartado.clienteId);
      if (cliente) {
        const cambiosCliente = registrarIncumplimiento(cliente, apartado.folio, fecha);
        await repos.clientes.actualizar(apartado.clienteId, cambiosCliente);
        resultado.incumplimientos.push(apartado.folio);
        if (cambiosCliente.bloqueado) resultado.bloqueados.push(apartado.clienteId);
      }
    }
  }
  return resultado;
}

/**
 * @param {import('../../puertos/index.js').Contenedor} contenedor
 * @param {object} [_contexto] no se usa (la revisión es del sistema)
 * @param {{ ahora?: Date }} [datos]
 */
export async function revisarVencimientos(contenedor, _contexto = null, { ahora } = {}) {
  const momento = ahora ?? contenedor.reloj.ahora();
  // Lectura rápida fuera de la transacción: casi siempre no hay nada que vencer.
  const vivos = await contenedor.repos.apartados.listar({ estados: [...ESTADOS_VIVOS] });
  if (!vivos.some((a) => debeVencer(a, momento))) return { vencidos: [], incumplimientos: [], bloqueados: [] };
  return ejecutar(contenedor, (repos) => vencerPendientes(repos, { ahora: momento }));
}
