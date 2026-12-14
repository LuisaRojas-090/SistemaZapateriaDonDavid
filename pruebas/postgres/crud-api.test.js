// Suites de API del frontend (inventario K2 y catálogo P1–P3) ejecutadas SIN CAMBIOS en modo PostgreSQL
// (dueño: backend/05). Escenarios 4, 10, 11, 15 (parte de productos) y 16 (parte de catálogo).
//
//   node --experimental-test-module-mocks --import dotenv/config --test --test-concurrency=1 pruebas/postgres/crud-api.test.js
//
// Cómo: `mock.module` reemplaza `crearContenedorDePrueba` de pruebas/unitarias/autenticacion/_infra.js por
// `crearContenedorPg` (base de pruebas reiniciada con la semilla y las mismas cuentas extra) y el almacén de
// fotos simulado por el de PostgreSQL. Las aserciones son las mismas que pasan en modo simulado: si pasan
// aquí, la API se comporta igual con la base real.
// Sin DATABASE_URL_PRUEBAS se omite.
import { after, describe, mock, test } from 'node:test';
import { cerrarInfraDePrueba } from './infra-de-prueba.js';

const url = process.env.DATABASE_URL_PRUEBAS;

if (!url) {
  test.skip('CRUD API · postgres (falta DATABASE_URL_PRUEBAS)');
} else if (typeof mock.module !== 'function') {
  test.skip('CRUD API · postgres (ejecuta con --experimental-test-module-mocks)');
} else {
  const apoyo = await import('./apoyo-crud.js');
  const { crearAlmacenFotos } = await import('../../src/infraestructura/postgres/almacen-fotos.js');

  mock.module(new URL('../unitarias/autenticacion/_infra.js', import.meta.url).href, {
    exports: {
      CONTRASENA: apoyo.CONTRASENA,
      ENTORNO_PRUEBA: apoyo.ENTORNO_PRUEBA,
      crearReloj: apoyo.crearReloj,
      crearContenedorDePrueba: apoyo.crearContenedorPg,
      estadoDePrueba: () => {
        throw new Error('estadoDePrueba no aplica en modo PostgreSQL');
      },
      cifrador: null,
    },
  });
  // inventario/_app.js arma su propio almacén de fotos sobre una carpeta temporal: se usa el de PostgreSQL
  // ligado a la infraestructura que se acaba de crear.
  mock.module(new URL('../../src/infraestructura/simulado/almacen-fotos.js', import.meta.url).href, {
    exports: {
      crearAlmacenFotos: ({ rutaFotos }) => crearAlmacenFotos({ ejecutor: apoyo.ultimaInfra().pool, rutaFotos }),
    },
  });

  after(async () => {
    await apoyo.cerrarContenedoresPg();
    await cerrarInfraDePrueba();
  });

  // En serie: todas las pruebas comparten la base de pruebas (cada app la reinicia).
  describe('Suites de API del frontend · postgres', { concurrency: 1 }, async () => {
    await import('../api/inventario/inventario.test.js');
    await import('../api/catalogo/catalogo.test.js');
    await import('../api/administracion/administracion.test.js');
  });
}
