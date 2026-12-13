import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../../../src/dominio/entidades/index.js';

const campos = (o) => Object.keys(o).sort();

test('cada normalizador devuelve exactamente los campos de la §5, congelados', () => {
  const casos = [
    [E.normalizarSucursal, ['id', 'nombre', 'principal', 'activa', 'whatsapp', 'creadaEn']],
    [E.normalizarUsuario, ['id', 'usuario', 'nombre', 'rol', 'sucursalId', 'telefono', 'hashContrasena', 'contrasenaTemporal', 'activo', 'creadoEn']],
    [E.normalizarCliente, ['usuarioId', 'bloqueado', 'bloqueadoDesde', 'motivoBloqueo', 'incumplimientos', 'incumplimientosBase']],
    [E.normalizarProducto, ['sku', 'nombre', 'marca', 'categoria', 'genero', 'material', 'precio', 'descripcion', 'tallas', 'fotos', 'masVendidoSemilla', 'creadoEn', 'actualizadoEn']],
    [E.normalizarExistencia, ['sku', 'sucursalId', 'talla', 'pares']],
    [E.normalizarVenta, ['folio', 'sucursalId', 'usuarioId', 'formaPago', 'origen', 'apartadoFolio', 'total', 'fecha', 'partidas', 'idOperacion']],
    [E.normalizarAnticipo, ['id', 'apartadoFolio', 'sucursalId', 'usuarioId', 'monto', 'formaPago', 'fecha']],
    [E.normalizarApartado, ['folio', 'clienteId', 'sku', 'nombre', 'talla', 'pares', 'sucursalId', 'total', 'anticipoSugerido', 'anticipoPagado', 'estado', 'fechaSolicitud', 'fechaLimite', 'extendido', 'paresSeparados', 'cuentaIncumplimiento', 'ventaFolio', 'historial']],
    [E.normalizarTraspaso, ['folio', 'origenId', 'destinoId', 'sku', 'nombre', 'talla', 'pares', 'nota', 'paraUsuarioId', 'estado', 'envio', 'recepcion', 'cancelacion']],
    [E.normalizarMovimiento, ['id', 'fecha', 'tipo', 'usuarioId', 'usuario', 'nombre', 'rol', 'sucursalBase', 'sucursalId', 'destinoId', 'recibe', 'sku', 'nombreProducto', 'talla', 'pares', 'motivo']],
    [E.normalizarOperacionSincronizada, ['idOperacion', 'tipo', 'usuarioId', 'recibidaEn', 'resultado', 'detalle']],
  ];
  for (const [normalizar, esperados] of casos) {
    const r = normalizar({ extra: 'no debe pasar' });
    assert.deepEqual(campos(r), [...esperados].sort(), normalizar.name);
    assert.ok(Object.isFrozen(r), `${normalizar.name} congelado`);
  }
});

test('normalizar recorta, convierte tipos y aplica valores por omisión', () => {
  const s = E.normalizarSucursal({ id: '2', nombre: '  El   Inge ', whatsapp: '418 123-4567' });
  assert.deepEqual({ ...s }, { id: 2, nombre: 'El Inge', principal: false, activa: true, whatsapp: '4181234567', creadaEn: null });

  const u = E.normalizarUsuario({ usuario: ' Ana.Lopez ', nombre: 'Ana', rol: 'cliente', sucursalId: 3, contrasenaTemporal: 'true' });
  assert.equal(u.usuario, 'ana.lopez');
  assert.equal(u.sucursalId, null, 'los clientes no tienen sucursal');
  assert.equal(u.contrasenaTemporal, true);
  assert.equal(E.usuarioPublico(u).hashContrasena, undefined);

  const p = E.normalizarProducto({ sku: 'dd-1', precio: '799.005', tallas: [27, '25', 25, 'x'], fotos: ['/fotos/a.jpg'] });
  assert.equal(p.sku, 'DD-1');
  assert.equal(p.precio, 799.01);
  assert.deepEqual(p.tallas, [25, 27]);
  assert.deepEqual(p.fotos, ['/fotos/a.jpg', null, null, null]);
  assert.ok(Object.isFrozen(p.tallas));

  const ex = E.normalizarExistencia({ sku: 'dd-1', sucursalId: '1', talla: '25', pares: -3 });
  assert.equal(ex.pares, 0, 'nunca negativos');

  const v = E.normalizarVenta({ folio: 'V-000001', partidas: [{ sku: 'a', nombre: 'A', talla: 25, pares: 2, precioUnitario: 100 }] });
  assert.equal(v.total, 200);
  assert.equal(v.partidas[0].subtotal, 200);
  assert.equal(v.formaPago, 'Efectivo');
  assert.equal(v.origen, 'Mostrador');

  const a = E.normalizarApartado({ folio: 'AP-000001', estado: 'Inventado' });
  assert.equal(a.estado, 'Registrada');
  assert.equal(a.anticipoPagado, 0);

  const c = E.normalizarCliente({ usuarioId: 5, incumplimientos: ['AP-1', 'AP-1', 'AP-2'], incumplimientosBase: 9 });
  assert.deepEqual(c.incumplimientos, ['AP-1', 'AP-2']);
  assert.equal(c.incumplimientosBase, 2, 'la base no supera la lista');

  const m = E.normalizarMovimiento({ tipo: 'Venta', sku: 'dd-1', talla: '27', pares: '2' });
  assert.equal(m.sku, 'DD-1');
  assert.equal(m.talla, 27);
  assert.equal(E.normalizarMovimiento({}).sku, null);
});

test('constantes de estados, formas de pago y colores (§5 y §7)', () => {
  assert.equal(E.ESTADOS_APARTADO.length, 7);
  assert.deepEqual([...E.ESTADOS_VIVOS], ['Registrada', 'WhatsApp abierto', 'Confirmada', 'Apartado']);
  assert.equal(E.COLORES_ESTADO_APARTADO.Recogido, 'verde-oscuro');
  assert.deepEqual([...E.ESTADOS_TRASPASO], ['En tránsito', 'Recibido', 'Cancelado']);
  assert.equal(E.COLORES_TIPO_MOVIMIENTO.Venta, 'dorado');
  assert.deepEqual([...E.FORMAS_PAGO], ['Efectivo', 'Tarjeta de débito', 'Tarjeta de crédito', 'Transferencia']);
  assert.ok(E.esIdOperacionValido('3f1c2b9a-5d4e-4f6a-8b7c-9d0e1f2a3b4c'));
  assert.ok(!E.esIdOperacionValido('123'));
  assert.ok(E.ranuraValida('0') && E.ranuraValida(3) && !E.ranuraValida(4) && !E.ranuraValida('1.5'));
});
