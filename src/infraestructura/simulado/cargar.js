// Carga datos/simulado.json (normalizando cada entidad) o lo crea desde la semilla.
import fs from 'node:fs';
import * as E from '../../dominio/entidades/index.js';
import { estadoVacio, escribirAtomico } from './almacen.js';
import { estadoDesdeSemilla } from './semilla.js';

const NORMALIZADORES = {
  sucursales: E.normalizarSucursal,
  usuarios: E.normalizarUsuario,
  clientes: E.normalizarCliente,
  productos: E.normalizarProducto,
  existencias: E.normalizarExistencia,
  ventas: E.normalizarVenta,
  anticipos: E.normalizarAnticipo,
  apartados: E.normalizarApartado,
  traspasos: E.normalizarTraspaso,
  movimientos: E.normalizarMovimiento,
  operaciones: E.normalizarOperacionSincronizada,
};

/** Normaliza (y congela) un estado leído de JSON. */
export function normalizarEstado(crudo) {
  const base = estadoVacio();
  const estado = {
    ...base,
    version: crudo.version ?? 1,
    folios: { ...base.folios, ...(crudo.folios ?? {}) },
    secuencias: { ...base.secuencias, ...(crudo.secuencias ?? {}) },
  };
  for (const [coleccion, normalizar] of Object.entries(NORMALIZADORES)) {
    estado[coleccion] = (crudo[coleccion] ?? []).map((x) => normalizar(x));
  }
  return estado;
}

export function leerSemilla(rutaSemilla) {
  return JSON.parse(fs.readFileSync(rutaSemilla, 'utf8'));
}

/**
 * @param {{ rutaDatos: string|null, rutaSemilla: string, hashSemilla: () => Promise<string>, ahora?: Date }} opciones
 * @returns {Promise<{ estado: object, creado: boolean }>}
 */
export async function cargarOCrearEstado({ rutaDatos, rutaSemilla, hashSemilla, ahora = new Date() }) {
  if (rutaDatos && fs.existsSync(rutaDatos)) {
    return { estado: normalizarEstado(JSON.parse(fs.readFileSync(rutaDatos, 'utf8'))), creado: false };
  }
  const estado = estadoDesdeSemilla(leerSemilla(rutaSemilla), { hashContrasena: await hashSemilla(), ahora });
  if (rutaDatos) escribirAtomico(rutaDatos, JSON.stringify(estado, null, 2));
  return { estado: normalizarEstado(JSON.parse(JSON.stringify(estado))), creado: true };
}
