// Casos de uso de autenticación con el simulado en memoria.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cambiarContrasena,
  cambiarSucursalTrabajo,
  cerrarSesion,
  generarContrasenaTemporal,
  iniciarSesion,
  obtenerSesion,
  registrarCliente,
} from '../../../src/aplicacion/casos-uso/autenticacion/index.js';
import { armarContexto } from '../../../src/aplicacion/comun/contexto.js';
import { completarContexto } from '../../../src/aplicacion/casos-uso/autenticacion/obtener-sesion.js';
import { ErrorConflicto, ErrorNoAutenticado, ErrorSinPermiso, ErrorValidacion } from '../../../src/dominio/errores.js';
import { mensaje } from '../../../src/dominio/mensajes.js';
import { CONTRASENA, cifrador, crearContenedorDePrueba } from './_infra.js';

const op = { cifrador };
const PUBLICO = armarContexto(null);

async function contextoDe(contenedor, usuarioId, sucursalTrabajoId) {
  const u = await contenedor.repos.usuarios.obtener(usuarioId);
  const sucursales = await contenedor.repos.sucursales.listar();
  const sesion = { usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId, debeCambiarContrasena: u.contrasenaTemporal }, sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId };
  return completarContexto(armarContexto(sesion, sucursales), sucursales, sesion);
}

const sinHash = (obj) => assert.ok(!JSON.stringify(obj).includes('hashContrasena') && !JSON.stringify(obj).includes('$2'), 'la respuesta incluye un hash');

// ---------------- iniciarSesion ----------------

test('iniciarSesion: cada rol va a su pantalla inicial (§4) y nunca devuelve el hash', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const casos = [
    ['admin', '/panel/informes'],
    ['encargado', '/panel/informes'],
    ['vendedor', '/panel/punto-de-venta'],
    ['cliente1', '/catalogo'],
  ];
  for (const [usuario, ruta] of casos) {
    const r = await iniciarSesion(contenedor, PUBLICO, { usuario, contrasena: CONTRASENA }, op);
    assert.equal(r.redireccion, ruta, usuario);
    assert.equal(r.debeCambiarContrasena, false);
    assert.equal(r.usuario.usuario, usuario);
    assert.ok(r.usuario.nombreRol);
    sinHash(r);
  }
});

test('iniciarSesion: el usuario se recorta y pasa a minúsculas (F1)', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const r = await iniciarSesion(contenedor, PUBLICO, { usuario: '  ADMIN ', contrasena: CONTRASENA }, op);
  assert.equal(r.usuario.usuario, 'admin');
});

test('iniciarSesion: la sucursal de trabajo se reinicia a la sucursal base (6.10)', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const r = await iniciarSesion(contenedor, PUBLICO, { usuario: 'vendedor', contrasena: CONTRASENA }, op);
  assert.deepEqual(r.sesion, {
    usuario: { id: 3, usuario: 'vendedor', nombre: r.usuario.nombre, rol: 'vendedor', sucursalId: 2, debeCambiarContrasena: false },
    sucursalTrabajoId: 2,
  });
});

test('iniciarSesion: cliente respeta `siguiente` interno; uno externo o con // se ignora', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const entrar = (siguiente) => iniciarSesion(contenedor, PUBLICO, { usuario: 'cliente1', contrasena: CONTRASENA, siguiente }, op);
  assert.equal((await entrar('/apartar/DD-1110?talla=30')).redireccion, '/apartar/DD-1110?talla=30');
  assert.equal((await entrar('https://malo.example')).redireccion, '/catalogo');
  assert.equal((await entrar('//malo.example/x')).redireccion, '/catalogo');
  assert.equal((await entrar('/\\malo.example')).redireccion, '/catalogo');
  // el personal siempre va a su pantalla
  const r = await iniciarSesion(contenedor, PUBLICO, { usuario: 'admin', contrasena: CONTRASENA, siguiente: '/catalogo' }, op);
  assert.equal(r.redireccion, '/panel/informes');
});

test('iniciarSesion: contraseña temporal → /cambiar-contrasena para cualquier rol', async () => {
  const { contenedor } = await crearContenedorDePrueba({ temporales: true });
  for (const usuario of ['admin', 'encargado', 'vendedor']) {
    const r = await iniciarSesion(contenedor, PUBLICO, { usuario, contrasena: CONTRASENA }, op);
    assert.equal(r.redireccion, '/cambiar-contrasena');
    assert.equal(r.debeCambiarContrasena, true);
    assert.equal(r.sesion.usuario.debeCambiarContrasena, true);
  }
});

