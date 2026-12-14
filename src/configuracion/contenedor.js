// PUNTO ÚNICO DE DATOS. Lee MODO_DATOS y entrega a toda la aplicación el mismo objeto:
//   { repos, unidadDeTrabajo, almacenFotos, reloj, almacenSesiones, almacenLimites, modo, verificarConexion, cerrar }
// Ninguna pantalla, ruta ni caso de uso importa repositorios directamente.
// Cambiar de simulado a PostgreSQL = cambiar MODO_DATOS (ver docs/contratos/README.md).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { leerEntorno } from './entorno.js';
import { reloj as relojDelSistema } from '../aplicacion/comun/reloj.js';
import { faltantes } from '../aplicacion/puertos/index.js';
import { crearTareaVencimientos } from '../infraestructura/tareas/vencimientos.js';
import { crearTareaLimpiezaOperaciones } from '../infraestructura/tareas/limpieza-operaciones.js';

let instancia = null;

async function cargarInfraestructura(entorno, opciones) {
  if (entorno.modoDatos === 'simulado') {
    const { crearInfraestructura } = await import('../infraestructura/simulado/index.js');
    return crearInfraestructura({
      rutaDatos: opciones.rutaDatos === undefined ? entorno.rutaDatos : opciones.rutaDatos,
      rutaSemilla: entorno.rutaSemilla,
      rutaFotos: entorno.rutaFotos,
      contrasenaSemilla: entorno.contrasenaSemilla,
      costoBcrypt: opciones.costoBcrypt,
      estadoInicial: opciones.estadoInicial,
    });
  }
  const archivo = path.join(entorno.raiz, 'src', 'infraestructura', 'postgres', 'index.js');
  if (!fs.existsSync(archivo)) {
    throw new Error('MODO_DATOS=postgres, pero aún no existe src/infraestructura/postgres/index.js (lo crea el backend).');
  }
  const modulo = await import(pathToFileURL(archivo).href);
  if (typeof modulo.crearInfraestructura !== 'function') {
    throw new Error('src/infraestructura/postgres/index.js debe exportar crearInfraestructura(config).');
  }
  return modulo.crearInfraestructura({
    databaseUrl: entorno.databaseUrl,
    rutaFotos: entorno.rutaFotos,
    rutaSemilla: entorno.rutaSemilla,
    contrasenaSemilla: entorno.contrasenaSemilla,
    entorno,
  });
}

/**
 * Crea un contenedor nuevo (las pruebas lo usan con `{ rutaDatos: null, costoBcrypt: 4 }`).
 * @param {ReturnType<typeof leerEntorno>} [entorno]
 * @param {{ rutaDatos?: string|null, costoBcrypt?: number, estadoInicial?: object, reloj?: object }} [opciones]
 * @returns {Promise<import('../aplicacion/puertos/index.js').Contenedor>}
 */
export async function crearContenedor(entorno = leerEntorno(), opciones = {}) {
  const infra = await cargarInfraestructura(entorno, opciones);
  const sinImplementar = faltantes(infra);
  if (sinImplementar.length) {
    throw new Error(`La infraestructura "${entorno.modoDatos}" no implementa: ${sinImplementar.join(', ')}`);
  }
  return Object.freeze({
    repos: infra.repos,
    unidadDeTrabajo: infra.unidadDeTrabajo,
    almacenFotos: infra.almacenFotos,
    reloj: opciones.reloj ?? infra.reloj ?? relojDelSistema,
    almacenSesiones: infra.almacenSesiones ?? null,
    // Store de express-rate-limit (PostgreSQL, backend/04; SC-08). null = memoria (modo simulado).
    almacenLimites: infra.almacenLimites ?? null,
    modo: infra.modo ?? entorno.modoDatos,
    // Ejecutores de tareas programadas (backend/06). PostgreSQL agrega exclusión entre instancias;
    // el simulado (un solo proceso) solo ejecuta y registra.
    tareas: infra.tareas ?? Object.freeze({ vencimientos: crearTareaVencimientos(), limpiezaOperaciones: crearTareaLimpiezaOperaciones() }),
    verificarConexion: infra.verificarConexion ?? (async () => true),
    cerrar: infra.cerrar ?? (async () => {}),
  });
}

/** Contenedor único de la aplicación (se crea la primera vez). */
export function obtenerContenedor() {
  instancia ??= crearContenedor().catch((error) => {
    instancia = null;
    throw error;
  });
  return instancia;
}

/** Solo pruebas: fija o limpia el contenedor único. */
export function fijarContenedor(contenedor) {
  instancia = contenedor ? Promise.resolve(contenedor) : null;
}
