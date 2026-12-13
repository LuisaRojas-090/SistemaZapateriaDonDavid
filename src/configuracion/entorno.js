// Lee y valida las variables de entorno (.env). Único lugar que toca process.env.
import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODOS = ['simulado', 'postgres'];
let avisoSecreto = false;

function version() {
  try {
    return JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')).version;
  } catch {
    return '0.0.0';
  }
}

/**
 * @param {Record<string, string|undefined>} [env]
 * @returns {Readonly<{ raiz, puerto, nodeEnv, produccion, modoDatos, secretoSesion, contrasenaSemilla,
 *   whatsappGeneral, databaseUrl, rutaFotos, rutaDatos, rutaSemilla, version }>}
 */
export function leerEntorno(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const produccion = nodeEnv === 'production';
  const modoDatos = (env.MODO_DATOS || 'simulado').trim().toLowerCase();
  if (!MODOS.includes(modoDatos)) {
    throw new Error(`MODO_DATOS debe ser "simulado" o "postgres" (se recibió "${env.MODO_DATOS}").`);
  }
  let secretoSesion = env.SECRETO_SESION || '';
  if (!secretoSesion) {
    if (produccion) throw new Error('Falta SECRETO_SESION: es obligatorio en producción.');
    secretoSesion = crypto.randomBytes(32).toString('hex');
    if (!avisoSecreto && nodeEnv !== 'test') {
      avisoSecreto = true;
      console.warn('[entorno] SECRETO_SESION vacío: se generó uno temporal (las sesiones se pierden al reiniciar).');
    }
  }
  const puerto = Number(env.PUERTO || 3000);
  if (!Number.isInteger(puerto) || puerto <= 0) throw new Error(`PUERTO no es válido: ${env.PUERTO}`);
  const whatsappGeneral = String(env.WHATSAPP_GENERAL || '').replace(/\D/g, '');

  return Object.freeze({
    raiz: RAIZ,
    puerto,
    nodeEnv,
    produccion,
    modoDatos,
    secretoSesion,
    contrasenaSemilla: env.CONTRASENA_SEMILLA || '',
    whatsappGeneral,
    databaseUrl: env.DATABASE_URL || '',
    rutaFotos: path.resolve(RAIZ, env.RUTA_FOTOS || 'almacen/fotos'),
    rutaDatos: path.resolve(RAIZ, env.RUTA_DATOS || 'datos/simulado.json'),
    rutaSemilla: path.join(RAIZ, 'docs', 'datos-semilla.json'),
    version: version(),
  });
}