test('iniciarSesion: inexistente y contraseña mala dan el MISMO error y ambos comparan con bcrypt', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const llamadas = [];
  const espia = { cifrar: cifrador.cifrar, comparar: async (t, h) => { llamadas.push(h); return cifrador.comparar(t, h); } };
  const errores = [];
  for (const datos of [{ usuario: 'noexiste', contrasena: 'x' }, { usuario: 'admin', contrasena: 'incorrecta' }]) {
    await assert.rejects(iniciarSesion(contenedor, PUBLICO, datos, { cifrador: espia }), (e) => {
      errores.push(e);
      return e instanceof ErrorNoAutenticado;
    });
  }
  assert.equal(errores[0].mensaje, mensaje('M-AUT-01'));
  assert.deepEqual(errores[0].aJSON(), errores[1].aJSON());
  assert.equal(llamadas.length, 2);
  assert.equal(llamadas[0], null);
  assert.match(llamadas[1], /^\$2/);
});

test('iniciarSesion: cuenta desactivada → M-AUT-10 solo con la contraseña correcta', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  await assert.rejects(iniciarSesion(contenedor, PUBLICO, { usuario: 'inactivo', contrasena: CONTRASENA }, op), (e) => e instanceof ErrorSinPermiso && e.mensaje === mensaje('M-AUT-10'));
  await assert.rejects(iniciarSesion(contenedor, PUBLICO, { usuario: 'inactivo', contrasena: 'mala' }, op), (e) => e instanceof ErrorNoAutenticado && e.mensaje === mensaje('M-AUT-01'));
});

test('iniciarSesion: valida F1 con todos los errores a la vez', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  await assert.rejects(iniciarSesion(contenedor, PUBLICO, { usuario: 'ab', contrasena: '' }, op), (e) => {
    assert.ok(e instanceof ErrorValidacion);
    assert.deepEqual(Object.keys(e.campos).sort(), ['contrasena', 'usuario']);
    return true;
  });
});

// ---------------- registrarCliente ----------------

test('registrarCliente: crea usuario cliente + registro de cliente sin bloqueo y devuelve la sesión', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const r = await registrarCliente(contenedor, PUBLICO, { nombre: '  Ana   López ', usuario: 'Ana.Lopez', telefono: '418-123 45 67', contrasena: 'secreto', siguiente: '/producto/DD-1110' }, op);
  assert.equal(r.rol, 'cliente');
  assert.equal(r.redireccion, '/producto/DD-1110');
  assert.equal(r.usuario.usuario, 'ana.lopez');
  assert.equal(r.usuario.nombre, 'Ana López');
  assert.equal(r.usuario.telefono, '4181234567');
  assert.equal(r.usuario.contrasenaTemporal, false);
  sinHash(r);
  const guardado = await contenedor.repos.usuarios.buscarPorUsuario('ana.lopez');
  assert.equal(await cifrador.comparar('secreto', guardado.hashContrasena), true);
  const cliente = await contenedor.repos.clientes.obtener(guardado.id);
  assert.equal(cliente.bloqueado, false);
  assert.deepEqual(cliente.incumplimientos, []);
  assert.equal(cliente.incumplimientosBase, 0);
  // y puede iniciar sesión
  const entrada = await iniciarSesion(contenedor, PUBLICO, { usuario: 'ana.lopez', contrasena: 'secreto' }, op);
  assert.equal(entrada.redireccion, '/catalogo');
});

test('registrarCliente: sin `siguiente` (o externo) va a /catalogo', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const r = await registrarCliente(contenedor, PUBLICO, { nombre: 'Luis Pérez', usuario: 'luis', telefono: '4181112233', contrasena: 'secreto', siguiente: 'https://otro.example' }, op);
  assert.equal(r.redireccion, '/catalogo');
});

test('registrarCliente: el usuario es único entre personal y clientes (M-AUT-03), sin distinguir mayúsculas', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  for (const usuario of ['admin', 'VENDEDOR', 'cliente1']) {
    await assert.rejects(
      registrarCliente(contenedor, PUBLICO, { nombre: 'Otra Persona', usuario, telefono: '4181234567', contrasena: 'secreto' }, op),
      (e) => e instanceof ErrorConflicto && e.campos.usuario === mensaje('M-AUT-03'),
    );
  }
  const antes = (await contenedor.repos.usuarios.listar()).length;
  assert.equal(antes, 5);
});

