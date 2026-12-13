// Casos de uso de Administración (agente 09): sucursal duplicada con otra capitalización, principal no
// desactivable, sucursal inactiva oculta del catálogo, de destinos y de empleados nuevos, empleado duplicado
// contra un cliente, contraseña temporal que obliga a cambiarla, eliminar a sí mismo / a un admin, eliminar
// que desactiva y revoca, desbloqueo que conserva historial y permisos (encargado y vendedor → 403).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  actualizarWhatsappSucursal,
  cambiarEstadoSucursal,
  coincideCliente,
  crearEmpleado,
  crearSucursal,
  desbloquearCliente,
  eliminarEmpleado,
  listarClientes,
  listarEmpleados,
  listarEmpleadosDeSucursal,
  listarSucursales,
  reasignarSucursal,
  restablecerContrasena,
  resumirSucursales,
} from '../../../src/aplicacion/casos-uso/administracion/index.js';
import { confirmarApartado, simularVencimiento, solicitarApartado } from '../../../src/aplicacion/casos-uso/apartados/index.js';
import { iniciarSesion } from '../../../src/aplicacion/casos-uso/autenticacion/index.js';
import { consultarCatalogo, consultarFiltros } from '../../../src/aplicacion/casos-uso/catalogo/index.js';
import { crearContexto } from '../../../src/aplicacion/comun/contexto.js';
import { opcionesTrabajandoEn } from '../../../src/dominio/permisos.js';
import * as F9 from '../../../src/dominio/reglas-campos/traspaso.js';
import { crearContenedorDePrueba, cifrador } from '../autenticacion/_infra.js';

const DON_DAVID = 1;
const EL_INGE = 2;
const HER_VAZ = 3;
const CERRADA = 4; // inactiva (de _infra)
const opciones = { cifrador };

async function contextoDe(contenedor, usuario, sucursalTrabajoId) {
  const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
  return crearContexto(contenedor.repos, {
    usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId },
    sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId,
  });
}

/** Repositorio de sesiones espía: registra a quién se le revocaron. */
function espiarSesiones(contenedor) {
  const revocadas = [];
  contenedor.repos.sesiones.revocarDeUsuario = async (id) => {
    revocadas.push(id);
    return 1;
  };
  return revocadas;
}

async function preparar() {
  const base = await crearContenedorDePrueba();
  const { contenedor } = base;
  return {
    ...base,
    revocadas: espiarSesiones(contenedor),
    admin: await contextoDe(contenedor, 'admin'),
    encargado: await contextoDe(contenedor, 'encargado'),
    vendedor: await contextoDe(contenedor, 'vendedor'),
    cliente: await contextoDe(contenedor, 'cliente1'),
  };
}

const sinPermiso = (e) => e.tipo === 'sin_permiso';

// ───────────────────────────── Sucursales ─────────────────────────────

test('sucursales: alta activa y no principal; nombre duplicado con otra capitalización o espacios → 409 M-SU-02', async () => {
  const { contenedor, admin } = await preparar();
  const { sucursal } = await crearSucursal(contenedor, admin, { nombre: '  Centro   Norte ', whatsapp: '418 123 4567' });
  assert.equal(sucursal.nombre, 'Centro Norte');
  assert.equal(sucursal.activa, true);
  assert.equal(sucursal.principal, false);
  assert.equal(sucursal.whatsapp, '4181234567');
  assert.ok(sucursal.creadaEn);

  for (const nombre of ['centro norte', 'CENTRO  NORTE', 'el inge', 'DON DAVID']) {
    await assert.rejects(crearSucursal(contenedor, admin, { nombre }), (e) => e.tipo === 'conflicto' && e.campos.nombre === 'Esa sucursal ya existe.' && e.mensaje === 'Esa sucursal ya existe.');
  }
  await assert.rejects(crearSucursal(contenedor, admin, { nombre: '' }), (e) => e.tipo === 'validacion' && e.campos.nombre === 'Escribe el nombre de la sucursal.');
  await assert.rejects(crearSucursal(contenedor, admin, { nombre: 'Sur', whatsapp: '12345' }), (e) => e.tipo === 'validacion' && e.campos.whatsapp === 'El teléfono debe tener 10 dígitos.');
  const { sucursal: sinWa } = await crearSucursal(contenedor, admin, { nombre: 'Sur' });
  assert.equal(sinWa.whatsapp, '');
});

