// P4 paso 3 (WhatsApp), P5 (Mis apartados) y K4 (lista del panel). api.md §4.6.
import { ESTADOS_VIVOS } from '../../../dominio/entidades/apartado.js';
import { entradaHistorial, mensajeWhatsApp, urlWhatsApp } from '../../../dominio/reglas-negocio/apartados.js';
import { contieneTexto } from '../../../dominio/reglas-negocio/formato.js';
import { ErrorNoEncontrado, ErrorSinPermiso } from '../../../dominio/errores.js';
import { leerApartados } from '../../../dominio/reglas-campos/filtros-panel.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import { ACCIONES_HISTORIAL, MOTIVOS_APARTADO, aApartado, cargarAuxiliares, movimientoApartado } from './_comun.js';
import { revisarVencimientos } from './revisar-vencimientos.js';

const exigirCliente = (contexto) => {
  if (!contexto?.usuario) throw new ErrorSinPermiso('M-PERM-01');
  if (contexto.rol !== 'cliente') throw new ErrorSinPermiso('M-PERM-01', { rol: contexto.rol });
};

const exigirPersonal = (contexto) => {
  if (!contexto?.usuario || !contexto.esPersonal) throw new ErrorSinPermiso('M-PERM-01', { rol: contexto?.rol ?? null });
};

/**
 * POST /apartados/:folio/whatsapp — solo el cliente dueño. `Registrada` → `WhatsApp abierto`; en otros estados
 * no cambia nada y devuelve la URL igual.
 * @param {{ folio: string }} datos
 * @param {{ whatsappGeneral?: string }} [opciones] WHATSAPP_GENERAL del entorno
 * @returns {Promise<{ apartado: object, urlWhatsApp: string|null }>}
 */
export async function marcarWhatsAppAbierto(contenedor, contexto, { folio } = {}, { whatsappGeneral = '' } = {}) {
  exigirCliente(contexto);
  const { repos, reloj } = contenedor;
  const buscado = String(folio ?? '').trim().toUpperCase();
  const ahora = reloj.ahora();
  await ejecutar(contenedor, async (r) => {
    const apartado = await r.apartados.obtener(buscado);
    if (!apartado) throw new ErrorNoEncontrado('M-GEN-09');
    if (String(apartado.clienteId) !== String(contexto.usuario.id)) throw new ErrorSinPermiso('M-PERM-01', { rol: 'cliente' });
    if (apartado.estado !== 'Registrada') return;
    await r.apartados.actualizar(buscado, {
      estado: 'WhatsApp abierto',
      historial: [...apartado.historial, entradaHistorial(ahora, contexto.usuario.usuario, ACCIONES_HISTORIAL.whatsapp)],
    });
    await movimientoApartado(r, contexto.usuario, apartado, MOTIVOS_APARTADO.whatsapp(buscado, contexto.usuario.usuario), { fecha: ahora });
  });

  const apartado = await repos.apartados.obtener(buscado);
  const sucursal = await repos.sucursales.obtener(apartado.sucursalId);
  const texto = mensajeWhatsApp({
    nombre: contexto.usuario.nombre,
    usuario: contexto.usuario.usuario,
    modelo: apartado.nombre,
    sku: apartado.sku,
    talla: apartado.talla,
    pares: apartado.pares,
    sucursal: sucursal?.nombre ?? '',
    folio: apartado.folio,
    anticipo: apartado.anticipoSugerido,
  });
  const aux = await cargarAuxiliares(repos);
  return {
    apartado: aApartado(apartado, { ...aux, rol: 'cliente', ahora }),
    urlWhatsApp: urlWhatsApp(sucursal?.whatsapp, whatsappGeneral, texto),
  };
}

/**
 * GET /mis-apartados (P5): del más reciente al más antiguo.
 * @returns {Promise<{ apartados: object[], cliente: { bloqueado: boolean, motivoBloqueo: string } }>}
 */
export async function listarMisApartados(contenedor, contexto) {
  exigirCliente(contexto);
  await revisarVencimientos(contenedor);
  const { repos, reloj } = contenedor;
  const ahora = reloj.ahora();
  const [apartados, cliente, aux] = await Promise.all([
    repos.apartados.listar({ clienteId: contexto.usuario.id }),
    repos.clientes.obtener(contexto.usuario.id),
    cargarAuxiliares(repos),
  ]);
  return {
    apartados: apartados.map((a) => aApartado(a, { ...aux, rol: 'cliente', ahora })),
    cliente: { bloqueado: Boolean(cliente?.bloqueado), motivoBloqueo: cliente?.motivoBloqueo ?? '' },
  };
}

/**
 * GET /apartados (K4): solo sucursales visibles; filtros F14 `estado` (`vivos` por omisión, `todos` o un
 * estado) y `buscar` (folio o usuario/nombre del cliente).
 * @param {{ estado?, buscar? }} filtros
 * @param {{ produccion?: boolean }} [opciones]
 * @returns {Promise<{ apartados: object[], filtros: { estado: string, buscar: string } }>}
 */
export async function listarApartados(contenedor, contexto, filtros = {}, { produccion = false } = {}) {
  exigirPersonal(contexto);
  await revisarVencimientos(contenedor);
  const { repos, reloj } = contenedor;
  const ahora = reloj.ahora();
  const f = leerApartados(filtros);
  const estados = f.estado === 'vivos' ? [...ESTADOS_VIVOS] : f.estado === 'todos' ? undefined : [f.estado];
  const sucursalIds = contexto.sucursalIdsVisibles === null ? undefined : contexto.sucursalIdsVisibles;
  const [lista, aux] = await Promise.all([repos.apartados.listar({ sucursalIds, estados }), cargarAuxiliares(repos)]);
  const apartados = lista
    .map((a) => aApartado(a, { ...aux, rol: contexto.rol, ahora, produccion }))
    .filter((a) => !f.buscar || contieneTexto(a.folio, f.buscar) || contieneTexto(a.cliente.usuario, f.buscar) || contieneTexto(a.cliente.nombre, f.buscar));
  return { apartados, filtros: { estado: f.estado, buscar: f.buscar } };
}
