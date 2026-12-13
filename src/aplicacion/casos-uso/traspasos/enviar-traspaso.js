// K5 · POST /api/v1/traspasos (F9, reglas 6.11, 6.18 y 6.21, M-TR-01…05).
//
// En UNA unidad de trabajo:
//   1. origen = sucursal de trabajo (encargado y vendedor) o la que elige el admin; destino activo y distinto
//   2. F9 con la existencia del origen (pares ≤ existencia) y los empleados del destino para "Para"
//   3. descuento atómico del origen (si otro se llevó los pares entre tanto → 409 M-TR-05)
//   4. traspaso T- consecutivo en "En tránsito" con quién lo envía (usuario, nombre, sucursal base, fecha)
//   5. movimiento `Traspaso` "Envío T-x: sale de O hacia D" con destino y quién recibe
import { MOTIVOS } from '../../../dominio/entidades/movimiento.js';
import { ErrorConflicto, ErrorNoEncontrado, ErrorSinPermiso, ErrorValidacion } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { exigir } from '../../../dominio/permisos.js';
import * as F9 from '../../../dominio/reglas-campos/traspaso.js';
import { firma } from '../../../dominio/reglas-negocio/traspasos.js';
import { registrarMovimiento } from '../../comun/bitacora.js';
import { siguienteFolio } from '../../comun/folios.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import { listarEmpleadosDeSucursal } from '../administracion/index.js';
import { exigirPersonal, mismo, representarTraspaso, vacio, validarNuevoEnvio } from './_comun.js';

/**
 * Origen del envío: el admin lo elige; para encargado y vendedor es su sucursal de trabajo (pedir otra → 403).
 * @returns {any} id de la sucursal origen (puede ser '' si el admin no eligió)
 */
export function origenDelEnvio(contexto, pedido) {
  if (contexto?.rol === 'admin') return pedido ?? '';
  const trabajo = contexto?.sucursalTrabajo?.id;
  if (vacio(trabajo)) throw new ErrorSinPermiso('M-PERM-01', { rol: contexto?.rol ?? null });
  const origenId = vacio(pedido) ? trabajo : pedido;
  exigir(contexto.rol, 'traspasos.enviar', { origenId, sucursalTrabajoId: trabajo });
  return origenId;
}

async function empleadosDe(contenedor, contexto, destinoId) {
  if (vacio(destinoId)) return [];
  try {
    return (await listarEmpleadosDeSucursal(contenedor, contexto, { sucursalId: destinoId })).empleados;
  } catch (error) {
    if (error instanceof ErrorNoEncontrado) return [];
    throw error;
  }
}

/**
 * Envía un traspaso.
 * @param {object} contenedor { repos, unidadDeTrabajo, reloj }
 * @param {object} contexto req.contexto (personal)
 * @param {{ origen?, destino, sku, talla, pares, paraUsuario?, nota? }} datos
 * @returns {Promise<{ traspaso: object }>} representación Traspaso (api.md §3)
 * @throws {ErrorSinPermiso} 403 cliente, o encargado/vendedor que pide otro origen
 * @throws {ErrorValidacion} 400 F9 (M-TR-01…05)
 * @throws {ErrorNoEncontrado} 404 SKU inexistente
 * @throws {ErrorConflicto} 409 M-TR-05 si la existencia cambió y ya no alcanza
 */
export async function enviarTraspaso(contenedor, contexto, datos = {}) {
  exigirPersonal(contexto);
  const origenId = origenDelEnvio(contexto, datos.origen);
  const empleadosDestino = await empleadosDe(contenedor, contexto, datos.destino);

  const folio = await ejecutar(contenedor, async (repos) => {
    // 1. Sucursales, modelo y existencia del origen
    const sucursales = await repos.sucursales.listar();
    const skuPedido = vacio(datos.sku) ? '' : String(datos.sku).trim().toUpperCase();
    const producto = skuPedido ? await repos.productos.obtener(skuPedido) : null;
    if (skuPedido && !producto) throw new ErrorNoEncontrado('Modelo no encontrado.');
    const talla = Number(datos.talla);
    const origenValido = sucursales.some((s) => mismo(s.id, origenId));
    const existenciaOrigen =
      producto && origenValido && Number.isInteger(talla) ? (await repos.existencias.obtener(producto.sku, origenId, talla))?.pares ?? null : null;

    // 2. F9 (todos los errores a la vez)
    const v = validarNuevoEnvio(
      F9,
      { origen: origenId, destino: datos.destino, sku: skuPedido, talla: datos.talla, pares: datos.pares, paraUsuario: datos.paraUsuario, nota: datos.nota },
      { sucursales, existenciaOrigen, empleadosDestino },
    );
    if (!v.valido) throw new ErrorValidacion(v.campos);
    const origen = sucursales.find((s) => mismo(s.id, v.valores.origen));
    const destino = sucursales.find((s) => mismo(s.id, v.valores.destino));
    const { pares, nota } = v.valores;
    const paraUsuarioId = vacio(v.valores.paraUsuario) ? null : v.valores.paraUsuario;
    const para = paraUsuarioId === null ? null : empleadosDestino.find((e) => mismo(e.id, paraUsuarioId));

    // 3. Descuento atómico del origen
    try {
      await repos.existencias.descontar(producto.sku, origen.id, v.valores.talla, pares);
    } catch (error) {
      if (!(error instanceof ErrorConflicto)) throw error;
      const n = error.datos?.disponibles ?? 0;
      throw new ErrorConflicto('M-TR-05', { n, sucursal: origen.nombre }, { pares: mensaje('M-TR-05', { n, sucursal: origen.nombre }) });
    }

    // 4. Traspaso en tránsito
    const ahora = contenedor.reloj.ahora();
    const nuevo = await siguienteFolio(repos, 'T');
    await repos.traspasos.crear({
      folio: nuevo,
      origenId: origen.id,
      destinoId: destino.id,
      sku: producto.sku,
      nombre: producto.nombre,
      talla: v.valores.talla,
      pares,
      nota: nota ?? '',
      paraUsuarioId,
      estado: 'En tránsito',
      envio: firma(contexto.usuario, contexto.usuario.sucursalBase, ahora),
      recepcion: null,
      cancelacion: null,
    });

    // 5. Bitácora (6.21)
    await registrarMovimiento(repos, contexto.usuario, {
      tipo: 'Traspaso',
      sucursalId: origen.id,
      destinoId: destino.id,
      recibe: para?.nombre ?? '',
      sku: producto.sku,
      nombreProducto: producto.nombre,
      talla: v.valores.talla,
      pares,
      motivo: MOTIVOS.envioTraspaso(nuevo, origen.nombre, destino.nombre),
      fecha: ahora,
    });
    return nuevo;
  });

  return { traspaso: await representarTraspaso(contenedor.repos, folio, contexto) };
}
