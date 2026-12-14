// Cifrado de contraseñas con bcrypt (regla 6.19). Lo usan los casos de uso de autenticación
// a través del "cifrador" (ver src/aplicacion/casos-uso/autenticacion/_cifrador.js).
//
// comparar(texto, null) compara igual contra un hash fijo del mismo costo, para que el tiempo
// de respuesta no revele si el usuario existe.
import bcrypt from 'bcrypt';
import { CONTRASENAS } from '../dominio/reglas-negocio/contrasenas.js';

/**
 * @param {{ costo?: number }} [opciones] costo de bcrypt (12 en la aplicación; las pruebas usan 4)
 * @returns {{ costo: number, cifrar: (texto: string) => Promise<string>, comparar: (texto: string, hash: string|null|undefined) => Promise<boolean>, hashFijo: () => Promise<string> }}
 */
export function crearCifrador({ costo = CONTRASENAS.costoBcrypt } = {}) {
  let hashFijo = null;
  const obtenerHashFijo = () => {
    hashFijo ??= bcrypt.hash(`dd-sin-usuario-${Math.random()}`, costo);
    return hashFijo;
  };

  return Object.freeze({
    costo,
    async cifrar(texto) {
      return bcrypt.hash(String(texto), costo);
    },
    async comparar(texto, hash) {
      const valido = typeof hash === 'string' && hash.startsWith('$2');
      const resultado = await bcrypt.compare(String(texto ?? ''), valido ? hash : await obtenerHashFijo());
      return valido && resultado;
    },
    /** Solo lectura: el hash fijo contra el que compara `comparar` cuando no hay hash (mismo costo). */
    hashFijo() {
      return obtenerHashFijo();
    },
  });
}

const porOmision = crearCifrador();

/** bcrypt con costo 12. */
export const cifrar = (texto) => porOmision.cifrar(texto);

/** `true` si `texto` corresponde a `hash`. Con `hash` vacío compara contra un hash fijo y devuelve `false`. */
export const comparar = (texto, hash) => porOmision.comparar(texto, hash);

export const cifradorPorOmision = porOmision;