test('sucursales: la principal no se puede desactivar (M-SU-03); otra se desactiva y se reactiva conservando existencias', async () => {
  const { contenedor, admin } = await preparar();
  await assert.rejects(cambiarEstadoSucursal(contenedor, admin, { id: DON_DAVID, activa: false }), (e) => e.tipo === 'conflicto' && e.mensaje === 'La sucursal principal no se puede desactivar.');
  assert.equal((await contenedor.repos.sucursales.obtener(DON_DAVID)).activa, true);

  const antes = await contenedor.repos.existencias.listar({ sucursalId: EL_INGE });
  const { sucursal } = await cambiarEstadoSucursal(contenedor, admin, { id: EL_INGE, activa: false });
  assert.equal(sucursal.activa, false);
  assert.deepEqual(await contenedor.repos.existencias.listar({ sucursalId: EL_INGE }), antes, 'sus existencias se conservan');
  assert.equal((await cambiarEstadoSucursal(contenedor, admin, { id: EL_INGE, activa: true })).sucursal.activa, true);

  await assert.rejects(cambiarEstadoSucursal(contenedor, admin, { id: 99, activa: false }), (e) => e.tipo === 'no_encontrado');
  await assert.rejects(cambiarEstadoSucursal(contenedor, admin, { id: EL_INGE, activa: 'no' }), (e) => e.tipo === 'validacion');
});

test('escenario 16: El Inge inactiva desaparece del catálogo, de los destinos de traspaso, de "Trabajando en" y de empleados nuevos', async () => {
  const { contenedor, admin } = await preparar();
  const catalogoAntes = await consultarCatalogo(contenedor, null, {}, { porPagina: 0 });
  assert.ok(catalogoAntes.productos.some((p) => p.sucursales.some((s) => s.nombre === 'El Inge')));

  await cambiarEstadoSucursal(contenedor, admin, { id: EL_INGE, activa: false });

  const catalogo = await consultarCatalogo(contenedor, null, {}, { porPagina: 0 });
  assert.ok(catalogo.productos.every((p) => p.sucursales.every((s) => s.nombre !== 'El Inge')), 'sin El Inge en la disponibilidad pública');
  const filtros = await consultarFiltros(contenedor);
  assert.ok(!filtros.sucursales.some((s) => s.nombre === 'El Inge'));

  const sucursales = await contenedor.repos.sucursales.listar();
  const destino = F9.validar({ origen: DON_DAVID, destino: EL_INGE, sku: 'DD-1110', talla: 30, pares: 1 }, { sucursales, existenciaOrigen: 5 });
  assert.equal(destino.campos.destino, 'Elige la sucursal destino.');
  assert.ok(!opcionesTrabajandoEn(sucursales.find((s) => s.id === DON_DAVID), sucursales).some((s) => s.id === EL_INGE));

  await assert.rejects(
    crearEmpleado(contenedor, admin, { nombre: 'Pedro Pérez', usuario: 'pedro', rol: 'vendedor', sucursal: EL_INGE }, opciones),
    (e) => e.tipo === 'validacion' && e.campos.sucursal === 'Elige la sucursal.',
  );
  const { sucursales: activas } = await listarSucursales(contenedor, admin, { activas: '1' });
  assert.deepEqual(activas.map((s) => s.nombre), ['Don David', 'Her-Vaz']);
});

