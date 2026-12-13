// K4 · acciones del personal sobre un apartado (api.md §4.6, tabla 7.1, reglas 6.1–6.7, 6.21).
// Todas: permiso con `exigir`, sucursal visible (403), estado permitido (M-AP-07 · 409), unidad de trabajo,
// movimiento en la bitácora e historial en el apartado. Las que reciben `idOperacion` se aplican una sola vez.
import {
  aplicarAnticipo,
  cerrarApartado,
  entradaHistorial,
  extenderPlazo as calcularExtension,
  prepararEntrega,
  verificarAccion,
} from '../../../dominio/reglas-negocio/apartados.js';
import { dinero } from '../../../dominio/reglas-negocio/formato.js';
import { MOTIVOS } from '../../../dominio/entidades/movimiento.js';
import { ErrorConflicto, ErrorNoEncontrado, ErrorValidacion } from '../../../dominio/errores.js';
import { exigir } from '../../../dominio/permisos.js';
import * as F7 from '../../../dominio/reglas-campos/anticipo.js';
import * as F8 from '../../../dominio/reglas-campos/entrega.js';
import { siguienteFolio } from '../../comun/folios.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import {
  ACCIONES_HISTORIAL,
  aApartado,
  aClienteResumen,
  cargarAuxiliares,
  movimientoApartado,
  obtenerApartadoVisible,
  operar,
  usuarioDelCliente,
} from './_comun.js';
import { revisarVencimientos, vencerPendientes } from './revisar-vencimientos.js';

const permiso = (contexto, accion, extra = {}) =>
  exigir(contexto?.rol, accion, { sucursalTrabajoId: contexto?.sucursalTrabajo?.id, ...extra });

/** Representación del apartado tras la acción. */
async function representar(contenedor, contexto, folio, produccion) {
  const { repos, reloj } = contenedor;
  const [apartado, aux] = await Promise.all([repos.apartados.obtener(folio), cargarAuxiliares(repos)]);
  return aApartado(apartado, { ...aux, rol: contexto.rol, ahora: reloj.ahora(), produccion });
}

/** Folio normalizado del parámetro de la ruta. */
const folioDe = (datos) => String(datos?.folio ?? '').trim().toUpperCase();

/**
 * Confirmar (Registrada / WhatsApp abierto → Confirmada).
 * @param {{ folio, idOperacion? }} datos
 * @returns {Promise<{ apartado }>}
 */
export async function confirmarApartado(contenedor, contexto, datos = {}, { produccion = false } = {}) {
  permiso(contexto, 'apartados.operar');
  await revisarVencimientos(contenedor);
  const folio = folioDe(datos);
  return operar(
    contenedor,
    contexto,
    { idOperacion: datos.idOperacion, tipo: 'confirmacion' },
    async (repos) => {
      const apartado = await obtenerApartadoVisible(repos, contexto, folio);
      verificarAccion(apartado, 'confirmar');
      const ahora = contenedor.reloj.ahora();
      const cuenta = await usuarioDelCliente(repos, apartado);
      await repos.apartados.actualizar(folio, {
        estado: 'Confirmada',
        historial: [...apartado.historial, entradaHistorial(ahora, contexto.usuario.usuario, ACCIONES_HISTORIAL.confirmar)],
      });
      await movimientoApartado(repos, contexto.usuario, apartado, MOTIVOS.confirmoApartado(folio, cuenta.usuario), { fecha: ahora });
      return { folio };
    },
    async (d) => ({ apartado: await representar(contenedor, contexto, d.folio, produccion) }),
  );
}

/**
 * Anticipo recibido (F7): mínimo 10 % (M-AP-03), máximo el total (M-AP-09); separa los pares si no lo estaban
 * (6.3, M-AP-04); crea el Anticipo (corte de caja) y deja el estado en `Apartado`.
 * @param {{ folio, monto, formaPago, idOperacion? }} datos
 * @returns {Promise<{ apartado, anticipo }>}
 */
