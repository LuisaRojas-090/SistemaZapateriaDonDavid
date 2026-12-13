import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11, F12, F13, F14,
  atributosHtml, atributosHtmlTexto, ayuda, opciones, validarCampo, definirRegla,
} from '../../../src/dominio/reglas-campos/index.js';

test('existe un archivo de reglas por formulario F1–F12 (+ F13 punto de venta)', () => {
  const archivos = ['iniciar-sesion', 'crear-cuenta', 'cambiar-contrasena', 'apartar', 'producto', 'filtros-catalogo', 'anticipo', 'entrega', 'traspaso', 'sucursal', 'empleado', 'filtros-panel', 'punto-de-venta'];
  for (const a of archivos) assert.ok(fs.existsSync(new URL(`../../../src/dominio/reglas-campos/${a}.js`, import.meta.url)), a);
});

test('motor: orden transformar → obligatorio → tipo → longitud → formato', () => {
  const r = definirRegla({ identificador: 'u', obligatorio: true, minimo: 3, maximo: 5, formato: /^[a-z]+$/, transformar: ['recortar', 'minusculas'], mensajes: { formato: 'M-AUT-04' } });
  assert.deepEqual(validarCampo(r, '  ABC '), { valor: 'abc', error: null, codigo: null });
  assert.equal(validarCampo(r, '   ').codigo, 'M-GEN-01');
  assert.equal(validarCampo(r, 'ab').error, 'Debe tener al menos 3 caracteres.');
  assert.equal(validarCampo(r, 'abcdef').error, 'Debe tener como máximo 5 caracteres.');
  assert.equal(validarCampo(r, 'ab1').codigo, 'M-AUT-04');
  const n = definirRegla({ identificador: 'n', tipo: 'number', entero: true, minimo: 1, maximo: 5 });
  assert.equal(validarCampo(n, 'x').codigo, 'M-GEN-04');
  assert.equal(validarCampo(n, '2.5').codigo, 'M-GEN-04');
  assert.equal(validarCampo(n, '9').error, 'Debe ser un número entre 1 y 5.');
  assert.deepEqual(validarCampo(n, '').valor, null, 'opcional vacío');
});

test('F1 iniciar sesión: recorta y pasa a minúsculas', () => {
  const r = F1.validar({ usuario: '  ADMIN ', contrasena: 'x' });
  assert.ok(r.valido);
  assert.equal(r.valores.usuario, 'admin');
  assert.deepEqual(Object.keys(F1.validar({}).campos), ['usuario', 'contrasena'], 'todos los errores a la vez');
});

test('F2 crear cuenta: mensajes M-AUT y teléfono sin espacios ni guiones', () => {
  const r = F2.validar({ nombre: 'A1', usuario: 'ana lopez', telefono: '418-12', contrasena: '123' });
  assert.deepEqual(r.campos, {
    nombre: 'Escribe tu nombre completo.',
    usuario: 'El usuario debe tener 3 o más letras o números, sin espacios.',
    telefono: 'El teléfono debe tener 10 dígitos.',
    contrasena: 'La contraseña debe tener al menos 6 caracteres.',
  });
  const ok = F2.validar({ nombre: 'Ana López', usuario: 'Ana.Lopez', telefono: '418 123-4567', contrasena: '123456' });
  assert.ok(ok.valido);
  assert.equal(ok.valores.telefono, '4181234567');
  assert.equal(ok.valores.usuario, 'ana.lopez');
  assert.equal(F2.reglas.usuario.ayuda, '3 o más letras o números, sin espacios');
  assert.equal(F2.reglas.telefono.placeholder, 'Ej. 4181234567');
});

test('F3 cambiar contraseña: nueva distinta y confirmación igual', () => {
  assert.equal(F3.validar({ actual: 'abcdef', nueva: 'abcdef', confirmacion: 'abcdef' }).campos.nueva, 'La nueva contraseña debe ser distinta de la actual.');
  assert.equal(F3.validar({ actual: 'temp1234', nueva: 'nueva123', confirmacion: 'nueva124' }).campos.confirmacion, 'Las contraseñas no coinciden.');
  assert.ok(F3.validar({ actual: 'temp1234', nueva: 'nueva123', confirmacion: 'nueva123' }).valido);
  assert.equal(F3.reglas.actual.ayuda, 'La temporal que te dieron');
});

