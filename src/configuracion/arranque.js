// Arranque seguro (agente backend/09): validación del entorno y apagado ordenado.
// Lo usa src/servidor.js (propuesta en docs/reportes/backend-09-integracion.md §3). No lee process.env:
// recibe el objeto de leerEntorno() (entorno.js sigue siendo el único lugar que toca process.env).

export const LONGITUD_MINIMA_SECRETO = 32;
export const ESPERA_APAGADO_MS = 10000;

const esOrigen = (texto) => {
  try {
    const u = new URL(texto);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.origin === texto.replace(/\/+$/, '');
  } catch {
    return false;
  }
};

/**
 * Revisa el entorno ya leído. No lanza: devuelve la lista de errores (el servidor no debe arrancar)
 * y de avisos (arranca, pero conviene corregir).
 * @param {object} entorno resultado de leerEntorno()
 * @returns {{ errores: string[], avisos: string[] }}
 */
export function validarEntorno(entorno) {
  const errores = [];
  const avisos = [];
  if (String(entorno.secretoSesion ?? '').length < LONGITUD_MINIMA_SECRETO) {
    errores.push(
      `SECRETO_SESION debe tener al menos ${LONGITUD_MINIMA_SECRETO} caracteres. Genera uno con: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`,
    );
  }
  if (entorno.modoDatos === 'postgres') {
    if (!entorno.databaseUrl) {
      errores.push('Falta DATABASE_URL: es obligatoria con MODO_DATOS=postgres (postgres://usuario:clave@host:5432/base).');
    } else if (!/^postgres(ql)?:\/\/.+/.test(entorno.databaseUrl)) {
      errores.push('DATABASE_URL no es válida: debe empezar con postgres:// o postgresql://.');
    }
  }
  for (const origen of entorno.origenesPermitidos ?? []) {
    if (!esOrigen(origen)) errores.push(`ORIGENES_PERMITIDOS tiene un valor inválido: "${origen}" (usa esquema://host[:puerto], sin ruta).`);
  }
  if (entorno.limiteApiPorMinuto !== undefined && !(Number.isInteger(entorno.limiteApiPorMinuto) && entorno.limiteApiPorMinuto > 0)) {
    errores.push(`LIMITE_API_POR_MINUTO debe ser un entero positivo (se recibió "${entorno.limiteApiPorMinuto}").`);
  }
  if (entorno.produccion && entorno.contrasenaSemilla) {
    avisos.push('CONTRASENA_SEMILLA solo se usa para sembrar la base (npm run db:sembrar); quítala del entorno de producción.');
  }
  return { errores, avisos };
}

/**
 * Valida y lanza un único error con todos los problemas (servidor.js lo muestra y sale con 1).
 * @param {object} entorno
 * @param {{ warn: (texto: string) => void }} [registro]
 */
export function exigirEntornoValido(entorno, registro = console) {
  const { errores, avisos } = validarEntorno(entorno);
  avisos.forEach((a) => registro.warn(`[entorno] ${a}`));
  if (errores.length) {
    throw new Error(`configuración inválida:\n  - ${errores.join('\n  - ')}`);
  }
}

/**
 * Apagado ordenado. `apagar(senal)`:
 *   1. deja de aceptar conexiones (`servidor.close`) y cierra las conexiones keep-alive ociosas;
 *   2. detiene las tareas programadas (no se lanzan más; una en curso termina);
 *   3. espera hasta `esperaMaximaMs` a que terminen las peticiones en curso;
 *   4. cierra el pool (`contenedor.cerrar()`) y sale con 0; si se agota la espera, corta y sale con 1.
 * Es idempotente: una segunda señal no repite el proceso.
 * @param {{ servidor: import('node:http').Server, tareas?: { detener: () => void }, contenedor?: { cerrar?: () => Promise<void> },
 *   esperaMaximaMs?: number, salir?: (codigo: number) => void, registro?: Pick<Console, 'log'|'error'> }} opciones
 * @returns {{ apagar: (senal?: string) => Promise<number>, cerrando: () => boolean }}
 */
export function crearApagadoOrdenado({ servidor, tareas, contenedor, esperaMaximaMs = ESPERA_APAGADO_MS, salir = (c) => process.exit(c), registro = console }) {
  let enCurso = null;

  async function proceso(senal) {
    registro.log(`${senal}: dejando de aceptar peticiones; espero hasta ${esperaMaximaMs / 1000} s a las que están en curso…`);
    const cerrado = new Promise((resolver) => servidor.close((error) => resolver(error ?? null)));
    servidor.closeIdleConnections?.();
    try {
      tareas?.detener?.();
    } catch (error) {
      registro.error('[apagado] no se pudieron detener las tareas:', error);
    }

    let temporizador;
    const agotado = new Promise((resolver) => {
      temporizador = setTimeout(() => resolver('agotado'), esperaMaximaMs);
      temporizador.unref?.();
    });
    const resultado = await Promise.race([cerrado.then(() => 'cerrado'), agotado]);
    clearTimeout(temporizador);
    let codigo = 0;
    if (resultado === 'agotado') {
      registro.error(`[apagado] quedaban peticiones después de ${esperaMaximaMs / 1000} s: se cortan.`);
      servidor.closeAllConnections?.();
      codigo = 1;
    }
    try {
      await contenedor?.cerrar?.();
    } catch (error) {
      registro.error('[apagado] error al cerrar la conexión con la base:', error);
      codigo = 1;
    }
    registro.log(`${senal}: servidor detenido.`);
    salir(codigo);
    return codigo;
  }

  return {
    apagar: (senal = 'SIGTERM') => (enCurso ??= proceso(senal)),
    cerrando: () => enCurso !== null,
  };
}
