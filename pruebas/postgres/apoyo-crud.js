// Apoyo de las pruebas de CRUD (productos, existencias, sucursales y fotos) en modo PostgreSQL (dueño: backend/05).
//
// - crearContenedorPg(opciones): mismo resultado que `crearContenedorDePrueba` de
//   pruebas/unitarias/autenticacion/_infra.js ({ contenedor, entorno, reloj }), pero sobre la base de pruebas
//   (DATABASE_URL_PRUEBAS) reiniciada con la semilla y las cuentas extra de 04 (cliente1, inactivo, sucursal 4
//   "Cerrada" inactiva; contraseña "semilla"). Así las suites de API del frontend corren SIN CAMBIOS contra
//   PostgreSQL (crud-api.test.js las carga con mock.module).
// - SUSTITUTOS PROVISIONALES, SOLO EN PRUEBAS, de piezas de backend/06 que los casos de uso de 05 tocan de paso:
//     · repos.movimientos (registrar / listar / listarAutores): el alta, la edición y la baja escriben bitácora (6.21);
//     · repos.ventas.listar: el catálogo calcula "más vendidos" con las ventas de 30 días (6.13).
//   Escriben y leen las tablas reales (`movimientos`, `ventas`, `partidas_venta`). Cada uno se desactiva solo en
//   cuanto exista el archivo de 06 (repositorios/movimientos.js o repositorios/ventas.js). Igual que el sustituto
//   de sucursales que usó 04 (apoyo-autenticacion.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizarMovimiento } from '../../src/dominio/entidades/movimiento.js';
import { normalizarVenta } from '../../src/dominio/entidades/venta.js';
import { leerEntorno } from '../../src/configuracion/entorno.js';
import { cargarFabricas, crearInfraestructura } from '../../src/infraestructura/postgres/index.js';
import { crearUnidadDeTrabajo } from '../../src/infraestructura/postgres/unidad-de-trabajo.js';
import { aPesos } from '../../src/infraestructura/postgres/repositorios/_comun.js';
import { reiniciarBaseDePruebas, validarUrlDePruebas } from './infra-de-prueba.js';
import { prepararCuentasDePrueba } from './apoyo-autenticacion.js';

export const URL_PRUEBAS = process.env.DATABASE_URL_PRUEBAS;
export const CONTRASENA = 'semilla';
const silencio = { log() {}, warn() {}, error() {} };
const existe = (archivo) => fs.existsSync(new URL(`../../src/infraestructura/postgres/repositorios/${archivo}`, import.meta.url));
export const HAY_MOVIMIENTOS_REALES = existe('movimientos.js');
export const HAY_VENTAS_REALES = existe('ventas.js');

// ── Sustitutos provisionales (solo pruebas) ──────────────────────────────────────────────────
const COLUMNAS_MOV = `id, fecha, tipo, usuario_id AS "usuarioId", usuario, nombre, rol, sucursal_base AS "sucursalBase",
  sucursal_id AS "sucursalId", destino_id AS "destinoId", recibe, sku, nombre_producto AS "nombreProducto", talla, pares, motivo`;

function movimientosProvisional(ejecutor) {
  return {
    async registrar(datos) {
      const m = normalizarMovimiento(datos);
      const { rows } = await ejecutor.query(
        `INSERT INTO movimientos (fecha, tipo, usuario_id, usuario, nombre, rol, sucursal_base, sucursal_id, destino_id,
                                  recibe, sku, nombre_producto, talla, pares, motivo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING ${COLUMNAS_MOV}`,
        [m.fecha ?? new Date(), m.tipo, m.usuarioId, m.usuario, m.nombre, m.rol, m.sucursalBase, m.sucursalId, m.destinoId,
          m.recibe, m.sku, m.nombreProducto, m.talla, m.pares, m.motivo],
      );
      return normalizarMovimiento(rows[0]);
    },
    async listar({ limite = 1000, desplazamiento = 0 } = {}) {
      const { rows } = await ejecutor.query(
        `SELECT ${COLUMNAS_MOV}, count(*) OVER () AS total FROM movimientos ORDER BY fecha DESC, id DESC LIMIT $1 OFFSET $2`,
        [limite, desplazamiento],
      );
      return { elementos: rows.map(normalizarMovimiento), total: rows[0]?.total ?? 0 };
    },
    async listarAutores() {
      const { rows } = await ejecutor.query('SELECT DISTINCT usuario_id AS id, usuario, nombre FROM movimientos WHERE usuario_id IS NOT NULL ORDER BY nombre');
      return rows;
    },
  };
}

