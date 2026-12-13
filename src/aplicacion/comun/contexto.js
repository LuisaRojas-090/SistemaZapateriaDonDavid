// Contexto de la petición: quién es, con qué rol y en qué sucursal trabaja (6.10).
//
// Forma de la sesión que publica Autenticación (req.session):
//   req.session.usuario = { id, usuario, nombre, rol, sucursalId, debeCambiarContrasena }
//   req.session.sucursalTrabajoId = id de la sucursal de trabajo (encargado y vendedor)
import { NOMBRES_ROL, esPersonal } from '../../dominio/entidades/usuario.js';
import { sucursalBase, sucursalesVisibles } from '../../dominio/permisos.js';

/**
 * @typedef {Object} Contexto
 * @property {{ id, usuario, nombre, rol, sucursalId, sucursalBase: string }|null} usuario
 * @property {string|null} rol
 * @property {string|null} nombreRol
 * @property {object|null} sucursalTrabajo sucursal (null para admin = "Todas las sucursales")
 * @property {object[]} sucursalesVisibles sucursales de las pantallas "su sucursal"
 * @property {(number|string)[]|null} sucursalIdsVisibles null = todas (admin)
 * @property {boolean} esPersonal
 */

/**
 * Versión pura: arma el contexto con la sesión y la lista de sucursales.
 * @param {{ usuario?: object, sucursalTrabajoId?: any }|null} sesion
 * @param {object[]} sucursales
 * @returns {Contexto}
 */
export function armarContexto(sesion, sucursales = []) {
  const u = sesion?.usuario;
  if (!u) {
    return { usuario: null, rol: null, nombreRol: null, sucursalTrabajo: null, sucursalesVisibles: [], sucursalIdsVisibles: [], esPersonal: false };
  }
  const idTrabajo = sesion.sucursalTrabajoId ?? u.sucursalId ?? null;
  const sucursalTrabajo =
    u.rol === 'encargado' || u.rol === 'vendedor' ? sucursales.find((s) => String(s.id) === String(idTrabajo)) ?? null : null;
  const visibles = sucursalesVisibles(u, sucursalTrabajo, sucursales);
  return {
    usuario: {
      id: u.id,
      usuario: u.usuario,
      nombre: u.nombre,
      rol: u.rol,
      sucursalId: u.sucursalId ?? null,
      sucursalBase: sucursalBase(u, sucursales),
    },
    rol: u.rol,
    nombreRol: NOMBRES_ROL[u.rol] ?? u.rol,
    sucursalTrabajo,
    sucursalesVisibles: visibles,
    sucursalIdsVisibles: u.rol === 'admin' ? null : visibles.map((s) => s.id),
    esPersonal: esPersonal(u.rol),
  };
}

/**
 * Carga las sucursales y arma el contexto.
 * @param {import('../puertos/index.js').Repositorios} repos
 * @param {object|null} sesion
 * @returns {Promise<Contexto>}
 */
export async function crearContexto(repos, sesion) {
  return armarContexto(sesion, sesion?.usuario ? await repos.sucursales.listar() : []);
}
