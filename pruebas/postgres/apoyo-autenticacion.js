// Apoyo de las pruebas de Autenticación en modo PostgreSQL (dueño: backend/04).
//
// - crearInfraAutenticacion(url, { reiniciar }): infraestructura PostgreSQL real sobre la base de
//   pruebas (DATABASE_URL_PRUEBAS, mismas protecciones que infra-de-prueba.js de 02).
// - SUSTITUTO PROVISIONAL de `repos.sucursales`: mientras backend/05 no entregue
//   src/infraestructura/postgres/repositorios/sucursales.js, `contextoSesion`, `idsSemilla` y los
//   casos de uso que leen sucursales fallarían con "No implementado". Para probar las piezas de 04
//   se usa un repositorio de SOLO LECTURA (listar/obtener) que vive solo aquí, en pruebas.
//   Cuando el archivo de 05 exista, se usa el real y el sustituto deja de aplicarse solo.
// - prepararCuentasDePrueba: mismas cuentas extra que pruebas/unitarias/autenticacion/_infra.js
//   (cliente1, inactivo, sucursal 4 "Cerrada"; contraseña "semilla" con bcrypt costo 4).
import fs from 'node:fs';
import bcrypt from 'bcrypt';
import { normalizarSucursal } from '../../src/dominio/entidades/sucursal.js';
import { cargarFabricas, crearInfraestructura } from '../../src/infraestructura/postgres/index.js';
import { crearUnidadDeTrabajo } from '../../src/infraestructura/postgres/unidad-de-trabajo.js';
import { reiniciarBaseDePruebas, validarUrlDePruebas } from './infra-de-prueba.js';

export const CONTRASENA = 'semilla';
const HASH_SEMILLA = bcrypt.hashSync(CONTRASENA, 4);
const silencio = { log() {}, warn() {}, error() {} };

export const HAY_SUCURSALES_REALES = fs.existsSync(new URL('../../src/infraestructura/postgres/repositorios/sucursales.js', import.meta.url));

/** Solo pruebas: lectura de sucursales mientras falte el repositorio de backend/05. */
function sucursalesProvisional(ejecutor) {
  const COLUMNAS = 'id, nombre, principal, activa, whatsapp, creada_en AS "creadaEn"';
  return {
    async listar({ activas } = {}) {
      const { rows } = await ejecutor.query(
        `SELECT ${COLUMNAS} FROM sucursales WHERE ($1::boolean IS NULL OR activa = $1) ORDER BY principal DESC, id`,
        [typeof activas === 'boolean' ? activas : null],
      );
      return rows.map(normalizarSucursal);
    },
    async obtener(id) {
      if (!Number.isSafeInteger(Number(id))) return null;
      const { rows } = await ejecutor.query(`SELECT ${COLUMNAS} FROM sucursales WHERE id = $1`, [Number(id)]);
      return rows[0] ? normalizarSucursal(rows[0]) : null;
    },
  };
}

/**
 * Infraestructura PostgreSQL con el sustituto de sucursales si hace falta.
 * @param {string} url DATABASE_URL_PRUEBAS
 * @param {{ reiniciar?: boolean }} [opciones] reiniciar=false simula un reinicio del servidor sobre la MISMA base
 */
export async function crearInfraAutenticacion(url, { reiniciar = true } = {}) {
  validarUrlDePruebas(url);
  if (reiniciar) await reiniciarBaseDePruebas(url);
  const infra = await crearInfraestructura({
    databaseUrl: url,
    rutaFotos: 'almacen/fotos-pruebas',
    entorno: { nodeEnv: 'test', produccion: false },
    registro: { ...silencio, error: console.error },
    avisarPendientes: false,
  });
  if (HAY_SUCURSALES_REALES) return infra;

  const { fabricas } = await cargarFabricas();
  const crearRepos = (ejecutor, contexto) =>
    Object.freeze({
      ...Object.fromEntries(Object.entries(fabricas).map(([puerto, fabrica]) => [puerto, fabrica(ejecutor, contexto)])),
      sucursales: Object.freeze(sucursalesProvisional(ejecutor)),
    });
  return {
    ...infra,
    repos: crearRepos(infra.pool, Object.freeze({ enTransaccion: false, paraActualizar: '' })),
    unidadDeTrabajo: crearUnidadDeTrabajo({ pool: infra.pool, crearRepos, registro: silencio }),
  };
}

/** Cuentas extra de las pruebas de Autenticación (como estadoDePrueba del simulado). */
export async function prepararCuentasDePrueba(pool, { temporales = false } = {}) {
  await pool.query('UPDATE usuarios SET hash_contrasena = $1, contrasena_temporal = $2', [HASH_SEMILLA, temporales]);
  await pool.query(
    `INSERT INTO sucursales (id, nombre, principal, activa, whatsapp)
     SELECT 4, 'Cerrada', false, false, whatsapp FROM sucursales WHERE id = 3`,
  );
  await pool.query(
    `INSERT INTO usuarios (id, usuario, nombre, rol, sucursal_id, telefono, hash_contrasena, contrasena_temporal, activo) VALUES
       (4, 'cliente1', 'Clienta Uno', 'cliente', NULL, '4181234567', $1, false, true),
       (5, 'inactivo', 'Vendedor Inactivo', 'vendedor', 1, NULL, $1, false, false)`,
    [HASH_SEMILLA],
  );
  await pool.query('INSERT INTO clientes (usuario_id) VALUES (4)');
  await pool.query(`SELECT setval(pg_get_serial_sequence('usuarios', 'id'), 5), setval(pg_get_serial_sequence('sucursales', 'id'), 4)`);
}
