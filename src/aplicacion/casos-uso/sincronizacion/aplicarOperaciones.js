// §12 · POST /api/v1/sincronizacion (api.md §4.9): aplica la cola de operaciones hechas sin conexión.
//
// Para cada operación, EN ORDEN:
//   1. forma: tipo del contrato, idOperacion UUID, datos objeto        → rechazada `validacion` (no se guarda)
//   2. identidad: `usuario` debe ser el de la sesión                   → rechazada `sin_permiso` (no se guarda)
//   3. idempotencia: si el idOperacion ya está en `repos.operaciones`, se devuelve el resultado guardado
//      (si lo registró otro usuario → rechazada `sin_permiso`, sin revelar nada)
//   4. si es nueva, el MISMO caso de uso que la ruta normal (registrarVenta, confirmarApartado, registrarAnticipo,
//      entregarApartado, extenderPlazo, cancelarApartado). Cada uno corre en SU unidad de trabajo idempotente
//      (`ejecutarIdempotente`) y guarda "aplicada" o "rechazada". Aquí NO se anida otra unidad.
// Un error en una operación no detiene a las siguientes.
import { TIPOS_OPERACION, esIdOperacionValido } from '../../../dominio/entidades/operacion-sincronizada.js';
import { ErrorSinPermiso, ErrorValidacion, esErrorNegocio } from '../../../dominio/errores.js';
import { registrarVenta } from '../punto-de-venta/index.js';
import {
  cancelarApartado,
  confirmarApartado,
  entregarApartado,
  extenderPlazo,
  registrarAnticipo,
} from '../apartados/index.js';

/** Máximo de operaciones por petición (el sincronizador del navegador envía lotes de hasta 50). */
export const MAXIMO_POR_LOTE = 50;

export const TEXTOS_SINCRONIZACION = Object.freeze({
  sinOperaciones: 'Envía la lista de operaciones a sincronizar.',
  loteGrande: `Envía como máximo ${MAXIMO_POR_LOTE} operaciones por petición.`,
  tipoInvalido: 'El tipo de operación no es válido.',
  idInvalido: 'El identificador de la operación no es válido.',
  datosInvalidos: 'La operación no trae sus datos.',
  otroUsuario: 'Esta operación la registró otro usuario en este equipo. Solo esa persona puede sincronizarla.',
  interno: 'Ocurrió un error inesperado. Inténtalo de nuevo.',
});

/**
 * Caso de uso de cada tipo y cómo se arma la respuesta. `folio` = venta (V-) o apartado (AP-).
 * Las acciones de apartado reciben `{ ...datos, folio }` igual que su ruta `/apartados/:folio/<accion>`.
 */
const APLICADORES = Object.freeze({
  venta: {
    ejecutar: (c, ctx, datos) => registrarVenta(c, ctx, datos),
    folio: (r) => ({ folio: r.venta?.folio }),
  },
  confirmacion: { ejecutar: confirmarApartado, folio: (r) => ({ folio: r.apartado?.folio }) },
  anticipo: { ejecutar: registrarAnticipo, folio: (r) => ({ folio: r.apartado?.folio }) },
  entrega: { ejecutar: entregarApartado, folio: (r) => ({ folio: r.apartado?.folio, ventaFolio: r.venta?.folio }) },
  extension: { ejecutar: extenderPlazo, folio: (r) => ({ folio: r.apartado?.folio }) },
  cancelacion: { ejecutar: cancelarApartado, folio: (r) => ({ folio: r.apartado?.folio }) },
});

const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const minusculas = (v) => String(v ?? '').trim().toLowerCase();

/** Objeto `error` de ResultadoOperacion (formato de la §11 sin envoltura). */
function errorDe(error) {
  if (esErrorNegocio(error)) return error.aJSON().error;
  return { tipo: 'interno', mensaje: TEXTOS_SINCRONIZACION.interno, campos: {} };
}

const rechazada = (idOperacion, error) => ({ idOperacion, resultado: 'rechazada', error: errorDe(error) });

