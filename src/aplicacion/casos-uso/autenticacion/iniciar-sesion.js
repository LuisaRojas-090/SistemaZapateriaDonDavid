// P6 / POST /sesion. Nunca revela si el usuario existe: usuario inexistente y contraseña mala
// dan el mismo mensaje (M-AUT-01) y cuestan una comparación bcrypt cada uno.
import * as F1 from '../../../dominio/reglas-campos/iniciar-sesion.js';
import { ErrorNoAutenticado, ErrorSinPermiso, ErrorValidacion } from '../../../dominio/errores.js';
import { pantallaInicial } from '../../../dominio/permisos.js';
import { obtenerCifrador } from './_cifrador.js';
import { aUsuarioPublico, datosDeSesion, RUTA_CAMBIAR_CONTRASENA } from './_comun.js';

/**
 * @param {object} contenedor
 * @param {object} contexto (no se usa: el inicio de sesión es público)
 * @param {{ usuario?: string, contrasena?: string, siguiente?: string }} datos
 * @param {{ cifrador?: object }} [opciones]
 * @returns {Promise<{ usuario: object, rol: string, debeCambiarContrasena: boolean, redireccion: string, sesion: object }>}
 * @throws {ErrorValidacion} F1 · {ErrorNoAutenticado} M-AUT-01 · {ErrorSinPermiso} M-AUT-10
 */
export async function iniciarSesion(contenedor, contexto, datos = {}, opciones = {}) {
  const { valido, campos, valores } = F1.validar(datos);
  if (!valido) throw new ErrorValidacion(campos);

  const cifrador = obtenerCifrador(opciones);
  const usuario = await contenedor.repos.usuarios.buscarPorUsuario(valores.usuario);
  const coincide = await cifrador.comparar(valores.contrasena, usuario?.hashContrasena ?? null);
  if (!usuario || !coincide) throw new ErrorNoAutenticado('M-AUT-01');
  // Solo quien conoce la contraseña se entera de que la cuenta está desactivada.
  if (!usuario.activo) throw new ErrorSinPermiso('M-AUT-10');

  const debeCambiarContrasena = Boolean(usuario.contrasenaTemporal);
  return {
    usuario: aUsuarioPublico(usuario),
    rol: usuario.rol,
    debeCambiarContrasena,
    redireccion: debeCambiarContrasena ? RUTA_CAMBIAR_CONTRASENA : pantallaInicial(usuario.rol, datos.siguiente),
    sesion: datosDeSesion(usuario),
  };
}
