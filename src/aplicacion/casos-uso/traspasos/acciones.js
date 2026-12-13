// K5 · POST /api/v1/traspasos/:folio/recepcion y /cancelacion (reglas 6.11 y 6.21, tabla 4.2).
//
// Orden de las respuestas: 404 (folio) → 403 (4.2: admin, o la sucursal de trabajo es el destino / el origen)
// → 409 (el traspaso ya no está en tránsito: "Este traspaso ya fue <estado>.").
// La lectura, la verificación del estado y el cambio ocurren en la MISMA unidad de trabajo: dos recepciones
// simultáneas del mismo folio no pueden sumar dos veces.
import { MOTIVOS } from '../../../dominio/entidades/movimiento.js';
import { exigir } from '../../../dominio/permisos.js';
import { firma } from '../../../dominio/reglas-negocio/traspasos.js';
import { registrarMovimiento } from '../../comun/bitacora.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import { exigirEnTransito, exigirPersonal, mismo, obtenerTraspaso, representarTraspaso } from './_comun.js';

const nombreDe = (sucursales, id) => sucursales.find((s) => mismo(s.id, id))?.nombre ?? '';

/**
 * Confirma la recepción: suma los pares al destino (crea la fila de existencia si esa talla no existía allá),
 * guarda quién recibió y cuándo, y registra "Recepción T-x: llegó a D desde O".
 * @param {object} contenedor
 * @param {object} contexto req.contexto
 * @param {string} folio T-000001
 * @returns {Promise<{ traspaso: object }>}
 * @throws {ErrorNoEncontrado} 404 · {ErrorSinPermiso} 403 · {ErrorConflicto} 409
 */
export async function recibirTraspaso(contenedor, contexto, folio) {
  exigirPersonal(contexto);
  const clave = await ejecutar(contenedor, async (repos) => {
    const t = await obtenerTraspaso(repos, folio);
    exigir(contexto.rol, 'traspasos.recibir', { destinoId: t.destinoId, sucursalTrabajoId: contexto.sucursalTrabajo?.id });
    exigirEnTransito(t);
    const ahora = contenedor.reloj.ahora();
    await repos.existencias.sumar(t.sku, t.destinoId, t.talla, t.pares);
    await repos.traspasos.actualizar(t.folio, { estado: 'Recibido', recepcion: firma(contexto.usuario, contexto.usuario.sucursalBase, ahora) });
    const sucursales = await repos.sucursales.listar();
    await registrarMovimiento(repos, contexto.usuario, {
      tipo: 'Traspaso',
      sucursalId: t.origenId,
      destinoId: t.destinoId,
      recibe: contexto.usuario.nombre,
      sku: t.sku,
      nombreProducto: t.nombre,
      talla: t.talla,
      pares: t.pares,
      motivo: MOTIVOS.recepcionTraspaso(t.folio, nombreDe(sucursales, t.destinoId), nombreDe(sucursales, t.origenId)),
      fecha: ahora,
    });
    return t.folio;
  });
  return { traspaso: await representarTraspaso(contenedor.repos, clave, contexto) };
}

/**
 * Cancela el envío: los pares regresan al origen, se guarda quién canceló y se registra
 * "Cancelación T-x: regresan a O".
 * @returns {Promise<{ traspaso: object }>}
 * @throws {ErrorNoEncontrado} 404 · {ErrorSinPermiso} 403 · {ErrorConflicto} 409
 */
export async function cancelarTraspaso(contenedor, contexto, folio) {
  exigirPersonal(contexto);
  const clave = await ejecutar(contenedor, async (repos) => {
    const t = await obtenerTraspaso(repos, folio);
    exigir(contexto.rol, 'traspasos.cancelar', { origenId: t.origenId, sucursalTrabajoId: contexto.sucursalTrabajo?.id });
    exigirEnTransito(t);
    const ahora = contenedor.reloj.ahora();
    await repos.existencias.sumar(t.sku, t.origenId, t.talla, t.pares);
    await repos.traspasos.actualizar(t.folio, { estado: 'Cancelado', cancelacion: firma(contexto.usuario, contexto.usuario.sucursalBase, ahora) });
    const sucursales = await repos.sucursales.listar();
    await registrarMovimiento(repos, contexto.usuario, {
      tipo: 'Traspaso',
      sucursalId: t.origenId,
      destinoId: t.destinoId,
      recibe: '',
      sku: t.sku,
      nombreProducto: t.nombre,
      talla: t.talla,
      pares: t.pares,
      motivo: MOTIVOS.cancelacionTraspaso(t.folio, nombreDe(sucursales, t.origenId)),
      fecha: ahora,
    });
    return t.folio;
  });
  return { traspaso: await representarTraspaso(contenedor.repos, clave, contexto) };
}
