// Casos de uso del Inventario (agente 08): alta en 2 sucursales con tallas distintas, suma sobre SKU existente,
// edición que reemplaza, desmarcar sucursal, baja, encargado limitado a su sucursal, vendedor sin acceso, fotos
// solo admin y movimientos generados (uno por talla y sucursal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agregarProducto,
  darDeBajaExistencias,
  editarProducto,
  listarInventario,
  obtenerProductoParaEditar,
  quitarFoto,
  subirFoto,
  tipoPorFirma,
} from '../../../src/aplicacion/casos-uso/inventario/index.js';
import { consultarDetalle } from '../../../src/aplicacion/casos-uso/catalogo/index.js';
import { crearContexto } from '../../../src/aplicacion/comun/contexto.js';
import { crearContenedorDePrueba } from '../autenticacion/_infra.js';

const DON_DAVID = 1;
const EL_INGE = 2;
const HER_VAZ = 3;
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

async function contextoDe(contenedor, usuario, sucursalTrabajoId) {
  const u = await contenedor.repos.usuarios.buscarPorUsuario(usuario);
  return crearContexto(contenedor.repos, {
    usuario: { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, sucursalId: u.sucursalId },
    sucursalTrabajoId: sucursalTrabajoId ?? u.sucursalId,
  });
}

/** Almacén de fotos en memoria (no escribe en disco). */
function almacenFalso() {
  const guardadas = new Map();
  let n = 0;
  return {
    guardadas,
    eliminadas: [],
    async guardar({ sku, ranura, contenido }) {
      n += 1;
      const url = `/fotos/${sku}-${ranura}-${n}.jpg`;
      guardadas.set(url, contenido);
      return url;
    },
    async eliminar(url) {
      this.eliminadas.push(url);
      guardadas.delete(url);
    },
  };
}

async function preparar() {
  const base = await crearContenedorDePrueba();
  const almacenFotos = almacenFalso();
  const contenedor = { ...base.contenedor, almacenFotos };
  return {
    contenedor,
    almacenFotos,
    admin: await contextoDe(contenedor, 'admin'),
    encargado: await contextoDe(contenedor, 'encargado'),
    vendedor: await contextoDe(contenedor, 'vendedor'),
  };
}

const NUEVO = {
  sku: 'dd-2000',
  nombre: 'Bota Prueba Multisucursal',
  marca: 'Yukon',
  categoria: 'Vaquera',
  genero: 'Caballero',
  material: 'Piel vacuno',
  precio: '1500',
  descripcion: 'Para pruebas.',
  sucursales: [DON_DAVID, HER_VAZ],
  filas: [
    { talla: 26, pares: { [DON_DAVID]: 2, [HER_VAZ]: '' } },
    { talla: 28, pares: { [DON_DAVID]: '', [HER_VAZ]: 3 } },
    { talla: 29, pares: { [DON_DAVID]: 1, [HER_VAZ]: 4 } },
  ],
};

const pares = async (c, sku, suc, talla) => (await c.repos.existencias.obtener(sku, suc, talla))?.pares ?? 0;
const movimientosDe = async (c, sku) => (await c.repos.movimientos.listar({ limite: 500 })).elementos.filter((m) => m.sku === sku);

test('escenario 10 (alta): producto nuevo en Don David y Her-Vaz con tallas distintas; un movimiento por talla y sucursal', async () => {
  const { contenedor, admin } = await preparar();
  const r = await agregarProducto(contenedor, admin, NUEVO);
  assert.equal(r.sumado, false);
  assert.equal(r.producto.sku, 'DD-2000');
  assert.deepEqual(r.producto.tallas, [26, 28, 29]);
  assert.deepEqual(r.producto.fotos, [null, null, null, null]);
  assert.deepEqual(r.producto.existencias.map((e) => [e.nombre, e.pares]), [['Don David', 3], ['Her-Vaz', 7]]);
  assert.equal(await pares(contenedor, 'DD-2000', DON_DAVID, 26), 2);
  assert.equal(await pares(contenedor, 'DD-2000', HER_VAZ, 29), 4);
  assert.equal(await pares(contenedor, 'DD-2000', HER_VAZ, 26), 0);
  const movs = await movimientosDe(contenedor, 'DD-2000');
  assert.equal(movs.length, 4);
  assert.ok(movs.every((m) => m.tipo === 'Entrada' && m.motivo === 'Alta / entrada de mercancía' && m.usuario === 'admin' && m.sucursalBase === 'Todas'));
  // Aparece en el catálogo solo con esas sucursales
  const d = await consultarDetalle(contenedor, {}, { sku: 'DD-2000' });
  assert.deepEqual(d.producto.sucursales.map((s) => s.nombre), ['Don David', 'Her-Vaz']);
});

