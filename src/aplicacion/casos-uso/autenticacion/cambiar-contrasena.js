// P8 / PUT /sesion/contrasena. Sirve para el cambio obligatorio (contraseña temporal, 6.19)
// y para el cambio voluntario. La presentación regenera la sesión con `sesion`.
import * as F3 from '../../../dominio/reglas-campos/cambiar-contrasena.js';
import { ErrorNoAutenticado, ErrorValidacion } from '../../../dominio/errores.js';
import { EXITOS, mensaje } from '../../../dominio/mensajes.js';
import { pantallaInicial } from '../../../dominio/permisos.js';
import { obtenerCifrador } from './_cifrador.js';
import { datosDeSesion } from './_comun.js';

/**
 * @param {object} contenedor
 * @param {object} contexto req.contexto (con sesión)
 * @param {{ actual?, nueva?, confirmacion? }} datos
 * @param {{ cifrador?: object }} [opciones]
 * @returns {Promise<{ mensaje: string, redireccion: string, sesion: object }>}
 * @throws {ErrorNoAutenticado} · {ErrorValidacion} F3, o `campos.actual` = M-AUT-01
 */
export async function cambiarContrasena(contenedor, contexto, datos = {}, opciones = {}) {
  if (!contexto?.usuario) throw new ErrorNoAutenticado();
  const { valido, campos, valores } = F3.validar(datos);
  if (!valido) throw new ErrorValidacion(campos);

  const cifrador = obtenerCifrador(opciones);
  const usuario = await contenedor.repos.usuarios.obtener(contexto.usuario.id);
  if (!usuario || !usuario.activo) throw new ErrorNoAutenticado();
  if (!(await cifrador.comparar(valores.actual, usuario.hashContrasena))) {
    throw new ErrorValidacion({ actual: mensaje('M-AUT-01') });
  }

  const actualizado = await contenedor.repos.usuarios.actualizar(usuario.id, {
    hashContrasena: await cifrador.cifrar(valores.nueva),
    contrasenaTemporal: false,
  });
  const sesion = datosDeSesion(actualizado);
  // Cambiar la contraseña no reinicia "Trabajando en".
  if (contexto.sucursalTrabajo?.id !== undefined && contexto.sucursalTrabajo !== null) {
    sesion.sucursalTrabajoId = contexto.sucursalTrabajo.id;
  }
  return {
    mensaje: EXITOS.contrasenaActualizada,
    redireccion: pantallaInicial(actualizado.rol),
    sesion,
  };
}