test('F4 apartar: sucursal activa con existencia, talla disponible y pares ≤ existencia', () => {
  const sucursales = [{ id: 1, nombre: 'Don David', activa: true }, { id: 3, nombre: 'Her-Vaz', activa: true }, { id: 2, nombre: 'El Inge', activa: false }];
  const existencias = [{ sku: 'DD-1110', sucursalId: 3, talla: 30, pares: 3 }, { sku: 'DD-1110', sucursalId: 2, talla: 26, pares: 5 }];
  const ctx = { sucursales, existencias };
  assert.ok(F4.validar({ sucursal: '3', talla: '30', pares: '2' }, ctx).valido);
  assert.equal(F4.validar({ sucursal: '3', talla: '30', pares: '2' }, ctx).valores.sucursal, 3, 'conserva el id numérico');
  assert.equal(F4.validar({ sucursal: '2', talla: '26', pares: 1 }, ctx).campos.sucursal, 'Elige una opción válida.', 'El Inge inactiva');
  assert.equal(F4.validar({ sucursal: '3', talla: '29', pares: 1 }, ctx).campos.talla, 'Elige una opción válida.');
  assert.equal(F4.validar({ sucursal: '3', talla: '30', pares: 4 }, ctx).campos.pares, 'No hay existencia suficiente de esa talla en Her-Vaz.');
  assert.equal(F4.validar({ sucursal: '3', talla: '30', pares: 6 }, ctx).campos.pares, 'Debe ser un número entre 1 y 5.');
});

test('F5 producto: campos, matriz y sucursales manejables', () => {
  const sucursales = [{ id: 1, nombre: 'Don David', activa: true }, { id: 3, nombre: 'Her-Vaz', activa: true }];
  const datos = { sku: ' dd-2000 ', nombre: 'Bota Nueva', marca: 'Yukon', categoria: 'Vaquera', genero: 'Dama', material: '', precio: '1099.50', descripcion: '', sucursales: ['1', '3'], filas: [{ talla: 24, pares: { 1: 2, 3: '' } }, { talla: 25, pares: { 1: '', 3: 1 } }] };
  const r = F5.validar(datos, { sucursales });
  assert.ok(r.valido, JSON.stringify(r.campos));
  assert.equal(r.valores.sku, 'DD-2000');
  assert.equal(r.valores.precio, 1099.5);
  assert.deepEqual(r.valores.existencias, [{ sucursalId: 1, talla: 24, pares: 2 }, { sucursalId: 3, talla: 25, pares: 1 }]);
  const malo = F5.validar({ ...datos, sku: 'DD 2000', precio: '0', categoria: 'Botas', sucursales: [], filas: [] }, { sucursales });
  assert.equal(malo.campos.sku, 'El SKU solo admite letras, números y guiones.');
  assert.equal(malo.campos.precio, 'El precio debe ser mayor a 0.');
  assert.equal(malo.campos.categoria, 'Elige una opción válida.');
  assert.equal(malo.campos.sucursales, 'Marca al menos una sucursal donde existe el producto.');
  assert.equal(malo.campos.existencias, 'Agrega al menos una talla con existencia.');
  const encargado = F5.validar({ ...datos, sucursales: ['1', '3'] }, { sucursales: [sucursales[0]], rol: 'encargado' });
  assert.equal(encargado.campos.sucursales, 'No tienes permiso para realizar esta acción.');
  assert.match(ayuda(F5.reglas.sucursales, { rol: 'encargado', sucursalTrabajo: { nombre: 'Don David' } }), /Como encargado solo registras existencias en Don David/);
  assert.match(ayuda(F5.reglas.sucursales, { edicion: true }), /Al desmarcar una sucursal se dan de baja/);
  assert.equal(F5.TITULOS.edicion, 'Editar producto, sucursales y tallas');
});

test('F6 filtros del catálogo: leer y escribir la URL', () => {
  const f = F6.leer({ buscar: ' bota ', marca: 'Yukon,Duran', tal: ['27', '99'], suc: '3', min: '2000', max: '500', solo: '1', ord: 'inventado' });
  assert.equal(f.buscar, 'bota');
  assert.deepEqual(f.marca, ['Yukon', 'Duran']);
  assert.deepEqual(f.tal, [], 'una talla fuera de 22–30 invalida el filtro de tallas');
  assert.equal(f.min, 500);
  assert.equal(f.max, 2000);
  assert.equal(f.solo, true);
  assert.equal(f.top, false);
  assert.equal(f.ord, 'vendidos');
  assert.equal(F6.escribir(f), 'buscar=bota&marca=Yukon%2CDuran&suc=3&min=500&max=2000&solo=1');
  assert.deepEqual(F6.leer(new URLSearchParams('tal=27&tal=28&top=1&ord=nombre')).tal, [27, 28]);
  assert.equal(F6.contarActivos(f), 6);
});

