// src/seguridad/contrasenas.js y la generación de contraseñas temporales (6.19).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearCifrador } from '../../../src/seguridad/contrasenas.js';
import { bytesTemporales, crearContrasenaTemporal } from '../../../src/aplicacion/casos-uso/autenticacion/generar-contrasena-temporal.js';
import { CONTRASENAS, esContrasenaTemporalValida } from '../../../src/dominio/reglas-negocio/contrasenas.js';

const cifrador = crearCifrador({ costo: 4 });

test('cifrar produce un hash bcrypt con el costo pedido y comparar lo reconoce', async () => {
  const hash = await cifrador.cifrar('secreto');
  assert.match(hash, /^\$2[aby]\$04\$/);
  assert.notEqual(hash, 'secreto');
  assert.equal(await cifrador.comparar('secreto', hash), true);
  assert.equal(await cifrador.comparar('Secreto', hash), false);
});

test('el costo por omisión es 12 (regla 6.19)', () => {
  assert.equal(crearCifrador().costo, 12);
  assert.equal(CONTRASENAS.costoBcrypt, 12);
});

test('comparar contra un hash vacío o inválido devuelve false (y no lanza)', async () => {
  assert.equal(await cifrador.comparar('lo-que-sea', null), false);
  assert.equal(await cifrador.comparar('lo-que-sea', undefined), false);
  assert.equal(await cifrador.comparar('lo-que-sea', 'texto-plano'), false);
  assert.equal(await cifrador.comparar(undefined, null), false);
});

test('usuario inexistente y contraseña incorrecta cuestan lo mismo (comparación contra hash fijo)', async () => {
  const c = crearCifrador({ costo: 8 });
  const hash = await c.cifrar('correcta');
  await c.comparar('calentar', null); // el hash fijo se calcula una sola vez
  const medir = async (fn, n = 6) => {
    const inicio = process.hrtime.bigint();
    for (let i = 0; i < n; i += 1) await fn();
    return Number(process.hrtime.bigint() - inicio) / n / 1e6;
  };
  const inexistente = await medir(() => c.comparar('mala', null));
  const incorrecta = await medir(() => c.comparar('mala', hash));
  const razon = inexistente / incorrecta;
  assert.ok(razon > 0.5 && razon < 2, `inexistente ${inexistente.toFixed(1)} ms vs incorrecta ${incorrecta.toFixed(1)} ms`);
});

test('contraseña temporal: 8 caracteres alfanuméricos sin 0, O, 1, l, I', () => {
  for (let i = 0; i < 300; i += 1) {
    const t = crearContrasenaTemporal();
    assert.equal(t.length, 8);
    assert.ok(esContrasenaTemporalValida(t), t);
    assert.doesNotMatch(t, /[0O1lI]/);
  }
});

test('las temporales cambian en cada llamada', () => {
  const vistas = new Set(Array.from({ length: 50 }, () => crearContrasenaTemporal()));
  assert.ok(vistas.size >= 49);
});

test('bytesTemporales descarta los bytes que darían sesgo de módulo', () => {
  const n = CONTRASENAS.alfabetoTemporal.length;
  const tope = 256 - (256 % n);
  // Fuente que primero entrega solo bytes ≥ tope (descartables) y luego valores conocidos.
  let llamada = 0;
  const fuente = (arreglo) => {
    llamada += 1;
    arreglo.fill(llamada === 1 ? 255 : 3);
    return arreglo;
  };
  const bytes = bytesTemporales(fuente);
  assert.ok(255 >= tope);
  assert.deepEqual(bytes, Array(8).fill(3));
  assert.equal(crearContrasenaTemporal(fuente.bind(null)).length, 8);
});