test('6.14 suma: SKU existente sin confirmar → 409 con la pregunta; con confirmarSuma suma pares y no cambia datos', async () => {
  const { contenedor, admin } = await preparar();
  const antes = await pares(contenedor, 'DD-1110', HER_VAZ, 30);
  const datos = { ...NUEVO, sku: 'DD-1110', nombre: 'Otro nombre', precio: 1, sucursales: [HER_VAZ], filas: [{ talla: 30, pares: { [HER_VAZ]: 2 } }] };
  await assert.rejects(agregarProducto(contenedor, admin, datos), (e) => {
    assert.equal(e.tipo, 'conflicto');
    assert.equal(e.mensaje, 'El SKU DD-1110 ya existe (Bota Roper Piel Miel). Los pares que escribiste se SUMARÁN a sus existencias actuales. ¿Continuar?');
    assert.equal(e.campos.sku, e.mensaje);
    assert.equal(e.datos.requiereConfirmacion, true);
    return true;
  });
  assert.equal(await pares(contenedor, 'DD-1110', HER_VAZ, 30), antes, 'sin confirmar no cambia nada');
  const r = await agregarProducto(contenedor, admin, { ...datos, confirmarSuma: true });
  assert.equal(r.sumado, true);
  assert.equal(r.producto.nombre, 'Bota Roper Piel Miel');
  assert.equal(r.producto.precio, 1299);
  assert.equal(await pares(contenedor, 'DD-1110', HER_VAZ, 30), antes + 2);
});

test('escenario 10 (edición): reemplaza cantidades y desmarcar Her-Vaz da de baja sus pares con movimiento', async () => {
  const { contenedor, admin } = await preparar();
  await agregarProducto(contenedor, admin, NUEVO);
  const r = await editarProducto(contenedor, admin, {
    ...NUEVO,
    sku: 'DD-2000',
    nombre: 'Bota Prueba Editada',
    precio: 1600,
    sucursales: [DON_DAVID],
    filas: [{ talla: 26, pares: { [DON_DAVID]: 5 } }, { talla: 27, pares: { [DON_DAVID]: 1 } }],
  });
  assert.equal(r.producto.nombre, 'Bota Prueba Editada');
  assert.equal(r.producto.precio, 1600);
  assert.deepEqual(r.producto.tallas, [26, 27, 28, 29]);
  assert.deepEqual(r.producto.existencias.map((e) => [e.nombre, e.pares]), [['Don David', 6]]);
  assert.equal(await pares(contenedor, 'DD-2000', DON_DAVID, 26), 5);
  assert.equal(await pares(contenedor, 'DD-2000', DON_DAVID, 29), 0);
  assert.equal(await pares(contenedor, 'DD-2000', HER_VAZ, 28), 0);
  const movs = (await movimientosDe(contenedor, 'DD-2000')).filter((m) => m.motivo !== 'Alta / entrada de mercancía');
  const resumen = movs.map((m) => [m.tipo, m.sucursalId, m.talla, m.pares, m.motivo]).sort((a, b) => String(a).localeCompare(String(b)));
  assert.deepEqual(resumen, [
    ['Entrada', 1, 26, 3, 'Ajuste desde edición'],
    ['Entrada', 1, 27, 1, 'Ajuste desde edición'],
    ['Salida', 1, 29, 1, 'Ajuste desde edición'],
    ['Salida', 3, 28, 3, 'Baja en sucursal (desde edición)'],
    ['Salida', 3, 29, 4, 'Baja en sucursal (desde edición)'],
  ].sort((a, b) => String(a).localeCompare(String(b))));
  const d = await consultarDetalle(contenedor, {}, { sku: 'DD-2000' });
  assert.deepEqual(d.producto.sucursales.map((s) => s.nombre), ['Don David']);
});

test('validación F5: todos los errores de la matriz a la vez (M-PR-01…08) y datos generales', async () => {
  const { contenedor, admin } = await preparar();
  await assert.rejects(
    agregarProducto(contenedor, admin, {
      ...NUEVO,
      sku: 'x',
      precio: 0,
      sucursales: [DON_DAVID, HER_VAZ],
      filas: [{ talla: 50, pares: {} }, { talla: 26, pares: { [DON_DAVID]: -1 } }, { talla: 27, pares: {} }, { talla: 27, pares: { [DON_DAVID]: 1 } }],
    }),
    (e) => {
      assert.equal(e.tipo, 'validacion');
      assert.ok(e.campos.sku);
      assert.equal(e.campos.precio, 'El precio debe ser mayor a 0.');
      assert.match(e.campos.existencias, /Cada talla debe ser un número entre 18 y 35\./);
      assert.match(e.campos.existencias, /La cantidad de la talla 26 en Don David no es válida\./);
      assert.match(e.campos.existencias, /La talla 27 está repetida\./);
      assert.match(e.campos.existencias, /La talla 27 no tiene pares en ninguna sucursal/);
      return true;
    },
  );
  await assert.rejects(agregarProducto(contenedor, admin, { ...NUEVO, sucursales: [] }), (e) => e.campos.sucursales === 'Marca al menos una sucursal donde existe el producto.');
  await assert.rejects(
    agregarProducto(contenedor, admin, { ...NUEVO, filas: [{ talla: 26, pares: { [DON_DAVID]: 2 } }] }),
    (e) => /Her-Vaz está marcada pero no tiene pares/.test(e.campos.existencias),
  );
});