test('sucursales: listar (principal primero), resumen del admin con modelos, pares y "También en"; personal sin resumen; cliente 403', async () => {
  const { contenedor, admin, vendedor, cliente } = await preparar();
  const { sucursales } = await listarSucursales(contenedor, admin, { conModelos: true });
  assert.equal(sucursales[0].principal, true);
  assert.deepEqual(sucursales.map((s) => s.nombre), ['Don David', 'Cerrada', 'El Inge', 'Her-Vaz']);
  const existencias = await contenedor.repos.existencias.listar({ conPares: true });
  for (const s of sucursales) {
    const propias = existencias.filter((e) => e.sucursalId === s.id);
    assert.equal(s.pares, propias.reduce((t, e) => t + e.pares, 0));
    assert.equal(s.modelos, new Set(propias.map((e) => e.sku)).size);
    assert.equal(s.listaModelos.length, s.modelos);
  }
  const hv = sucursales.find((s) => s.id === HER_VAZ);
  const m = hv.listaModelos.find((x) => x.sku === 'DD-1110');
  assert.ok(m.nombre);
  for (const otra of m.tambienEn) assert.notEqual(otra, 'Her-Vaz');

  const sinDetalle = await listarSucursales(contenedor, admin);
  assert.equal(sinDetalle.sucursales[0].listaModelos, undefined);
  const delVendedor = await listarSucursales(contenedor, vendedor);
  assert.equal(delVendedor.sucursales[0].modelos, undefined);
  await assert.rejects(listarSucursales(contenedor, cliente), sinPermiso);
});

test('sucursales: resumirSucursales marca "(inactiva)" en "También en" y no cuenta filas con 0 pares', () => {
  const sucursales = [
    { id: 1, nombre: 'A', principal: true, activa: true },
    { id: 2, nombre: 'B', principal: false, activa: false },
    { id: 3, nombre: 'C', principal: false, activa: true },
  ];
  const existencias = [
    { sku: 'X', sucursalId: 1, talla: 25, pares: 2 },
    { sku: 'X', sucursalId: 1, talla: 26, pares: 1 },
    { sku: 'X', sucursalId: 2, talla: 25, pares: 4 },
    { sku: 'X', sucursalId: 3, talla: 25, pares: 0 },
    { sku: 'Y', sucursalId: 3, talla: 27, pares: 5 },
  ];
  const [a, b, c] = resumirSucursales(sucursales, existencias, [{ sku: 'X', nombre: 'Bota X' }, { sku: 'Y', nombre: 'Tenis Y' }], { conModelos: true });
  assert.deepEqual([a.modelos, a.pares], [1, 3]);
  assert.deepEqual(a.listaModelos, [{ sku: 'X', nombre: 'Bota X', pares: 3, tambienEn: ['B (inactiva)'] }]);
  assert.deepEqual(b.listaModelos[0].tambienEn, ['A']);
  assert.deepEqual([c.modelos, c.pares], [1, 5]);
  assert.deepEqual(c.listaModelos, [{ sku: 'Y', nombre: 'Tenis Y', pares: 5, tambienEn: [] }]);
});

test('sucursales: editar WhatsApp (10 dígitos o vacío)', async () => {
  const { contenedor, admin } = await preparar();
  assert.equal((await actualizarWhatsappSucursal(contenedor, admin, { id: HER_VAZ, whatsapp: '418-555-0101' })).sucursal.whatsapp, '4185550101');
  assert.equal((await actualizarWhatsappSucursal(contenedor, admin, { id: HER_VAZ, whatsapp: '' })).sucursal.whatsapp, '');
  await assert.rejects(actualizarWhatsappSucursal(contenedor, admin, { id: HER_VAZ, whatsapp: '418' }), (e) => e.tipo === 'validacion' && Boolean(e.campos.whatsapp));
  await assert.rejects(actualizarWhatsappSucursal(contenedor, admin, { id: 77, whatsapp: '' }), (e) => e.tipo === 'no_encontrado');
});

// ───────────────────────────── Empleados ─────────────────────────────