export async function registrarAnticipo(contenedor, contexto, datos = {}, { produccion = false } = {}) {
  permiso(contexto, 'apartados.operar');
  await revisarVencimientos(contenedor);
  const folio = folioDe(datos);
  return operar(
    contenedor,
    contexto,
    { idOperacion: datos.idOperacion, tipo: 'anticipo' },
    async (repos) => {
      const apartado = await obtenerApartadoVisible(repos, contexto, folio);
      verificarAccion(apartado, 'anticipo');
      const v = F7.validar({ monto: datos.monto, formaPago: datos.formaPago }, { total: apartado.total, anticipoSugerido: apartado.anticipoSugerido });
      if (!v.valido) throw new ErrorValidacion(v.campos);
      const { monto, formaPago } = v.valores;
      const ahora = contenedor.reloj.ahora();
      const cuenta = await usuarioDelCliente(repos, apartado);
      const { cambios, separarPares } = aplicarAnticipo(apartado, monto);

      if (separarPares) {
        try {
          await repos.existencias.descontar(apartado.sku, apartado.sucursalId, apartado.talla, apartado.pares);
        } catch (error) {
          if (!(error instanceof ErrorConflicto)) throw error;
          const sucursal = await repos.sucursales.obtener(apartado.sucursalId);
          throw new ErrorConflicto('M-AP-04', { sucursal: sucursal?.nombre ?? '' });
        }
        await movimientoApartado(repos, contexto.usuario, apartado, MOTIVOS.apartadoSeparado(folio), { tipo: 'Salida', fecha: ahora });
      }

      const anticipo = await repos.anticipos.crear({
        apartadoFolio: folio,
        sucursalId: apartado.sucursalId,
        usuarioId: contexto.usuario.id,
        monto,
        formaPago,
        fecha: ahora.toISOString(),
      });
      await movimientoApartado(repos, contexto.usuario, apartado, MOTIVOS.recibioAnticipo(dinero(monto), folio, cuenta.usuario), { fecha: ahora });
      await repos.apartados.actualizar(folio, {
        ...cambios,
        historial: [...apartado.historial, entradaHistorial(ahora, contexto.usuario.usuario, ACCIONES_HISTORIAL.anticipo(`${dinero(monto)} · ${formaPago}`))],
      });
      return { folio, anticipoId: anticipo.id };
    },
    async (d) => {
      const anticipos = await contenedor.repos.anticipos.listar({ apartadoFolio: d.folio });
      const anticipo = anticipos.find((a) => String(a.id) === String(d.anticipoId)) ?? anticipos[0] ?? null;
      return { apartado: await representar(contenedor, contexto, d.folio, produccion), anticipo };
    },
  );
}

/**
 * Marcar recogido (F8, 6.4): venta `origen = Apartado` por el saldo; descuenta si no estaba separado (M-AP-05).
 * @param {{ folio, formaPago, idOperacion? }} datos
 * @returns {Promise<{ apartado, venta }>}
 */
export async function entregarApartado(contenedor, contexto, datos = {}, { produccion = false } = {}) {
  permiso(contexto, 'apartados.operar');
  await revisarVencimientos(contenedor);
  const folio = folioDe(datos);
  const v = F8.validar({ formaPago: datos.formaPago });
  return operar(
    contenedor,
    contexto,
    { idOperacion: datos.idOperacion, tipo: 'entrega' },
    async (repos) => {
      const apartado = await obtenerApartadoVisible(repos, contexto, folio);
      verificarAccion(apartado, 'entregar');
      if (!v.valido) throw new ErrorValidacion(v.campos);
      const { formaPago } = v.valores;
      const ahora = contenedor.reloj.ahora();
      const cuenta = await usuarioDelCliente(repos, apartado);
      const entrega = prepararEntrega(apartado);

      if (entrega.descontarPares) {
        try {
          await repos.existencias.descontar(apartado.sku, apartado.sucursalId, apartado.talla, apartado.pares);
        } catch (error) {
          if (!(error instanceof ErrorConflicto)) throw error;
          throw new ErrorConflicto('M-AP-05');
        }
      }

      const ventaFolio = await siguienteFolio(repos, 'V');
      await repos.ventas.crear({
        folio: ventaFolio,
        sucursalId: apartado.sucursalId,
        usuarioId: contexto.usuario.id,
        formaPago,
        origen: 'Apartado',
        apartadoFolio: folio,
        total: entrega.saldo,
        fecha: ahora.toISOString(),
        partidas: [entrega.partida],
        idOperacion: datos.idOperacion ? String(datos.idOperacion).toLowerCase() : null,
      });
      await movimientoApartado(repos, contexto.usuario, apartado, MOTIVOS.apartadoRecogido(folio), { tipo: 'Venta', fecha: ahora });
      await movimientoApartado(repos, contexto.usuario, apartado, MOTIVOS.entregoApartado(folio, cuenta.usuario), { fecha: ahora });
      await repos.apartados.actualizar(folio, {
        ...entrega.cambios,
        ventaFolio,
        historial: [...apartado.historial, entradaHistorial(ahora, contexto.usuario.usuario, ACCIONES_HISTORIAL.entregar(dinero(entrega.saldo), formaPago))],
      });
      return { folio, ventaFolio };
    },
    async (d) => ({
      apartado: await representar(contenedor, contexto, d.folio, produccion),
      venta: await contenedor.repos.ventas.obtener(d.ventaFolio),
    }),
  );
}