test('escenario 11: el encargado solo da de alta en su sucursal de trabajo (403 si manipula la petición)', async () => {
  const { contenedor, encargado } = await preparar();
  await assert.rejects(agregarProducto(contenedor, encargado, NUEVO), (e) => e.tipo === 'sin_permiso');
  const r = await agregarProducto(contenedor, encargado, { ...NUEVO, sucursales: [DON_DAVID], filas: [{ talla: 26, pares: { [DON_DAVID]: 2, [HER_VAZ]: 9 } }] });
  assert.deepEqual(r.producto.existencias.map((e) => e.nombre), ['Don David']);
  assert.equal(await pares(contenedor, 'DD-2000', HER_VAZ, 26), 0, 'la columna de otra sucursal se ignora');
  const movs = await movimientosDe(contenedor, 'DD-2000');
  assert.equal(movs[0].sucursalBase, 'Don David');

  // Edita DD-1110 (existe en las 3): solo cambia Don David; El Inge y Her-Vaz quedan igual.
  const heVazAntes = await pares(contenedor, 'DD-1110', HER_VAZ, 30);
  const datos = await obtenerProductoParaEditar(contenedor, encargado, { sku: 'DD-1110' });
  assert.deepEqual(datos.sucursales.map((s) => s.nombre), ['Don David']);
  assert.deepEqual(datos.marcadas, [DON_DAVID]);
  await editarProducto(contenedor, encargado, { ...NUEVO, sku: 'DD-1110', nombre: 'Bota Roper Editada', sucursales: [DON_DAVID], filas: [{ talla: 25, pares: { [DON_DAVID]: 1 } }] });
  assert.equal(await pares(contenedor, 'DD-1110', HER_VAZ, 30), heVazAntes);
  assert.equal((await contenedor.repos.productos.obtener('DD-1110')).nombre, 'Bota Roper Editada');
  await assert.rejects(editarProducto(contenedor, encargado, { ...NUEVO, sku: 'DD-1110', sucursales: [HER_VAZ], filas: [{ talla: 25, pares: { [HER_VAZ]: 1 } }] }), (e) => e.tipo === 'sin_permiso');
  const lista = await listarInventario(contenedor, encargado);
  assert.ok(lista.productos.every((p) => p.existencias.every((b) => b.nombre === 'Don David')));
  assert.deepEqual(lista.sucursales.map((s) => s.nombre), ['Don David']);
});

test('vendedor sin acceso a ningún caso de uso del inventario', async () => {
  const { contenedor, vendedor } = await preparar();
  for (const p of [
    listarInventario(contenedor, vendedor),
    agregarProducto(contenedor, vendedor, NUEVO),
    editarProducto(contenedor, vendedor, { ...NUEVO, sku: 'DD-1110' }),
    darDeBajaExistencias(contenedor, vendedor, { sku: 'DD-1110' }),
    subirFoto(contenedor, vendedor, { sku: 'DD-1110', ranura: '0', archivo: { contenido: JPEG, tipoMime: 'image/jpeg', tamano: JPEG.length } }),
  ]) {
    await assert.rejects(p, (e) => e.tipo === 'sin_permiso');
  }
});

test('6.15 baja: pone en 0 las sucursales manejables con movimientos "Baja de producto"; sigue en el catálogo como agotado', async () => {
  const { contenedor, admin, encargado } = await preparar();
  const enDonDavid = await pares(contenedor, 'DD-1110', DON_DAVID, 27);
  const r1 = await darDeBajaExistencias(contenedor, encargado, { sku: 'DD-1110' });
  assert.deepEqual(r1.producto.existencias, []);
  assert.ok(await pares(contenedor, 'DD-1110', HER_VAZ, 30) > 0, 'el encargado no toca otras sucursales');
  const r2 = await darDeBajaExistencias(contenedor, admin, { sku: 'DD-1110' });
  assert.deepEqual(r2.producto.existencias, []);
  const movs = (await movimientosDe(contenedor, 'DD-1110')).filter((m) => m.motivo === 'Baja de producto');
  assert.ok(movs.length > 0 && movs.every((m) => m.tipo === 'Salida'));
  assert.ok(movs.some((m) => m.sucursalId === DON_DAVID && m.talla === 27 && m.pares === enDonDavid && enDonDavid === 5));
  const d = await consultarDetalle(contenedor, {}, { sku: 'DD-1110' });
  assert.equal(d.producto.disponible, false);
  assert.ok((await listarInventario(contenedor, admin)).productos.every((p) => p.sku !== 'DD-1110'));
  await assert.rejects(darDeBajaExistencias(contenedor, admin, { sku: 'NO-EXISTE' }), (e) => e.tipo === 'no_encontrado');
});