test('escenario 17: crear empleado devuelve la contraseña temporal una vez, la guarda cifrada y obliga a cambiarla', async () => {
  const { contenedor, admin } = await preparar();
  const r = await crearEmpleado(contenedor, admin, { nombre: '  Pedro   Pérez ', usuario: ' Pedro.P ', rol: 'encargado', sucursal: String(HER_VAZ) }, opciones);
  assert.match(r.contrasenaTemporal, /^[A-Za-z2-9]{8}$/);
  assert.doesNotMatch(r.contrasenaTemporal, /[0O1lI]/);
  assert.deepEqual(
    { ...r.empleado, id: undefined },
    { id: undefined, usuario: 'pedro.p', nombre: 'Pedro Pérez', rol: 'encargado', nombreRol: 'Encargado', sucursalId: HER_VAZ, sucursal: 'Her-Vaz', activo: true, contrasenaTemporal: true },
  );
  assert.equal(r.empleado.hashContrasena, undefined);

  const guardado = await contenedor.repos.usuarios.buscarPorUsuario('pedro.p');
  assert.notEqual(guardado.hashContrasena, r.contrasenaTemporal, 'nunca en texto plano');
  assert.ok(!JSON.stringify(guardado).includes(r.contrasenaTemporal));
  assert.ok(await cifrador.comparar(r.contrasenaTemporal, guardado.hashContrasena));

  const sesion = await iniciarSesion(contenedor, null, { usuario: 'pedro.p', contrasena: r.contrasenaTemporal }, opciones);
  assert.equal(sesion.debeCambiarContrasena, true);
  assert.equal(sesion.redireccion, '/cambiar-contrasena');

  const { empleados } = await listarEmpleados(contenedor, admin);
  assert.ok(empleados.every((e) => e.contrasenaTemporal === undefined || typeof e.contrasenaTemporal === 'boolean'), 'la lista no trae la contraseña');
});

test('empleados: usuario duplicado contra un cliente o el personal → 409 M-AUT-03; validación F11 completa', async () => {
  const { contenedor, admin } = await preparar();
  for (const usuario of ['cliente1', 'CLIENTE1', 'vendedor', 'inactivo']) {
    await assert.rejects(
      crearEmpleado(contenedor, admin, { nombre: 'Otra Persona', usuario, rol: 'vendedor', sucursal: DON_DAVID }, opciones),
      (e) => e.tipo === 'conflicto' && e.campos.usuario === 'Ese usuario ya existe. Elige otro.',
    );
  }
  await assert.rejects(crearEmpleado(contenedor, admin, { nombre: '', usuario: 'a b', rol: 'admin', sucursal: '' }, opciones), (e) => {
    assert.equal(e.tipo, 'validacion');
    assert.equal(e.campos.nombre, 'Escribe el nombre completo del empleado.');
    assert.equal(e.campos.usuario, 'El usuario debe tener 3 o más letras o números, sin espacios.');
    assert.ok(e.campos.rol, 'admin no es un rol que se pueda crear');
    assert.equal(e.campos.sucursal, 'Elige la sucursal.');
    return true;
  });
  await assert.rejects(crearEmpleado(contenedor, admin, { nombre: 'Pedro Pérez', usuario: 'pedro', rol: 'vendedor', sucursal: CERRADA }, opciones), (e) => e.campos.sucursal === 'Elige la sucursal.');
  const { empleado } = await crearEmpleado(contenedor, admin, { nombre: 'Pedro Pérez', usuario: 'pedro', sucursal: EL_INGE }, opciones);
  assert.equal(empleado.rol, 'vendedor', 'vendedor es el rol predeterminado');
});

