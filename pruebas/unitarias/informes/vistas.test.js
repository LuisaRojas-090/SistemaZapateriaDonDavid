// Modelo de vista de K1 (agente 12): accesos directos por rol, filas combinadas y datos incrustados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TEXTOS_K1,
  accesosDirectos,
  datosCliente,
  filasCorte,
  filasRanking,
  filasStockCritico,
  filasVentasHoy,
  rellenar,
  urlCsv,
  vistaInformes,
} from '../../../src/presentacion/modulos/informes/modelos-vista.js';

test('accesos directos: los cuatro para admin y encargado, con conteos y destinos de rutas.md', () => {
  for (const rol of ['admin', 'encargado']) {
    assert.deepEqual(
      accesosDirectos(rol, { apartadosPendientes: 3, traspasosPorRecibir: 1 }).map((a) => [a.texto, a.href]),
      [
        ['Nueva venta', '/panel/punto-de-venta'],
        ['Apartados pendientes (3)', '/panel/apartados'],
        ['Traspasos por recibir (1)', '/panel/traspasos'],
        ['Agregar producto', '/panel/inventario?nuevo=1'],
      ],
    );
  }
  assert.deepEqual(accesosDirectos('vendedor').map((a) => a.clave), ['nueva-venta', 'apartados', 'traspasos'], 'el vendedor no tiene Inventario');
  assert.deepEqual(accesosDirectos('cliente'), []);
});

test('filas combinadas de las tablas', () => {
  assert.equal(filasCorte({ filas: [{ concepto: 'Anticipo', formaPago: 'Efectivo' }] })[0].conceptoFormaPago, 'Anticipo · Efectivo');
  assert.equal(filasVentasHoy([{ articulo: 'Botín Rodeo', talla: 26 }])[0].articuloTalla, 'Botín Rodeo · talla 26');
  assert.equal(filasStockCritico([{ nombre: 'Guarache', marca: 'Cheyenne' }])[0].modeloMarca, 'Guarache · Cheyenne');
  assert.equal(filasRanking([{ nombre: 'X', marca: '' }])[0].modeloMarca, 'X');
});

test('textos y utilidades', () => {
  assert.equal(rellenar(TEXTOS_K1.pzas, { n: 4 }), '4 pzas');
  assert.equal(TEXTOS_K1.top3Vacio, 'Aún no hay ventas registradas. Se llenará al cobrar en Ventas o al recoger un apartado.');
  assert.equal(urlCsv('30'), '/api/v1/informes/reporte.csv?periodo=30');
  const vista = vistaInformes({
    resumen: { accesos: { apartadosPendientes: 0, traspasosPorRecibir: 0 } },
    reporte: { periodo: '7', ventas: [{ folio: 'V-1' }], ranking: [] },
    contexto: { rol: 'admin' },
  });
  assert.equal(vista.reporte.urlCsv, '/api/v1/informes/reporte.csv?periodo=7');
  const cliente = datosCliente(vista);
  assert.equal(cliente.reporte.ventas, undefined);
  assert.equal(cliente.reporte.periodo, '7');
  assert.equal(cliente.textos.csv, 'Excel (CSV)');
});
