// Equivalencia simulado ↔ PostgreSQL (backend/10, "Qué revisa" 8).
// La MISMA secuencia de operaciones (mismos cuerpos y mismos idOperacion) se aplica por la API a dos apps reales:
// una en modo simulado (semilla en memoria + cuentas extra de _infra de Autenticación) y otra en modo PostgreSQL
// (semilla + las mismas cuentas). Después se comparan las respuestas de TODOS los endpoints de lectura, con todos
// los roles que los usan. Solo se normalizan los valores que dependen del reloj (fechas ISO) y las contraseñas
// temporales aleatorias. Las diferencias se guardan en pruebas/api-postgres/.resultados/equivalencia.json.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { crearApp } from '../../src/app.js';
import { crearContenedor } from '../../src/configuracion/contenedor.js';
import { leerEntorno } from '../../src/configuracion/entorno.js';
import { estadoDePrueba } from '../unitarias/autenticacion/_infra.js';
import { HAY_BASE, SUC, cerrarTodo, crearAppPg, guardarResultado, randomUUID } from './_apoyo.js';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const FECHA_MX = /\b\d{2}\/\d{2}\/\d{4}( \d{2}:\d{2})?\b/g;

/** Quita lo que depende del reloj o del azar; lo demás se compara tal cual. */
function normalizar(valor, clave = '') {
  if (Array.isArray(valor)) return valor.map((v) => normalizar(v, clave));
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.keys(valor).sort().map((k) => [k, normalizar(valor[k], k)]));
  }
  if (typeof valor === 'string') {
    if (ISO.test(valor)) return '<fecha>';
    if (clave === 'contrasenaTemporal') return '<temporal>';
    return valor.replace(FECHA_MX, '<fecha-mx>').replace(/reporte-ventas-\d{4}-\d{2}-\d{2}/, 'reporte-ventas-<fecha>');
  }
  return valor;
}

async function appSimulada() {
  const entorno = leerEntorno({
    NODE_ENV: 'test', MODO_DATOS: 'simulado', CONTRASENA_SEMILLA: 'x', SECRETO_SESION: 's'.repeat(40), WHATSAPP_GENERAL: '4151234567',
    RUTA_FOTOS: fs.mkdtempSync(path.join(os.tmpdir(), 'dd-fotos-eq-')),
  });
  const contenedor = await crearContenedor(entorno, { estadoInicial: estadoDePrueba(), rutaDatos: null, costoBcrypt: 4 });
  return crearApp({ contenedor, entorno });
}

