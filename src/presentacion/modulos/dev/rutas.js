// Módulo dev (agente 03 Diseño UI):
//  1. Instala res.locals.ui (ayudantes de los parciales de componentes) en TODAS las peticiones de páginas.
//  2. Sirve el catálogo visual /dev/componentes SOLO fuera de producción.
import { instalarAyudantesUi, verificarTonos } from './ayudantes-ui.js';
import { reglasCampos as R, ESTADOS_APARTADO, ESTADOS_TRASPASO, TIPOS_MOVIMIENTO } from '../../../dominio/index.js';

/** Se monta antes que cualquier otro módulo de páginas para que todas las vistas tengan `ui`. */
export const orden = -100;

const CONTRASTES = [
  ['Texto #0F2A3A sobre fondo #F5F1E8', '13.19'],
  ['Texto #0F2A3A sobre tarjeta #FFFFFF', '14.87'],
  ['Blanco sobre primario #173B50 (botón principal, barra)', '11.81'],
  ['Primario #173B50 sobre beige #E9E1CC (chip)', '9.06'],
  ['Enlace #2E6A8A sobre fondo #F5F1E8', '5.26'],
  ['Texto atenuado #5C6670 sobre fondo #F5F1E8', '5.19'],
  ['Texto #0F2A3A sobre acento #C5A365 (botón acento)', '6.23'],
  ['Acento #C5A365 sobre primario #173B50 (subrayado, logo)', '4.95'],
  ['Éxito #047857 sobre #D1FAE5', '4.84'],
  ['Advertencia #B45309 sobre #FEF3C7', '4.51'],
  ['Error #B91C1C sobre #FEE2E2', '5.30'],
  ['Info #0369A1 sobre #E0F2FE', '5.17'],
  ['Dorado oscuro #7A5A1E sobre #F6EDD9 (insignia acento)', '5.45'],
  ['Neutro #3F4A54 sobre #E7E5E0 (insignia neutra)', '7.19'],
  ['Blanco sobre éxito fuerte #065F46', '7.68'],
  ['Blanco sobre peligro #B91C1C (botón peligro)', '6.47'],
];

const NO_CUMPLEN = [
  ['Blanco sobre acento #C5A365', '2.39', 'No se usa: el botón acento lleva texto #0F2A3A.'],
  ['Borde de campo #CFC6B0 sobre blanco (§13.1)', '1.70', 'Bajo 3:1 (WCAG 1.4.11). La etiqueta visible identifica el campo; foco y error sí cumplen. Propuesta en el reporte.'],
];

function datosCatalogo() {
  const sucursales = [
    { id: 1, nombre: 'Don David', activa: true },
    { id: 2, nombre: 'El Inge', activa: true },
    { id: 3, nombre: 'Her-Vaz', activa: true },
  ];
  return {
    tituloPagina: 'Catálogo de componentes',
    contrastes: CONTRASTES,
    noCumplen: NO_CUMPLEN,
    estadosApartado: ESTADOS_APARTADO,
    estadosTraspaso: ESTADOS_TRASPASO,
    tiposMovimiento: TIPOS_MOVIMIENTO,
    R,
    sucursales,
    ctxAnticipo: { total: 1299, anticipoSugerido: 195 },
    ctxEmpleado: { sucursales },
    ventas: [
      { folio: 'V-000123', sucursal: 'Don David', articulo: 'Bota Roper Piel Miel · T27', cantidad: 1, subtotal: 1299, fecha: '2026-12-13T17:05:00Z', nota: '' },
      { folio: 'V-000124', sucursal: 'El Inge', articulo: 'Guarache Artesanal · T25', cantidad: 2, subtotal: 798, fecha: '2026-12-13T18:40:00Z', nota: 'Pago mixto' },
      { folio: 'V-000125', sucursal: 'Her-Vaz', articulo: 'Botín de Trabajo Casquillo · T28', cantidad: 1, subtotal: 1549.5, fecha: '2026-12-13T19:12:00Z', nota: null },
    ],
    movimientos: [
      { tipo: 'Entrada', sku: 'DD-1110', pares: 6 },
      { tipo: 'Venta', sku: 'DD-1050', pares: 1 },
      { tipo: 'Traspaso', sku: 'DD-1200', pares: 2 },
      { tipo: 'Salida', sku: 'DD-1110', pares: 1 },
    ],
  };
}

export default async function rutasDev(router, { entorno }) {
  const problemas = verificarTonos();
  if (problemas.length) console.warn('[ui] Los tonos de estados.js no coinciden con el dominio (§7):\n  ' + problemas.join('\n  '));

  router.use(instalarAyudantesUi);

  if (entorno.produccion) return; // el catálogo no existe en producción (404)

  router.get('/dev/componentes', (req, res, next) => {
    try {
      res.render('paginas/catalogo-componentes', datosCatalogo());
    } catch (error) {
      next(error);
    }
  });
}
