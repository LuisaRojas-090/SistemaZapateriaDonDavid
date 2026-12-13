// Reglas de selección de P3 (publico/js/catalogo/seleccion.js) y datos de pantalla (modulos/catalogo/modelos-vista.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cambiarSucursal, cambiarTalla, seleccionInicial, vistaDetalle } from '../../../src/presentacion/publico/js/catalogo/seleccion.js';
import { chipsActivos, filtrosDeUrl, jsonSeguro } from '../../../src/presentacion/modulos/catalogo/modelos-vista.js';
import { consultarDetalle } from '../../../src/aplicacion/casos-uso/catalogo/index.js';
import { crearContenedorDePrueba } from '../autenticacion/_infra.js';

const activas = [{ id: 1, nombre: 'Don David' }, { id: 2, nombre: 'El Inge' }, { id: 3, nombre: 'Her-Vaz' }];
async function producto(sku = 'DD-1110') {
  const { contenedor } = await crearContenedorDePrueba();
  return (await consultarDetalle(contenedor, {}, { sku })).producto;
}

test('selección inicial: ?suc válida; si no, la primera con la talla; si no, la primera con existencia', async () => {
  const p = await producto();
  assert.deepEqual(seleccionInicial(p, activas, { suc: 'El Inge' }), { sucursalId: 2, talla: 26 });
  assert.deepEqual(seleccionInicial(p, activas, { suc: 'el inge', talla: '30' }), { sucursalId: 2, talla: 30 });
  assert.deepEqual(seleccionInicial(p, activas, { suc: 'Nadie', talla: '30' }), { sucursalId: 3, talla: 30 });
  assert.deepEqual(seleccionInicial(p, activas, {}), { sucursalId: 1, talla: 27 });
  assert.deepEqual(seleccionInicial(p, activas, { suc: '3', talla: '99' }), { sucursalId: 3, talla: 28 });
});

test('escenario 5: DD-1110 en El Inge con talla 30 sugiere Her-Vaz; al cambiar, el botón aparta en Her-Vaz', async () => {
  const p = await producto();
  let s = cambiarTalla(p, seleccionInicial(p, activas, { suc: 'El Inge' }), 30);
  let v = vistaDetalle(p, activas, s);
  assert.equal(v.sugerencia.texto, 'La talla 30 sí está en otra sucursal:');
  assert.deepEqual(v.sugerencia.sucursales, [{ id: 3, nombre: 'Her-Vaz' }]);
  assert.deepEqual(v.boton, { habilitado: false, texto: 'Talla 30 agotada en El Inge', href: null });
  assert.equal(v.tallas.find((t) => t.talla === 30).disponible, false);
  assert.equal(v.sucursales.find((x) => x.id === 3).insignia.texto, 'Talla 30 disponible');
  assert.equal(v.sucursales.find((x) => x.id === 2).insignia.texto, 'Sin talla 30');
  s = cambiarSucursal(p, s, 3);
  v = vistaDetalle(p, activas, s);
  assert.equal(v.sugerencia, null);
  assert.equal(v.boton.texto, 'Apartar talla 30 en Her-Vaz');
  assert.equal(v.boton.href, '/apartar/DD-1110?talla=30&suc=Her-Vaz');
  assert.equal(v.query, 'suc=Her-Vaz&talla=30');
  assert.equal(v.tituloTallas, 'Talla (MX) en Her-Vaz');
});

test('cambio de sucursal: si la talla no existe ahí, se elige su primera talla disponible; nunca ofrece apartar sin existencia', async () => {
  const p = await producto();
  const s = cambiarSucursal(p, { sucursalId: 3, talla: 30 }, 2);
  assert.deepEqual(s, { sucursalId: 2, talla: 26 });
  for (const suc of activas) {
    for (const talla of p.todasLasTallas) {
      const v = vistaDetalle(p, activas, { sucursalId: suc.id, talla });
      const hay = p.sucursales.find((x) => x.sucursalId === suc.id)?.tallas.some((t) => t.talla === talla);
      assert.equal(v.boton.habilitado, Boolean(hay), `${suc.nombre} talla ${talla}`);
    }
  }
});

test('modelo agotado: sin sucursal elegida, todas deshabilitadas y "Modelo agotado"', async () => {
  const p = await producto('DD-1130');
  const s = seleccionInicial(p, activas, { suc: 'Her-Vaz' });
  assert.equal(s.sucursalId, null);
  const v = vistaDetalle(p, activas, s);
  assert.ok(v.sucursales.every((x) => x.deshabilitada && x.insignia.texto === 'Agotado'));
  assert.deepEqual(v.boton, { habilitado: false, texto: 'Modelo agotado', href: null });
});

test('filtros de la URL: sucursales por id o nombre → nombres de activas; chips con enlace sin ese filtro', () => {
  const { filtros, sucursales } = filtrosDeUrl({ suc: '3,Nadie', tal: '30', min: '500', solo: '1' }, activas);
  assert.deepEqual(filtros.suc, ['Her-Vaz']);
  assert.equal(sucursales.length, 1);
  const chips = chipsActivos(filtros);
  assert.deepEqual(chips.map((c) => c.texto), ['Talla 30', 'Her-Vaz', 'Precio mínimo: $500', 'Solo con existencia']);
  assert.equal(chips[1].href, '/catalogo?tal=30&min=500&solo=1');
});

test('jsonSeguro no permite cerrar etiquetas', () => {
  assert.ok(!jsonSeguro({ a: '</div><script>' }).includes('<'));
  assert.deepEqual(JSON.parse(jsonSeguro({ a: '</div>&' })), { a: '</div>&' });
});
