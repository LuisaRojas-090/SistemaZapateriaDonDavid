// Piezas comunes de los casos de uso de Apartados (agente 07).
// Representación `Apartado` de docs/contratos/api.md §3:
//   §5 completo + sucursal (nombre), cliente { usuario, nombre }, saldo, color (7.1), acciones (tabla 7.1 según rol)
//   + estadoVisible (extensión compatible: un apartado vivo cuya fecha ya pasó se muestra "Vencido").
import { accionesPermitidas, debeVencer, saldo } from '../../../dominio/reglas-negocio/apartados.js';
import { incumplimientosActivos } from '../../../dominio/reglas-negocio/clientes.js';
import { COLORES_ESTADO_APARTADO } from '../../../dominio/entidades/apartado.js';
import { ErrorNegocio, ErrorNoEncontrado, ErrorSinPermiso } from '../../../dominio/errores.js';
import { ejecutar, ejecutarIdempotente } from '../../comun/unidad-de-trabajo.js';
import { registrarMovimiento } from '../../comun/bitacora.js';

const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

/** Autor de los cambios automáticos (revisión de vencimientos al iniciar, cada hora y antes de leer). */
export const AUTOR_SISTEMA = Object.freeze({ id: null, usuario: 'sistema', nombre: 'Sistema', rol: 'sistema', sucursalId: null, sucursalBase: '' });

/** Motivos de la bitácora para cambios de estado que la §6.21 no nombra (todo cambio deja movimiento). */
export const MOTIVOS_APARTADO = Object.freeze({
  solicitud: (folio, cliente) => `Solicitó el apartado ${folio} (cliente ${cliente})`,
  whatsapp: (folio, cliente) => `Abrió WhatsApp para el apartado ${folio} (cliente ${cliente})`,
  vencido: (folio, cliente) => `Venció el apartado ${folio} (cliente ${cliente})`,
});

/** Textos del historial del apartado. */
export const ACCIONES_HISTORIAL = Object.freeze({
  solicitud: 'Registró la solicitud',
  whatsapp: 'Abrió WhatsApp',
  confirmar: 'Confirmó el apartado',
  anticipo: (monto) => `Recibió anticipo de ${monto}`,
  entregar: (saldoTexto, formaPago) => `Entregó al cliente (cobró ${saldoTexto} · ${formaPago})`,
  extender: 'Extendió el plazo',
  cancelar: 'Canceló el apartado',
  vencer: 'Venció por fecha límite',
  simular: 'Simuló el vencimiento',
});

/** ¿La sucursal está entre las visibles del contexto? (`null` = todas, admin). */
export function sucursalVisible(contexto, sucursalId) {
  if (contexto?.sucursalIdsVisibles === null) return true;
  return (contexto?.sucursalIdsVisibles ?? []).some((id) => mismo(id, sucursalId));
}

/** Datos auxiliares para armar representaciones: sucursales y usuarios por id. */
export async function cargarAuxiliares(repos) {
  const [sucursales, usuarios] = await Promise.all([repos.sucursales.listar(), repos.usuarios.listar({ roles: ['cliente'] })]);
  return { sucursales, usuarios };
}

/**
 * Apartado (§5) → representación de la API.
 * @param {object} apartado
 * @param {{ sucursales: object[], usuarios: object[], rol?: string|null, ahora: Date, produccion?: boolean }} aux
 */
export function aApartado(apartado, { sucursales = [], usuarios = [], rol = null, ahora, produccion = false }) {
  const sucursal = sucursales.find((s) => mismo(s.id, apartado.sucursalId));
  const cliente = usuarios.find((u) => mismo(u.id, apartado.clienteId));
  const vencidoSinRevisar = debeVencer(apartado, ahora);
  const estadoVisible = vencidoSinRevisar ? 'Vencido' : apartado.estado;
  return {
    ...apartado,
    historial: apartado.historial.map((h) => ({ ...h })),
    sucursal: sucursal?.nombre ?? '',
    cliente: { usuario: cliente?.usuario ?? '', nombre: cliente?.nombre ?? '' },
    saldo: saldo(apartado),
    color: COLORES_ESTADO_APARTADO[estadoVisible] ?? 'gris',
    estadoVisible,
    acciones: rol && rol !== 'cliente' ? accionesPermitidas(apartado, rol, ahora, { produccion }) : [],
  };
}

