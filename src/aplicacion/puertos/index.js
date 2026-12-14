// Puertos de datos: contratos que implementan la infraestructura simulada y la de PostgreSQL.
// Las pruebas de contrato (pruebas/contratos/) verifican cada implementación.
import { METODOS as sucursales } from './repositorio-sucursales.js';
import { METODOS as usuarios } from './repositorio-usuarios.js';
import { METODOS as clientes } from './repositorio-clientes.js';
import { METODOS as productos } from './repositorio-productos.js';
import { METODOS as existencias } from './repositorio-existencias.js';
import { METODOS as ventas } from './repositorio-ventas.js';
import { METODOS as anticipos } from './repositorio-anticipos.js';
import { METODOS as apartados } from './repositorio-apartados.js';
import { METODOS as traspasos } from './repositorio-traspasos.js';
import { METODOS as movimientos } from './repositorio-movimientos.js';
import { METODOS as operaciones } from './repositorio-operaciones.js';
import { METODOS as folios } from './repositorio-folios.js';
import { METODOS as informes } from './repositorio-informes.js';
import { METODOS as sesiones } from './repositorio-sesiones.js';
import { METODOS as almacenFotos } from './almacen-fotos.js';
import { METODOS as unidadDeTrabajo } from './unidad-de-trabajo.js';

/**
 * @typedef {Object} Repositorios
 * @property {import('./repositorio-sucursales.js').RepositorioSucursales} sucursales
 * @property {import('./repositorio-usuarios.js').RepositorioUsuarios} usuarios
 * @property {import('./repositorio-clientes.js').RepositorioClientes} clientes
 * @property {import('./repositorio-productos.js').RepositorioProductos} productos
 * @property {import('./repositorio-existencias.js').RepositorioExistencias} existencias
 * @property {import('./repositorio-ventas.js').RepositorioVentas} ventas
 * @property {import('./repositorio-anticipos.js').RepositorioAnticipos} anticipos
 * @property {import('./repositorio-apartados.js').RepositorioApartados} apartados
 * @property {import('./repositorio-traspasos.js').RepositorioTraspasos} traspasos
 * @property {import('./repositorio-movimientos.js').RepositorioMovimientos} movimientos
 * @property {import('./repositorio-operaciones.js').RepositorioOperaciones} operaciones
 * @property {import('./repositorio-folios.js').RepositorioFolios} folios
 * @property {import('./repositorio-informes.js').RepositorioInformes} informes
 * @property {import('./repositorio-sesiones.js').RepositorioSesiones} sesiones
 */

/**
 * Lo que entrega el punto único de datos (src/configuracion/contenedor.js).
 * @typedef {Object} Contenedor
 * @property {Repositorios} repos
 * @property {import('./unidad-de-trabajo.js').UnidadDeTrabajo} unidadDeTrabajo
 * @property {import('./almacen-fotos.js').AlmacenFotos} almacenFotos
 * @property {{ ahora: () => Date }} reloj
 * @property {object|null} almacenSesiones store de express-session (null en el modo simulado)
 * @property {object|null} [almacenLimites] store de express-rate-limit (null en el modo simulado; SC-08)
 * @property {'simulado'|'postgres'} modo
 * @property {() => Promise<boolean>} [verificarConexion]
 * @property {() => Promise<void>} [cerrar]
 */

export const METODOS_POR_REPOSITORIO = Object.freeze({
  sucursales,
  usuarios,
  clientes,
  productos,
  existencias,
  ventas,
  anticipos,
  apartados,
  traspasos,
  movimientos,
  operaciones,
  folios,
  informes,
  sesiones,
});

export const METODOS_ALMACEN_FOTOS = almacenFotos;
export const METODOS_UNIDAD_DE_TRABAJO = unidadDeTrabajo;

/**
 * Lista lo que le falta a una implementación (vacío = completa).
 * @returns {string[]} p. ej. ['repos.ventas.listar']
 */
export function faltantes({ repos, unidadDeTrabajo: uow, almacenFotos: fotos } = {}) {
  const lista = [];
  for (const [repo, metodos] of Object.entries(METODOS_POR_REPOSITORIO)) {
    for (const m of metodos) if (typeof repos?.[repo]?.[m] !== 'function') lista.push(`repos.${repo}.${m}`);
  }
  for (const m of almacenFotos) if (typeof fotos?.[m] !== 'function') lista.push(`almacenFotos.${m}`);
  for (const m of unidadDeTrabajo) if (typeof uow?.[m] !== 'function') lista.push(`unidadDeTrabajo.${m}`);
  return lista;
}