test('empleados: lista (admin con "Todas las sucursales", sin inactivos) y empleados de una sucursal para F9', async () => {
  const { contenedor, admin, vendedor } = await preparar();
  const { empleados } = await listarEmpleados(contenedor, admin);
  assert.deepEqual(empleados.map((e) => e.usuario), ['admin', 'encargado', 'vendedor']);
  assert.equal(empleados[0].sucursal, 'Todas las sucursales');
  assert.equal(empleados[1].sucursal, 'Don David');
  assert.equal(empleados[2].sucursal, 'El Inge');

  const r = await listarEmpleadosDeSucursal(contenedor, vendedor, { sucursalId: String(DON_DAVID) });
  assert.deepEqual(r.empleados, [{ id: 2, nombre: (await contenedor.repos.usuarios.obtener(2)).nombre, rol: 'encargado' }]);
  await assert.rejects(listarEmpleadosDeSucursal(contenedor, vendedor, { sucursalId: 99 }), (e) => e.tipo === 'no_encontrado');
  await assert.rejects(listarEmpleados(contenedor, vendedor), sinPermiso);
});

test('empleados: reasignar sucursal (solo encargado o vendedor, a una sucursal activa)', async () => {
  const { contenedor, admin } = await preparar();
  const { empleado } = await reasignarSucursal(contenedor, admin, { usuario: 'vendedor', sucursalId: String(HER_VAZ) });
  assert.equal(empleado.sucursalId, HER_VAZ);
  assert.equal(empleado.sucursal, 'Her-Vaz');
  await assert.rejects(reasignarSucursal(contenedor, admin, { usuario: 'vendedor', sucursalId: CERRADA }), (e) => e.tipo === 'validacion' && e.campos.sucursalId === 'Elige la sucursal.');
  await assert.rejects(reasignarSucursal(contenedor, admin, { usuario: 'admin', sucursalId: HER_VAZ }), (e) => e.tipo === 'validacion' && Boolean(e.campos.sucursalId));
  await assert.rejects(reasignarSucursal(contenedor, admin, { usuario: 'nadie', sucursalId: HER_VAZ }), (e) => e.tipo === 'no_encontrado');
  await assert.rejects(reasignarSucursal(contenedor, admin, { usuario: 'cliente1', sucursalId: HER_VAZ }), (e) => e.tipo === 'no_encontrado');
});

test('empleados: no se elimina a sí mismo ni a un admin (M-EM-03); eliminar desactiva, revoca sesiones y conserva la cuenta', async () => {
  const { contenedor, admin, revocadas } = await preparar();
  await assert.rejects(eliminarEmpleado(contenedor, admin, { usuario: 'admin' }), (e) => e.tipo === 'conflicto' && e.mensaje === 'No puedes eliminar tu propia cuenta ni la de un administrador.');
  const otroAdmin = await contenedor.repos.usuarios.crear({ usuario: 'socio', nombre: 'Socio Dos', rol: 'admin', hashContrasena: 'x', activo: true });
  await assert.rejects(eliminarEmpleado(contenedor, admin, { usuario: 'socio' }), (e) => e.tipo === 'conflicto');
  assert.deepEqual(revocadas, []);

  const r = await eliminarEmpleado(contenedor, admin, { usuario: 'vendedor' });
  assert.equal(r.empleado.activo, false);
  const cuenta = await contenedor.repos.usuarios.buscarPorUsuario('vendedor');
  assert.equal(cuenta.activo, false, 'la cuenta sigue existiendo (bitácora con su nombre)');
  assert.deepEqual(revocadas, [cuenta.id]);
  await assert.rejects(iniciarSesion(contenedor, null, { usuario: 'vendedor', contrasena: 'semilla' }, opciones), (e) => e.tipo === 'sin_permiso' && e.mensaje === 'Esta cuenta está desactivada.');
  assert.ok(!(await listarEmpleados(contenedor, admin)).empleados.some((e) => e.usuario === 'vendedor'));
  await assert.rejects(eliminarEmpleado(contenedor, admin, { usuario: 'vendedor' }), (e) => e.tipo === 'no_encontrado');
  assert.ok(otroAdmin.id);
});