/**
 * ClienteResumen (api.md §3). También lo usa 09 (K7).
 * @param {object} usuario Usuario del cliente
 * @param {object} cliente Cliente (§5)
 * @param {object[]} apartadosDelCliente
 */
export function aClienteResumen(usuario, cliente, apartadosDelCliente = []) {
  const ordenados = [...apartadosDelCliente].sort(
    (a, b) => String(b.fechaSolicitud ?? '').localeCompare(String(a.fechaSolicitud ?? '')) || String(b.folio).localeCompare(String(a.folio)),
  );
  return {
    usuario: usuario?.usuario ?? '',
    nombre: usuario?.nombre ?? '',
    telefono: usuario?.telefono ?? '',
    bloqueado: Boolean(cliente?.bloqueado),
    bloqueadoDesde: cliente?.bloqueadoDesde ?? null,
    motivoBloqueo: cliente?.motivoBloqueo ?? '',
    incumplimientos: [...(cliente?.incumplimientos ?? [])],
    incumplimientosActivos: cliente ? incumplimientosActivos(cliente) : 0,
    apartados: ordenados.length,
    historial: ordenados.map((a) => a.folio),
  };
}

/**
 * Lee un apartado del personal: 404 si no existe, 403 si su sucursal no es visible.
 * @returns {Promise<object>}
 */
export async function obtenerApartadoVisible(repos, contexto, folio) {
  const apartado = await repos.apartados.obtener(String(folio ?? '').trim().toUpperCase());
  if (!apartado) throw new ErrorNoEncontrado('M-GEN-09');
  if (!sucursalVisible(contexto, apartado.sucursalId)) {
    throw new ErrorSinPermiso('M-PERM-01', { rol: contexto?.rol, sucursalId: apartado.sucursalId });
  }
  return apartado;
}

/** Usuario (cuenta) del cliente dueño del apartado. */
export async function usuarioDelCliente(repos, apartado) {
  return (await repos.usuarios.obtener(apartado.clienteId)) ?? { usuario: '', nombre: '' };
}

/** Movimiento tipo `Apartado` (6.21) con los datos del modelo, en la sucursal del apartado. */
export function movimientoApartado(repos, autor, apartado, motivo, { tipo = 'Apartado', fecha } = {}) {
  return registrarMovimiento(repos, autor, {
    tipo,
    sucursalId: apartado.sucursalId,
    sku: apartado.sku,
    nombreProducto: apartado.nombre,
    talla: apartado.talla,
    pares: apartado.pares,
    motivo,
    fecha,
  });
}

/** Vuelve a lanzar el error de una operación ya rechazada (misma respuesta al reenviar, api.md §12). */
function errorGuardado(error) {
  return new ErrorNegocio(error?.tipo ?? 'interno', error?.mensaje ?? 'Ocurrió un error inesperado. Inténtalo de nuevo.', {
    campos: error?.campos ?? {},
  });
}

/**
 * Ejecuta una acción del panel una sola vez por `idOperacion` (si viene) dentro de una unidad de trabajo.
 * `trabajo(repos)` devuelve el `detalle` serializable (`{ folio, … }`); `armar(detalle)` arma la respuesta
 * leyendo el estado actual (también cuando la operación se repite).
 */
export async function operar(contenedor, contexto, { idOperacion, tipo }, trabajo, armar) {
  if (idOperacion === undefined || idOperacion === null || idOperacion === '') {
    const detalle = await ejecutar(contenedor, trabajo);
    return armar(detalle);
  }
  const r = await ejecutarIdempotente(contenedor, { idOperacion: String(idOperacion), tipo, usuarioId: contexto.usuario?.id }, trabajo);
  if (r.resultado === 'rechazada') throw errorGuardado(r.error);
  return armar(r.detalle);
}
