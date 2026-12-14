// K1 · GET /api/v1/informes/resumen (api.md §4.8): indicadores, accesos directos, top 3, corte de caja del día,
// ventas del día por partida y stock crítico. Todo sale del puerto RepositorioInformes (agregados) y de los
// repositorios de ventas, apartados y traspasos (listas y conteos); la vista no calcula nada.
import { FORMAS_PAGO } from '../../../dominio/entidades/venta.js';
import { rangoPeriodo } from '../../../dominio/reglas-negocio/fechas.js';
import { revisarVencimientos } from '../apartados/index.js';
import { alcanceDe, exigirInformes, mismo, nombreSucursal, sucursalesDelFiltro } from './_comun.js';

/** Estados que cuentan en "Apartados pendientes (n)": los que esperan acción del personal. */
export const ESTADOS_PENDIENTES = Object.freeze(['Registrada', 'WhatsApp abierto', 'Confirmada']);

const ORDEN_CONCEPTO = Object.freeze({ Venta: 0, Anticipo: 1 });
const ordenFormaPago = (f) => {
  const i = FORMAS_PAGO.indexOf(f);
  return i === -1 ? FORMAS_PAGO.length : i;
};

/**
 * @param {object} contenedor
 * @param {object} contexto req.contexto
 * @param {Date|string} [ahora] por omisión `contenedor.reloj.ahora()`
 * @returns {Promise<{ alcance: string, generado: string, accesos: { apartadosPendientes: number, traspasosPorRecibir: number },
 *   indicadores: { dineroVendidoHoy: number, paresEnApartado: number, alertasStockCritico: number },
 *   top3: object[], corteDeCaja: { filas: object[], totalGeneral: number, ticketsTotales: number },
 *   ventasHoy: object[], stockCritico: object[] }>}
 */
export async function consultarResumen(contenedor, contexto, ahora) {
  exigirInformes(contexto);
  const momento = new Date(ahora ?? contenedor.reloj.ahora());
  // 6.6: antes de contar piezas en apartado y apartados pendientes (los vencidos ya no cuentan).
  await revisarVencimientos(contenedor, contexto, { ahora: momento });

  const { repos } = contenedor;
  const sucursalIds = sucursalesDelFiltro(contexto);
  const { desde, hasta } = rangoPeriodo('hoy', momento);
  const hoy = { desde, hasta, sucursalIds };

  const [sucursales, totalesHoy, paresEnApartado, stockCritico, top3, corte, ventas, pendientes, enTransito] = await Promise.all([
    repos.sucursales.listar(),
    repos.informes.totalesVentas(hoy),
    repos.informes.paresEnApartado({ sucursalIds, ahora: momento.toISOString() }),
    repos.informes.stockCritico({ sucursalIds }),
    repos.informes.rankingProductos({ limite: 3, sucursalIds }), // todo el historial (D-06)
    repos.informes.corteDeCaja(hoy),
    repos.ventas.listar(hoy),
    repos.apartados.listar({ sucursalIds, estados: [...ESTADOS_PENDIENTES] }),
    repos.traspasos.listar({ estado: 'En tránsito' }),
  ]);

  // Traspasos por recibir: en tránsito hacia la sucursal de trabajo; el admin, todos.
  const porRecibir = contexto.rol === 'admin' ? enTransito : enTransito.filter((t) => mismo(t.destinoId, contexto.sucursalTrabajo?.id));

  // Corte de caja: sucursales en el orden de la lista (principal primero), ventas antes que anticipos y
  // formas de pago en el orden de FORMAS_PAGO. El orden del puerto no importa.
  const posicion = new Map(sucursales.map((s, i) => [String(s.id), i]));
  const filas = corte.filas
    .map((f) => ({ sucursalId: f.sucursalId, sucursal: nombreSucursal(sucursales, f.sucursalId), concepto: f.concepto, formaPago: f.formaPago, tickets: f.tickets, total: f.total }))
    .sort(
      (a, b) =>
        (posicion.get(String(a.sucursalId)) ?? 1e9) - (posicion.get(String(b.sucursalId)) ?? 1e9) ||
        ORDEN_CONCEPTO[a.concepto] - ORDEN_CONCEPTO[b.concepto] ||
        ordenFormaPago(a.formaPago) - ordenFormaPago(b.formaPago),
    );

  // Ventas realizadas hoy: una fila por partida, la venta más reciente primero (orden del repositorio).
  const ventasHoy = ventas.flatMap((v) =>
    v.partidas.map((p) => ({
      folio: v.folio,
      fecha: v.fecha,
      sucursal: nombreSucursal(sucursales, v.sucursalId),
      sku: p.sku,
      articulo: p.nombre,
      talla: p.talla,
      pares: p.pares,
      subtotal: p.subtotal,
    })),
  );

  return {
    alcance: alcanceDe(contexto),
    generado: momento.toISOString(),
    accesos: { apartadosPendientes: pendientes.length, traspasosPorRecibir: porRecibir.length },
    indicadores: {
      dineroVendidoHoy: totalesHoy.vendido,
      paresEnApartado,
      alertasStockCritico: stockCritico.length,
    },
    top3,
    corteDeCaja: { filas, totalGeneral: corte.totalGeneral, ticketsTotales: corte.ticketsTotales },
    ventasHoy,
    stockCritico: stockCritico.map((s) => ({ sku: s.sku, nombre: s.nombre, marca: s.marca, sucursalId: s.sucursalId, sucursal: nombreSucursal(sucursales, s.sucursalId), pares: s.pares })),
  };
}
