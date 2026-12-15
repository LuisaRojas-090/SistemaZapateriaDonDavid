// Infraestructura del modo PostgreSQL (dueño: backend/02). Exporta la MISMA forma que
// src/infraestructura/simulado/index.js:
//   crearInfraestructura(config) → { repos, unidadDeTrabajo, almacenFotos, almacenSesiones, almacenLimites, modo,
//                                    verificarConexion, cerrar }
// Cada repositorio vive en su archivo (territorio de su agente) y se carga aquí por convención:
// si el archivo aún no existe se usa un sustituto cuyos métodos fallan con
// "No implementado: repos.<puerto>.<método> (backend/NN)". Así la app arranca desde la fase 1 y
// cada agente solo agrega su archivo, sin tocar este índice.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { METODOS_POR_REPOSITORIO, METODOS_ALMACEN_FOTOS } from '../../aplicacion/puertos/index.js';
import { crearPool, verificarConexion as verificar, cerrarPool } from './pool.js';
import { crearUnidadDeTrabajo } from './unidad-de-trabajo.js';
import { crearNoImplementado } from './repositorios/_comun.js';
import { crearTareaVencimientos } from '../tareas/vencimientos.js';
import { crearTareaLimpiezaOperaciones } from '../tareas/limpieza-operaciones.js';

/**
 * Puerto → archivo, función fábrica y agente responsable (plan-backend §2).
 * Firma de toda fábrica de repositorio: `crearRepositorioX(ejecutor, contexto)`
 * (ver repositorios/_comun.js → ContextoRepositorio y postgres.md §4).
 */
export const PIEZAS = Object.freeze([
  { puerto: 'sucursales', archivo: './repositorios/sucursales.js', fabrica: 'crearRepositorioSucursales', agente: 'backend/05' },
  { puerto: 'usuarios', archivo: './repositorios/usuarios.js', fabrica: 'crearRepositorioUsuarios', agente: 'backend/04' },
  { puerto: 'clientes', archivo: './repositorios/clientes.js', fabrica: 'crearRepositorioClientes', agente: 'backend/04' },
  { puerto: 'productos', archivo: './repositorios/productos.js', fabrica: 'crearRepositorioProductos', agente: 'backend/05' },
  { puerto: 'existencias', archivo: './repositorios/existencias.js', fabrica: 'crearRepositorioExistencias', agente: 'backend/05' },
  { puerto: 'ventas', archivo: './repositorios/ventas.js', fabrica: 'crearRepositorioVentas', agente: 'backend/06' },
  { puerto: 'anticipos', archivo: './repositorios/anticipos.js', fabrica: 'crearRepositorioAnticipos', agente: 'backend/06' },
  { puerto: 'apartados', archivo: './repositorios/apartados.js', fabrica: 'crearRepositorioApartados', agente: 'backend/06' },
  { puerto: 'traspasos', archivo: './repositorios/traspasos.js', fabrica: 'crearRepositorioTraspasos', agente: 'backend/06' },
  { puerto: 'movimientos', archivo: './repositorios/movimientos.js', fabrica: 'crearRepositorioMovimientos', agente: 'backend/06' },
  { puerto: 'operaciones', archivo: './repositorios/operaciones.js', fabrica: 'crearRepositorioOperaciones', agente: 'backend/08' },
  { puerto: 'folios', archivo: './repositorios/folios.js', fabrica: 'crearRepositorioFolios', agente: 'backend/06' },
  { puerto: 'informes', archivo: './consultas/informes.js', fabrica: 'crearRepositorioInformes', agente: 'backend/07' },
  { puerto: 'sesiones', archivo: './repositorios/sesiones.js', fabrica: 'crearRepositorioSesiones', agente: 'backend/04' },
]);

/** Piezas que no son repositorios (también por convención). */
export const OTRAS_PIEZAS = Object.freeze({
  almacenFotos: { archivo: './almacen-fotos.js', fabrica: 'crearAlmacenFotos', agente: 'backend/05' },
  // Vive en infraestructura/ (no en src/seguridad/) porque necesita el pool y la regla de capas
  // (pruebas/unitarias/dominio/capas.test.js) no deja que infraestructura importe seguridad.
  almacenSesiones: { archivo: './almacen-sesiones.js', fabrica: 'crearAlmacenSesiones', agente: 'backend/04' },
  // Almacén de express-rate-limit (DB-17, SC-08): el contenedor lo pasa a src/seguridad/limitadores.js.
  almacenLimites: { archivo: './almacen-limites.js', fabrica: 'crearAlmacenLimites', agente: 'backend/04' },
});

/** Importa un módulo de esta carpeta si existe; null si todavía no lo escribió su agente. */
async function importarSiExiste(archivo, fabrica) {
  const url = new URL(archivo, import.meta.url);
  if (!fs.existsSync(fileURLToPath(url))) return null;
  const modulo = await import(url.href);
  if (typeof modulo[fabrica] !== 'function') {
    throw new Error(`src/infraestructura/postgres/${archivo.slice(2)} debe exportar ${fabrica}().`);
  }
  return modulo[fabrica];
}