/**
 * @param {object} contenedor { repos, unidadDeTrabajo, reloj }
 * @param {object} contexto req.contexto (personal)
 * @param {{ operaciones: { idOperacion, tipo, datos, creadaEn?, usuario?, sucursalId?, folio? }[] }} cuerpo
 * @param {{ produccion?: boolean, registrarError?: (e: Error) => void }} [opciones]
 * @returns {Promise<{ idOperacion: string, resultado: 'aplicada'|'rechazada', folio?: string, ventaFolio?: string, error?: object }[]>}
 *   en el mismo orden que `operaciones`
 * @throws {ErrorSinPermiso} si la sesión no es de personal
 * @throws {ErrorValidacion} si el cuerpo no trae `operaciones` (arreglo) o trae más de MAXIMO_POR_LOTE
 */
export async function aplicarOperaciones(contenedor, contexto, cuerpo = {}, { produccion = false, registrarError = () => {} } = {}) {
  if (!contexto?.esPersonal || !contexto.usuario) throw new ErrorSinPermiso('M-PERM-01', { rol: contexto?.rol });
  const operaciones = esObjeto(cuerpo) ? cuerpo.operaciones : undefined;
  if (!Array.isArray(operaciones)) throw new ErrorValidacion({ operaciones: TEXTOS_SINCRONIZACION.sinOperaciones });
  if (operaciones.length > MAXIMO_POR_LOTE) throw new ErrorValidacion({ operaciones: TEXTOS_SINCRONIZACION.loteGrande });

  const resultados = [];
  for (const operacion of operaciones) {
    resultados.push(await aplicarUna(contenedor, contexto, operacion, { produccion, registrarError }));
  }
  return resultados;
}

async function aplicarUna(contenedor, contexto, operacion, { produccion, registrarError }) {
  const op = esObjeto(operacion) ? operacion : {};
  const idOperacion = typeof op.idOperacion === 'string' ? op.idOperacion.trim() : String(op.idOperacion ?? '');
  try {
    // 1. Forma
    const aplicador = Object.hasOwn(APLICADORES, op.tipo) && TIPOS_OPERACION.includes(op.tipo) ? APLICADORES[op.tipo] : null;
    if (!aplicador) throw new ErrorValidacion({ tipo: TEXTOS_SINCRONIZACION.tipoInvalido });
    if (!esIdOperacionValido(idOperacion)) throw new ErrorValidacion({ idOperacion: TEXTOS_SINCRONIZACION.idInvalido });
    if (!esObjeto(op.datos)) throw new ErrorValidacion({ datos: TEXTOS_SINCRONIZACION.datosInvalidos });

    // 2. Identidad: la operación se ejecuta con la sesión; si la registró otra persona, se rechaza.
    if (op.usuario !== undefined && op.usuario !== null && minusculas(op.usuario) !== minusculas(contexto.usuario.usuario)) {
      throw new ErrorSinPermiso(TEXTOS_SINCRONIZACION.otroUsuario, { rol: contexto.rol });
    }

    // 3. Idempotencia: un id de otro usuario no se revela ni se reutiliza.
    const previa = await contenedor.repos.operaciones.obtener(idOperacion.toLowerCase());
    if (previa && String(previa.usuarioId) !== String(contexto.usuario.id)) {
      throw new ErrorSinPermiso(TEXTOS_SINCRONIZACION.otroUsuario, { rol: contexto.rol });
    }

    // 4. Mismo caso de uso que la ruta normal (idempotente por idOperacion: si ya existe devuelve lo guardado,
    //    sin volver a descontar ni a crear folios).
    const datos = { ...op.datos, idOperacion };
    if (op.tipo !== 'venta') datos.folio = op.datos.folio ?? op.folio;
    const r = await aplicador.ejecutar(contenedor, contexto, datos, { produccion });
    return { idOperacion, resultado: 'aplicada', ...limpiar(aplicador.folio(r)) };
  } catch (error) {
    if (!esErrorNegocio(error)) registrarError(error);
    return rechazada(idOperacion, error);
  }
}

const limpiar = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
