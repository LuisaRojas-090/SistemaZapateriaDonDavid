/**
 * @module RepositorioInformes
 * Consultas agregadas de la pantalla de Informes (K1). La implementación simulada calcula con
 * `dominio/reglas-negocio/informes.js`; la de PostgreSQL debe devolver lo mismo con SQL.
 * En todos los filtros: `desde` inclusivo, `hasta` exclusivo (ISO), `sucursalIds` nulo = todas.
 *
 * @typedef {{ desde?: string|null, hasta?: string|null, sucursalIds?: (number|string)[]|null }} FiltroInforme
 *
 * @callback TotalesVentas
 * @param {FiltroInforme} filtro
 * @returns {Promise<{ vendido: number, tickets: number, pares: number }>}
 *
 * @callback RankingProductos
 * @param {FiltroInforme & { limite?: number }} filtro
 * @returns {Promise<{ posicion: number, sku: string, nombre: string, marca: string, pares: number, importe: number }[]>}
 *   orden: pares desc, importe desc, sku
 *
 * @callback CorteDeCaja
 * @param {FiltroInforme} filtro
 * @returns {Promise<{ filas: { sucursalId, concepto: 'Venta'|'Anticipo', formaPago: string, tickets: number, total: number }[],
 *                     totalGeneral: number, ticketsTotales: number }>}
 *
 * @callback ParesEnApartado
 * @param {{ sucursalIds?: (number|string)[]|null, ahora: string|Date }} filtro
 * @returns {Promise<number>} pares en Confirmada y Apartado no vencidos
 *
 * @callback StockCritico
 * @param {{ sucursalIds?: (number|string)[]|null }} filtro
 * @returns {Promise<{ sku: string, nombre: string, marca: string, sucursalId, pares: number }[]>} modelo-sucursal con 1–3 pares
 *
 * @typedef {Object} RepositorioInformes
 * @property {TotalesVentas} totalesVentas
 * @property {RankingProductos} rankingProductos
 * @property {CorteDeCaja} corteDeCaja
 * @property {ParesEnApartado} paresEnApartado
 * @property {StockCritico} stockCritico
 */
export const METODOS = Object.freeze(['totalesVentas', 'rankingProductos', 'corteDeCaja', 'paresEnApartado', 'stockCritico']);
