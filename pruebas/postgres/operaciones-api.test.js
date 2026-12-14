// Suites de API y de casos de uso del frontend para ventas, apartados, traspasos y movimientos, ejecutadas
// SIN CAMBIOS en modo PostgreSQL (dueño: backend/06). Escenarios 6, 7, 8, 9, 12, 13 y 14 (más permisos,
// errores, idempotencia y páginas K3–K6).
//
//   node --experimental-test-module-mocks --import dotenv/config --test --test-concurrency=1 pruebas/postgres/operaciones-api.test.js
//
// Cómo: igual que crud-api.test.js (05). `mock.module` reemplaza `crearContenedorDePrueba` de
// pruebas/unitarias/autenticacion/_infra.js por `crearContenedorOperaciones` (base de pruebas reiniciada con
// la semilla y las cuentas extra de 04). Las aserciones son las mismas que pasan en modo simulado.
// Sin DATABASE_URL_PRUEBAS se omite.
import { after, describe, mock, test } from 'node:test';
import { cerrarInfraDePrueba } from './infra-de-prueba.js';

const url = process.env.DATABASE_URL_PRUEBAS;

if (!url) {
  test.skip('Operaciones API · postgres (falta DATABASE_URL_PRUEBAS)');
} else if (typeof mock.module !== 'function') {
  test.skip('Operaciones API · postgres (ejecuta con --experimental-test-module-mocks)');
} else {
  const apoyo = await import('./apoyo-operaciones.js');

  mock.module(new URL('../unitarias/autenticacion/_infra.js', import.meta.url).href, {
    exports: {
      CONTRASENA: apoyo.CONTRASENA,
      ENTORNO_PRUEBA: apoyo.ENTORNO_PRUEBA,
      crearReloj: apoyo.crearReloj,
      crearContenedorDePrueba: apoyo.crearContenedorOperaciones,
      estadoDePrueba: () => {
        throw new Error('estadoDePrueba no aplica en modo PostgreSQL');
      },
      cifrador: null,
    },
  });

  after(async () => {
    await apoyo.cerrarContenedoresOperaciones();
    await cerrarInfraDePrueba();
  });

  // En serie: todas las pruebas comparten la base de pruebas (cada contenedor la reinicia).
  describe('Suites de API del frontend · postgres', { concurrency: 1 }, async () => {
    await import('../api/apartados/apartados.test.js'); // escenarios 6, 7, 8 y 9
    await import('../api/punto-de-venta/punto-de-venta.test.js'); // escenarios 12 y 13
    await import('../api/traspasos/traspasos.test.js'); // escenario 14 y K6
  });
  describe('Casos de uso del frontend · postgres', { concurrency: 1 }, async () => {
    await import('../unitarias/apartados/casos-uso.test.js');
    await import('../unitarias/punto-de-venta/casos-uso.test.js');
    await import('../unitarias/traspasos/casos-uso.test.js');
    await import('../unitarias/movimientos/casos-uso.test.js');
  });
}
