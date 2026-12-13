// Funciones puras de Navegación: enlaces activos, pantalla activa, URL de "Entrar" y ayudantes de layout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ENLACES_PUBLICOS,
  enlacePublicoActivo,
  nombreCorto,
  pantallaActiva,
  rutaLimpia,
  textoChip,
  urlEntrar,
} from '../../../src/presentacion/modulos/navegacion/menu.js';
import { crearPagina, LAYOUTS } from '../../../src/presentacion/modulos/navegacion/layout.js';

test('rutaLimpia quita parámetros, ancla y barra final', () => {
  assert.equal(rutaLimpia('/catalogo?cat=Botas#x'), '/catalogo');
  assert.equal(rutaLimpia('/panel/inventario/'), '/panel/inventario');
  assert.equal(rutaLimpia('/'), '/');
  assert.equal(rutaLimpia(''), '/');
});

test('barra pública: Inicio · Catálogo · Mis apartados con sus íconos (§13.4)', () => {
  assert.deepEqual(ENLACES_PUBLICOS.map((e) => [e.titulo, e.ruta, e.icono]), [
    ['Inicio', '/', 'home'],
    ['Catálogo', '/catalogo', 'storefront'],
    ['Mis apartados', '/mis-apartados', 'bookmark'],
  ]);
});

test('enlace público activo según la ruta', () => {
  assert.equal(enlacePublicoActivo('/'), 'inicio');
  assert.equal(enlacePublicoActivo('/catalogo?suc=2'), 'catalogo');
  assert.equal(enlacePublicoActivo('/producto/DD-1110?suc=3'), 'catalogo');
  assert.equal(enlacePublicoActivo('/mis-apartados'), 'apartados');
  assert.equal(enlacePublicoActivo('/apartar/DD-1110'), 'apartados');
  assert.equal(enlacePublicoActivo('/iniciar-sesion'), null);
});

test('pantalla activa del panel: declarada o deducida de la ruta', () => {
  assert.equal(pantallaActiva('/panel/inventario?nuevo=1&suc=2').clave, 'inventario');
  assert.equal(pantallaActiva('/panel/punto-de-venta/').clave, 'punto-de-venta');
  assert.equal(pantallaActiva('/panel/apartados/AP-000001').clave, 'apartados');
  assert.equal(pantallaActiva('/panel/x'), null);
  assert.equal(pantallaActiva('/panel/x', 'traspasos').clave, 'traspasos');
  assert.equal(pantallaActiva('/panel/x', '/panel/clientes').clave, 'clientes');
});

test('"Entrar" regresa a la página actual solo si es interna (escenario 3)', () => {
  assert.equal(urlEntrar('/producto/DD-1110?suc=3&talla=30'), '/iniciar-sesion?siguiente=%2Fproducto%2FDD-1110%3Fsuc%3D3%26talla%3D30');
  assert.equal(urlEntrar('/'), '/iniciar-sesion');
  assert.equal(urlEntrar('//malo.example'), '/iniciar-sesion');
  assert.equal(urlEntrar('/iniciar-sesion?siguiente=/x'), '/iniciar-sesion');
  assert.equal(urlEntrar('/crear-cuenta'), '/iniciar-sesion');
});

test('chip "Nombre · Rol" y nombre corto', () => {
  assert.equal(textoChip({ usuario: { nombre: 'Encargado Don David' }, nombreRol: 'Encargado' }), 'Encargado Don David · Encargado');
  assert.equal(textoChip(null), '');
  assert.equal(nombreCorto('  Vendedor El Inge '), 'Vendedor');
});

test('layouts: usarLayout valida el nombre; agregarScript y agregarEstilo solo aceptan rutas propias', () => {
  assert.deepEqual([...LAYOUTS], ['publico', 'panel', 'simple']);
  const { estado, ayudantes } = crearPagina();
  assert.equal(ayudantes.usarLayout('panel', { titulo: 'Inventario', pantalla: 'inventario' }), '');
  assert.equal(estado.layout, 'panel');
  assert.deepEqual(estado.opciones, { titulo: 'Inventario', pantalla: 'inventario' });
  ayudantes.agregarScript('/js/inventario/inventario.js');
  ayudantes.agregarEstilo('/css/x.css');
  ayudantes.bloque('scripts', '<script type="module" src="/js/y.js"></script>');
  assert.deepEqual(estado.bloques.scripts, ['<script type="module" src="/js/inventario/inventario.js"></script>', '<script type="module" src="/js/y.js"></script>']);
  assert.deepEqual(estado.bloques.estilos, ['<link rel="stylesheet" href="/css/x.css">']);
  assert.throws(() => ayudantes.usarLayout('otro'), /Layout desconocido/);
  assert.throws(() => ayudantes.bloque('pie', ''), /Bloque desconocido/);
  for (const malo of ['https://x.example/a.js', '//x.example/a.js', 'js/a.js', '/\\x']) {
    assert.throws(() => ayudantes.agregarScript(malo), /no permitida/);
  }
});