/** Secuencia de operaciones (cuerpos fijos, idOperacion fijos). Devuelve las respuestas para compararlas también. */
function secuencia() {
  const id = Array.from({ length: 20 }, () => randomUUID());
  return [
    ['admin', 'post', '/api/v1/sucursales', { nombre: 'Centro', whatsapp: '4181230000' }],
    ['admin', 'post', '/api/v1/productos', { sku: 'EQ-0001', nombre: 'Bota Equivalencia', marca: 'Yukon', categoria: 'Vaquera', genero: 'Dama', material: 'Piel', precio: 1350.5, descripcion: 'Prueba', sucursales: [1, 3], filas: [{ talla: 24, pares: { 1: 2, 3: 1 } }, { talla: 25, pares: { 3: 4 } }] }],
    ['admin', 'post', '/api/v1/productos', { sku: 'DD-1045', nombre: 'Otro', marca: 'Otra', categoria: 'Casual', genero: 'Dama', precio: 1, sucursales: [2], filas: [{ talla: 27, pares: { 2: 3 } }], confirmarSuma: true }],
    ['encargado', 'put', '/api/v1/productos/DD-1067', { nombre: 'Bota Industrial Piel Nubuck', marca: 'Caterpillar', categoria: 'Trabajo', genero: 'Caballero', material: 'Piel nobuck', precio: 1199, descripcion: '', sucursales: [1], filas: [{ talla: 26, pares: { 1: 1 } }, { talla: 30, pares: { 1: 2 } }] }],
    ['admin', 'post', '/api/v1/empleados', { nombre: 'Rosa Equivalente', usuario: 'rosa.eq', rol: 'encargado', sucursal: 3 }],
    ['admin', 'patch', '/api/v1/empleados/rosa.eq', { sucursalId: 2 }],
    ['vendedor', 'post', '/api/v1/ventas', { sucursalId: 2, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 2 }, { sku: 'DD-1140', talla: 26, pares: 1 }], idOperacion: id[0] }],
    ['vendedor', 'post', '/api/v1/ventas', { sucursalId: 2, formaPago: 'Tarjeta de débito', partidas: [{ sku: 'DD-1045', talla: 27, pares: 1 }], idOperacion: id[1] }],
    ['vendedor', 'post', '/api/v1/ventas', { sucursalId: 2, formaPago: 'Tarjeta de débito', partidas: [{ sku: 'DD-1045', talla: 27, pares: 1 }], idOperacion: id[1] }],
    ['encargado', 'post', '/api/v1/ventas', { sucursalId: 1, formaPago: 'Transferencia', partidas: [{ sku: 'EQ-0001', talla: 24, pares: 2 }], idOperacion: id[2] }],
    ['vendedor', 'post', '/api/v1/ventas', { sucursalId: 2, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 26, pares: 50 }], idOperacion: id[3] }],
    ['cliente', 'post', '/api/v1/apartados', { sku: 'DD-1110', sucursalId: 2, talla: 28, pares: 2 }],
    ['cliente', 'post', '/api/v1/apartados', { sku: 'DD-1110', sucursalId: 2, talla: 28, pares: 2 }],
    ['cliente', 'post', '/api/v1/apartados/AP-000001/whatsapp', {}],
    ['cliente', 'post', '/api/v1/apartados', { sku: 'DD-1201', sucursalId: 3, talla: 26, pares: 1 }],
    ['cliente', 'post', '/api/v1/apartados', { sku: 'DD-1120', sucursalId: 1, talla: 23, pares: 1 }],
    ['cliente', 'post', '/api/v1/apartados', { sku: 'DD-1120', sucursalId: 1, talla: 24, pares: 1 }],
    ['vendedor', 'post', '/api/v1/apartados/AP-000001/confirmacion', { idOperacion: id[4] }],
    ['vendedor', 'post', '/api/v1/apartados/AP-000001/anticipo', { monto: 400, formaPago: 'Efectivo', idOperacion: id[5] }],
    ['vendedor', 'post', '/api/v1/apartados/AP-000001/entrega', { formaPago: 'Tarjeta de crédito', idOperacion: id[6] }],
    ['admin', 'post', '/api/v1/apartados/AP-000002/confirmacion', {}],
    ['admin', 'post', '/api/v1/apartados/AP-000002/anticipo', { monto: 100, formaPago: 'Transferencia', idOperacion: id[7] }],
    ['admin', 'post', '/api/v1/apartados/AP-000002/extension', {}],
    ['admin', 'post', '/api/v1/apartados/AP-000002/cancelacion', {}],
    ['encargado', 'post', '/api/v1/apartados/AP-000003/confirmacion', {}],
    ['encargado', 'post', '/api/v1/apartados/AP-000004/confirmacion', {}],
    ['encargado', 'post', '/api/v1/apartados/AP-000003/vencimiento-simulado', {}],
    ['encargado', 'post', '/api/v1/apartados/AP-000004/vencimiento-simulado', {}],
    ['cliente', 'post', '/api/v1/apartados', { sku: 'DD-1110', sucursalId: 3, talla: 30, pares: 1 }],
    ['admin', 'post', '/api/v1/clientes/cliente1/desbloqueo', {}],
    ['encargado', 'post', '/api/v1/traspasos', { destino: 3, sku: 'DD-1110', talla: 28, pares: 2, nota: 'Lo lleva Pedro' }],
    ['admin', 'post', '/api/v1/traspasos', { origen: 3, destino: 2, sku: 'DD-1202', talla: 27, pares: 3, paraUsuario: 3 }],
    ['admin', 'post', '/api/v1/traspasos/T-000001/recepcion', {}],
    ['encargado', 'post', '/api/v1/traspasos', { destino: 2, sku: 'DD-1201', talla: 22, pares: 1 }],
    ['encargado', 'post', '/api/v1/traspasos/T-000003/cancelacion', {}],
    ['vendedor', 'post', '/api/v1/sincronizacion', { operaciones: [
      { idOperacion: id[8], tipo: 'venta', creadaEn: '2026-12-14T16:00:00.000Z', usuario: 'vendedor', sucursalId: 2, folio: 'V-PEND-1', datos: { sucursalId: 2, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 29, pares: 1 }] } },
      { idOperacion: id[9], tipo: 'venta', creadaEn: '2026-12-14T16:01:00.000Z', usuario: 'vendedor', sucursalId: 2, folio: 'V-PEND-2', datos: { sucursalId: 2, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 29, pares: 40 }] } },
      { idOperacion: id[0], tipo: 'venta', creadaEn: '2026-12-14T16:02:00.000Z', usuario: 'vendedor', sucursalId: 2, datos: { sucursalId: 2, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 2 }, { sku: 'DD-1140', talla: 26, pares: 1 }] } },
    ] }],
    ['admin', 'delete', '/api/v1/productos/DD-1301/existencias', null],
    ['admin', 'patch', '/api/v1/sucursales/5', { activa: false }],
    ['admin', 'patch', `/api/v1/sucursales/${SUC.EL_INGE}`, { whatsapp: '4189990000' }],
    ['admin', 'delete', '/api/v1/empleados/rosa.eq', null],
  ];
}

