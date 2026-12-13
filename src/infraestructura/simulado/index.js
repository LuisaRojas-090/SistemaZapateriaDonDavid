// Infraestructura del modo simulado. Exporta la misma forma que exportará
// src/infraestructura/postgres/index.js: crearInfraestructura(config) →
// { repos, unidadDeTrabajo, almacenFotos, almacenSesiones, modo, verificarConexion, cerrar }.
import bcrypt from 'bcrypt';
import { AlmacenSimulado } from './almacen.js';
import { cargarOCrearEstado, normalizarEstado } from './cargar.js';
import { crearAlmacenFotos } from './almacen-fotos.js';
import { crearUnidadDeTrabajo } from './unidad-de-trabajo.js';
import { crearRepositorioSucursales } from './repositorios/sucursales.js';
import { crearRepositorioUsuarios } from './repositorios/usuarios.js';
import { crearRepositorioClientes } from './repositorios/clientes.js';
import { crearRepositorioProductos } from './repositorios/productos.js';
import { crearRepositorioExistencias } from './repositorios/existencias.js';
import { crearRepositorioVentas } from './repositorios/ventas.js';
import { crearRepositorioAnticipos } from './repositorios/anticipos.js';
import { crearRepositorioApartados } from './repositorios/apartados.js';
import { crearRepositorioTraspasos } from './repositorios/traspasos.js';
import { crearRepositorioMovimientos } from './repositorios/movimientos.js';
import { crearRepositorioOperaciones } from './repositorios/operaciones.js';
import { crearRepositorioFolios } from './repositorios/folios.js';
import { crearRepositorioInformes } from './repositorios/informes.js';
import { crearRepositorioSesiones } from './repositorios/sesiones.js';
import { CONTRASENAS } from '../../dominio/reglas-negocio/contrasenas.js';

export function crearRepositorios(almacen) {
  return Object.freeze({
    sucursales: crearRepositorioSucursales(almacen),
    usuarios: crearRepositorioUsuarios(almacen),
    clientes: crearRepositorioClientes(almacen),
    productos: crearRepositorioProductos(almacen),
    existencias: crearRepositorioExistencias(almacen),
    ventas: crearRepositorioVentas(almacen),
    anticipos: crearRepositorioAnticipos(almacen),
    apartados: crearRepositorioApartados(almacen),
    traspasos: crearRepositorioTraspasos(almacen),
    movimientos: crearRepositorioMovimientos(almacen),
    operaciones: crearRepositorioOperaciones(almacen),
    folios: crearRepositorioFolios(almacen),
    informes: crearRepositorioInformes(almacen),
    sesiones: crearRepositorioSesiones(almacen),
  });
}

/**
 * @param {{ rutaDatos: string|null, rutaSemilla: string, rutaFotos: string, contrasenaSemilla?: string,
 *           costoBcrypt?: number, estadoInicial?: object }} config
 *   rutaDatos null = solo memoria (pruebas). estadoInicial evita leer archivos (pruebas).
 */
export async function crearInfraestructura(config) {
  const { rutaDatos = null, rutaSemilla, rutaFotos, contrasenaSemilla, costoBcrypt = CONTRASENAS.costoBcrypt, estadoInicial } = config;
  let estado;
  if (estadoInicial) {
    estado = normalizarEstado(JSON.parse(JSON.stringify(estadoInicial)));
  } else {
    const hashSemilla = async () => {
      if (!contrasenaSemilla) {
        throw new Error('Falta CONTRASENA_SEMILLA en el archivo .env: es la contraseña inicial de las cuentas semilla.');
      }
      return bcrypt.hash(contrasenaSemilla, costoBcrypt);
    };
    ({ estado } = await cargarOCrearEstado({ rutaDatos, rutaSemilla, hashSemilla }));
  }
  const almacen = new AlmacenSimulado({ estado, ruta: rutaDatos });
  const repos = crearRepositorios(almacen);
  return {
    repos,
    unidadDeTrabajo: crearUnidadDeTrabajo(almacen, repos),
    almacenFotos: crearAlmacenFotos({ rutaFotos }),
    almacenSesiones: null,
    modo: 'simulado',
    async verificarConexion() {
      return true;
    },
    async cerrar() {},
  };
}
