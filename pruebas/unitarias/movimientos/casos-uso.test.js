// Caso de uso de Movimientos (agente 11): bitácora de solo lectura con los registros que dejan Inventario (08),
// Apartados (07), Punto de venta (10) y Traspasos (11); filtros F12 combinados, paginación de 50 y permisos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import * as movimientosCU from '../../../src/aplicacion/casos-uso/movimientos/index.js';
import { listarMovimientos } from '../../../src/aplicacion/casos-uso/movimientos/index.js';
import { enviarTraspaso } from '../../../src/aplicacion/casos-uso/traspasos/index.js';
import { registrarVenta } from '../../../src/aplicacion/casos-uso/punto-de-venta/index.js';
import { agregarProducto } from '../../../src/aplicacion/casos-uso/inventario/index.js';
import { confirmarApartado, solicitarApartado } from '../../../src/aplicacion/casos-uso/apartados/index.js';
import { registrarMovimiento } from '../../../src/aplicacion/comun/bitacora.js';
import { crearContexto } from '../../../src/aplicacion/comun/contexto.js';
import { crearContenedorDePrueba } from '../autenticacion/_infra.js';

const DON_DAVID = 1;
const EL_INGE = 2;
const HER_VAZ = 3;

async function contextoDe(contenedor, usuario, sucursalTrabajoId) {
  const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
  return crearContexto(contenedor.repos, {
    usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId },
    sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId,
  });
}

/** Una operación de cada módulo que escribe en la bitácora. */
async function prepararConOperaciones() {
  const { contenedor } = await crearContenedorDePrueba();
  const admin = await contextoDe(contenedor, 'admin');
  const encargado = await contextoDe(contenedor, 'encargado');
  const vendedor = await contextoDe(contenedor, 'vendedor');
  const cliente = await contextoDe(contenedor, 'cliente1');

  // 08 Inventario: alta en Don David → Entrada "Alta / entrada de mercancía"
  await agregarProducto(contenedor, encargado, {
    sku: 'DD-9001', nombre: 'Bota de Prueba', marca: 'Yukon', categoria: 'Trabajo', genero: 'Caballero', material: '', precio: 999, descripcion: '',
    sucursales: [DON_DAVID], filas: [{ talla: 26, pares: { [DON_DAVID]: 2 } }],
  });
  // 10 Punto de venta: venta en El Inge → Venta "Venta en mostrador"
  await registrarVenta(contenedor, vendedor, { sucursalId: EL_INGE, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 1 }], idOperacion: randomUUID() });
  // 07 Apartados: confirmación en Her-Vaz → Apartado "Confirmó el apartado AP-x (cliente u)"
  const { apartado } = await solicitarApartado(contenedor, cliente, { sku: 'DD-1110', sucursalId: HER_VAZ, talla: 30, pares: 1 });
  await confirmarApartado(contenedor, admin, { folio: apartado.folio });
  // 11 Traspasos: envío Don David → Her-Vaz
  await enviarTraspaso(contenedor, encargado, { destino: HER_VAZ, sku: 'DD-1045', talla: 25, pares: 1 });
  return { contenedor, admin, encargado, vendedor, cliente, folioApartado: apartado.folio };
}

test('lista los movimientos de Inventario, Punto de venta, Apartados y Traspasos, más reciente primero', async () => {
  const { contenedor, vendedor, folioApartado } = await prepararConOperaciones();
  const r = await listarMovimientos(contenedor, vendedor); // el vendedor de El Inge ve TODAS las sucursales
  assert.deepEqual(
    r.movimientos.map((m) => [m.tipo, m.motivo]),
    [
      ['Traspaso', 'Envío T-000001: sale de Don David hacia Her-Vaz'],
      ['Apartado', `Confirmó el apartado ${folioApartado} (cliente cliente1)`],
      ['Apartado', `Solicitó el apartado ${folioApartado} (cliente cliente1)`],
      ['Venta', 'Venta en mostrador'],
      ['Entrada', 'Alta / entrada de mercancía'],
    ],
  );
  assert.equal(r.total, 5);
  assert.equal(r.pagina, 1);
  assert.equal(r.porPagina, 50);
  assert.equal(r.hayMas, false);
  const [traspaso, apartado, , venta, entrada] = r.movimientos;
  assert.equal(traspaso.sucursal, 'Don David');
  assert.equal(traspaso.destino, 'Her-Vaz');
  assert.equal(traspaso.color, 'azul');
  assert.equal(apartado.color, 'gris');
  assert.equal(apartado.sucursal, 'Her-Vaz');
  assert.equal(apartado.sucursalBase, 'Todas', 'el admin tiene sucursal base "Todas"');
  assert.equal(venta.color, 'dorado');
  assert.equal(venta.sucursal, 'El Inge');
  assert.equal(venta.usuario, 'vendedor');
  assert.equal(venta.rol, 'vendedor');
  assert.equal(venta.sucursalBase, 'El Inge');
  assert.equal(venta.destino, '');
  assert.equal(entrada.color, 'verde');
  // Cada movimiento lleva quién, rol, sucursal base, dónde, destino y quién recibe
  for (const m of r.movimientos) for (const campo of ['usuario', 'nombre', 'rol', 'sucursalBase', 'sucursal', 'destino', 'recibe', 'fecha']) assert.ok(campo in m, campo);
  // Empleados con movimientos para el filtro (ordenados por nombre)
  assert.deepEqual(r.empleados.map((e) => e.usuario).sort(), ['admin', 'cliente1', 'encargado', 'vendedor']);
  assert.deepEqual(Object.keys(r.empleados[0]).sort(), ['id', 'nombre', 'usuario']);
});

