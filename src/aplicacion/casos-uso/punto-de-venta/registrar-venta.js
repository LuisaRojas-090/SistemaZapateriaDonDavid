// K3 · POST /api/v1/ventas (api.md §4.5, reglas 6.18 y 6.21, M-VE-01, M-VE-02).
//
// Todo ocurre en UNA unidad de trabajo e idempotente por `idOperacion` (ejecutarIdempotente):
//   1. sucursal y campos (F13) → 404 / 400 (M-VE-01 si no hay partidas)
//   2. partidas repetidas (mismo SKU y talla) se agrupan
//   3. descuento atómico de cada partida; si alguna no alcanza → 409 M-VE-02 y se revierte TODO
//   4. precio vigente del producto (el del navegador se ignora), folio V- consecutivo, origen Mostrador
//   5. un movimiento `Venta` "Venta en mostrador" por partida
// Si el `idOperacion` ya se aplicó, devuelve la misma venta sin repetirla; si se rechazó, el mismo error.
import { MOTIVOS } from '../../../dominio/entidades/movimiento.js';
import { ErrorConflicto, ErrorNoEncontrado, ErrorValidacion } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { exigir } from '../../../dominio/permisos.js';
import { validarVenta } from '../../../dominio/reglas-campos/punto-de-venta.js';
import { agruparPartidas, construirPartidas, totalTicket } from '../../../dominio/reglas-negocio/ventas.js';
import { registrarMovimientos } from '../../comun/bitacora.js';
import { siguienteFolio } from '../../comun/folios.js';
import { ejecutarIdempotente } from '../../comun/unidad-de-trabajo.js';
import { errorGuardado, mismo, representarVenta, sucursalesParaVender } from './_comun.js';

const vacio = (v) => v === undefined || v === null || String(v).trim() === '';

/**
 * Registra una venta de mostrador.
 *
 * @param {object} contenedor { repos, unidadDeTrabajo, reloj }
 * @param {object} contexto req.contexto (personal)
 * @param {{ sucursalId, formaPago, partidas: { sku, talla, pares }[], idOperacion: string }} datos
 *   Cualquier otro campo (p. ej. `precio`, `precioUnitario`, `total`) se ignora: los precios salen del servidor.
 * @returns {Promise<{ venta: object, repetida: boolean }>} `venta` = representación Venta (api.md §3)
 * @throws {ErrorSinPermiso} 403 cliente, o encargado/vendedor en otra sucursal
 * @throws {ErrorValidacion} 400 F13, M-VE-01 o idOperacion inválido
 * @throws {ErrorNoEncontrado} 404 sucursal o SKU inexistente
 * @throws {ErrorConflicto} 409 M-VE-02 (`campos.partidas`); no se aplica ninguna partida
 */
export async function registrarVenta(contenedor, contexto, datos = {}) {
  const sucursalPedida = vacio(datos.sucursalId) ? undefined : datos.sucursalId;
  exigir(contexto?.rol, 'ventas.crear', { sucursalId: sucursalPedida, sucursalTrabajoId: contexto?.sucursalTrabajo?.id });

  const r = await ejecutarIdempotente(
    contenedor,
    { idOperacion: datos.idOperacion, tipo: 'venta', usuarioId: contexto.usuario?.id },
    (repos) => aplicarVenta(contenedor, repos, contexto, datos),
  );
  if (r.resultado === 'rechazada') throw errorGuardado(r.error);
  return { venta: await representarVenta(contenedor.repos, r.detalle.folio), repetida: r.repetida };
}

/** Trabajo dentro de la unidad: devuelve el detalle serializable `{ folio }`. */
async function aplicarVenta(contenedor, repos, contexto, datos) {
  // 1. Sucursal y campos
  const todas = await repos.sucursales.listar();
  if (!vacio(datos.sucursalId) && !todas.some((s) => mismo(s.id, datos.sucursalId))) throw new ErrorNoEncontrado('M-GEN-09');
  const v = validarVenta(datos, { sucursales: sucursalesParaVender(contexto, todas) });
  if (!v.valido) throw new ErrorValidacion(v.campos);
  const { formaPago } = v.valores;
  const sucursal = todas.find((s) => mismo(s.id, v.valores.sucursalId));

  // 2. Partidas agrupadas y productos (precio vigente)
  const capturadas = agruparPartidas(v.valores.partidas);
  const productos = await repos.productos.listar({ skus: capturadas.map((p) => p.sku) });
  const porSku = new Map(productos.map((p) => [p.sku, p]));
  const faltante = capturadas.find((p) => !porSku.has(p.sku));
  if (faltante) throw new ErrorNoEncontrado(`No encontramos el modelo ${faltante.sku}.`);
  const partidas = construirPartidas(capturadas, porSku);

  // 3. Descuento atómico (si una no alcanza, la unidad de trabajo revierte las anteriores).
  //    Siempre en orden (sku, talla), no en el del ticket: dos tickets con las mismas partidas en distinto orden
  //    bloquearían las filas de existencia en orden cruzado e interbloquearían (postgres.md §14.3, backend/06).
  //    La venta conserva el orden del ticket.
  const enOrdenDeBloqueo = [...partidas].sort((x, y) => (x.sku < y.sku ? -1 : x.sku > y.sku ? 1 : x.talla - y.talla));
  for (const p of enOrdenDeBloqueo) {
    try {
      await repos.existencias.descontar(p.sku, sucursal.id, p.talla, p.pares);
    } catch (error) {
      if (!(error instanceof ErrorConflicto)) throw error;
      const datosError = { modelo: p.nombre, t: p.talla, sku: p.sku, talla: p.talla, disponibles: error.datos?.disponibles ?? 0 };
      throw new ErrorConflicto('M-VE-02', datosError, { partidas: mensaje('M-VE-02', datosError) });
    }
  }

  // 4. Venta con folio consecutivo
  const ahora = contenedor.reloj.ahora();
  const folio = await siguienteFolio(repos, 'V');
  await repos.ventas.crear({
    folio,
    sucursalId: sucursal.id,
    usuarioId: contexto.usuario.id,
    formaPago,
    origen: 'Mostrador',
    apartadoFolio: null,
    total: totalTicket(partidas),
    fecha: ahora.toISOString(),
    partidas,
    idOperacion: String(datos.idOperacion).toLowerCase(),
  });

  // 5. Bitácora: un movimiento por partida (6.21)
  await registrarMovimientos(
    repos,
    contexto.usuario,
    partidas.map((p) => ({
      tipo: 'Venta',
      sucursalId: sucursal.id,
      sku: p.sku,
      nombreProducto: p.nombre,
      talla: p.talla,
      pares: p.pares,
      motivo: MOTIVOS.ventaMostrador,
      fecha: ahora,
    })),
  );
  return { folio };
}
