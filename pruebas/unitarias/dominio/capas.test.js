// Verifica la separación de capas (§3.3): el dominio no importa nada externo y cada capa
// solo importa lo que le corresponde.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src');

function archivos(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? archivos(p) : p.endsWith('.js') ? [p] : [];
  });
}

function importaciones(archivo) {
  const codigo = fs.readFileSync(archivo, 'utf8');
  const especificadores = [];
  const patron = /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of codigo.matchAll(patron)) especificadores.push(m[1] ?? m[2] ?? m[3]);
  return especificadores;
}

/** Capa (relativa a src) a la que apunta una importación relativa. */
function capaDestino(archivo, especificador) {
  const destino = path.relative(SRC, path.resolve(path.dirname(archivo), especificador)).replace(/\\/g, '/');
  return destino;
}

test('el dominio no importa nada fuera del dominio (ni Node ni npm) ni usa APIs de Node', () => {
  for (const archivo of archivos(path.join(SRC, 'dominio'))) {
    for (const esp of importaciones(archivo)) {
      assert.ok(esp.startsWith('.'), `${archivo} importa "${esp}"`);
      assert.ok(capaDestino(archivo, esp).startsWith('dominio/'), `${archivo} sale del dominio con "${esp}"`);
    }
    const codigo = fs.readFileSync(archivo, 'utf8');
    assert.doesNotMatch(codigo, /\brequire\(|\bprocess\.|\bBuffer\b|\b__dirname\b/, `${archivo} usa una API de Node`);
  }
});

const PERMITIDO = {
  aplicacion: ['dominio/', 'aplicacion/'],
  infraestructura: ['dominio/', 'aplicacion/puertos/', 'infraestructura/'],
  seguridad: ['dominio/', 'seguridad/'],
};

for (const [capa, permitidos] of Object.entries(PERMITIDO)) {
  test(`la capa ${capa} solo importa ${permitidos.join(', ')} (y paquetes en infraestructura/seguridad)`, () => {
    for (const archivo of archivos(path.join(SRC, capa))) {
      for (const esp of importaciones(archivo)) {
        if (!esp.startsWith('.')) {
          assert.notEqual(capa, 'aplicacion', `${archivo} importa el paquete "${esp}" (la aplicación solo usa el dominio)`);
          continue;
        }
        const destino = capaDestino(archivo, esp);
        assert.ok(permitidos.some((p) => destino.startsWith(p)), `${archivo} importa ${destino}`);
      }
    }
  });
}

test('la presentación no importa la infraestructura (usa el contenedor)', () => {
  for (const archivo of archivos(path.join(SRC, 'presentacion'))) {
    for (const esp of importaciones(archivo).filter((e) => e.startsWith('.'))) {
      assert.ok(!capaDestino(archivo, esp).startsWith('infraestructura/'), `${archivo} importa ${esp}`);
    }
  }
});
