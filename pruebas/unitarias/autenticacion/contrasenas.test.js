// src/seguridad/contrasenas.js y la generación de contraseñas temporales (6.19).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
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

// C-1 (D-24): verificación determinista, sin medir tiempos de reloj. El costo de bcrypt.compare
// depende solo del costo del hash; si el hash fijo tiene el mismo costo que los hashes reales,
// "usuario inexistente" y "contraseña incorrecta" hacen el mismo trabajo.
test('usuario inexistente y contraseña incorrecta cuestan lo mismo (hash fijo del mismo costo)', async () => {
  for (const costo of [4, 8, 12]) {
    const c = crearCifrador({ costo });
    const prefijo = `$2b$${String(costo).padStart(2, '0')}$`;
    const fijo = await c.hashFijo();
    assert.ok(fijo.startsWith(prefijo), `hash fijo ${fijo.slice(0, 7)} ≠ ${prefijo}`);
    assert.equal(bcrypt.getRounds(fijo), costo);
    assert.equal(await c.hashFijo(), fijo, 'el hash fijo se calcula una sola vez');
    if (costo === 12) continue; // cifrar con costo 12 es lento y no agrega nada
    const real = await c.cifrar('correcta');
    assert.equal(bcrypt.getRounds(real), bcrypt.getRounds(fijo));
  }
});

test('comparar sin hash (o con uno inválido) compara contra el hash fijo y siempre devuelve false', async () => {
  const c = crearCifrador({ costo: 4 });
  const fijo = await c.hashFijo();
  // Aunque el texto coincidiera con el hash fijo, sin hash de usuario nunca se acepta.
  assert.equal(await bcrypt.compare('cualquiera', fijo), false);
  assert.equal(await c.comparar('cualquiera', null), false);
  assert.equal(await c.comparar('cualquiera', 'texto-plano'), false);
  assert.equal(await c.hashFijo(), fijo, 'comparar usa el mismo hash fijo');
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
