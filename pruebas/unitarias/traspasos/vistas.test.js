// Modelos de vista de K5 y K6 (agente 11): textos literales de la §8.2 y partes de la tarjeta de movimiento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXTOS_K5, rellenar, vistaTraspasos } from '../../../src/presentacion/modulos/traspasos/modelos-vista.js';
import { TEXTOS_K6, partesMovimiento } from '../../../src/presentacion/modulos/movimientos/modelos-vista.js';

test('K5: textos de la especificación y plantillas', () => {
  assert.equal(TEXTOS_K5.titulo, 'Traspasos entre sucursales');
  assert.equal(rellenar(TEXTOS_K5.recibir, { destino: 'Her-Vaz' }), 'Confirmar recepción en Her-Vaz');
  assert.equal(rellenar(TEXTOS_K5.confirmarCancelar, { origen: 'Don David' }), '¿Cancelar este traspaso? Los pares regresan a Don David.');
  assert.equal(rellenar(TEXTOS_K5.ayudaRecibir, { destino: 'Her-Vaz' }), 'La recepción la confirma alguien en Her-Vaz (cambia “Trabajando en” si estás cubriendo).');
  assert.equal(rellenar(TEXTOS_K5.opcionTalla, { talla: 27, pares: 5 }), 'Talla 27 (5 disp)');
  assert.equal(rellenar(TEXTOS_K5.mTr05, { n: 2, sucursal: 'El Inge' }), 'Solo hay 2 par(es) de esa talla en El Inge.');
  assert.equal(rellenar(TEXTOS_K5.enTransito, { n: 3 }), '3 en tránsito');
});

test('K5: vistaTraspasos marca admin y la sucursal de trabajo', () => {
  const envio = { origenInicial: 2, origenes: [{ id: 2, nombre: 'El Inge' }], destinos: [], modelos: { 2: [] } };
  const historial = { traspasos: [], enTransito: 0, filtros: { estado: 'todos' } };
  const v = vistaTraspasos({ envio, historial, contexto: { rol: 'vendedor', sucursalTrabajo: { id: 2, nombre: 'El Inge', activa: true } } });
  assert.equal(v.esAdmin, false);
  assert.deepEqual(v.sucursalTrabajo, { id: 2, nombre: 'El Inge' });
  assert.equal(vistaTraspasos({ envio, historial, contexto: { rol: 'admin', sucursalTrabajo: null } }).esAdmin, true);
});

test('K6: tarjeta con producto, sin producto, destino y quién recibe', () => {
  assert.equal(TEXTOS_K6.vacio, 'No hay movimientos con ese filtro.');
  const base = { usuario: 'admin', nombre: 'Administrador', rol: 'admin', sucursalBase: 'Todas', sucursal: 'Don David', destino: 'Her-Vaz', recibe: 'Vendedor El Inge' };
  const p = partesMovimiento({ ...base, sku: 'DD-1110', nombreProducto: 'Bota Roper Piel Miel', talla: 28, pares: 2, motivo: 'Envío T-000001: sale de Don David hacia Her-Vaz' });
  assert.equal(p.titulo, 'Bota Roper Piel Miel · talla 28 × 2');
  assert.equal(p.motivo, 'Envío T-000001: sale de Don David hacia Her-Vaz');
  assert.equal(p.autor.detalle, '(admin · Administrador · sucursal base: Todas)');
  assert.equal(p.destino, 'Her-Vaz');
  assert.equal(p.recibe, 'Vendedor El Inge');
  const sinProducto = partesMovimiento({ ...base, sku: null, destino: '', recibe: '', motivo: 'Confirmó el apartado AP-000001 (cliente ana)' });
  assert.equal(sinProducto.titulo, 'Confirmó el apartado AP-000001 (cliente ana)');
  assert.equal(sinProducto.motivo, '');
});
