// Regla 6.19: políticas de contraseñas (el cifrado lo hace src/seguridad/contrasenas.js).

export const CONTRASENAS = Object.freeze({
  longitudMinima: 6,
  longitudMaxima: 72, // límite de bcrypt
  longitudTemporal: 8,
  costoBcrypt: 12,
  /** Alfabeto de las temporales: alfanumérico sin caracteres confusos (0/O, 1/l/I). */
  alfabetoTemporal: 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789',
});

export function longitudValida(contrasena) {
  const n = String(contrasena ?? '').length;
  return n >= CONTRASENAS.longitudMinima && n <= CONTRASENAS.longitudMaxima;
}

/** Una temporal tiene 8 caracteres alfanuméricos. */
export function esContrasenaTemporalValida(contrasena) {
  return typeof contrasena === 'string' && /^[A-Za-z0-9]{8}$/.test(contrasena);
}

/**
 * Arma una temporal a partir de bytes aleatorios (la fuente de aleatoriedad la pone quien llama:
 * `crypto.getRandomValues` en el navegador o `crypto.randomBytes` en el servidor).
 * @param {ArrayLike<number>} bytes al menos 8 valores 0–255
 */
export function contrasenaTemporalDesdeBytes(bytes) {
  const alfabeto = CONTRASENAS.alfabetoTemporal;
  let resultado = '';
  for (let i = 0; i < CONTRASENAS.longitudTemporal; i += 1) resultado += alfabeto[bytes[i] % alfabeto.length];
  return resultado;
}
