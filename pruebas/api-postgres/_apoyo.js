// Apoyo de las pruebas de API en modo PostgreSQL (dueño: backend/10 Pruebas).
//
// Arma la aplicación REAL: `crearContenedor` con MODO_DATOS=postgres (el mismo camino que `npm start`) y
// `crearApp` con TODOS los módulos de src/presentacion/modulos/. La base es DATABASE_URL_PRUEBAS (se vacía:
// mismas protecciones que los contratos, `validarUrlDePruebas`).
//
// Base de cada prueba: la semilla (docs/datos-semilla.json) + las cuentas extra de backend/04
// (`prepararCuentasDePrueba`): cliente1 (cliente), inactivo (vendedor desactivado) y la sucursal 4 "Cerrada"
// (inactiva). Todas las cuentas con la contraseña "semilla" y sin contraseña temporal.
//
// Ids de la semilla: admin=1 (todas), encargado=2 (Don David), vendedor=3 (El Inge), cliente1=4, inactivo=5.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { crearApp } from '../../src/app.js';
import { crearContenedor } from '../../src/configuracion/contenedor.js';
import { leerEntorno } from '../../src/configuracion/entorno.js';
import { cerrarInfraDePrueba, reiniciarBaseDePruebas, validarUrlDePruebas } from '../postgres/infra-de-prueba.js';
import { prepararCuentasDePrueba } from '../postgres/apoyo-autenticacion.js';

export const URL_PRUEBAS = process.env.DATABASE_URL_PRUEBAS;
export const HAY_BASE = Boolean(URL_PRUEBAS);
export const CONTRASENA = 'semilla';
export const SUC = Object.freeze({ DON_DAVID: 1, EL_INGE: 2, HER_VAZ: 3, CERRADA: 4 });
export const ROLES = Object.freeze(['publico', 'cliente', 'vendedor', 'encargado', 'admin']);
export const USUARIO_DE_ROL = Object.freeze({ cliente: 'cliente1', vendedor: 'vendedor', encargado: 'encargado', admin: 'admin' });
export { randomUUID };

let poolAdmin = null;
const abiertos = [];

/** Pool propio de la prueba para revisar la base con SQL directo (no es el de la app). */
export function pool() {
  validarUrlDePruebas(URL_PRUEBAS);
  if (!poolAdmin) {
    poolAdmin = new pg.Pool({ connectionString: URL_PRUEBAS, max: 4, options: '-c TimeZone=UTC' });
    poolAdmin.on('error', () => {}); // conexiones inactivas perdidas (pruebas de recuperación)
  }
  return poolAdmin;
}

/** Cierra el pool propio (se vuelve a abrir solo en la siguiente consulta). */
export async function soltarPool() {
  if (!poolAdmin) return;
  const p = poolAdmin;
  poolAdmin = null;
  await p.end().catch(() => {});
}

/** Consulta SQL directa → filas. */
export async function q(texto, parametros = []) {
  return (await pool().query(texto, parametros)).rows;
}

/** Un solo valor (primera columna de la primera fila). */
export async function q1(texto, parametros = []) {
  const filas = await q(texto, parametros);
  return filas[0] ? Object.values(filas[0])[0] : undefined;
}

/** Vacía la base de pruebas, carga la semilla y las cuentas extra. */
export async function reiniciar({ temporales = false } = {}) {
  await reiniciarBaseDePruebas(URL_PRUEBAS);
  await prepararCuentasDePrueba(pool(), { temporales });
}

/** Entorno de la app en modo PostgreSQL sobre la base de pruebas. */
export function entornoPg(extra = {}) {
  return leerEntorno({
    NODE_ENV: 'test',
    MODO_DATOS: 'postgres',
    DATABASE_URL: URL_PRUEBAS,
    SECRETO_SESION: 'pruebas-backend-10-'.padEnd(48, 'x'),
    RUTA_FOTOS: fs.mkdtempSync(path.join(os.tmpdir(), 'dd-fotos-b10-')),
    WHATSAPP_GENERAL: '4151234567',
    CONTRASENA_SEMILLA: 'x',
    ...extra,
  });
}

/**
 * App real en modo PostgreSQL.
 * @param {{ reiniciarBase?: boolean, env?: object }} [opciones] reiniciarBase=false → otra instancia sobre la misma base
 * @returns {Promise<{ app, contenedor, entorno, cerrar }>}
 */