const LECTURAS = [
  ['publico', '/api/v1/catalogo/productos'],
  ['publico', '/api/v1/catalogo/productos?pagina=2'],
  ['publico', '/api/v1/catalogo/productos?suc=Her-Vaz&tal=27&ord=precio-asc'],
  ['publico', '/api/v1/catalogo/productos?cat=Vaquera,Trabajo&gen=Dama&ord=nombre'],
  ['publico', '/api/v1/catalogo/productos?buscar=bota&solo=1&min=700&max=1400&ord=precio-desc'],
  ['publico', '/api/v1/catalogo/productos?top=1&ord=vendidos'],
  ['publico', '/api/v1/catalogo/productos?marca=Yukon&mat=Piel'],
  ['publico', '/api/v1/catalogo/filtros'],
  ...['DD-1045', 'DD-1067', 'DD-1110', 'DD-1120', 'DD-1130', 'DD-1140', 'DD-1201', 'DD-1202', 'DD-1301', 'EQ-0001', 'NO-EXISTE'].map((s) => ['publico', `/api/v1/catalogo/productos/${s}`]),
  ['publico', '/api/v1/salud'],
  ['admin', '/api/v1/sesion'], ['encargado', '/api/v1/sesion'], ['vendedor', '/api/v1/sesion'], ['cliente', '/api/v1/sesion'],
  ['admin', '/api/v1/productos'], ['admin', '/api/v1/productos?buscar=bota&categoria=Vaquera'], ['encargado', '/api/v1/productos'],
  ['admin', '/api/v1/sucursales'], ['admin', '/api/v1/sucursales?activas=1'], ['vendedor', '/api/v1/sucursales'],
  ['admin', '/api/v1/empleados'], ['vendedor', '/api/v1/empleados?sucursal=2'], ['admin', '/api/v1/empleados?sucursal=1'],
  ['admin', '/api/v1/clientes'], ['admin', '/api/v1/clientes?buscar=clienta'],
  ['admin', '/api/v1/punto-de-venta/productos?sucursal=1'], ['admin', '/api/v1/punto-de-venta/productos?sucursal=3'], ['vendedor', '/api/v1/punto-de-venta/productos'], ['encargado', '/api/v1/punto-de-venta/productos'],
  ['admin', '/api/v1/ventas'], ['encargado', '/api/v1/ventas'], ['admin', '/api/v1/ventas?sucursal=2'],
  ['cliente', '/api/v1/mis-apartados'],
  ['admin', '/api/v1/apartados?estado=todos'], ['admin', '/api/v1/apartados'], ['admin', '/api/v1/apartados?estado=Vencido'], ['admin', '/api/v1/apartados?buscar=cliente1&estado=todos'],
  ['vendedor', '/api/v1/apartados?estado=todos'], ['encargado', '/api/v1/apartados?estado=todos'],
  ['admin', '/api/v1/traspasos'], ['vendedor', '/api/v1/traspasos'], ['encargado', '/api/v1/traspasos?estado=Cancelado'],
  ['admin', '/api/v1/movimientos'], ['admin', '/api/v1/movimientos?pagina=2'], ['vendedor', '/api/v1/movimientos?sucursal=2'], ['admin', '/api/v1/movimientos?tipo=Venta'], ['admin', '/api/v1/movimientos?empleado=2&tipo=Traspaso'],
  ['admin', '/api/v1/informes/resumen'], ['encargado', '/api/v1/informes/resumen'],
  ...['hoy', '7', '30', 'todo'].map((p) => ['admin', `/api/v1/informes/reporte?periodo=${p}`]),
  ['encargado', '/api/v1/informes/reporte?periodo=30'],
  ['admin', '/api/v1/informes/reporte.csv?periodo=todo'],
];

