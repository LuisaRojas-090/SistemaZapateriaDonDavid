import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { siguienteFolio, folioProvisional } from '../../../src/aplicacion/comun/folios.js';
import { registrarMovimiento, registrarMovimientos } from '../../../src/aplicacion/comun/bitacora.js';
import { armarContexto, crearContexto } from '../../../src/aplicacion/comun/contexto.js';
import { ahora, avanzarDias, fijarAhora, reloj, restablecerReloj } from '../../../src/aplicacion/comun/reloj.js';
import { ejecutar } from '../../../src/aplicacion/comun/unidad-de-trabajo.js';
import { ajustarExistencia } from '../../../src/aplicacion/casos-uso/_ejemplo/ajustar-existencia.js';
import { crearInfraDePrueba } from './_infra.js';

afterEach(() => restablecerReloj());

test('reloj inyectable: fijar y avanzar el tiempo', () => {
  fijarAhora('2026-12-13T12:00:00Z');
  assert.equal(ahora().toISOString(), '2026-12-13T12:00:00.000Z');
  avanzarDias(31);
  assert.equal(reloj.ahora().toISOString(), '2027-01-13T12:00:00.000Z');
  restablecerReloj();
  assert.ok(Math.abs(ahora().getTime() - Date.now()) < 1000);
});

test('6.18 siguienteFolio formatea con 6 dígitos y es consecutivo por tipo', async () => {
  const { repos } = await crearInfraDePrueba();
  assert.equal(await siguienteFolio(repos, 'V'), 'V-000001');
  assert.equal(await siguienteFolio(repos, 'V'), 'V-000002');
  assert.equal(await siguienteFolio(repos, 'AP'), 'AP-000001');
  assert.equal(await siguienteFolio(repos, 'T'), 'T-000001');
  assert.equal(folioProvisional(2), 'V-PEND-2');
});

test('6.21 bitácora: el movimiento lleva quién lo hizo y su sucursal base', async () => {
  fijarAhora('2026-12-13T12:00:00Z');
  const { repos } = await crearInfraDePrueba();
  const vendedor = await repos.usuarios.buscarPorUsuario('vendedor');
  const sucursales = await repos.sucursales.listar();
  const herVaz = sucursales.find((s) => s.nombre === 'Her-Vaz');
  const m = await registrarMovimiento(repos, vendedor, {
    tipo: 'Apartado',
    sucursalId: herVaz.id,
    sku: 'DD-1110',
    nombreProducto: 'Bota Roper Piel Miel',
    talla: 30,
    pares: 1,
    motivo: 'Confirmó el apartado AP-000001 (cliente ana)',
  });
  assert.equal(m.usuario, 'vendedor');
  assert.equal(m.nombre, 'Vendedor El Inge');
  assert.equal(m.rol, 'vendedor');
  assert.equal(m.sucursalBase, 'El Inge', 'base = sucursal asignada, aunque trabaje en Her-Vaz');
  assert.equal(m.sucursalId, herVaz.id);
  assert.equal(m.fecha, '2026-12-13T12:00:00.000Z');
  const admin = await repos.usuarios.buscarPorUsuario('admin');
  const [a, b] = await registrarMovimientos(repos, admin, [
    { tipo: 'Venta', sucursalId: herVaz.id, motivo: 'Venta en mostrador' },
    { tipo: 'Venta', sucursalId: herVaz.id, motivo: 'Venta en mostrador' },
  ]);
  assert.equal(a.sucursalBase, 'Todas');
  assert.notEqual(a.id, b.id);
});

test('6.10 contexto: sucursal de trabajo y sucursales visibles por rol', async () => {
  const { repos } = await crearInfraDePrueba();
  const sucursales = await repos.sucursales.listar();
  const [donDavid, elInge, herVaz] = sucursales;
  const vendedor = { id: 3, usuario: 'vendedor', nombre: 'Vendedor El Inge', rol: 'vendedor', sucursalId: elInge.id };
  const c1 = armarContexto({ usuario: vendedor }, sucursales);
  assert.equal(c1.sucursalTrabajo.nombre, 'El Inge', 'al iniciar sesión es la asignada');
  assert.deepEqual(c1.sucursalIdsVisibles, [elInge.id]);
  assert.equal(c1.nombreRol, 'Vendedor');
  assert.equal(c1.usuario.sucursalBase, 'El Inge');
  const c2 = armarContexto({ usuario: vendedor, sucursalTrabajoId: herVaz.id }, sucursales);
  assert.equal(c2.sucursalTrabajo.nombre, 'Her-Vaz', '"Trabajando en" cambia la sucursal de trabajo');
  const admin = armarContexto({ usuario: { id: 1, usuario: 'admin', nombre: 'Administrador', rol: 'admin' } }, sucursales);
  assert.equal(admin.sucursalTrabajo, null);
  assert.equal(admin.sucursalIdsVisibles, null, 'null = todas');
  assert.equal(admin.sucursalesVisibles.length, 3);
  assert.equal(admin.usuario.sucursalBase, 'Todas');
  const anonimo = await crearContexto(repos, null);
  assert.equal(anonimo.usuario, null);
  assert.equal(anonimo.esPersonal, false);
  assert.equal((await crearContexto(repos, { usuario: vendedor })).sucursalTrabajo.id, elInge.id);
  assert.ok(donDavid.principal);
});

test('plantilla de caso de uso (_ejemplo): permisos, validación, unidad de trabajo y bitácora', async () => {
  const infra = await crearInfraDePrueba();
  const contenedor = { ...infra, reloj };
  const sucursales = await infra.repos.sucursales.listar();
  const [donDavid, elInge] = sucursales;
  const encargado = await infra.repos.usuarios.buscarPorUsuario('encargado');
  const contexto = armarContexto({ usuario: encargado }, sucursales);

  const r = await ajustarExistencia(contenedor, contexto, { sku: 'dd-1110', sucursalId: donDavid.id, talla: '27', cambio: '-2' });
  assert.equal(r.existencia.pares, 3);
  assert.equal(r.movimiento.tipo, 'Salida');
  assert.equal(r.movimiento.sucursalBase, 'Don David');

  await assert.rejects(ajustarExistencia(contenedor, contexto, { sku: 'DD-1110', sucursalId: elInge.id, talla: 26, cambio: 1 }), (e) => e.tipo === 'sin_permiso');
  await assert.rejects(ajustarExistencia(contenedor, contexto, { sku: 'DD-1110', sucursalId: donDavid.id, talla: 'x', cambio: 1 }), (e) => e.tipo === 'validacion' && Boolean(e.campos.talla));
  await assert.rejects(ajustarExistencia(contenedor, contexto, { sku: 'DD-1110', sucursalId: donDavid.id, talla: 27, cambio: -9 }), (e) => e.tipo === 'conflicto');
  assert.equal((await infra.repos.movimientos.listar()).total, 1, 'el intento fallido no dejó movimiento');
  assert.equal(await ejecutar(contenedor, async (tx) => (await tx.productos.obtener('DD-1110')).sku), 'DD-1110');
});