export async function crearAppPg({ reiniciarBase = true, env = {} } = {}) {
  validarUrlDePruebas(URL_PRUEBAS);
  if (reiniciarBase) await reiniciar();
  const entorno = entornoPg(env);
  const contenedor = await crearContenedor(entorno);
  const app = await crearApp({ contenedor, entorno });
  let cerrado = false;
  const cerrar = async () => {
    if (cerrado) return;
    cerrado = true;
    await contenedor.cerrar();
    fs.rmSync(entorno.rutaFotos, { recursive: true, force: true });
  };
  abiertos.push(cerrar);
  return { app, contenedor, entorno, cerrar };
}

/** Cierra todas las apps, el pool propio y la conexión de administración de infra-de-prueba (en `after`). */
export async function cerrarTodo() {
  while (abiertos.length) await abiertos.pop()().catch(() => {});
  if (poolAdmin) {
    const p = poolAdmin;
    poolAdmin = null;
    await p.end();
  }
  await cerrarInfraDePrueba();
}

/** Agente con sesión iniciada por la API (POST /api/v1/sesion). `rol` = 'publico' → agente sin sesión. */
export async function sesion(app, rolOUsuario, { sucursal, contrasena = CONTRASENA, cabeceras = {} } = {}) {
  const agente = request.agent(app);
  if (rolOUsuario === 'publico') return agente;
  const usuario = USUARIO_DE_ROL[rolOUsuario] ?? rolOUsuario;
  const r = await agente.post('/api/v1/sesion').set(cabeceras).send({ usuario, contrasena });
  assert.equal(r.status, 200, `inicio de sesión de ${usuario}: ${r.status} ${JSON.stringify(r.body)}`);
  if (sucursal) {
    const s = await agente.put('/api/v1/sesion/sucursal-trabajo').send({ sucursalId: sucursal });
    assert.equal(s.status, 200, `Trabajando en ${sucursal}: ${JSON.stringify(s.body)}`);
  }
  return agente;
}

/** Comprueba el formato de error de la §11: { error: { tipo, mensaje, campos } } y nada más. */
export function esError(r, status, tipo, mensaje) {
  assert.equal(r.status, status, `se esperaba ${status} ${tipo ?? ''} y llegó ${r.status}: ${JSON.stringify(r.body).slice(0, 400)}`);
  assert.match(String(r.headers['content-type']), /application\/json/);
  assert.deepEqual(Object.keys(r.body), ['error'], 'el cuerpo de error solo trae "error"');
  assert.deepEqual(Object.keys(r.body.error).sort(), ['campos', 'mensaje', 'tipo']);
  if (tipo) assert.equal(r.body.error.tipo, tipo);
  assert.equal(typeof r.body.error.mensaje, 'string');
  assert.ok(r.body.error.mensaje.length > 0);
  assert.equal(typeof r.body.error.campos, 'object');
  if (mensaje !== undefined) assert.equal(r.body.error.mensaje, mensaje);
  return r.body.error;
}

/** Venta de mostrador válida. */
export const venta = (datos = {}) => ({
  sucursalId: SUC.EL_INGE,
  formaPago: 'Efectivo',
  partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }],
  idOperacion: randomUUID(),
  ...datos,
});

/** Crea un apartado con la sesión del cliente y devuelve su folio. */
export async function apartar(agenteCliente, { sku = 'DD-1110', sucursalId = SUC.EL_INGE, talla = 27, pares = 1 } = {}) {
  const r = await agenteCliente.post('/api/v1/apartados').send({ sku, sucursalId, talla, pares });
  assert.ok([200, 201].includes(r.status), `apartar: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.apartado;
}

/** Existencia de una talla (SQL directo). */
export async function pares(sku, sucursalId, talla) {
  return Number((await q1('SELECT pares FROM existencias WHERE sku = $1 AND sucursal_id = $2 AND talla = $3', [sku, sucursalId, talla])) ?? 0);
}

/** Percentil p (0–100) de una lista de números. */
export function percentil(valores, p) {
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.min(orden.length - 1, Math.max(0, Math.ceil((p / 100) * orden.length) - 1))];
}

/** Carpeta de resultados (no versionada) para las tablas del reporte. */
export function guardarResultado(nombre, contenido) {
  const dir = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '.resultados');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, nombre), typeof contenido === 'string' ? contenido : JSON.stringify(contenido, null, 2));
}
