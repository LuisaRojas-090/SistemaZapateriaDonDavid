// Pruebas de contrato contra PostgreSQL (dueño: backend/02; README §5 y puertos.md §5).
// Las MISMAS 33 pruebas que simulado.test.js, sobre una base de pruebas propia que se vacía y
// se vuelve a sembrar antes de cada prueba (pruebas/postgres/infra-de-prueba.js).
//
//   npm run test:contratos:postgres       (lee DATABASE_URL_PRUEBAS de .env)
//
// Sin DATABASE_URL_PRUEBAS se omite, para que `npm test` siga pasando sin base de datos.
// Mientras un repositorio no esté implementado, sus pruebas fallan con
// "No implementado: repos.<puerto>.<método> (backend/NN)".
import { after, before, test } from 'node:test';
import { ejecutarContrato } from './ejecutar-contrato.js';
import { crearInfraDePrueba, cerrarInfraDePrueba } from '../postgres/infra-de-prueba.js';
import { cargarFabricas } from '../../src/infraestructura/postgres/index.js';

const url = process.env.DATABASE_URL_PRUEBAS;

if (!url) {
  test.skip('Contrato de puertos · postgres (falta DATABASE_URL_PRUEBAS)');
} else {
  before(async () => {
    const { pendientes } = await cargarFabricas();
    if (pendientes.length) console.warn(`[contratos postgres] Pendientes de implementar: ${pendientes.join(', ')}`);
  });
  after(cerrarInfraDePrueba);
  ejecutarContrato('postgres', () => crearInfraDePrueba(url));
}
