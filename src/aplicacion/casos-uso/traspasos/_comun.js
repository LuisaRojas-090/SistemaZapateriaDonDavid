// Piezas comunes de los casos de uso de Traspasos (agente 11).
// Representación `Traspaso` de docs/contratos/api.md §3: §5 completo + origen, destino (nombres), para (nombre o
// null), color (7.2), puedeRecibir y puedeCancelar (4.2 con la sucursal de trabajo de quien consulta).
import { COLORES_ESTADO_TRASPASO } from '../../../dominio/entidades/traspaso.js';
import { ErrorConflicto, ErrorNoEncontrado, ErrorSinPermiso } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { puedeCancelar, puedeRecibir } from '../../../dominio/reglas-negocio/traspasos.js';

export const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);
export const vacio = (v) => v === undefined || v === null || String(v).trim() === '';

/**
 * F9 con el texto de la §10 para "pares > existencia": la regla `pares.maximo` de F9 responde antes con el
 * genérico "Debe ser un número entre 1 y N." (M-GEN-07) y tapa M-TR-05. Aquí se sustituye por
 * "Solo hay {n} par(es) de esa talla en {sucursal}." (observación para 02 en el reporte de 11; el navegador
 * hace lo mismo en /js/traspasos/traspasos.js).
 */
export function validarNuevoEnvio(F9, datos, contexto) {
  const v = F9.validar(datos, contexto);
  const n = contexto.existenciaOrigen;
  const pares = Number(datos.pares);
  if (v.campos.pares && Number.isInteger(pares) && Number.isInteger(n) && n >= 1 && pares > n) {
    const origen = contexto.sucursales.find((s) => mismo(s.id, datos.origen));
    const texto = mensaje('M-TR-05', { n, sucursal: origen?.nombre ?? '' });
    const campos = { ...v.campos, pares: texto };
    return { ...v, campos, errores: v.errores.map((e) => (e === v.campos.pares ? texto : e)) };
  }
  return v;
}

/** Solo el personal opera traspasos (cliente o sin sesión → 403). */
export function exigirPersonal(contexto) {
  if (!contexto?.esPersonal || !contexto.usuario) throw new ErrorSinPermiso('M-PERM-01', { rol: contexto?.rol ?? null });
}

/**
 * Traspaso (§5) → representación de la API.
 * @param {object} traspaso
 * @param {{ sucursales?: object[], usuarios?: object[], contexto?: object }} aux
 */
export function aTraspaso(traspaso, { sucursales = [], usuarios = [], contexto = null } = {}) {
  const nombreSucursal = (id) => sucursales.find((s) => mismo(s.id, id))?.nombre ?? '';
  const para = traspaso.paraUsuarioId === null ? null : usuarios.find((u) => mismo(u.id, traspaso.paraUsuarioId))?.nombre ?? null;
  const usuario = contexto?.usuario ?? null;
  const trabajo = contexto?.sucursalTrabajo ?? null;
  return {
    ...traspaso,
    envio: traspaso.envio ? { ...traspaso.envio } : null,
    recepcion: traspaso.recepcion ? { ...traspaso.recepcion } : null,
    cancelacion: traspaso.cancelacion ? { ...traspaso.cancelacion } : null,
    origen: nombreSucursal(traspaso.origenId),
    destino: nombreSucursal(traspaso.destinoId),
    para,
    color: COLORES_ESTADO_TRASPASO[traspaso.estado] ?? 'gris',
    puedeRecibir: puedeRecibir(traspaso, usuario, trabajo),
    puedeCancelar: puedeCancelar(traspaso, usuario, trabajo),
  };
}

/** Lee un traspaso por folio (repos de la unidad de trabajo o del contenedor). @throws {ErrorNoEncontrado} */
export async function obtenerTraspaso(repos, folio) {
  const clave = String(folio ?? '').trim().toUpperCase();
  const traspaso = clave ? await repos.traspasos.obtener(clave) : null;
  if (!traspaso) throw new ErrorNoEncontrado('Traspaso no encontrado.');
  return traspaso;
}

/** Lee el traspaso y lo representa para quien consulta. */
export async function representarTraspaso(repos, folio, contexto) {
  const traspaso = await obtenerTraspaso(repos, folio);
  const [sucursales, para] = await Promise.all([
    repos.sucursales.listar(),
    traspaso.paraUsuarioId === null ? null : repos.usuarios.obtener(traspaso.paraUsuarioId),
  ]);
  return aTraspaso(traspaso, { sucursales, usuarios: para ? [para] : [], contexto });
}

/**
 * Un traspaso que ya cambió de estado responde 409 con "Este traspaso ya fue <estado>." (agente 11).
 * @throws {ErrorConflicto}
 */
export function exigirEnTransito(traspaso) {
  if (traspaso.estado === 'En tránsito') return;
  throw new ErrorConflicto(`Este traspaso ya fue ${traspaso.estado.toLowerCase()}.`, { estado: traspaso.estado, folio: traspaso.folio });
}
