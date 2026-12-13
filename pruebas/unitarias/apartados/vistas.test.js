// Modelos de vista de P4/P5 (agente 07): orden de guardias, preselección de sucursal y talla, JSON seguro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jsonSeguro, sucursalInicial, tallaInicial, textoAnticipo, vistaApartar } from '../../../src/presentacion/modulos/apartados/modelos-vista.js';

const SUCS = [
  { sucursalId: 1, nombre: 'Don David', whatsapp: '', tallas: [{ talla: 26, pares: 2 }, { talla: 27, pares: 0 }] },
  { sucursalId: 3, nombre: 'Her-Vaz', whatsapp: '4180000000', tallas: [{ talla: 28, pares: 8 }, { talla: 30, pares: 3 }] },
];
const consulta = (extra = {}) => ({ producto: { sku: 'DD-1110', nombre: 'Bota', marca: 'Yukon', precio: 1299 }, sucursales: SUCS, cliente: { bloqueado: false, motivoBloqueo: '' }, ...extra });

test('orden de guardias: sin modelo > sin sesión > personal > bloqueado > sin existencia', () => {
  assert.equal(vistaApartar({ consulta: { producto: null, sucursales: [] }, guardia: { caso: 'sin-sesion' } }).caso, 'sin-modelo');
  assert.equal(vistaApartar({ consulta: consulta(), guardia: { caso: 'sin-sesion', urlIniciarSesion: '/x' } }).caso, 'sin-sesion');
  assert.equal(vistaApartar({ consulta: consulta(), guardia: { caso: 'personal' } }).caso, 'personal');
  const b = vistaApartar({ consulta: consulta({ cliente: { bloqueado: true, motivoBloqueo: '2 apartados…' } }), guardia: { caso: null } });
  assert.equal(b.caso, 'bloqueado');
  assert.equal(b.motivo, '2 apartados…');
  assert.equal(vistaApartar({ consulta: consulta({ sucursales: [] }), guardia: { caso: null } }).caso, 'sin-existencia');
  const ok = vistaApartar({ consulta: consulta(), guardia: { caso: null }, query: { suc: 'her-vaz', talla: '30' }, contexto: { usuario: { nombre: 'Ana', usuario: 'ana' } } });
  assert.equal(ok.caso, null);
  assert.deepEqual(ok.inicial, { sucursalId: 3, talla: 30, pares: 1 });
  assert.deepEqual(ok.datos.sucursales[0].tallas, [{ talla: 26, pares: 2 }]);
});

test('preselección: ?suc por id o nombre (si no, la primera); ?talla con existencia (si no, la primera)', () => {
  assert.equal(sucursalInicial(SUCS, '3').nombre, 'Her-Vaz');
  assert.equal(sucursalInicial(SUCS, 'HER-VAZ').nombre, 'Her-Vaz');
  assert.equal(sucursalInicial(SUCS, 'Cerrada').nombre, 'Don David');
  assert.equal(sucursalInicial(SUCS, undefined).nombre, 'Don David');
  assert.equal(tallaInicial(SUCS[1], '30'), 30);
  assert.equal(tallaInicial(SUCS[1], '25'), 28);
  assert.equal(tallaInicial(SUCS[0], '27'), 26, 'talla con 0 pares no se preselecciona');
});

test('jsonSeguro escapa < > & y separadores de línea; texto de anticipo pagado o sugerido', () => {
  const t = jsonSeguro({ a: '</script>& ' });
  assert.ok(!t.includes('<') && !t.includes('>') && !t.includes('&') && !t.includes(' '));
  assert.deepEqual(JSON.parse(t), { a: '</script>& ' });
  const dinero = (n) => `$${n}`;
  assert.equal(textoAnticipo({ anticipoPagado: 0, anticipoSugerido: 195 }, dinero), 'Anticipo $195 (sugerido)');
  assert.equal(textoAnticipo({ anticipoPagado: 200, anticipoSugerido: 195 }, dinero), 'Anticipo $200 (pagado)');
});
