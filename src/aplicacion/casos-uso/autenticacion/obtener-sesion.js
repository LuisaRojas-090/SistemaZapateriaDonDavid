// GET /sesion → representación "Sesion" de docs/contratos/api.md §3.
import { ErrorNoAutenticado } from '../../../dominio/errores.js';
import { opcionesTrabajandoEn, pantallaInicial, pantallasDelRol } from '../../../dominio/permisos.js';
import { aUsuarioPublico } from './_comun.js';

/** Pantallas del rol en la forma `{ clave, titulo, ruta, icono }` (orden del menú, §4.1). */
export function pantallasDe(rol) {
  return pantallasDelRol(rol).map(({ clave, titulo, ruta, icono }) => ({ clave, titulo, ruta, icono }));
}

/**
 * Agrega al contexto de 02 los campos calculados que publica README §7:
 * `opcionesTrabajandoEn`, `pantallas`, `pantallaInicial` y `debeCambiarContrasena`.
 * @param {object} contexto de armarContexto/crearContexto
 * @param {object[]} sucursales todas las sucursales
 * @param {object|null} sesion req.session
 */
export function completarContexto(contexto, sucursales, sesion) {
  const rol = contexto.rol;
  const cubre = rol === 'encargado' || rol === 'vendedor';
  return {
    ...contexto,
    opcionesTrabajandoEn: cubre ? opcionesTrabajandoEn(contexto.sucursalTrabajo, sucursales) : [],
    pantallas: rol ? pantallasDe(rol) : [],
    pantallaInicial: rol ? pantallaInicial(rol) : null,
    debeCambiarContrasena: Boolean(sesion?.usuario?.debeCambiarContrasena),
  };
}

/**
 * @param {object} contenedor
 * @param {object} contexto req.contexto (completado por el middleware de sesión)
 * @returns {Promise<object>} Sesion
 * @throws {ErrorNoAutenticado}
 */
export async function obtenerSesion(contenedor, contexto) {
  if (!contexto?.usuario) throw new ErrorNoAutenticado();
  const usuario = await contenedor.repos.usuarios.obtener(contexto.usuario.id);
  if (!usuario || !usuario.activo) throw new ErrorNoAutenticado();
  const sucursales = contexto.opcionesTrabajandoEn ? null : await contenedor.repos.sucursales.listar();
  const completo = sucursales ? completarContexto(contexto, sucursales, null) : contexto;
  return {
    usuario: aUsuarioPublico(usuario),
    rol: usuario.rol,
    debeCambiarContrasena: Boolean(usuario.contrasenaTemporal),
    sucursalTrabajo: completo.sucursalTrabajo ?? null,
    opcionesTrabajandoEn: completo.opcionesTrabajandoEn,
    pantallas: completo.pantallas ?? pantallasDe(usuario.rol),
    pantallaInicial: pantallaInicial(usuario.rol),
  };
}
