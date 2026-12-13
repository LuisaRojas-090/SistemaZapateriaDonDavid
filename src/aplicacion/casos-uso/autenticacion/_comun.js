// Piezas compartidas por los casos de uso de autenticación.
import { NOMBRES_ROL, usuarioPublico } from '../../../dominio/entidades/usuario.js';

/** UsuarioPublico de api.md §3: sin hash y con `nombreRol`. */
export function aUsuarioPublico(usuario) {
  const publico = usuarioPublico(usuario);
  return publico ? { ...publico, nombreRol: NOMBRES_ROL[publico.rol] ?? publico.rol } : null;
}

/**
 * Datos que la presentación guarda en `req.session` (contrato de docs/contratos/README.md §7).
 * La sucursal de trabajo se reinicia a la sucursal asignada en cada inicio de sesión (6.10).
 */
export function datosDeSesion(usuario) {
  return {
    usuario: {
      id: usuario.id,
      usuario: usuario.usuario,
      nombre: usuario.nombre,
      rol: usuario.rol,
      sucursalId: usuario.sucursalId ?? null,
      debeCambiarContrasena: Boolean(usuario.contrasenaTemporal),
    },
    sucursalTrabajoId: usuario.sucursalId ?? null,
  };
}

/** Texto de P8 cuando la contraseña es temporal. */
export const TEXTO_CAMBIO_OBLIGATORIO = 'Por seguridad, crea una contraseña nueva para continuar.';
export const RUTA_CAMBIAR_CONTRASENA = '/cambiar-contrasena';
