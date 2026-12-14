// Apoyo de las pruebas de operaciones (ventas, apartados, traspasos, movimientos, folios) en modo PostgreSQL
// (dueño: backend/06).
//
// - crearContenedorOperaciones(opciones): mismo resultado que `crearContenedorDePrueba` de
//   pruebas/unitarias/autenticacion/_infra.js ({ contenedor, entorno, reloj }) sobre la base de pruebas
//   (DATABASE_URL_PRUEBAS) reiniciada con la semilla y las cuentas extra de 04 (cliente1, inactivo, sucursal 4
//   "Cerrada"). Con él, las suites de API y de casos de uso del frontend corren SIN CAMBIOS contra PostgreSQL
//   (operaciones-api.test.js las carga con mock.module).
// - SUSTITUTO PROVISIONAL, SOLO EN PRUEBAS, de `repos.operaciones` (backend/08): la venta y las acciones de
//   apartados con `idOperacion` pasan por `ejecutarIdempotente`. Escribe y lee la tabla real `operaciones`
//   dentro de la misma unidad de trabajo. Se desactiva solo en cuanto exista repositorios/operaciones.js.
//   Mismo criterio que los sustitutos de 04 (apoyo-autenticacion.js) y 05 (apoyo-crud.js).
// - SUSTITUTO PROVISIONAL, SOLO EN PRUEBAS, de `repos.informes.totalesVentas` y `corteDeCaja` (backend/07): ver
//   informesProvisional.
import fs from 'node:fs';
import { normalizarOperacionSincronizada } from '../../src/dominio/entidades/operacion-sincronizada.js';
import { ErrorConflicto } from '../../src/dominio/errores.js';
import * as reglasInformes from '../../src/dominio/reglas-negocio/informes.js';
import { cargarFabricas } from '../../src/infraestructura/postgres/index.js';
import { crearUnidadDeTrabajo } from '../../src/infraestructura/postgres/unidad-de-trabajo.js';
import { consultar, consultarUno } from '../../src/infraestructura/postgres/repositorios/_comun.js';
import { crearTareaVencimientos } from '../../src/infraestructura/tareas/vencimientos.js';
import { leerEntorno } from '../../src/configuracion/entorno.js';
import { CONTRASENA, ENTORNO_PRUEBA, URL_PRUEBAS, crearInfraCrud, crearReloj } from './apoyo-crud.js';

export { CONTRASENA, ENTORNO_PRUEBA, URL_PRUEBAS, crearReloj };

const silencio = { log() {}, warn() {}, error() {} };
export const HAY_OPERACIONES_REALES = fs.existsSync(new URL('../../src/infraestructura/postgres/repositorios/operaciones.js', import.meta.url));
export const HAY_INFORMES_REALES = fs.existsSync(new URL('../../src/infraestructura/postgres/consultas/informes.js', import.meta.url));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Sustituto provisional de repos.operaciones (solo pruebas) ────────────────────────────────
function operacionesProvisional(ejecutor) {
  const aEntidad = (f) =>
    normalizarOperacionSincronizada({
      idOperacion: f.id_operacion,
      tipo: f.tipo,
      usuarioId: f.usuario_id,
      recibidaEn: f.recibida_en,
      resultado: f.resultado,
      detalle: f.detalle,
    });
  return Object.freeze({
    async obtener(idOperacion) {
      if (typeof idOperacion !== 'string' || !UUID.test(idOperacion)) return null;
      const f = await consultarUno(ejecutor, 'SELECT * FROM operaciones WHERE id_operacion = $1', [idOperacion]);
      return f ? aEntidad(f) : null;
    },
    async registrar(datos) {
      const op = normalizarOperacionSincronizada(datos);
      const filas = await consultar(
        ejecutor,
        `INSERT INTO operaciones (id_operacion, tipo, usuario_id, recibida_en, resultado, detalle)
         VALUES ($1, $2, $3, coalesce($4, now()), $5, $6) RETURNING *`,
        [op.idOperacion, op.tipo, op.usuarioId, op.recibidaEn, op.resultado, op.detalle === null ? null : JSON.stringify(op.detalle)],
        { restricciones: { operaciones_pkey: () => new ErrorConflicto('La operación ya se registró.') } },
      );
      return aEntidad(filas[0]);
    },
  });
}