test('F7 anticipo: mínimo 10 % y máximo el total, con ayuda calculada', () => {
  const ctx = { total: 1299, anticipoSugerido: 195 };
  assert.equal(F7.validar({ monto: '129', formaPago: 'Efectivo' }, ctx).campos.monto, 'El anticipo mínimo es $130 (10% del total).');
  assert.equal(F7.validar({ monto: '1300', formaPago: 'Efectivo' }, ctx).campos.monto, 'El anticipo no puede ser mayor que el total ($1,299).');
  assert.ok(F7.validar({ monto: '195', formaPago: 'Transferencia' }, ctx).valido);
  assert.equal(F7.validar({ monto: '195', formaPago: 'Cheque' }, ctx).campos.formaPago, 'Elige una opción válida.');
  assert.equal(ayuda(F7.reglas.monto, ctx), 'Mínimo $130 (10 %), sugerido $195 (15 %)');
  assert.deepEqual(atributosHtml(F7.reglas.monto, ctx), { name: 'monto', type: 'number', required: true, min: 130, max: 1299, step: 0.01, inputmode: 'decimal' });
});

test('F8 entrega: forma de pago y resumen del saldo', () => {
  assert.ok(F8.validar({ formaPago: 'Efectivo' }).valido);
  assert.equal(F8.validar({}).campos.formaPago, 'Este campo es obligatorio.');
  assert.deepEqual(F8.resumenEntrega({ total: 1299, anticipoPagado: 195 }), { total: 1299, anticipoPagado: 195, saldo: 1104 });
});

test('F9 traspaso: mensajes M-TR y pares contra la existencia del origen', () => {
  const sucursales = [{ id: 1, nombre: 'Don David', activa: true }, { id: 3, nombre: 'Her-Vaz', activa: true }];
  const base = { origen: 1, destino: 3, sku: 'dd-1110', talla: '27', pares: '2', nota: '' };
  assert.ok(F9.validar(base, { sucursales, existenciaOrigen: 5 }).valido);
  assert.equal(F9.validar({ ...base, destino: '' }, { sucursales, existenciaOrigen: 5 }).campos.destino, 'Elige la sucursal destino.');
  assert.equal(F9.validar({ ...base, destino: 1 }, { sucursales, existenciaOrigen: 5 }).campos.destino, 'El destino debe ser distinto al origen.');
  assert.equal(F9.validar({ ...base, pares: '0' }, { sucursales, existenciaOrigen: 5 }).campos.pares, 'La cantidad debe ser al menos 1.');
  assert.equal(F9.validar({ ...base, pares: '9' }, { sucursales, existenciaOrigen: 5 }).campos.pares, 'Debe ser un número entre 1 y 5.');
  assert.equal(F9.validar({ ...base, sku: '' }, { sucursales, existenciaOrigen: 5 }).campos.sku, 'Elige modelo y talla con existencia.');
  assert.equal(F9.validar({ ...base, nota: 'x'.repeat(121) }, {}).campos.nota, 'Debe tener como máximo 120 caracteres.');
});

