// Ayudantes de vista para los parciales de componentes (res.locals.ui).
// Los instala modulos/dev/rutas.js en TODAS las peticiones (también en producción); solo la página
// /dev/componentes está limitada a desarrollo. Contrato: docs/contratos/componentes.md §2.
import { atributosHtml, ayuda, opciones } from '../../../dominio/reglas-campos/motor.js';
import * as formato from '../../../dominio/reglas-negocio/formato.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { COLORES_ESTADO_APARTADO, ESTADOS_APARTADO } from '../../../dominio/entidades/apartado.js';
import { COLORES_ESTADO_TRASPASO, ESTADOS_TRASPASO } from '../../../dominio/entidades/traspaso.js';
import { COLORES_TIPO_MOVIMIENTO, TIPOS_MOVIMIENTO } from '../../../dominio/entidades/movimiento.js';
import * as estados from '../../publico/js/ui/estados.js';

const escapar = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** `{ a: 1, b: true, c: false }` → `a="1" b` (escapado; false/null/undefined se omiten). */
function atributos(objeto = {}) {
  return Object.entries(objeto)
    .filter(([, v]) => v !== false && v !== null && v !== undefined)
    .map(([k, v]) => (v === true ? escapar(k) : `${escapar(k)}="${escapar(v)}"`))
    .join(' ');
}

/** Une clases ignorando vacías. */
const clases = (...lista) => lista.flat().filter(Boolean).join(' ');

let secuencia = 0;
/** Id único y seguro para atributos id/for/aria-*. */
function idUnico(prefijo = 'dd') {
  secuencia = (secuencia + 1) % 1e9;
  return `${String(prefijo).replace(/[^\w-]/g, '-')}-${secuencia}`;
}

/** Verifica que los mapas de tonos cubran los estados del dominio y coincidan con sus colores (§7). */
export function verificarTonos() {
  const problemas = [];
  const revisar = (nombres, colores, mapa, grupo) => {
    for (const n of nombres) {
      const esperado = estados.TONO_POR_COLOR[colores[n]];
      if (mapa[n] !== esperado) problemas.push(`${grupo} "${n}": tono ${mapa[n]} ≠ ${esperado} (color ${colores[n]})`);
    }
  };
  revisar(ESTADOS_APARTADO, COLORES_ESTADO_APARTADO, estados.TONO_ESTADO_APARTADO, 'apartado');
  revisar(ESTADOS_TRASPASO, COLORES_ESTADO_TRASPASO, estados.TONO_ESTADO_TRASPASO, 'traspaso');
  revisar(TIPOS_MOVIMIENTO, COLORES_TIPO_MOVIMIENTO, estados.TONO_TIPO_MOVIMIENTO, 'movimiento');
  return problemas;
}

export const ui = Object.freeze({
  /** Atributos HTML del control desde la regla del dominio (objeto, para combinarlos). */
  atributosRegla: (regla, contexto = {}) => atributosHtml(regla, contexto),
  ayuda,
  opciones,
  atributos,
  clases,
  escapar,
  idUnico,
  formato,
  mensaje,
  ...estados,
});

/** Middleware: deja `ui` disponible en todas las vistas. */
export function instalarAyudantesUi(req, res, next) {
  res.locals.ui = ui;
  next();
}