test('contraseña temporal (empleado y cliente): nueva, cifrada, obliga a cambiarla y revoca sesiones; solo admin', async () => {
  const { contenedor, admin, encargado, revocadas } = await preparar();
  const r = await restablecerContrasena(contenedor, admin, { usuario: 'Encargado' }, opciones);
  assert.equal(r.usuario, 'encargado');
  assert.equal(r.contrasenaTemporal.length, 8);
  const cuenta = await contenedor.repos.usuarios.buscarPorUsuario('encargado');
  assert.equal(cuenta.contrasenaTemporal, true);
  assert.ok(await cifrador.comparar(r.contrasenaTemporal, cuenta.hashContrasena));
  assert.equal((await iniciarSesion(contenedor, null, { usuario: 'encargado', contrasena: r.contrasenaTemporal }, opciones)).debeCambiarContrasena, true);
  await assert.rejects(iniciarSesion(contenedor, null, { usuario: 'encargado', contrasena: 'semilla' }, opciones), (e) => e.tipo === 'no_autenticado');

  const c = await restablecerContrasena(contenedor, admin, { usuario: 'cliente1' }, opciones);
  assert.equal(c.rol, 'cliente');
  assert.deepEqual(revocadas, [cuenta.id, 4]);

  await assert.rejects(restablecerContrasena(contenedor, encargado, { usuario: 'vendedor' }, opciones), sinPermiso);
  await assert.rejects(restablecerContrasena(contenedor, admin, { usuario: 'nadie' }, opciones), (e) => e.tipo === 'no_encontrado');
  await assert.rejects(restablecerContrasena(contenedor, admin, { usuario: 'inactivo' }, opciones), (e) => e.tipo === 'no_encontrado');
});

// ───────────────────────────── Clientes ─────────────────────────────

async function bloquearCliente({ contenedor, cliente, admin }) {
  const pedir = (talla) => solicitarApartado(contenedor, cliente, { sku: 'DD-1110', sucursalId: HER_VAZ, talla, pares: 1 });
  const { apartado: a } = await pedir(28);
  const { apartado: b } = await pedir(30);
  await confirmarApartado(contenedor, admin, { folio: a.folio });
  await confirmarApartado(contenedor, admin, { folio: b.folio });
  await simularVencimiento(contenedor, admin, { folio: a.folio });
  await simularVencimiento(contenedor, admin, { folio: b.folio });
  return [a.folio, b.folio];
}

test('escenario 9: el desbloqueo conserva el historial; los incumplimientos dejan de contar y puede apartar de nuevo', async () => {
  const ctx = await preparar();
  const { contenedor, admin, cliente } = ctx;
  const [a, b] = await bloquearCliente(ctx);

  const { clientes } = await listarClientes(contenedor, admin);
  const antes = clientes.find((c) => c.usuario === 'cliente1');
  assert.equal(antes.bloqueado, true);
  assert.equal(antes.incumplimientosActivos, 2);
  assert.equal(antes.motivoBloqueo, `2 apartados vencidos sin recoger (${a}, ${b})`);

  const { cliente: despues } = await desbloquearCliente(contenedor, admin, { usuario: 'cliente1' });
  assert.equal(despues.bloqueado, false);
  assert.equal(despues.motivoBloqueo, '');
  assert.equal(despues.incumplimientosActivos, 0);
  assert.deepEqual(despues.incumplimientos, [a, b], 'el historial de incumplimientos se conserva');
  assert.deepEqual(despues.historial, [b, a]);
  assert.equal(despues.apartados, 2);

  const nuevo = await solicitarApartado(contenedor, cliente, { sku: 'DD-1110', sucursalId: HER_VAZ, talla: 28, pares: 1 });
  assert.equal(nuevo.apartado.estado, 'Registrada');
  // Desbloquear a quien no está bloqueado no cambia nada.
  assert.deepEqual((await desbloquearCliente(contenedor, admin, { usuario: 'cliente1' })).cliente.incumplimientos, [a, b]);
  await assert.rejects(desbloquearCliente(contenedor, admin, { usuario: 'vendedor' }), (e) => e.tipo === 'no_encontrado');
});

