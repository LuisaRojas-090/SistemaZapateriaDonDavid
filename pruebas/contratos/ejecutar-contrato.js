// Pruebas de contrato de los puertos. Se ejecutan contra el modo simulado (simulado.test.js) y
// el backend las ejecuta contra PostgreSQL con su propia fábrica:
//
//   import { ejecutarContrato } from './ejecutar-contrato.js';
//   ejecutarContrato('postgres', async () => { /* base reiniciada con la semilla */ return infraestructura; });
//
// `crearInfra()` debe devolver una infraestructura NUEVA cargada con docs/datos-semilla.json:
// { repos, unidadDeTrabajo, almacenFotos, cerrar? }. Cada prueba crea la suya.
import { describe } from 'node:test';
import forma from './suites/forma.js';
import sucursales from './suites/sucursales.js';
import usuariosClientes from './suites/usuarios-clientes.js';
import productos from './suites/productos.js';
import existencias from './suites/existencias.js';
import unidadDeTrabajo from './suites/unidad-de-trabajo.js';
import folios from './suites/folios.js';
import ventasAnticipos from './suites/ventas-anticipos.js';
import apartadosTraspasos from './suites/apartados-traspasos.js';
import movimientos from './suites/movimientos.js';
import operaciones from './suites/operaciones.js';
import informes from './suites/informes.js';
import sesionesFotos from './suites/sesiones-fotos.js';

export const SUITES = Object.freeze({
  forma,
  sucursales,
  usuariosClientes,
  productos,
  existencias,
  unidadDeTrabajo,
  folios,
  ventasAnticipos,
  apartadosTraspasos,
  movimientos,
  operaciones,
  informes,
  sesionesFotos,
});

/**
 * @param {string} nombre p. ej. 'simulado' o 'postgres'
 * @param {() => Promise<object>} crearInfra fábrica de infraestructura con la semilla cargada
 * @param {{ solo?: (keyof typeof SUITES)[] }} [opciones]
 */
export function ejecutarContrato(nombre, crearInfra, { solo } = {}) {
  describe(`Contrato de puertos · ${nombre}`, () => {
    for (const [clave, suite] of Object.entries(SUITES)) {
      if (!solo || solo.includes(clave)) suite(crearInfra);
    }
  });
}