/**
 * Extender plazo (6.2): admin y encargado, una sola vez (M-AP-08).
 * @param {{ folio, idOperacion? }} datos
 */
export async function extenderPlazo(contenedor, contexto, datos = {}, { produccion = false } = {}) {
  permiso(contexto, 'apartados.extender');
  await revisarVencimientos(contenedor);
  const folio = folioDe(datos);
  return operar(
    contenedor,
    contexto,
    { idOperacion: datos.idOperacion, tipo: 'extension' },
    async (repos) => {
      const apartado = await obtenerApartadoVisible(repos, contexto, folio);
      verificarAccion(apartado, 'extender');
      const cambios = calcularExtension(apartado);
      const ahora = contenedor.reloj.ahora();
      const cuenta = await usuarioDelCliente(repos, apartado);
      await repos.apartados.actualizar(folio, {
        ...cambios,
        historial: [...apartado.historial, entradaHistorial(ahora, contexto.usuario.usuario, ACCIONES_HISTORIAL.extender)],
      });
      await movimientoApartado(repos, contexto.usuario, apartado, MOTIVOS.extendioPlazo(folio, cuenta.usuario), { fecha: ahora });
      return { folio };
    },
    async (d) => ({ apartado: await representar(contenedor, contexto, d.folio, produccion) }),
  );
}

/**
 * Cancelar (6.5): admin y encargado; los pares separados regresan (Entrada "Apartado cancelado AP-x").
 * No cuenta como incumplimiento.
 * @param {{ folio, idOperacion? }} datos
 */
export async function cancelarApartado(contenedor, contexto, datos = {}, { produccion = false } = {}) {
  permiso(contexto, 'apartados.cancelar');
  await revisarVencimientos(contenedor);
  const folio = folioDe(datos);
  return operar(
    contenedor,
    contexto,
    { idOperacion: datos.idOperacion, tipo: 'cancelacion' },
    async (repos) => {
      const apartado = await obtenerApartadoVisible(repos, contexto, folio);
      const { cambios, devolverPares } = cerrarApartado(apartado, 'Cancelado');
      const ahora = contenedor.reloj.ahora();
      const cuenta = await usuarioDelCliente(repos, apartado);
      if (devolverPares) {
        await repos.existencias.sumar(apartado.sku, apartado.sucursalId, apartado.talla, apartado.pares);
        await movimientoApartado(repos, contexto.usuario, apartado, MOTIVOS.apartadoCancelado(folio), { tipo: 'Entrada', fecha: ahora });
      }
      await movimientoApartado(repos, contexto.usuario, apartado, MOTIVOS.canceloApartado(folio, cuenta.usuario), { fecha: ahora });
      await repos.apartados.actualizar(folio, {
        ...cambios,
        historial: [...apartado.historial, entradaHistorial(ahora, contexto.usuario.usuario, ACCIONES_HISTORIAL.cancelar)],
      });
      return { folio };
    },
    async (d) => ({ apartado: await representar(contenedor, contexto, d.folio, produccion) }),
  );
}

/**
 * Vencer (simulación): solo fuera de producción (en producción → 404). Pone la fecha límite en el pasado y
 * aplica 6.6 y 6.7 a ese folio.
 * @param {{ folio }} datos
 * @returns {Promise<{ apartado, cliente: object }>} cliente = ClienteResumen
 */
export async function simularVencimiento(contenedor, contexto, datos = {}, { produccion = false } = {}) {
  if (produccion) throw new ErrorNoEncontrado('M-GEN-09');
  permiso(contexto, 'apartados.vencerSimulado', { produccion });
  await revisarVencimientos(contenedor);
  const folio = folioDe(datos);
  const ahora = contenedor.reloj.ahora();
  const apartado = await ejecutar(contenedor, async (repos) => {
    const actual = await obtenerApartadoVisible(repos, contexto, folio);
    verificarAccion(actual, 'vencerSimulado');
    const pasado = new Date(ahora.getTime() - 1000).toISOString();
    await repos.apartados.actualizar(folio, {
      fechaLimite: pasado,
      historial: [...actual.historial, entradaHistorial(ahora, contexto.usuario.usuario, ACCIONES_HISTORIAL.simular)],
    });
    await vencerPendientes(repos, { ahora, autor: contexto.usuario, folios: [folio] });
    return repos.apartados.obtener(folio);
  });
  const { repos } = contenedor;
  const [usuario, cliente, delCliente] = await Promise.all([
    repos.usuarios.obtener(apartado.clienteId),
    repos.clientes.obtener(apartado.clienteId),
    repos.apartados.listar({ clienteId: apartado.clienteId }),
  ]);
  return {
    apartado: await representar(contenedor, contexto, folio, produccion),
    cliente: aClienteResumen(usuario, cliente, delCliente),
  };
}