test('F10 sucursal y F11 empleado (D-04: Editar WhatsApp y reasignar sucursal)', () => {
  const sucursales = [{ id: 1, nombre: 'Don David', activa: true }, { id: 2, nombre: 'El Inge', activa: false }];
  assert.equal(F10.validar({ nombre: '' }).campos.nombre, 'Escribe el nombre de la sucursal.');
  assert.equal(F10.validar({ nombre: 'don  david' }, { sucursales }).campos.nombre, 'Esa sucursal ya existe.');
  assert.equal(F10.validar({ nombre: 'Centro', whatsapp: '418 12' }).campos.whatsapp, 'El teléfono debe tener 10 dígitos.');
  assert.ok(F10.validarWhatsapp({ whatsapp: '418-123-4567' }).valido);
  assert.ok(F10.validarWhatsapp({ whatsapp: '' }).valido, 'WhatsApp es opcional');
  assert.equal(F11.validar({ nombre: '', usuario: 'Pe dro', sucursal: '' }, { sucursales }).campos.nombre, 'Escribe el nombre completo del empleado.');
  assert.equal(F11.validar({ nombre: 'Pedro Pérez', usuario: 'pedro', sucursal: '2' }, { sucursales }).campos.sucursal, 'Elige la sucursal.', 'inactiva no');
  const ok = F11.validar({ nombre: 'Pedro Pérez', usuario: 'Pedro', sucursal: '1' }, { sucursales });
  assert.ok(ok.valido);
  assert.equal(ok.valores.rol, 'vendedor', 'Vendedor predeterminado');
  assert.equal(F11.validarSucursal({ sucursal: '' }, { sucursales }).campos.sucursal, 'Elige la sucursal.');
});

test('F12 y F14 filtros del panel: valores inválidos vuelven al predeterminado', () => {
  assert.deepEqual(F12.leerMovimientos({ tipo: 'Venta', pagina: '2' }), { sucursal: '', empleado: '', tipo: 'Venta', pagina: 2 });
  assert.equal(F12.leerMovimientos({ tipo: 'Robo', pagina: '-1' }).tipo, '');
  assert.equal(F12.leerMovimientos({ pagina: '-1' }).pagina, 1);
  assert.equal(F12.leerPeriodo({ periodo: '30' }).periodo, '30');
  assert.equal(F12.leerPeriodo({ periodo: '90' }).periodo, 'hoy');
  assert.equal(F14.leerApartados({}).estado, 'vivos');
  assert.equal(F14.leerApartados({ estado: 'Vencido', buscar: ' AP-1 ' }).buscar, 'AP-1');
  assert.equal(F14.leerTraspasos({ estado: 'Recibido' }).estado, 'Recibido');
  assert.equal(F14.leerInventario({ categoria: 'Botas' }).categoria, '');
  assert.equal(F14.reglasClientes.buscar.placeholder, 'Nombre, usuario o teléfono');
  assert.deepEqual(opciones(F14.reglasTraspasos.estado).map((o) => o.etiqueta), ['Todos', 'En tránsito', 'Recibidos', 'Cancelados']);
});

test('F13 punto de venta: ticket vacío, sucursal permitida y forma de pago predeterminada', () => {
  const sucursales = [{ id: 2, nombre: 'El Inge' }];
  assert.equal(F13.validarVenta({ sucursalId: 2, partidas: [] }, { sucursales }).campos.partidas, 'Agrega al menos un artículo al ticket.');
  assert.equal(F13.validarVenta({ sucursalId: 1, partidas: [{ sku: 'A', talla: 25, pares: 1 }] }, { sucursales }).campos.sucursalId, 'No tienes permiso para realizar esta acción.');
  const ok = F13.validarVenta({ sucursalId: '2', partidas: [{ sku: 'dd-1110', talla: '27', pares: '2' }] }, { sucursales });
  assert.ok(ok.valido);
  assert.deepEqual(ok.valores, { sucursalId: 2, formaPago: 'Efectivo', partidas: [{ sku: 'DD-1110', talla: 27, pares: 2 }] });
  assert.equal(F13.reglas.buscar.placeholder, 'Ej. DD-1110 o Bota');
});

test('atributosHtml pinta los controles sin repetir valores', () => {
  assert.equal(
    atributosHtmlTexto(F2.reglas.telefono),
    'name="telefono" type="tel" required maxlength="14" inputmode="numeric" placeholder="Ej. 4181234567" autocomplete="tel"',
  );
  assert.equal(atributosHtmlTexto(F1.reglas.contrasena), 'name="contrasena" type="password" required minlength="1" maxlength="72" placeholder="••••••••" autocomplete="current-password"');
  assert.deepEqual(atributosHtml(F4.reglas.pares), { name: 'pares', type: 'number', required: true, min: 1, max: 5, step: 1, inputmode: 'numeric', placeholder: '1' });
  assert.equal(atributosHtml(F5.reglas.sku).pattern, '[A-Za-z0-9\\-]+');
  assert.match(atributosHtmlTexto(definirRegla({ identificador: 'x', placeholder: 'a "b" <c>' })), /placeholder="a &quot;b&quot; &lt;c&gt;"/);
});