// ── Sustituto provisional de repos.informes.corteDeCaja (solo pruebas) ───────────────────────
// Los escenarios 8 y 12 terminan leyendo el corte y los totales (07). Mientras 07 no entregue consultas/informes.js,
// se calculan con las MISMAS funciones del dominio que usa el simulado, sobre `ventas.listar` y `anticipos.listar`
// reales de 06: comprueba que los datos que 06 guarda (venta por el saldo + anticipo) son los correctos.
// Los demás métodos de informes siguen respondiendo "No implementado".
function informesProvisional(informesBase, repos) {
  const filtro = ({ desde = null, hasta = null, sucursalIds = null } = {}) => ({
    desde: desde ?? undefined,
    hasta: hasta ?? undefined,
    sucursalIds: sucursalIds ?? undefined,
  });
  return Object.freeze({
    ...informesBase,
    async totalesVentas(f) {
      return reglasInformes.totalesVentas(await repos.ventas.listar(filtro(f)));
    },
    async corteDeCaja(f) {
      const [ventas, anticipos] = await Promise.all([repos.ventas.listar(filtro(f)), repos.anticipos.listar(filtro(f))]);
      return reglasInformes.corteDeCaja(ventas, anticipos);
    },
  });
}

/** Infraestructura PostgreSQL con los sustitutos de operaciones (08) e informes.corteDeCaja (07) si faltan. */
export async function crearInfraOperaciones(opciones = {}) {
  const infra = await crearInfraCrud(opciones);
  // Las suites crean un contenedor por prueba y no los cierran hasta el final: las conexiones inactivas se
  // sueltan pronto para no llegar al máximo de conexiones del servidor (el pool vuelve a abrir si hace falta).
  infra.pool.options.idleTimeoutMillis = 250;
  if (HAY_OPERACIONES_REALES && HAY_INFORMES_REALES) return infra;
  const { fabricas } = await cargarFabricas();
  const crearRepos = (ejecutor, contexto) => {
    const repos = Object.fromEntries(Object.entries(fabricas).map(([puerto, fabrica]) => [puerto, fabrica(ejecutor, contexto)]));
    if (!HAY_OPERACIONES_REALES) repos.operaciones = operacionesProvisional(ejecutor);
    if (!HAY_INFORMES_REALES) repos.informes = informesProvisional(repos.informes, repos);
    return Object.freeze(repos);
  };
  return {
    ...infra,
    repos: crearRepos(infra.pool, Object.freeze({ enTransaccion: false, paraActualizar: '' })),
    unidadDeTrabajo: crearUnidadDeTrabajo({ pool: infra.pool, crearRepos, registro: silencio }),
  };
}

const abiertas = [];

/**
 * Sustituto de `crearContenedorDePrueba` en modo PostgreSQL (misma forma que el del simulado).
 * @param {{ reloj?: object, temporales?: boolean, reiniciar?: boolean }} [opciones]
 *   `reiniciar: false` = OTRA INSTANCIA sobre la misma base (su propio pool, sin vaciar ni sembrar): simula
 *   un segundo servidor para las pruebas de concurrencia entre instancias.
 * @returns {Promise<{ contenedor, entorno, reloj, infra }>}
 */
export async function crearContenedorOperaciones(opciones = {}) {
  const reiniciar = opciones.reiniciar ?? true;
  const infra = await crearInfraOperaciones({ temporales: opciones.temporales ?? false, reiniciar, cuentas: reiniciar });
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
    tareas: Object.freeze({ vencimientos: crearTareaVencimientos({ pool: infra.pool, registro: silencio }) }),
    cerrar: infra.cerrar,
  });
  return { contenedor, entorno: leerEntorno(ENTORNO_PRUEBA), reloj, infra };
}

export async function cerrarContenedoresOperaciones() {
  while (abiertas.length) await abiertas.pop().cerrar();
}
