// Cálculos de la pantalla de Informes (K1). La implementación simulada de RepositorioInformes
// los usa tal cual; la de PostgreSQL debe devolver exactamente lo mismo con SQL.
import { enRango } from './fechas.js';
import { redondearDinero } from './formato.js';
import { stockCritico as filasStockCritico } from './inventario.js';

const visible = (sucursalIds, id) => !sucursalIds || sucursalIds.some((s) => String(s) === String(id));

/** Ventas dentro del periodo y de las sucursales visibles (`sucursalIds` nulo = todas). */
export function filtrarPorPeriodo(registros, { desde = null, hasta = null, sucursalIds = null } = {}) {
  return registros.filter((r) => enRango(r.fecha, desde, hasta) && visible(sucursalIds, r.sucursalId));
}

/** Totales del reporte: Vendido · Tickets · Pares. */
export function totalesVentas(ventas) {
  return {
    vendido: redondearDinero(ventas.reduce((s, v) => s + v.total, 0)),
    tickets: ventas.length,
    pares: ventas.reduce((s, v) => s + v.partidas.reduce((x, p) => x + p.pares, 0), 0),
  };
}

/**
 * Ranking de modelos por pares y luego importe (K1 top 3 y top 10).
 * @param {object[]} ventas
 * @param {object[]} productos para nombre y marca
 * @param {number} [limite]
 * @returns {{ posicion, sku, nombre, marca, pares, importe }[]}
 */
export function rankingProductos(ventas, productos, limite = 10) {
  const porSku = new Map(productos.map((p) => [p.sku, p]));
  const mapa = new Map();
  for (const v of ventas) {
    for (const p of v.partidas) {
      const fila = mapa.get(p.sku) ?? { sku: p.sku, nombre: porSku.get(p.sku)?.nombre ?? p.nombre, marca: porSku.get(p.sku)?.marca ?? '', pares: 0, importe: 0 };
      fila.pares += p.pares;
      fila.importe = redondearDinero(fila.importe + p.subtotal);
      mapa.set(p.sku, fila);
    }
  }
  return [...mapa.values()]
    .sort((a, b) => b.pares - a.pares || b.importe - a.importe || a.sku.localeCompare(b.sku))
    .slice(0, limite)
    .map((f, i) => ({ posicion: i + 1, ...f }));
}

/**
 * Corte de caja: agrupa por sucursal, concepto y forma de pago; incluye ventas y anticipos.
 * @returns {{ filas: { sucursalId, concepto: 'Venta'|'Anticipo', formaPago, tickets, total }[], totalGeneral: number, ticketsTotales: number }}
 */
export function corteDeCaja(ventas, anticipos) {
  const mapa = new Map();
  const sumar = (sucursalId, concepto, formaPago, monto) => {
    const k = `${sucursalId}|${concepto}|${formaPago}`;
    const fila = mapa.get(k) ?? { sucursalId, concepto, formaPago, tickets: 0, total: 0 };
    fila.tickets += 1;
    fila.total = redondearDinero(fila.total + monto);
    mapa.set(k, fila);
  };
  for (const v of ventas) sumar(v.sucursalId, 'Venta', v.formaPago, v.total);
  for (const a of anticipos) sumar(a.sucursalId, 'Anticipo', a.formaPago, a.monto);
  const filas = [...mapa.values()].sort(
    (a, b) =>
      String(a.sucursalId).localeCompare(String(b.sucursalId)) ||
      a.concepto.localeCompare(b.concepto) ||
      a.formaPago.localeCompare(b.formaPago),
  );
  return {
    filas,
    totalGeneral: redondearDinero(filas.reduce((s, f) => s + f.total, 0)),
    ticketsTotales: filas.reduce((s, f) => s + f.tickets, 0),
  };
}

/** "Productos en apartado": pares en Confirmada y Apartado, no vencidos. */
export function paresEnApartado(apartados, ahora, sucursalIds = null) {
  const t = new Date(ahora).getTime();
  return apartados
    .filter(
      (a) =>
        (a.estado === 'Confirmada' || a.estado === 'Apartado') &&
        new Date(a.fechaLimite).getTime() >= t &&
        visible(sucursalIds, a.sucursalId),
    )
    .reduce((s, a) => s + a.pares, 0);
}

/**
 * "Productos con stock crítico (≤ 3 pares)": SKU · Modelo/Marca · Sucursal · Stock total.
 * @returns {{ sku, nombre, marca, sucursalId, pares }[]}
 */
export function stockCriticoDetallado(existencias, productos, sucursalIds = null) {
  const porSku = new Map(productos.map((p) => [p.sku, p]));
  return filasStockCritico(existencias.filter((e) => visible(sucursalIds, e.sucursalId)))
    .map((f) => ({ ...f, nombre: porSku.get(f.sku)?.nombre ?? '', marca: porSku.get(f.sku)?.marca ?? '' }))
    // Desempate por sucursal (backend/07): sin él, el orden de dos sucursales con el mismo modelo y los mismos
    // pares dependía del orden de inserción del arreglo en memoria y PostgreSQL no podía reproducirlo.
    .sort((a, b) => a.pares - b.pares || a.sku.localeCompare(b.sku) || Number(a.sucursalId) - Number(b.sucursalId));
}