const USUARIO = { admin: 'admin', encargado: 'encargado', vendedor: 'vendedor', cliente: 'cliente1' };

async function agentes(app) {
  const r = { publico: request.agent(app) };
  for (const [rol, usuario] of Object.entries(USUARIO)) {
    r[rol] = request.agent(app);
    const s = await r[rol].post('/api/v1/sesion').send({ usuario, contrasena: 'semilla' });
    assert.equal(s.status, 200, `${usuario}: ${JSON.stringify(s.body)}`);
  }
  return r;
}

const cuerpo = (r) => (/text\/csv/.test(r.headers['content-type'] ?? '') ? r.text : r.body);

if (!HAY_BASE) {
  test.skip('Equivalencia simulado–PostgreSQL (falta DATABASE_URL_PRUEBAS)');
} else {
  after(cerrarTodo);

  describe('Equivalencia simulado ↔ PostgreSQL', { concurrency: 1 }, () => {
    const diferencias = { operaciones: [], lecturas: [], estados: [] };
    let sim;
    let pg;

    test('misma secuencia de operaciones: mismas respuestas', async () => {
      const appSim = await appSimulada();
      const appPg = (await crearAppPg()).app;
      sim = await agentes(appSim);
      pg = await agentes(appPg);
      for (const [rol, metodo, ruta, datos] of secuencia()) {
        const enviar = (a) => (datos ? a[rol][metodo](ruta).send(datos) : a[rol][metodo](ruta));
        const rs = await enviar(sim);
        const rp = await enviar(pg);
        const a = { status: rs.status, cuerpo: normalizar(cuerpo(rs)) };
        const b = { status: rp.status, cuerpo: normalizar(cuerpo(rp)) };
        diferencias.estados.push(`${rs.status}/${rp.status} ${metodo.toUpperCase()} ${ruta}`);
        try {
          assert.deepEqual(b, a);
        } catch {
          diferencias.operaciones.push({ rol, metodo, ruta, simulado: a, postgres: b });
        }
      }
      guardarResultado('equivalencia.json', diferencias);
      assert.deepEqual(diferencias.operaciones.map((d) => `${d.metodo.toUpperCase()} ${d.ruta} (${d.rol}): ${d.simulado.status} vs ${d.postgres.status}`), []);
    });

    test(`todos los endpoints de lectura (${LECTURAS.length} lecturas) devuelven lo mismo`, async () => {
      for (const [rol, ruta] of LECTURAS) {
        const rs = await sim[rol].get(ruta);
        const rp = await pg[rol].get(ruta);
        const a = { status: rs.status, cuerpo: normalizar(cuerpo(rs)) };
        const b = { status: rp.status, cuerpo: normalizar(cuerpo(rp)) };
        try {
          assert.deepEqual(b, a);
        } catch {
          diferencias.lecturas.push({ rol, ruta, simulado: a, postgres: b });
        }
      }
      guardarResultado('equivalencia.json', diferencias);
      assert.deepEqual(diferencias.lecturas.map((d) => `${d.ruta} (${d.rol})`), []);
    });
  });
}
