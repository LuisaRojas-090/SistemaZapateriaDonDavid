import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../../../src/dominio/permisos.js';
import { ErrorSinPermiso } from '../../../src/dominio/errores.js';

const sucursales = [
  { id: 1, nombre: 'Don David', activa: true },
  { id: 2, nombre: 'El Inge', activa: true },
  { id: 3, nombre: 'Her-Vaz', activa: false },
];

test('4.1 pantallas por rol en el orden del menú', () => {
  assert.deepEqual(P.pantallasDelRol('admin').map((p) => p.titulo), ['Informes', 'Inventario', 'Punto de venta', 'Apartados', 'Movimientos', 'Traspasos', 'Clientes', 'Empleados', 'Sucursales']);
  assert.deepEqual(P.pantallasDelRol('encargado').map((p) => p.clave), ['informes', 'inventario', 'punto-de-venta', 'apartados', 'movimientos', 'traspasos']);
  assert.deepEqual(P.pantallasDelRol('vendedor').map((p) => p.clave), ['punto-de-venta', 'apartados', 'movimientos', 'traspasos']);
  assert.deepEqual(P.pantallasDelRol('cliente'), []);
  assert.ok(P.puedeVerPantalla('vendedor', '/panel/punto-de-venta'));
  assert.ok(!P.puedeVerPantalla('vendedor', 'inventario'));
  for (const p of P.PANTALLAS) assert.ok(p.clave && p.titulo && p.ruta.startsWith('/panel/') && p.icono);
  assert.throws(() => P.exigirPantalla('vendedor', 'inventario'), (e) => e instanceof ErrorSinPermiso && e.datos.pantalla === 'Inventario' && e.datos.nombreRol === 'Vendedor');
});

test('4.2 acciones por rol con su condición', () => {
  assert.ok(P.puede('admin', 'fotos.gestionar'));
  assert.ok(!P.puede('encargado', 'fotos.gestionar'));
  assert.ok(P.puede('admin', 'productos.gestionar', { sucursalId: 3, sucursalTrabajoId: null }));
  assert.ok(P.puede('encargado', 'productos.gestionar', { sucursalId: 1, sucursalTrabajoId: 1 }));
  assert.ok(!P.puede('encargado', 'productos.gestionar', { sucursalId: 2, sucursalTrabajoId: 1 }));
  assert.ok(!P.puede('vendedor', 'productos.gestionar'));
  assert.ok(P.puede('vendedor', 'ventas.crear', { sucursalId: 2, sucursalTrabajoId: 2 }));
  assert.ok(!P.puede('vendedor', 'ventas.crear', { sucursalId: 1, sucursalTrabajoId: 2 }));
  assert.ok(!P.puede('cliente', 'ventas.crear'));
  assert.ok(P.puede('vendedor', 'apartados.operar'));
  assert.ok(!P.puede('vendedor', 'apartados.extender'));
  assert.ok(P.puede('encargado', 'apartados.cancelar'));
  assert.ok(P.puede('encargado', 'apartados.vencerSimulado', { produccion: false }));
  assert.ok(!P.puede('admin', 'apartados.vencerSimulado', { produccion: true }));
  assert.ok(P.puede('vendedor', 'traspasos.enviar', { origenId: 2, sucursalTrabajoId: 2 }));
  assert.ok(!P.puede('vendedor', 'traspasos.enviar', { origenId: 1, sucursalTrabajoId: 2 }));
  assert.ok(P.puede('vendedor', 'traspasos.recibir', { destinoId: 3, sucursalTrabajoId: 3 }));
  assert.ok(!P.puede('vendedor', 'traspasos.recibir', { destinoId: 3, sucursalTrabajoId: 2 }));
  assert.ok(P.puede('admin', 'traspasos.cancelar', { origenId: 1 }));
  assert.ok(!P.puede('encargado', 'traspasos.cancelar', { origenId: 1, sucursalTrabajoId: 3 }));
  for (const a of ['sucursales.gestionar', 'empleados.gestionar', 'clientes.gestionar']) {
    assert.ok(P.puede('admin', a));
    assert.ok(!P.puede('encargado', a));
  }
  assert.ok(P.puede('vendedor', 'sucursalTrabajo.cambiar'));
  assert.ok(!P.puede('admin', 'sucursalTrabajo.cambiar'));
  assert.ok(P.puede('cliente', 'apartados.crear', { bloqueado: false }));
  assert.ok(!P.puede('cliente', 'apartados.crear', { bloqueado: true }));
  assert.ok(!P.puede('admin', 'apartados.crear'));
  assert.ok(!P.puede('admin', 'accion.inexistente'));
  assert.throws(() => P.exigir('vendedor', 'productos.gestionar'), (e) => e.tipo === 'sin_permiso' && e.mensaje === 'No tienes permiso para realizar esta acción.');
});

test('pantalla inicial por rol y "siguiente" seguro', () => {
  assert.equal(P.pantallaInicial('admin'), '/panel/informes');
  assert.equal(P.pantallaInicial('encargado'), '/panel/informes');
  assert.equal(P.pantallaInicial('vendedor'), '/panel/punto-de-venta');
  assert.equal(P.pantallaInicial('cliente'), '/catalogo');
  assert.equal(P.pantallaInicial('cliente', '/producto/DD-1110?suc=3'), '/producto/DD-1110?suc=3');
  assert.equal(P.pantallaInicial('cliente', '//malo.com'), '/catalogo');
  assert.equal(P.pantallaInicial('cliente', 'https://malo.com'), '/catalogo');
  assert.equal(P.rutaSiguienteSegura('/\\malo.com'), null);
});

test('6.10 sucursal de trabajo: visibles, opciones de "Trabajando en" y sucursal base', () => {
  assert.equal(P.sucursalesVisibles({ rol: 'admin' }, null, sucursales).length, 3);
  assert.deepEqual(P.sucursalesVisibles({ rol: 'vendedor' }, { id: 2 }, sucursales).map((s) => s.nombre), ['El Inge']);
  assert.deepEqual(P.sucursalesVisibles({ rol: 'encargado' }, 1, sucursales).map((s) => s.id), [1]);
  assert.deepEqual(P.sucursalesVisibles({ rol: 'cliente' }, 1, sucursales), []);
  assert.deepEqual(P.opcionesTrabajandoEn(3, sucursales).map((s) => s.id), [1, 2, 3], 'la actual aparece aunque esté inactiva');
  assert.deepEqual(P.opcionesTrabajandoEn(1, sucursales).map((s) => s.id), [1, 2]);
  assert.equal(P.sucursalBase({ rol: 'admin' }, sucursales), 'Todas');
  assert.equal(P.sucursalBase({ rol: 'vendedor', sucursalId: 2 }, sucursales), 'El Inge');
});
