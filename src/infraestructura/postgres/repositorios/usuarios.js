// RepositorioUsuarios en PostgreSQL (dueño: backend/04). Puerto: src/aplicacion/puertos/repositorio-usuarios.js.
// Contrato de implementación: docs/contratos/postgres.md §4–§9 y §14.1.
//
// - Devuelve entidades `normalizarUsuario` CON `hashContrasena`, como manda el puerto (DB-03): los
//   casos de uso lo quitan con `usuarioPublico` antes de responder (verificado en las pruebas de API).
// - El usuario se guarda en minúsculas y es único global sin distinguir mayúsculas
//   (`usuarios_usuario_ci_key` sobre lower(usuario)).
import { normalizarUsuario, tieneSucursalAsignada, ROLES } from '../../../dominio/entidades/usuario.js';
import { booleano, digitos, id as aId, texto } from '../../../dominio/entidades/_comun.js';
import { ErrorConflicto, ErrorNoEncontrado } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { aFecha, consultar, consultarUno, filaACamel } from './_comun.js';

const COLUMNAS = 'id, usuario, nombre, rol, sucursal_id, telefono, hash_contrasena, contrasena_temporal, activo, creado_en';
const aEntidad = (fila) => normalizarUsuario(filaACamel(fila));
const ordenarPorNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es-MX') || a.id - b.id;

/** Igual que el simulado: sin espacios y en minúsculas. */
const claveUsuario = (usuario) => String(usuario ?? '').trim().toLowerCase();

/** Id entero o null (un id que no es entero no puede existir en la tabla). */
function idEntero(valor) {
  const n = aId(valor);
  return Number.isSafeInteger(n) ? n : null;
}

const conflictoUsuario = () => new ErrorConflicto('M-AUT-03', {}, { usuario: mensaje('M-AUT-03') });
const presente = (objeto, campo) => objeto[campo] !== undefined;

/**
 * @param {import('pg').Pool|import('pg').PoolClient} ejecutor
 * @returns {import('../../../aplicacion/puertos/repositorio-usuarios.js').RepositorioUsuarios}
 */
export function crearRepositorioUsuarios(ejecutor) {
  return {
    async listar({ roles, sucursalId, activo } = {}) {
      // Mismo criterio que el simulado: `sucursalId` ausente = sin filtro; null o no entero = nada coincide.
      const filtraSucursal = sucursalId !== undefined;
      const sucursal = filtraSucursal ? idEntero(sucursalId) : null;
      if (filtraSucursal && sucursal === null) return [];
      const filas = await consultar(
        ejecutor,
        `SELECT ${COLUMNAS} FROM usuarios
          WHERE ($1::text[] IS NULL OR rol::text = ANY($1))
            AND ($2::int IS NULL OR sucursal_id = $2)
            AND ($3::boolean IS NULL OR activo = $3)`,
        [Array.isArray(roles) ? roles.map(String) : null, sucursal, typeof activo === 'boolean' ? activo : null],
      );
      // El orden "es-MX" del simulado (Intl) no depende de la intercalación de la base.
      return filas.map(aEntidad).sort(ordenarPorNombre);
    },

    async obtener(id) {
      const n = idEntero(id);
      if (n === null) return null;
      const fila = await consultarUno(ejecutor, `SELECT ${COLUMNAS} FROM usuarios WHERE id = $1`, [n]);
      return fila ? aEntidad(fila) : null;
    },

    async buscarPorUsuario(usuario) {
      const clave = claveUsuario(usuario);
      if (!clave) return null;
      // lower(usuario) usa el índice único usuarios_usuario_ci_key.
      const fila = await consultarUno(ejecutor, `SELECT ${COLUMNAS} FROM usuarios WHERE lower(usuario) = $1`, [clave]);
      return fila ? aEntidad(fila) : null;
    },

    async crear(datos = {}) {
      const u = normalizarUsuario({ ...datos, id: null });
      // PostgreSQL revisa los CHECK antes que la unicidad (aviso de 03): sin la condición NOT EXISTS,
      // "ANA.LOPEZ" sin sucursal llegaría como usuarios_sucursal_check y no como M-AUT-03.
      // Dos altas simultáneas del mismo usuario siguen protegidas por usuarios_usuario_ci_key.
      const fila = await consultarUno(
        ejecutor,
        `INSERT INTO usuarios (usuario, nombre, rol, sucursal_id, telefono, hash_contrasena, contrasena_temporal, activo, creado_en)
         SELECT $1::text, $2::text, $3::rol_usuario, $4::int, $5::text, $6::text, $7::boolean, $8::boolean,
                coalesce($9::timestamptz, now())
          WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE lower(usuario) = lower($1::text))
         RETURNING ${COLUMNAS}`,
        [u.usuario, u.nombre, u.rol, u.sucursalId, u.telefono || null, u.hashContrasena, u.contrasenaTemporal, u.activo, aFecha(u.creadoEn)],
      );
      if (!fila) throw conflictoUsuario();
      return aEntidad(fila);
    },

    async actualizar(id, cambios = {}) {
      const n = idEntero(id);
      if (n === null) throw new ErrorNoEncontrado('M-GEN-09');
      // Una sola sentencia (sin leer y luego escribir): cada campo presente reemplaza al actual y se
      // normaliza igual que normalizarUsuario. `id` y `usuario` no se cambian (puerto).
      const rol = presente(cambios, 'rol') && ROLES.includes(cambios.rol) ? cambios.rol : null;
      const conSucursal = presente(cambios, 'sucursalId');
      const fila = await consultarUno(
        ejecutor,
        `UPDATE usuarios SET
            nombre              = CASE WHEN $2::boolean THEN $3::text ELSE nombre END,
            rol                 = coalesce($4::rol_usuario, rol),
            sucursal_id         = CASE
                                    WHEN coalesce($4::rol_usuario, rol) IN ('admin', 'cliente') THEN NULL
                                    WHEN $5::boolean THEN $6::int
                                    ELSE sucursal_id
                                  END,
            telefono            = CASE WHEN $7::boolean THEN $8::text ELSE telefono END,
            hash_contrasena     = coalesce($9::text, hash_contrasena),
            contrasena_temporal = coalesce($10::boolean, contrasena_temporal),
            activo              = coalesce($11::boolean, activo)
          WHERE id = $1
          RETURNING ${COLUMNAS}`,
        [
          n,
          presente(cambios, 'nombre'),
          texto(cambios.nombre).replace(/\s+/g, ' '),
          rol,
          conSucursal,
          conSucursal && (rol === null || tieneSucursalAsignada(rol)) ? aId(cambios.sucursalId) : null,
          presente(cambios, 'telefono'),
          digitos(cambios.telefono) || null,
          presente(cambios, 'hashContrasena') ? texto(cambios.hashContrasena) : null,
          presente(cambios, 'contrasenaTemporal') ? booleano(cambios.contrasenaTemporal, false) : null,
          presente(cambios, 'activo') ? booleano(cambios.activo, true) : null,
        ],
      );
      if (!fila) throw new ErrorNoEncontrado('M-GEN-09');
      return aEntidad(fila);
    },
  };
}