test('clientes: revisa vencimientos antes de listar, bloqueados primero y luego por nombre, búsqueda por nombre, usuario o teléfono', async () => {
  const ctx = await preparar();
  const { contenedor, admin, reloj, cliente } = ctx;
  for (const [usuario, nombre, telefono] of [['zeta', 'Ana Zeta', '4185550001'], ['beto', 'Beto Ruiz', '4185550002']]) {
    const u = await contenedor.repos.usuarios.crear({ usuario, nombre, rol: 'cliente', telefono, hashContrasena: 'x', activo: true });
    await contenedor.repos.clientes.crear({ usuarioId: u.id });
  }
  // Dos apartados confirmados que vencen solos (sin simulación): la lista los revisa antes de leer.
  const pedir = (talla) => solicitarApartado(contenedor, cliente, { sku: 'DD-1110', sucursalId: HER_VAZ, talla, pares: 1 });
  const { apartado: a } = await pedir(28);
  const { apartado: b } = await pedir(30);
  await confirmarApartado(contenedor, admin, { folio: a.folio });
  await confirmarApartado(contenedor, admin, { folio: b.folio });
  reloj.avanzar(31 * 24 * 60 * 60 * 1000);

  const r = await listarClientes(contenedor, admin);
  assert.deepEqual(r.clientes.map((c) => c.usuario), ['cliente1', 'zeta', 'beto'], 'bloqueada primero; luego Ana Zeta y Beto Ruiz por nombre');
  assert.equal(r.clientes[0].bloqueado, true);
  assert.equal(r.total, 3);
  assert.equal((await contenedor.repos.apartados.obtener(a.folio)).estado, 'Vencido');

  assert.deepEqual((await listarClientes(contenedor, admin, { buscar: 'beto' })).clientes.map((c) => c.usuario), ['beto']);
  assert.deepEqual((await listarClientes(contenedor, admin, { buscar: 'ZETA' })).clientes.map((c) => c.usuario), ['zeta']);
  assert.deepEqual((await listarClientes(contenedor, admin, { buscar: '418 555-0002' })).clientes.map((c) => c.usuario), ['beto']);
  assert.equal((await listarClientes(contenedor, admin, { buscar: 'nadie' })).clientes.length, 0);
  assert.ok(coincideCliente({ nombre: 'José Núñez', usuario: 'jn', telefono: '' }, 'jose nunez'));
});

test('permisos: encargado, vendedor y cliente no administran (403)', async () => {
  const { contenedor, encargado, vendedor, cliente } = await preparar();
  for (const ctx of [encargado, vendedor, cliente]) {
    await assert.rejects(crearSucursal(contenedor, ctx, { nombre: 'Nueva' }), sinPermiso);
    await assert.rejects(cambiarEstadoSucursal(contenedor, ctx, { id: EL_INGE, activa: false }), sinPermiso);
    await assert.rejects(actualizarWhatsappSucursal(contenedor, ctx, { id: EL_INGE, whatsapp: '' }), sinPermiso);
    await assert.rejects(listarEmpleados(contenedor, ctx), sinPermiso);
    await assert.rejects(crearEmpleado(contenedor, ctx, { nombre: 'Pedro Pérez', usuario: 'pedro', sucursal: DON_DAVID }, opciones), sinPermiso);
    await assert.rejects(reasignarSucursal(contenedor, ctx, { usuario: 'vendedor', sucursalId: HER_VAZ }), sinPermiso);
    await assert.rejects(eliminarEmpleado(contenedor, ctx, { usuario: 'vendedor' }), sinPermiso);
    await assert.rejects(restablecerContrasena(contenedor, ctx, { usuario: 'vendedor' }, opciones), sinPermiso);
    await assert.rejects(listarClientes(contenedor, ctx), sinPermiso);
    await assert.rejects(desbloquearCliente(contenedor, ctx, { usuario: 'cliente1' }), sinPermiso);
  }
  await assert.rejects(listarEmpleadosDeSucursal(contenedor, cliente, { sucursalId: DON_DAVID }), sinPermiso);
});
