// RepositorioProductos en PostgreSQL (dueño: backend/05). Puerto: src/aplicacion/puertos/repositorio-productos.js.
// Contrato: pruebas/contratos/suites/productos.js. Consultas principales: docs/contratos/postgres.md §14.2.
//
// - `tallas` del modelo = tallas declaradas (`productos.tallas`) ∪ tallas con fila en `existencias`
//   (todas, incluso con 0 pares), ordenadas. La semilla declara tallas sin existencia (DD-1110 talla 25).
// - `fotos` = 4 ranuras armadas desde `fotos_producto` (sin fila = null). Se escriben aquí, en la misma
//   sentencia que el producto, para que la foto y el producto se confirmen o reviertan juntos.
// - Precio: pesos en el dominio, centavos en la base (`aCentavos` / `aPesos`). Material '' ↔ NULL.
// - `actualizar` cambia solo los campos presentes, en una sentencia; el SKU nunca cambia.
// - Dentro de una unidad de trabajo `obtener` bloquea la fila del modelo (`FOR NO KEY UPDATE`): los casos de
//   uso de fotos leen las 4 ranuras y escriben el arreglo completo. NO KEY para no frenar las altas de
//   existencias del mismo modelo (su llave foránea toma KEY SHARE).
// - Sin filtros del catálogo en SQL: los calcula el caso de uso (DB-02). Orden por SKU igual al del simulado
//   (COLLATE "C" sobre el alfabeto de productos_sku_check).
import { normalizarProducto, normalizarSku, RANURAS_FOTO } from '../../../dominio/entidades/producto.js';
import { ErrorNoEncontrado } from '../../../dominio/errores.js';
import { aCentavos, aFecha, aPesos, consultar, consultarUno } from './_comun.js';

const SELECT = `
  SELECT p.sku, p.nombre, p.marca, p.categoria, p.genero, p.material, p.precio_centavos, p.descripcion,
         ARRAY(SELECT unnest(p.tallas) UNION SELECT e.talla FROM existencias e WHERE e.sku = p.sku ORDER BY 1) AS tallas,
         ARRAY(SELECT f.ruta FROM generate_series(0, ${RANURAS_FOTO - 1}) AS r(ranura)
                 LEFT JOIN fotos_producto f ON f.sku = p.sku AND f.ranura = r.ranura
                ORDER BY r.ranura) AS fotos,
         p.mas_vendido_semilla, p.creado_en, p.actualizado_en
    FROM productos p`;

function aEntidad(f) {
  return normalizarProducto({
    sku: f.sku,
    nombre: f.nombre,
    marca: f.marca,
    categoria: f.categoria,
    genero: f.genero,
    material: f.material ?? '',
    precio: aPesos(f.precio_centavos),
    descripcion: f.descripcion,
    tallas: f.tallas,
    fotos: f.fotos,
    masVendidoSemilla: f.mas_vendido_semilla,
    creadoEn: f.creado_en,
    actualizadoEn: f.actualizado_en,
  });
}

const textoONull = (t) => (t === '' ? null : t);

/** Campo del dominio → [columna, conversión del valor normalizado, expresión SQL con el parámetro $n]. */
const CAMPOS = Object.freeze({
  nombre: ['nombre', (p) => p.nombre, (n) => `$${n}`],
  marca: ['marca', (p) => p.marca, (n) => `$${n}`],
  categoria: ['categoria', (p) => p.categoria, (n) => `$${n}`],
  genero: ['genero', (p) => p.genero, (n) => `$${n}`],
  material: ['material', (p) => textoONull(p.material), (n) => `$${n}`],
  precio: ['precio_centavos', (p) => aCentavos(p.precio), (n) => `$${n}::integer`],
  descripcion: ['descripcion', (p) => p.descripcion, (n) => `$${n}`],
  tallas: ['tallas', (p) => [...p.tallas], (n) => `$${n}::smallint[]`],
  masVendidoSemilla: ['mas_vendido_semilla', (p) => p.masVendidoSemilla, (n) => `$${n}::boolean`],
  // Fechas: sin valor se conserva la actual (las columnas son NOT NULL).
  creadoEn: ['creado_en', (p) => aFecha(p.creadoEn), (n) => `coalesce($${n}::timestamptz, creado_en)`],
  actualizadoEn: ['actualizado_en', (p) => aFecha(p.actualizadoEn), (n) => `coalesce($${n}::timestamptz, actualizado_en)`],
});

