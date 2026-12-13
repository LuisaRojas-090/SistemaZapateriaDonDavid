// Modelos de vista de K7, K8 y K9 (agente 09): textos literales de la §8.2 y formatos de las tarjetas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TEXTOS_K7,
  TEXTOS_K8,
  TEXTOS_K9,
  opcionesSucursalEmpleado,
  puedeEliminar,
  rellenar,
  telefonoLegible,
  textoCliente,
  textoExistencia,
  textoWhatsapp,
  vistaClientes,
  vistaEmpleados,
} from '../../../src/presentacion/modulos/administracion/modelos-vista.js';

test('K9: WhatsApp legible o "Sin WhatsApp", "n modelos con existencia · n pares" y confirmación de desactivar', () => {
  assert.equal(telefonoLegible('4181234567'), '418 123 4567');
  assert.equal(textoWhatsapp('4181234567'), 'WhatsApp: 418 123 4567');
  assert.equal(textoWhatsapp(''), 'Sin WhatsApp');
  assert.equal(textoExistencia({ modelos: 7, pares: 85 }), '7 modelos con existencia · 85 pares');
  assert.equal(textoExistencia({ modelos: 1, pares: 1 }), '1 modelo con existencia · 1 par');
  assert.equal(
    rellenar(TEXTOS_K9.desactivar, { sucursal: 'El Inge' }),
    'El Inge dejará de aparecer para apartar y en la disponibilidad pública. Sus existencias se conservan.',
  );
  assert.equal(TEXTOS_K9.nota, 'Una sucursal inactiva no aparece para apartar ni cuenta en la disponibilidad pública.');
});

test('K8: confirmación de eliminar, aviso de la contraseña, quién se puede eliminar y opciones de sucursal', () => {
  assert.equal(rellenar(TEXTOS_K8.eliminar, { usuario: 'pedro' }), '¿Eliminar el acceso de pedro? Ya no podrá iniciar sesión.');
  assert.equal(TEXTOS_K8.aviso, 'Anótala y entrégala al empleado; no se volverá a mostrar.');
  assert.equal(puedeEliminar({ id: 1, rol: 'admin' }, 9), false);
  assert.equal(puedeEliminar({ id: 3, rol: 'vendedor' }, 3), false, 'no la cuenta propia');
  assert.equal(puedeEliminar({ id: 3, rol: 'vendedor' }, 1), true);
  const sucursales = [
    { id: 1, nombre: 'Don David', activa: true },
    { id: 2, nombre: 'El Inge', activa: false },
    { id: 3, nombre: 'Her-Vaz', activa: true },
  ];
  assert.deepEqual(opcionesSucursalEmpleado({ sucursalId: 2 }, sucursales).map((o) => o.etiqueta), ['Don David', 'El Inge (inactiva)', 'Her-Vaz']);
  assert.deepEqual(opcionesSucursalEmpleado({ sucursalId: 1 }, sucursales).map((o) => o.valor), [1, 3]);
  const v = vistaEmpleados({ empleados: [], sucursales, contexto: { usuario: { id: 1 } } });
  assert.equal(v.usuarioActualId, 1);
  assert.deepEqual(Object.keys(v.sucursales[0]), ['id', 'nombre', 'activa']);
});

test('K7: "Tel. … · n apartado(s) · Incumplimientos activos x/2" y confirmación de desbloquear', () => {
  assert.equal(textoCliente({ telefono: '4181234567', apartados: 1, incumplimientosActivos: 0 }), 'Tel. 418 123 4567 · 1 apartado · Incumplimientos activos 0/2');
  assert.equal(textoCliente({ telefono: '4181234567', apartados: 3, incumplimientosActivos: 2 }), 'Tel. 418 123 4567 · 3 apartados · Incumplimientos activos 2/2');
  assert.equal(
    rellenar(TEXTOS_K7.desbloquear, { usuario: 'ana' }),
    '¿Desbloquear a ana? Sus incumplimientos anteriores quedan en el historial pero ya no cuentan.',
  );
  assert.equal(TEXTOS_K7.vacioTitulo, 'Aún no hay clientes registrados.');
  const v = vistaClientes({ clientes: [], total: 0, buscar: undefined });
  assert.equal(v.buscar, '');
  assert.equal(v.limite, 2);
});
