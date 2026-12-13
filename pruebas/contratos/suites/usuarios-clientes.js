import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { conInfra, idsSemilla, rechazaCon } from './_ayuda.js';

export default function (crearInfra) {
  describe('RepositorioUsuarios y RepositorioClientes', () => {
    test('cuentas semilla con contraseña temporal cifrada y sucursal asignada', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { donDavid, elInge } = await idsSemilla(repos);
        const admin = await repos.usuarios.buscarPorUsuario('ADMIN');
        assert.equal(admin.rol, 'admin');
        assert.equal(admin.sucursalId, null);
        assert.equal(admin.contrasenaTemporal, true);
        assert.match(admin.hashContrasena, /^\$2[aby]\$/);
        assert.equal((await repos.usuarios.buscarPorUsuario('encargado')).sucursalId, donDavid);
        assert.equal((await repos.usuarios.buscarPorUsuario('vendedor')).sucursalId, elInge);
        assert.equal(await repos.usuarios.buscarPorUsuario('nadie'), null);
      }));

    test('usuario único global sin distinguir mayúsculas', () =>
      conInfra(crearInfra, async ({ repos }) => {
        await rechazaCon(repos.usuarios.crear({ usuario: 'Admin', nombre: 'Otro', rol: 'cliente', hashContrasena: 'x' }), 'conflicto', (e) =>
          assert.equal(e.campos.usuario, 'Ese usuario ya existe. Elige otro.'),
        );
        const ana = await repos.usuarios.crear({ usuario: 'ana.lopez', nombre: 'Ana López', rol: 'cliente', telefono: '4181234567', hashContrasena: 'h' });
        assert.ok(ana.id !== null && ana.id !== undefined);
        await rechazaCon(repos.usuarios.crear({ usuario: 'ANA.LOPEZ', nombre: 'Ana', rol: 'vendedor', hashContrasena: 'h' }), 'conflicto');
      }));

    test('listar por rol, sucursal y activo; actualizar sin cambiar el usuario', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const { elInge } = await idsSemilla(repos);
        assert.deepEqual((await repos.usuarios.listar({ roles: ['encargado', 'vendedor'] })).map((u) => u.usuario).sort(), ['encargado', 'vendedor']);
        assert.deepEqual((await repos.usuarios.listar({ sucursalId: elInge })).map((u) => u.usuario), ['vendedor']);
        const v = await repos.usuarios.buscarPorUsuario('vendedor');
        const cambiado = await repos.usuarios.actualizar(v.id, { activo: false, usuario: 'otro', contrasenaTemporal: false });
        assert.equal(cambiado.usuario, 'vendedor');
        assert.equal(cambiado.activo, false);
        assert.equal((await repos.usuarios.listar({ activo: true })).some((u) => u.usuario === 'vendedor'), false);
        await rechazaCon(repos.usuarios.actualizar(999999, { activo: true }), 'no_encontrado');
      }));

    test('clientes: crear, obtener, actualizar bloqueo e incumplimientos', () =>
      conInfra(crearInfra, async ({ repos }) => {
        const u = await repos.usuarios.crear({ usuario: 'cli', nombre: 'Cliente Uno', rol: 'cliente', hashContrasena: 'h' });
        const c = await repos.clientes.crear({ usuarioId: u.id });
        assert.deepEqual({ ...c, incumplimientos: [...c.incumplimientos] }, { usuarioId: u.id, bloqueado: false, bloqueadoDesde: null, motivoBloqueo: '', incumplimientos: [], incumplimientosBase: 0 });
        await rechazaCon(repos.clientes.crear({ usuarioId: u.id }), 'conflicto');
        const b = await repos.clientes.actualizar(u.id, { bloqueado: true, incumplimientos: ['AP-000001', 'AP-000002'], motivoBloqueo: 'm' });
        assert.equal(b.bloqueado, true);
        assert.deepEqual([...(await repos.clientes.obtener(u.id)).incumplimientos], ['AP-000001', 'AP-000002']);
        assert.equal((await repos.clientes.listar()).length, 1);
        assert.equal(await repos.clientes.obtener(999999), null);
        await rechazaCon(repos.clientes.actualizar(999999, {}), 'no_encontrado');
      }));
  });
}
