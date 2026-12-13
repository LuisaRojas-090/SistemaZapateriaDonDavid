// P7 / POST /clientes: crea Usuario (rol cliente) + Cliente (sin bloqueo ni incumplimientos)
// en una sola unidad de trabajo. La presentación inicia la sesión con `sesion`.
import * as F2 from '../../../dominio/reglas-campos/crear-cuenta.js';
import { ErrorConflicto, ErrorValidacion } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { pantallaInicial } from '../../../dominio/permisos.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import { obtenerCifrador } from './_cifrador.js';
import { aUsuarioPublico, datosDeSesion } from './_comun.js';

const conflictoUsuario = () => new ErrorConflicto('M-AUT-03', {}, { usuario: mensaje('M-AUT-03') });

/**
 * @param {object} contenedor
 * @param {object} contexto (público)
 * @param {{ nombre?, usuario?, telefono?, contrasena?, siguiente? }} datos
 * @param {{ cifrador?: object }} [opciones]
 * @returns {Promise<{ usuario: object, rol: 'cliente', redireccion: string, sesion: object }>}
 * @throws {ErrorValidacion} F2 · {ErrorConflicto} M-AUT-03 en `campos.usuario`
 */
export async function registrarCliente(contenedor, contexto, datos = {}, opciones = {}) {
  // El teléfono se limpia de espacios y guiones antes de validar (F2: transformar soloDigitos).
  const { valido, campos, valores } = F2.validar(datos);
  // Único entre personal y clientes (el repositorio también lo garantiza dentro de la unidad).
  // Se revisa aunque otros campos fallen, para mostrar todos los errores a la vez (§10).
  const repetido = !campos.usuario && Boolean(await contenedor.repos.usuarios.buscarPorUsuario(valores.usuario));
  if (!valido) throw new ErrorValidacion(repetido ? { ...campos, usuario: mensaje('M-AUT-03') } : campos);
  if (repetido) throw conflictoUsuario();

  const hashContrasena = await obtenerCifrador(opciones).cifrar(valores.contrasena);
  const creadoEn = contenedor.reloj.ahora().toISOString();

  let usuario;
  try {
    usuario = await ejecutar(contenedor, async (repos) => {
      const nuevo = await repos.usuarios.crear({
        usuario: valores.usuario,
        nombre: valores.nombre,
        rol: 'cliente',
        telefono: valores.telefono,
        hashContrasena,
        contrasenaTemporal: false,
        activo: true,
        creadoEn,
      });
      await repos.clientes.crear({ usuarioId: nuevo.id, bloqueado: false, motivoBloqueo: '', incumplimientos: [], incumplimientosBase: 0 });
      return nuevo;
    });
  } catch (error) {
    // Dos registros simultáneos con el mismo usuario: el repositorio rechaza el segundo.
    if (error instanceof ErrorConflicto && error.campos?.usuario) throw conflictoUsuario();
    throw error;
  }

  return {
    usuario: aUsuarioPublico(usuario),
    rol: 'cliente',
    redireccion: pantallaInicial('cliente', datos.siguiente),
    sesion: datosDeSesion(usuario),
  };
}