test('registrarCliente: muestra todos los errores de F2 a la vez, incluido el usuario repetido', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  await assert.rejects(registrarCliente(contenedor, PUBLICO, { nombre: 'A', usuario: 'admin', telefono: '123', contrasena: '123' }, op), (e) => {
    assert.ok(e instanceof ErrorValidacion);
    assert.deepEqual(e.campos, {
      nombre: mensaje('M-AUT-07'),
      usuario: mensaje('M-AUT-03'),
      telefono: mensaje('M-AUT-05'),
      contrasena: mensaje('M-AUT-06'),
    });
    return true;
  });
  await assert.rejects(registrarCliente(contenedor, PUBLICO, { nombre: 'Ana López', usuario: 'con espacio', telefono: '4181234567', contrasena: 'secreto' }, op), (e) => e.campos.usuario === mensaje('M-AUT-04'));
});

test('registrarCliente: dos registros simultáneos del mismo usuario → solo uno se crea', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const datos = { nombre: 'Doble Registro', usuario: 'doble', telefono: '4181234567', contrasena: 'secreto' };
  const resultados = await Promise.allSettled([registrarCliente(contenedor, PUBLICO, datos, op), registrarCliente(contenedor, PUBLICO, datos, op)]);
  assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
  const rechazo = resultados.find((r) => r.status === 'rejected').reason;
  assert.ok(rechazo instanceof ErrorConflicto);
  assert.equal(rechazo.campos.usuario, mensaje('M-AUT-03'));
  assert.equal((await contenedor.repos.clientes.listar()).length, 2);
});

// ---------------- cambiarContrasena ----------------

test('cambiarContrasena: quita la temporal y la nueva funciona; la anterior ya no', async () => {
  const { contenedor } = await crearContenedorDePrueba({ temporales: true });
  const contexto = await contextoDe(contenedor, 3);
  assert.equal(contexto.debeCambiarContrasena, true);
  const r = await cambiarContrasena(contenedor, contexto, { actual: CONTRASENA, nueva: 'nueva123', confirmacion: 'nueva123' }, op);
  assert.equal(r.mensaje, 'Contraseña actualizada');
  assert.equal(r.redireccion, '/panel/punto-de-venta');
  assert.equal(r.sesion.usuario.debeCambiarContrasena, false);
  sinHash(r);
  const u = await contenedor.repos.usuarios.obtener(3);
  assert.equal(u.contrasenaTemporal, false);
  await iniciarSesion(contenedor, PUBLICO, { usuario: 'vendedor', contrasena: 'nueva123' }, op);
  await assert.rejects(iniciarSesion(contenedor, PUBLICO, { usuario: 'vendedor', contrasena: CONTRASENA }, op), ErrorNoAutenticado);
});

test('cambiarContrasena: conserva "Trabajando en"', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const contexto = await contextoDe(contenedor, 3, 3);
  const r = await cambiarContrasena(contenedor, contexto, { actual: CONTRASENA, nueva: 'nueva123', confirmacion: 'nueva123' }, op);
  assert.equal(r.sesion.sucursalTrabajoId, 3);
});

test('cambiarContrasena: actual incorrecta → campos.actual = M-AUT-01', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const contexto = await contextoDe(contenedor, 1);
  await assert.rejects(cambiarContrasena(contenedor, contexto, { actual: 'mala', nueva: 'nueva123', confirmacion: 'nueva123' }, op), (e) => e instanceof ErrorValidacion && e.campos.actual === mensaje('M-AUT-01'));
});

test('cambiarContrasena: F3 (mínimo 6, distinta de la actual, confirmación igual)', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const contexto = await contextoDe(contenedor, 1);
  const intentar = (datos) => cambiarContrasena(contenedor, contexto, datos, op);
  await assert.rejects(intentar({ actual: CONTRASENA, nueva: '123', confirmacion: '123' }), (e) => e.campos.nueva === mensaje('M-AUT-06'));
  await assert.rejects(intentar({ actual: CONTRASENA, nueva: CONTRASENA, confirmacion: CONTRASENA }), (e) => e.campos.nueva === mensaje('M-AUT-11'));
  await assert.rejects(intentar({ actual: CONTRASENA, nueva: 'nueva123', confirmacion: 'nueva124' }), (e) => e.campos.confirmacion === mensaje('M-AUT-08'));
});

test('cambiarContrasena: sin sesión → ErrorNoAutenticado', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  await assert.rejects(cambiarContrasena(contenedor, PUBLICO, { actual: 'a', nueva: 'nueva123', confirmacion: 'nueva123' }, op), ErrorNoAutenticado);
});

// ---------------- generarContrasenaTemporal ----------------

