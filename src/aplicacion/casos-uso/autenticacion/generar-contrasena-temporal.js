// Contraseña temporal (6.19). La usa Administración (09) en Empleados y Clientes
// (POST /usuarios/:usuario/contrasena-temporal y POST /empleados). Solo el admin.
// 8 caracteres alfanuméricos sin ambiguos (sin 0, O, 1, l, I); se guarda cifrada con
// contrasenaTemporal = true y se devuelve UNA sola vez (no se guarda en claro en ningún lado).
import { ErrorNoEncontrado } from '../../../dominio/errores.js';
import { exigir } from '../../../dominio/permisos.js';
import { CONTRASENAS, contrasenaTemporalDesdeBytes } from '../../../dominio/reglas-negocio/contrasenas.js';
import { obtenerCifrador } from './_cifrador.js';

/**
 * Bytes aleatorios sin sesgo de módulo: se descartan los valores ≥ múltiplo del alfabeto.
 * Usa Web Crypto (global en Node ≥ 20 y en el navegador), sin importar paquetes.
 * @param {(arreglo: Uint8Array) => Uint8Array} [aleatorio]
 */
export function bytesTemporales(aleatorio = (a) => globalThis.crypto.getRandomValues(a)) {
  const n = CONTRASENAS.alfabetoTemporal.length;
  const tope = 256 - (256 % n);
  const elegidos = [];
  while (elegidos.length < CONTRASENAS.longitudTemporal) {
    for (const b of aleatorio(new Uint8Array(16))) {
      if (b < tope && elegidos.length < CONTRASENAS.longitudTemporal) elegidos.push(b);
    }
  }
  return elegidos;
}

/** Nueva contraseña temporal en claro (8 caracteres del alfabeto sin ambiguos). */
export function crearContrasenaTemporal(aleatorio) {
  return contrasenaTemporalDesdeBytes(bytesTemporales(aleatorio));
}

/**
 * @param {object} contenedor
 * @param {object} contexto req.contexto del admin
 * @param {{ usuario: string } | { usuarioId: number }} datos cuenta a restablecer
 * @param {{ cifrador?: object, aleatorio?: Function }} [opciones]
 * @returns {Promise<{ usuario: string, nombre: string, rol: string, contrasenaTemporal: string }>}
 * @throws {ErrorSinPermiso} M-PERM-01 · {ErrorNoEncontrado}
 */
export async function generarContrasenaTemporal(contenedor, contexto, datos = {}, opciones = {}) {
  exigir(contexto?.rol, 'empleados.gestionar');
  const { usuarios } = contenedor.repos;
  const cuenta = datos.usuarioId !== undefined ? await usuarios.obtener(datos.usuarioId) : await usuarios.buscarPorUsuario(String(datos.usuario ?? ''));
  if (!cuenta) throw new ErrorNoEncontrado('M-GEN-09');
  // Clientes: "contraseña temporal de cliente" (clientes.gestionar); personal: empleados.gestionar.
  exigir(contexto.rol, cuenta.rol === 'cliente' ? 'clientes.gestionar' : 'empleados.gestionar');

  const contrasenaTemporal = crearContrasenaTemporal(opciones.aleatorio);
  await usuarios.actualizar(cuenta.id, {
    hashContrasena: await obtenerCifrador(opciones).cifrar(contrasenaTemporal),
    contrasenaTemporal: true,
  });
  return { usuario: cuenta.usuario, nombre: cuenta.nombre, rol: cuenta.rol, contrasenaTemporal };
}
