import { normalizarExistencia } from '../../../dominio/entidades/existencia.js';
import { normalizarSku } from '../../../dominio/entidades/producto.js';
import { ErrorConflicto, ErrorValidacion } from '../../../dominio/errores.js';
import { enLista, mismo } from './_util.js';

const enteroPositivo = (n, minimo) => Number.isInteger(n) && n >= minimo;

/** @returns {import('../../../aplicacion/puertos/repositorio-existencias.js').RepositorioExistencias} */
export function crearRepositorioExistencias(almacen) {
  const indice = (e, sku, sucursalId, talla) =>
    e.existencias.findIndex((x) => x.sku === normalizarSku(sku) && mismo(x.sucursalId, sucursalId) && x.talla === Number(talla));

  const guardar = (e, sku, sucursalId, talla, pares) => {
    const fila = normalizarExistencia({ sku, sucursalId, talla, pares });
    const i = indice(e, sku, sucursalId, talla);
    if (i === -1) e.existencias.push(fila);
    else e.existencias[i] = fila;
    return fila;
  };

  return {
    async listar({ sku, skus, sucursalId, sucursalIds, conPares } = {}) {
      const lista = skus?.map(normalizarSku);
      return almacen.leer((e) =>
        e.existencias
          .filter((x) => (sku === undefined ? true : x.sku === normalizarSku(sku)))
          .filter((x) => !lista || lista.includes(x.sku))
          .filter((x) => (sucursalId === undefined ? true : mismo(x.sucursalId, sucursalId)))
          .filter((x) => enLista(sucursalIds, x.sucursalId))
          .filter((x) => (conPares ? x.pares > 0 : true))
          .sort((a, b) => a.sku.localeCompare(b.sku) || String(a.sucursalId).localeCompare(String(b.sucursalId), 'en', { numeric: true }) || a.talla - b.talla),
      );
    },
    async obtener(sku, sucursalId, talla) {
      return almacen.leer((e) => e.existencias[indice(e, sku, sucursalId, talla)] ?? null);
    },
    async fijar(sku, sucursalId, talla, pares) {
      if (!enteroPositivo(pares, 0)) throw new ErrorValidacion({ pares: 'Escribe un número válido.' });
      return almacen.escribir((e) => guardar(e, sku, sucursalId, talla, pares));
    },
    async sumar(sku, sucursalId, talla, pares) {
      if (!enteroPositivo(pares, 1)) throw new ErrorValidacion({ pares: 'Escribe un número válido.' });
      return almacen.escribir((e) => {
        const actual = e.existencias[indice(e, sku, sucursalId, talla)]?.pares ?? 0;
        return guardar(e, sku, sucursalId, talla, actual + pares);
      });
    },
    async descontar(sku, sucursalId, talla, pares) {
      if (!enteroPositivo(pares, 1)) throw new ErrorValidacion({ pares: 'Escribe un número válido.' });
      // Verificar y descontar ocurre sin ceder el control (sin await): es atómico.
      return almacen.escribir((e) => {
        const actual = e.existencias[indice(e, sku, sucursalId, talla)]?.pares ?? 0;
        if (actual < pares) {
          throw new ErrorConflicto('No hay existencia suficiente.', {
            sku: normalizarSku(sku),
            sucursalId,
            talla: Number(talla),
            disponibles: actual,
          });
        }
        return guardar(e, sku, sucursalId, talla, actual - pares);
      });
    },
  };
}