/** Carga las fábricas presentes. @returns {Promise<{ fabricas: Record<string, Function>, pendientes: string[] }>} */
export async function cargarFabricas() {
  const fabricas = {};
  const pendientes = [];
  for (const pieza of PIEZAS) {
    const fabrica = await importarSiExiste(pieza.archivo, pieza.fabrica);
    if (fabrica) {
      fabricas[pieza.puerto] = fabrica;
    } else {
      pendientes.push(`repos.${pieza.puerto} (${pieza.agente})`);
      const sustituto = crearNoImplementado(pieza.puerto, METODOS_POR_REPOSITORIO[pieza.puerto], pieza.agente);
      fabricas[pieza.puerto] = () => sustituto;
    }
  }
  return { fabricas, pendientes };
}

/**
 * @param {{ databaseUrl: string, rutaFotos: string, rutaSemilla?: string, contrasenaSemilla?: string,
 *           entorno?: object, registro?: Pick<Console, 'warn'|'error'>, avisarPendientes?: boolean }} config
 *   Los campos los pasa src/configuracion/contenedor.js. La semilla NO se carga aquí: la cargan
 *   `npm run db:sembrar` / `db:reiniciar` (backend/03).
 */
export async function crearInfraestructura(config) {
  const { databaseUrl, rutaFotos, entorno, registro = console, avisarPendientes = true } = config;
  const { fabricas, pendientes } = await cargarFabricas();
  const crearAlmacenFotos = await importarSiExiste(OTRAS_PIEZAS.almacenFotos.archivo, OTRAS_PIEZAS.almacenFotos.fabrica);
  const crearAlmacenSesiones = await importarSiExiste(OTRAS_PIEZAS.almacenSesiones.archivo, OTRAS_PIEZAS.almacenSesiones.fabrica);
  const crearAlmacenLimites = await importarSiExiste(OTRAS_PIEZAS.almacenLimites.archivo, OTRAS_PIEZAS.almacenLimites.fabrica);
  if (!crearAlmacenFotos) pendientes.push(`almacenFotos (${OTRAS_PIEZAS.almacenFotos.agente})`);

  const pool = crearPool(databaseUrl);

  /** Crea los 14 repositorios ligados a un ejecutor (pool o cliente de la transacción). */
  const crearRepos = (ejecutor, contexto) =>
    Object.freeze(Object.fromEntries(PIEZAS.map(({ puerto }) => [puerto, fabricas[puerto](ejecutor, contexto)])));

  const repos = crearRepos(pool, Object.freeze({ enTransaccion: false, paraActualizar: '' }));
  const unidadDeTrabajo = crearUnidadDeTrabajo({ pool, crearRepos, registro });
  const almacenFotos = crearAlmacenFotos
    ? crearAlmacenFotos({ ejecutor: pool, rutaFotos })
    : crearNoImplementado('almacenFotos', METODOS_ALMACEN_FOTOS, OTRAS_PIEZAS.almacenFotos.agente, '');
  const almacenSesiones = crearAlmacenSesiones ? crearAlmacenSesiones({ pool, entorno, registro }) : null;
  const almacenLimites = crearAlmacenLimites ? crearAlmacenLimites({ pool, registro }) : null;

  if (avisarPendientes && pendientes.length) {
    registro.warn(`[postgres] Sin implementar todavía (responden "No implementado"): ${pendientes.join(', ')}`);
  }
  if (!(await verificar(pool))) {
    // No se detiene el arranque: el pool reconecta solo y /api/v1/salud responde 503 mientras tanto.
    registro.error('[postgres] No se pudo conectar con DATABASE_URL al arrancar; /api/v1/salud reportará "degradado".');
  }

  let cerrado = false;
  return {
    repos,
    unidadDeTrabajo,
    almacenFotos,
    almacenSesiones,
    almacenLimites,
    modo: 'postgres',
    // Tareas programadas con exclusión entre instancias (pg_try_advisory_lock; backend/06, postgres.md §14.3).
    // + limpieza diaria de registros de idempotencia (backend/08, §14.5).
    tareas: Object.freeze({
      vencimientos: crearTareaVencimientos({ pool, registro }),
      limpiezaOperaciones: crearTareaLimpiezaOperaciones({ pool, registro }),
    }),
    verificarConexion: () => verificar(pool),
    async cerrar() {
      if (cerrado) return;
      cerrado = true;
      // Detiene la limpieza periódica de connect-pg-simple antes de cerrar el pool.
      if (typeof almacenSesiones?.close === 'function') await almacenSesiones.close();
      if (typeof almacenLimites?.shutdown === 'function') await almacenLimites.shutdown();
      await cerrarPool(pool);
    },
    /** Solo pruebas y herramientas internas (db/, pruebas/postgres): no forma parte del puerto. */
    pool,
  };
}
