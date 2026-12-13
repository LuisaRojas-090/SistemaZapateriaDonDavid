import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra, idsSemilla } from './_ayuda.js';

export default function (crearInfra) {
  describe('RepositorioMovimientos', () => {
    test('registrar asigna id; listar más reciente primero con filtros y paginación', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { donDavid, herVaz, elInge } = await idsSemilla(repos);
        const base = { usuarioId: 1, usuario: 'admin', nombre: 'Administrador', rol: 'admin', sucursalBase: 'Todas' };
        const m1 = await repos.movimientos.registrar({ ...base, tipo: 'Entrada', sucursalId: donDavid, sku: 'DD-1110', nombreProducto: 'Bota', talla: 27, pares: 2, motivo: 'Alta / entrada de mercancía', fecha: '2026-12-13T10:00:00Z' });
        const m2 = await repos.movimientos.registrar({ ...base, tipo: 'Traspaso', sucursalId: donDavid, destinoId: herVaz, recibe: 'Cualquiera', sku: 'DD-1110', talla: 27, pares: 1, motivo: 'Envío T-000001: sale de Don David hacia Her-Vaz', fecha: '2026-12-13T11:00:00Z' });
        await repos.movimientos.registrar({ usuarioId: 3, usuario: 'vendedor', nombre: 'Vendedor El Inge', rol: 'vendedor', sucursalBase: 'El Inge', tipo: 'Venta', sucursalId: elInge, motivo: 'Venta en mostrador', fecha: '2026-12-13T11:00:00Z' });
        assert.ok(m1.id !== null && m2.id !== null && m1.id !== m2.id);
        const todos = await repos.movimientos.listar();
        assert.equal(todos.total, 3);
        assert.equal(todos.elementos[0].usuario, 'vendedor', 'misma fecha: el de id mayor primero');
        assert.deepEqual((await repos.movimientos.listar({ sucursalId: herVaz })).elementos.map((m) => m.tipo), ['Traspaso'], 'coincide con el destino');
        assert.equal((await repos.movimientos.listar({ tipo: 'Entrada' })).total, 1);
        assert.equal((await repos.movimientos.listar({ usuarioId: 3 })).total, 1);
        const pagina = await repos.movimientos.listar({ limite: 2, desplazamiento: 2 });
        assert.equal(pagina.total, 3);
        assert.equal(pagina.elementos.length, 1);
        assert.equal(pagina.elementos[0].tipo, 'Entrada');
        assert.deepEqual((await repos.movimientos.listarAutores()).map((a) => a.usuario), ['admin', 'vendedor']);
      }));
  });
}