test('filtros F12 combinados: sucursal coincide con origen o destino, empleado y tipo', async () => {
  const { contenedor, encargado } = await prepararConOperaciones();
  const enc = await contenedor.repos.usuarios.buscarPorUsuario('encargado');
  const herVaz = await listarMovimientos(contenedor, encargado, { sucursal: String(HER_VAZ) });
  assert.deepEqual(herVaz.movimientos.map((m) => m.tipo), ['Traspaso', 'Apartado', 'Apartado'], 'el traspaso entra por su destino');
  assert.deepEqual((await listarMovimientos(contenedor, encargado, { sucursal: DON_DAVID })).movimientos.map((m) => m.tipo), ['Traspaso', 'Entrada']);
  assert.deepEqual((await listarMovimientos(contenedor, encargado, { empleado: String(enc.id) })).movimientos.map((m) => m.tipo), ['Traspaso', 'Entrada']);
  assert.deepEqual((await listarMovimientos(contenedor, encargado, { tipo: 'Venta' })).movimientos.map((m) => m.sucursal), ['El Inge']);
  const combinados = await listarMovimientos(contenedor, encargado, { sucursal: String(HER_VAZ), empleado: String(enc.id), tipo: 'Traspaso' });
  assert.equal(combinados.total, 1);
  assert.deepEqual(combinados.filtros, { sucursal: String(HER_VAZ), empleado: String(enc.id), tipo: 'Traspaso' });
  assert.equal((await listarMovimientos(contenedor, encargado, { sucursal: String(HER_VAZ), tipo: 'Venta' })).total, 0);
  // valores desconocidos se ignoran
  const raros = await listarMovimientos(contenedor, encargado, { sucursal: '99', empleado: 'x', tipo: 'Robo', pagina: '-3' });
  assert.deepEqual(raros.filtros, { sucursal: '', empleado: '', tipo: '' });
  assert.equal(raros.pagina, 1);
  assert.equal(raros.total, 5);
});

test('paginación: 50 por página, hayMas y página siguiente sin repetir', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const admin = await contextoDe(contenedor, 'admin');
  await contenedor.unidadDeTrabajo.ejecutar(async (repos) => {
    for (let i = 1; i <= 120; i++) {
      await registrarMovimiento(repos, admin.usuario, { tipo: 'Entrada', sucursalId: DON_DAVID, motivo: `m${i}`, fecha: new Date(Date.UTC(2026, 0, 1, 0, i)) });
    }
  });
  const p1 = await listarMovimientos(contenedor, admin);
  assert.equal(p1.movimientos.length, 50);
  assert.equal(p1.total, 120);
  assert.equal(p1.hayMas, true);
  assert.equal(p1.movimientos[0].motivo, 'm120');
  const p3 = await listarMovimientos(contenedor, admin, { pagina: '3' });
  assert.equal(p3.movimientos.length, 20);
  assert.equal(p3.hayMas, false);
  assert.equal(p3.movimientos.at(-1).motivo, 'm1');
  const p2 = await listarMovimientos(contenedor, admin, { pagina: 2 });
  const todos = [...p1.movimientos, ...p2.movimientos, ...p3.movimientos].map((m) => m.id);
  assert.equal(new Set(todos).size, 120);
});

test('solo lectura: cliente → 403 y el módulo no exporta nada que cree, edite o borre', async () => {
  const { contenedor, cliente } = await prepararConOperaciones();
  await assert.rejects(listarMovimientos(contenedor, cliente), (e) => e.tipo === 'sin_permiso');
  await assert.rejects(listarMovimientos(contenedor, { esPersonal: false, rol: null, usuario: null }), (e) => e.tipo === 'sin_permiso');
  assert.deepEqual(Object.keys(movimientosCU).sort(), ['aMovimiento', 'listarMovimientos']);
  assert.equal(contenedor.repos.movimientos.actualizar, undefined);
  assert.equal(contenedor.repos.movimientos.eliminar, undefined);
});