test('listar: indicadores de sucursales visibles, inactivas con su insignia, filtros y sugerencias', async () => {
  const { contenedor, admin, encargado } = await preparar();
  await contenedor.repos.existencias.fijar('DD-1045', 4, 26, 2); // sucursal 4 "Cerrada" (inactiva)
  const r = await listarInventario(contenedor, admin);
  const total = (await contenedor.repos.existencias.listar()).reduce((s, e) => s + e.pares, 0);
  assert.equal(r.indicadores.pares, total);
  assert.equal(r.indicadores.productos, r.productos.length);
  assert.ok(!r.productos.some((p) => p.sku === 'DD-1130'), 'sin existencia no aparece');
  const cerrada = r.productos.find((p) => p.sku === 'DD-1045').existencias.find((e) => e.nombre === 'Cerrada');
  assert.equal(cerrada.activa, false);
  assert.deepEqual(r.sucursales.map((s) => s.nombre), ['Don David', 'El Inge', 'Her-Vaz']);
  assert.ok(r.sugerencias.marcas.includes('Yukon'));
  assert.deepEqual((await listarInventario(contenedor, admin, { buscar: 'roper' })).productos.map((p) => p.sku), ['DD-1110']);
  assert.ok((await listarInventario(contenedor, admin, { categoria: 'Guarache' })).productos.every((p) => p.categoria === 'Guarache'));
  const delEncargado = await listarInventario(contenedor, encargado);
  assert.ok(delEncargado.indicadores.pares < total);
});

test('fotos: solo admin, ranura 0–3, firma real JPEG/PNG/WebP ≤ 2 MB; reemplazar borra la anterior', async () => {
  const { contenedor, admin, encargado, almacenFotos } = await preparar();
  const archivo = { contenido: JPEG, tipoMime: 'image/jpeg', tamano: JPEG.length };
  await assert.rejects(subirFoto(contenedor, encargado, { sku: 'DD-1110', ranura: '0', archivo }), (e) => e.tipo === 'sin_permiso');
  await assert.rejects(subirFoto(contenedor, admin, { sku: 'DD-1110', ranura: '4', archivo }), (e) => e.tipo === 'no_encontrado');
  await assert.rejects(subirFoto(contenedor, admin, { sku: 'NO-EXISTE', ranura: '0', archivo }), (e) => e.tipo === 'no_encontrado');
  const texto = new TextEncoder().encode('no es imagen');
  await assert.rejects(
    subirFoto(contenedor, admin, { sku: 'DD-1110', ranura: '0', archivo: { contenido: texto, tipoMime: 'image/jpeg', tamano: texto.length } }),
    (e) => e.tipo === 'validacion' && e.campos.foto === 'La imagen debe ser JPEG, PNG o WebP de hasta 2 MB.',
  );
  await assert.rejects(
    subirFoto(contenedor, admin, { sku: 'DD-1110', ranura: '0', archivo: { ...archivo, tamano: 3 * 1024 * 1024 } }),
    (e) => e.tipo === 'validacion',
  );
  const r1 = await subirFoto(contenedor, admin, { sku: 'DD-1110', ranura: '1', archivo });
  assert.match(r1.fotos[1], /^\/fotos\/DD-1110-1-/);
  const r2 = await subirFoto(contenedor, admin, { sku: 'DD-1110', ranura: '1', archivo: { contenido: PNG, tipoMime: 'image/png', tamano: PNG.length } });
  assert.notEqual(r2.fotos[1], r1.fotos[1]);
  assert.ok(almacenFotos.eliminadas.includes(r1.fotos[1]));
  const d = await consultarDetalle(contenedor, {}, { sku: 'DD-1110' });
  assert.equal(d.producto.fotos[1], r2.fotos[1], 'el catálogo ve la nueva al instante');
  await assert.rejects(quitarFoto(contenedor, encargado, { sku: 'DD-1110', ranura: '1' }), (e) => e.tipo === 'sin_permiso');
  const q = await quitarFoto(contenedor, admin, { sku: 'DD-1110', ranura: '1' });
  assert.equal(q.fotos[1], null);
  assert.ok(almacenFotos.eliminadas.includes(r2.fotos[1]));
  assert.equal(tipoPorFirma(new TextEncoder().encode('RIFF0000WEBPVP8 ')), 'image/webp');
});