/** Ranuras ocupadas → [ranuras[], rutas[]] para `unnest`. */
function fotosOcupadas(fotos) {
  const ranuras = [];
  const rutas = [];
  fotos.forEach((ruta, ranura) => {
    if (ruta) {
      ranuras.push(ranura);
      rutas.push(ruta);
    }
  });
  return [ranuras, rutas];
}

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @param {import('./_comun.js').ContextoRepositorio} contexto
 * @returns {import('../../../aplicacion/puertos/repositorio-productos.js').RepositorioProductos}
 */
export function crearRepositorioProductos(ejecutor, { enTransaccion = false } = {}) {
  const bloqueo = enTransaccion ? ' FOR NO KEY UPDATE OF p' : '';

  const leer = async (sku) => {
    const fila = await consultarUno(ejecutor, `${SELECT} WHERE p.sku = $1${bloqueo}`, [normalizarSku(sku)]);
    return fila ? aEntidad(fila) : null;
  };

  return {
    async listar({ skus } = {}) {
      const buscados = Array.isArray(skus) ? skus.map(normalizarSku) : null;
      if (buscados && !buscados.length) return [];
      // Orden por SKU en SQL: con COLLATE "C" es el mismo que localeCompare del simulado (ver existencias.js, ORDEN).
      const filas = await consultar(ejecutor, `${SELECT} WHERE ($1::text[] IS NULL OR p.sku = ANY($1)) ORDER BY p.sku COLLATE "C"`, [buscados]);
      return filas.map(aEntidad);
    },

    obtener: leer,

    async crear(datos = {}) {
      // Normalizar primero: el SKU en mayúsculas pasa el check y un duplicado llega como productos_pkey (M-PR-11).
      const p = normalizarProducto(datos);
      const [ranuras, rutas] = fotosOcupadas(p.fotos);
      await consultar(
        ejecutor,
        `WITH nuevo AS (
           INSERT INTO productos (sku, nombre, marca, categoria, genero, material, precio_centavos, descripcion,
                                  tallas, mas_vendido_semilla, creado_en, actualizado_en)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::smallint[], $10,
                   coalesce($11::timestamptz, now()), coalesce($12::timestamptz, $11::timestamptz, now()))
           RETURNING sku
         )
         INSERT INTO fotos_producto (sku, ranura, ruta)
         SELECT nuevo.sku, x.ranura, x.ruta FROM nuevo, unnest($13::smallint[], $14::text[]) AS x(ranura, ruta)`,
        [
          p.sku, p.nombre, p.marca, p.categoria, p.genero, textoONull(p.material), aCentavos(p.precio), p.descripcion,
          [...p.tallas], p.masVendidoSemilla, aFecha(p.creadoEn), aFecha(p.actualizadoEn), ranuras, rutas,
        ],
      );
      return leer(p.sku);
    },

    async actualizar(sku, cambios = {}) {
      const clave = normalizarSku(sku);
      // Mismas normalizaciones que el simulado (normalizarProducto), aplicadas solo a los campos presentes.
      const normal = normalizarProducto({ ...cambios, sku: clave });
      const valores = [clave];
      const asignaciones = [];
      for (const [campo, [columna, convertir, expresion]] of Object.entries(CAMPOS)) {
        if (cambios[campo] === undefined) continue;
        valores.push(convertir(normal));
        asignaciones.push(`${columna} = ${expresion(valores.length)}`);
      }
      if (!asignaciones.length) asignaciones.push('nombre = nombre'); // comprueba que existe y bloquea la fila

      let sql = `UPDATE productos SET ${asignaciones.join(', ')} WHERE sku = $1 RETURNING sku`;
      if (cambios.fotos !== undefined) {
        const [ranuras, rutas] = fotosOcupadas(normal.fotos);
        valores.push(ranuras, rutas);
        const r = valores.length - 1;
        const t = valores.length;
        sql = `WITH cambiado AS (${sql}),
          quitadas AS (
            DELETE FROM fotos_producto f USING cambiado
             WHERE f.sku = cambiado.sku AND NOT (f.ranura = ANY($${r}::smallint[]))
          ),
          puestas AS (
            INSERT INTO fotos_producto (sku, ranura, ruta)
            SELECT cambiado.sku, x.ranura, x.ruta FROM cambiado, unnest($${r}::smallint[], $${t}::text[]) AS x(ranura, ruta)
            ON CONFLICT (sku, ranura) DO UPDATE
              SET ruta = EXCLUDED.ruta,
                  actualizada_en = CASE WHEN fotos_producto.ruta = EXCLUDED.ruta THEN fotos_producto.actualizada_en ELSE now() END
          )
          SELECT sku FROM cambiado`;
      }
      const fila = await consultarUno(ejecutor, sql, valores);
      if (!fila) throw new ErrorNoEncontrado('M-GEN-09');
      return leer(clave);
    },
  };
}
