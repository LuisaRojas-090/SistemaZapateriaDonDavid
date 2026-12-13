// Modelos de vista de P4 (apartar), P5 (Mis apartados) y K4 (panel). Funciones puras: las prueba
// pruebas/unitarias/apartados/vistas.test.js.
import { CONFIGURACION } from '../../../dominio/reglas-negocio/configuracion.js';
import { claveNombreSucursal } from '../../../dominio/entidades/sucursal.js';

/** JSON seguro para un atributo `data-json` (también dentro de <script>). */
export function jsonSeguro(datos) {
  return JSON.stringify(datos)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
}

/** Tarjetas de guardia de P4, en el orden de la especificación. */
export const GUARDIAS_APARTAR = Object.freeze({
  'sin-modelo': { icono: 'search', titulo: 'Elige primero un modelo.', texto: 'Busca el modelo que quieres en el catálogo y elige la sucursal y la talla.' },
  'sin-sesion': { icono: 'login', titulo: 'Inicia sesión para apartar', texto: 'Puedes ver el catálogo sin cuenta; para apartar necesitas iniciar sesión.' },
  personal: { icono: 'badge', titulo: 'Solo los clientes pueden apartar', texto: 'Estás con una cuenta del personal. Cierra sesión y entra con una cuenta de cliente para apartar.' },
  bloqueado: { icono: 'block', titulo: 'Tu cuenta está bloqueada para apartar', texto: 'Acude a una sucursal para que el administrador revise tu caso.' },
  'sin-existencia': { icono: 'inventory_2', titulo: 'Este modelo no tiene existencia disponible para apartar.', texto: 'Revisa otros modelos en el catálogo.' },
});

const mismo = (a, b) => String(a) === String(b);

/** Sucursal de `?suc` (id o nombre, sin distinguir mayúsculas) entre las que tienen existencia. */
export function sucursalInicial(sucursales, suc) {
  if (suc === undefined || suc === null || String(suc).trim() === '') return sucursales[0] ?? null;
  const texto = String(suc).trim();
  return (
    sucursales.find((s) => mismo(s.sucursalId, texto)) ??
    sucursales.find((s) => claveNombreSucursal(s.nombre) === claveNombreSucursal(texto)) ??
    sucursales[0] ??
    null
  );
}

/** Talla de `?talla` si hay existencia en la sucursal; si no, la primera disponible. */
export function tallaInicial(sucursal, talla) {
  const tallas = (sucursal?.tallas ?? []).filter((t) => t.pares > 0).map((t) => t.talla);
  const pedida = Number(talla);
  return tallas.includes(pedida) ? pedida : tallas[0] ?? null;
}

/**
 * P4: decide la tarjeta de guardia (sin modelo, sin sesión, personal, bloqueado, sin existencia) o el flujo.
 * @param {{ consulta: object, guardia: object|null, query: object, contexto: object, whatsappGeneral: string }} p
 */
export function vistaApartar({ consulta, guardia, query = {}, contexto, whatsappGeneral = '', urlActual = '/catalogo' }) {
  const producto = consulta?.producto ?? null;
  let caso = null;
  let motivo = '';
  if (!producto) caso = 'sin-modelo';
  else if (guardia?.caso === 'sin-sesion') caso = 'sin-sesion';
  else if (guardia?.caso === 'personal') caso = 'personal';
  else if (consulta.cliente?.bloqueado || guardia?.caso === 'bloqueado') {
    caso = 'bloqueado';
    motivo = consulta.cliente?.motivoBloqueo || guardia?.motivo || '';
  } else if (!consulta.sucursales.length) caso = 'sin-existencia';

  if (caso) {
    return {
      caso,
      guardia: GUARDIAS_APARTAR[caso],
      motivo,
      urlIniciarSesion: guardia?.urlIniciarSesion ?? '/iniciar-sesion',
      urlCrearCuenta: `/crear-cuenta?siguiente=${encodeURIComponent(urlActual)}`,
      producto,
      datos: null,
    };
  }

  const sucursales = consulta.sucursales.map((s) => ({
    id: s.sucursalId,
    nombre: s.nombre,
    whatsapp: s.whatsapp ?? '',
    tallas: s.tallas.filter((t) => t.pares > 0).map((t) => ({ talla: t.talla, pares: t.pares })),
  }));
  const suc = sucursalInicial(consulta.sucursales, query.suc);
  const sucursal = sucursales.find((s) => mismo(s.id, suc.sucursalId));
  const talla = tallaInicial(suc, query.talla);
  return {
    caso: null,
    guardia: null,
    motivo: '',
    producto,
    sucursales,
    inicial: { sucursalId: sucursal.id, talla, pares: 1 },
    datos: {
      sku: producto.sku,
      nombre: producto.nombre,
      marca: producto.marca,
      precio: producto.precio,
      sucursales,
      inicial: { sucursalId: sucursal.id, talla, pares: 1 },
      maxPares: CONFIGURACION.maxParesPorApartado,
      cliente: { nombre: contexto?.usuario?.nombre ?? '', usuario: contexto?.usuario?.usuario ?? '' },
      whatsappGeneral: String(whatsappGeneral ?? ''),
    },
  };
}

/** Texto de la línea de anticipo de una tarjeta de P5. */
export function textoAnticipo(apartado, dinero) {
  return apartado.anticipoPagado > 0 ? `Anticipo ${dinero(apartado.anticipoPagado)} (pagado)` : `Anticipo ${dinero(apartado.anticipoSugerido)} (sugerido)`;
}

/** Opciones del filtro de estado de K4 con el seleccionado. */
export const NOTA_K4 =
  'Un apartado Confirmado o con anticipo que pasa su fecha límite cuenta como incumplimiento (una vez por folio); con 2 el cliente se bloquea y su producto vuelve al inventario. Cancelar a tiempo no cuenta.';
export const SUBTITULO_K4 = 'El anticipo recibido separa el producto del inventario; al recogerlo se registra la venta (saldo restante).';