function ventasListarProvisional(ejecutor) {
  return async ({ desde, hasta } = {}) => {
    const { rows } = await ejecutor.query(
      `SELECT v.folio, v.sucursal_id, v.usuario_id, v.forma_pago, v.origen, v.apartado_folio, v.total_centavos, v.fecha,
              v.id_operacion,
              coalesce(json_agg(json_build_object('sku', p.sku, 'nombre', p.nombre, 'talla', p.talla, 'pares', p.pares,
                       'pu', p.precio_unitario_centavos, 'st', p.subtotal_centavos) ORDER BY p.renglon)
                       FILTER (WHERE p.folio IS NOT NULL), '[]') AS partidas
         FROM ventas v LEFT JOIN partidas_venta p ON p.folio = v.folio
        WHERE ($1::timestamptz IS NULL OR v.fecha >= $1) AND ($2::timestamptz IS NULL OR v.fecha < $2)
        GROUP BY v.folio ORDER BY v.fecha DESC, v.folio DESC`,
      [desde ?? null, hasta ?? null],
    );
    return rows.map((v) =>
      normalizarVenta({
        folio: v.folio, sucursalId: v.sucursal_id, usuarioId: v.usuario_id, formaPago: v.forma_pago, origen: v.origen,
        apartadoFolio: v.apartado_folio, total: aPesos(v.total_centavos), fecha: v.fecha, idOperacion: v.id_operacion,
        partidas: v.partidas.map((p) => ({ ...p, precioUnitario: aPesos(p.pu), subtotal: aPesos(p.st) })),
      }),
    );
  };
}

/** Repos con los sustitutos que hagan falta (ninguno cuando 06 haya entregado). */
async function fabricaDeRepos() {
  const { fabricas } = await cargarFabricas();
  return (ejecutor, contexto) => {
    const repos = Object.fromEntries(Object.entries(fabricas).map(([puerto, fabrica]) => [puerto, fabrica(ejecutor, contexto)]));
    if (!HAY_MOVIMIENTOS_REALES) repos.movimientos = Object.freeze(movimientosProvisional(ejecutor));
    if (!HAY_VENTAS_REALES) repos.ventas = Object.freeze({ ...repos.ventas, listar: ventasListarProvisional(ejecutor) });
    return Object.freeze(repos);
  };
}

/**
 * Infraestructura PostgreSQL sobre la base de pruebas.
 * @param {{ reiniciar?: boolean, cuentas?: boolean, temporales?: boolean, rutaFotos?: string }} [opciones]
 */
export async function crearInfraCrud({ reiniciar = true, cuentas = true, temporales = false, rutaFotos } = {}) {
  validarUrlDePruebas(URL_PRUEBAS);
  if (reiniciar) await reiniciarBaseDePruebas(URL_PRUEBAS);
  const infra = await crearInfraestructura({
    databaseUrl: URL_PRUEBAS,
    rutaFotos: rutaFotos ?? fs.mkdtempSync(path.join(os.tmpdir(), 'dd-fotos-crud-pg-')),
    entorno: { nodeEnv: 'test', produccion: false },
    registro: { ...silencio, error: console.error },
    avisarPendientes: false,
  });
  if (reiniciar && cuentas) await prepararCuentasDePrueba(infra.pool, { temporales });
  if (HAY_MOVIMIENTOS_REALES && HAY_VENTAS_REALES) return infra;
  const crearRepos = await fabricaDeRepos();
  return {
    ...infra,
    repos: crearRepos(infra.pool, Object.freeze({ enTransaccion: false, paraActualizar: '' })),
    unidadDeTrabajo: crearUnidadDeTrabajo({ pool: infra.pool, crearRepos, registro: silencio }),
  };
}

export function crearReloj() {
  let desfase = 0;
  return { ahora: () => new Date(Date.now() + desfase), avanzar: (ms) => { desfase += ms; } };
}

export const ENTORNO_PRUEBA = { NODE_ENV: 'test', CONTRASENA_SEMILLA: 'x', SECRETO_SESION: 's'.repeat(32) };

/** Todas las infraestructuras abiertas por crearContenedorPg (se cierran con cerrarContenedoresPg). */
const abiertas = [];
export const ultimaInfra = () => abiertas.at(-1) ?? null;

/**
 * Sustituto de `crearContenedorDePrueba` (pruebas/unitarias/autenticacion/_infra.js) en modo PostgreSQL.
 * @returns {Promise<{ contenedor, entorno, reloj, infra }>}
 */
export async function crearContenedorPg(opciones = {}) {
  const infra = await crearInfraCrud({ temporales: opciones.temporales ?? false });
  abiertas.push(infra);
  const reloj = opciones.reloj ?? crearReloj();
  const contenedor = Object.freeze({
    repos: infra.repos,
    unidadDeTrabajo: infra.unidadDeTrabajo,
    almacenFotos: infra.almacenFotos,
    reloj,
    almacenSesiones: infra.almacenSesiones,
    almacenLimites: null, // límite en memoria: las suites inician sesión muchas veces seguidas
    modo: 'postgres',
    verificarConexion: infra.verificarConexion,
    cerrar: infra.cerrar,
  });
  const entorno = leerEntorno(ENTORNO_PRUEBA);
  return { contenedor, entorno, reloj, infra };
}

export async function cerrarContenedoresPg() {
  while (abiertas.length) await abiertas.pop().cerrar();
}