test('generarContrasenaTemporal: solo el admin; se guarda cifrada, marca temporal y se puede entrar con ella', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const admin = await contextoDe(contenedor, 1);
  for (const usuario of ['vendedor', 'cliente1']) {
    const r = await generarContrasenaTemporal(contenedor, admin, { usuario }, op);
    assert.match(r.contrasenaTemporal, /^[A-HJ-NP-Za-km-z2-9]{8}$/);
    const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
    assert.equal(u.contrasenaTemporal, true);
    assert.notEqual(u.hashContrasena, r.contrasenaTemporal);
    const entrada = await iniciarSesion(contenedor, PUBLICO, { usuario, contrasena: r.contrasenaTemporal }, op);
    assert.equal(entrada.redireccion, '/cambiar-contrasena');
  }
  const encargado = await contextoDe(contenedor, 2);
  await assert.rejects(generarContrasenaTemporal(contenedor, encargado, { usuario: 'vendedor' }, op), ErrorSinPermiso);
  await assert.rejects(generarContrasenaTemporal(contenedor, PUBLICO, { usuario: 'vendedor' }, op), ErrorSinPermiso);
  await assert.rejects(generarContrasenaTemporal(contenedor, admin, { usuario: 'nadie' }, op), (e) => e.tipo === 'no_encontrado');
});

// ---------------- cambiarSucursalTrabajo ----------------

test('cambiarSucursalTrabajo: encargado y vendedor eligen una sucursal activa; admin y cliente no pueden', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const vendedor = await contextoDe(contenedor, 3);
  const r = await cambiarSucursalTrabajo(contenedor, vendedor, { sucursalId: '3' });
  assert.equal(r.sucursalTrabajoId, 3);
  assert.equal(r.sucursalTrabajo.nombre, 'Her-Vaz');
  await assert.rejects(cambiarSucursalTrabajo(contenedor, vendedor, { sucursalId: 4 }), (e) => e instanceof ErrorValidacion && Boolean(e.campos.sucursalId));
  await assert.rejects(cambiarSucursalTrabajo(contenedor, vendedor, { sucursalId: 99 }), (e) => e instanceof ErrorValidacion && Boolean(e.campos.sucursalId));
  await assert.rejects(cambiarSucursalTrabajo(contenedor, vendedor, {}), (e) => e.campos.sucursalId === mensaje('M-GEN-01'));
  await assert.rejects(cambiarSucursalTrabajo(contenedor, await contextoDe(contenedor, 1), { sucursalId: 2 }), ErrorSinPermiso);
  await assert.rejects(cambiarSucursalTrabajo(contenedor, await contextoDe(contenedor, 4), { sucursalId: 2 }), ErrorSinPermiso);
});

test('cambiarSucursalTrabajo: acepta la sucursal actual aunque ya esté inactiva', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const contexto = await contextoDe(contenedor, 3, 4); // trabajando en "Cerrada" (inactiva)
  const r = await cambiarSucursalTrabajo(contenedor, contexto, { sucursalId: 4 });
  assert.equal(r.sucursalTrabajoId, 4);
});

// ---------------- obtenerSesion / cerrarSesion ----------------

test('obtenerSesion: forma "Sesion" de api.md §3 por rol', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  const admin = await obtenerSesion(contenedor, await contextoDe(contenedor, 1));
  assert.equal(admin.rol, 'admin');
  assert.equal(admin.sucursalTrabajo, null);
  assert.deepEqual(admin.opcionesTrabajandoEn, []);
  assert.equal(admin.pantallas.length, 9);
  assert.deepEqual(Object.keys(admin.pantallas[0]).sort(), ['clave', 'icono', 'ruta', 'titulo']);
  assert.equal(admin.pantallaInicial, '/panel/informes');
  sinHash(admin);

  const vendedor = await obtenerSesion(contenedor, await contextoDe(contenedor, 3));
  assert.equal(vendedor.sucursalTrabajo.nombre, 'El Inge');
  assert.deepEqual(vendedor.opcionesTrabajandoEn.map((s) => s.nombre), ['Don David', 'El Inge', 'Her-Vaz']);
  assert.deepEqual(vendedor.pantallas.map((p) => p.clave), ['punto-de-venta', 'apartados', 'movimientos', 'traspasos']);

  const cliente = await obtenerSesion(contenedor, await contextoDe(contenedor, 4));
  assert.deepEqual(cliente.pantallas, []);
  assert.equal(cliente.pantallaInicial, '/catalogo');

  await assert.rejects(obtenerSesion(contenedor, PUBLICO), ErrorNoAutenticado);
});

test('cerrarSesion: personal vuelve a iniciar sesión; cliente a la portada', async () => {
  const { contenedor } = await crearContenedorDePrueba();
  assert.equal((await cerrarSesion(contenedor, await contextoDe(contenedor, 1))).redireccion, '/iniciar-sesion');
  assert.equal((await cerrarSesion(contenedor, await contextoDe(contenedor, 4))).redireccion, '/');
});
