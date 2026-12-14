// Modelo de vista de K3 (agente 10): textos literales de la §8.2 y datos incrustados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXTOS_K3, rellenar, vistaPuntoDeVenta } from '../../../src/presentacion/modulos/punto-de-venta/modelos-vista.js';

const datos = {
  sucursal: { id: 2, nombre: 'El Inge', activa: true, principal: false },
  sucursales: [{ id: 2, nombre: 'El Inge', activa: true }],
  productos: [{ sku: 'DD-1110', nombre: 'Bota', marca: 'Yukon', categoria: 'Trabajo', genero: 'Caballero', precio: 1299, fotos: [], tallas: [{ talla: 27, pares: 1 }] }],
  marcas: ['Yukon'],
};

test('textos literales de K3 (§8.2 y §10)', () => {
  assert.equal(TEXTOS_K3.titulo, 'Punto de venta');
  assert.equal(TEXTOS_K3.subtitulo, 'Mostrando existencias de tu sucursal asignada');
  assert.equal(TEXTOS_K3.subtituloAdmin, 'Elige la sucursal en la que se realiza la venta');
  assert.equal(TEXTOS_K3.vacio, 'No hay productos con existencia que coincidan en esta sucursal.');
  assert.equal(TEXTOS_K3.todoEnTicket, 'Todo está en el ticket');
  assert.equal(TEXTOS_K3.ticketVacio, 'El ticket está vacío.');
  assert.equal(TEXTOS_K3.cobrar, 'Cobrar y finalizar venta');
  assert.equal(TEXTOS_K3.totalAPagar, 'Total a pagar');
  assert.equal(TEXTOS_K3.sinConexion, 'Sin conexión: la venta se guardó en este equipo y se enviará al recuperar la red.');
  assert.equal(TEXTOS_K3.ticketSinArticulos, 'Agrega al menos un artículo al ticket.');
  assert.equal(
    rellenar(TEXTOS_K3.exito, { folio: 'V-000123', total: '$1,299', formaPago: 'Efectivo' }),
    'Venta realizada. Folio V-000123 · $1,299 · Efectivo',
  );
  assert.equal(rellenar(TEXTOS_K3.verTicket, { n: 3 }), 'Ver ticket (3)');
});

test('vistaPuntoDeVenta: subtítulo y selector según el rol; formas de pago con Efectivo predeterminado', () => {
  const vendedor = vistaPuntoDeVenta({ datos, contexto: { rol: 'vendedor' } });
  assert.equal(vendedor.esAdmin, false);
  assert.equal(vendedor.subtitulo, TEXTOS_K3.subtitulo);
  assert.deepEqual(vendedor.sucursal, { id: 2, nombre: 'El Inge' });
  assert.deepEqual(vendedor.sucursales, [{ id: 2, nombre: 'El Inge' }]);
  assert.deepEqual(vendedor.formasPago, ['Efectivo', 'Tarjeta de débito', 'Tarjeta de crédito', 'Transferencia']);
  assert.equal(vendedor.formaPagoPredeterminada, 'Efectivo');
  assert.equal(vendedor.productos.length, 1);

  const admin = vistaPuntoDeVenta({ datos, contexto: { rol: 'admin' } });
  assert.equal(admin.esAdmin, true);
  assert.equal(admin.subtitulo, TEXTOS_K3.subtituloAdmin);
});
