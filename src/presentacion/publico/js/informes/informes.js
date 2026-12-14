// K1 Informes (agente 12). La página llega completa del servidor; este módulo:
//  1. cambia el periodo del reporte sin recargar (GET /api/v1/informes/reporte), con esqueleto, error con
//     "Reintentar" y la URL (?periodo=) y el enlace del CSV al día;
//  2. conecta "PDF" con window.print() (los estilos de impresión dejan solo el reporte);
//  3. en escritorio (≥ 768 px) limita "Ventas realizadas hoy" a 20 filas visibles con desplazamiento interno.
// Sin gráficas: todo son tablas.
import { mensaje } from '/js/dominio/mensajes.js';
import { dinero, numero } from '/js/ui/formato.js';

const FILAS_VISIBLES = 20;
const nodoDatos = document.getElementById('dd-datos-informes');
const datos = nodoDatos ? JSON.parse(nodoDatos.dataset.json || '{}') : {};
const T = datos.textos ?? {};

const form = document.querySelector('[data-dd-form-periodo]');
const selector = document.querySelector('[data-dd-periodo]');
const cuerpo = document.querySelector('[data-dd-reporte-cuerpo]');
const enlaceCsv = document.querySelector('[data-dd-csv]');
const botonPdf = document.querySelector('[data-dd-pdf]');

let peticion = 0;

function el(etiqueta, clase, texto) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto !== undefined && texto !== null) n.textContent = texto;
  return n;
}
const modeloMarca = (r) => (r.marca ? `${r.nombre} · ${r.marca}` : r.nombre);

/** Misma estructura que el parcial tabla-responsiva (tabla en ≥ 768 px, tarjetas en celular). */
function tablaRanking(ranking) {
  const columnas = [
    { titulo: '#', valor: (r) => numero(r.posicion), num: true },
    { titulo: 'SKU', valor: (r) => r.sku, principal: true, nowrap: true },
    { titulo: 'Modelo / Marca', valor: modeloMarca },
    { titulo: 'Pares', valor: (r) => numero(r.pares), num: true },
    { titulo: 'Importe', valor: (r) => dinero(r.importe), num: true },
  ];
  const contenedor = el('div', 'dd-tabla-contenedor');
  const tabla = el('table', 'dd-tabla');
  const thead = el('thead');
  const filaCabeza = el('tr');
  for (const c of columnas) {
    const th = el('th', c.num ? 'dd-num' : '', c.titulo);
    th.scope = 'col';
    filaCabeza.append(th);
  }
  thead.append(filaCabeza);
  const tbody = el('tbody');
  for (const r of ranking) {
    const tr = el('tr');
    for (const c of columnas) {
      const td = el('td', [c.num && 'dd-num', c.principal && 'dd-principal', c.nowrap && 'dd-nowrap'].filter(Boolean).join(' '), c.valor(r));
      td.dataset.etiqueta = c.titulo;
      tr.append(td);
    }
    tbody.append(tr);
  }
  tabla.append(thead, tbody);
  contenedor.append(tabla);
  return contenedor;
}

function vacioRanking() {
  const contenedor = el('div', 'dd-tabla-contenedor');
  const caja = el('div', 'dd-estado');
  caja.dataset.ddEstado = 'vacio';
  const icono = el('div', 'dd-estado__icono');
  const s = el('span', 'material-symbols-rounded dd-icono', 'leaderboard');
  s.setAttribute('aria-hidden', 'true');
  icono.append(s);
  caja.append(icono, el('h2', 'dd-estado__titulo', T.rankingVacio), el('p', 'dd-estado__texto', T.rankingVacioTexto));
  contenedor.append(caja);
  return contenedor;
}

function pintarReporte(reporte) {
  const linea = el('p', 'text-atenuado mb-3', reporte.linea);
  linea.dataset.ddLinea = '';

  const totales = el('div', 'row g-2 g-sm-3 mb-4');
  totales.dataset.ddTotales = '';
  for (const [clave, titulo, valor] of [
    ['vendido', T.vendido, dinero(reporte.totales.vendido)],
    ['tickets', T.tickets, numero(reporte.totales.tickets)],
    ['pares', T.pares, numero(reporte.totales.pares)],
  ]) {
    const col = el('div', clave === 'vendido' ? 'col-12 col-sm-4' : 'col-6 col-sm-4');
    const caja = el('div', 'dd-tarjeta dd-indicador p-3 h-100');
    const cifra = el('p', `dd-indicador__cifra fs-5${clave === 'vendido' ? ' text-nowrap' : ''}`, valor);
    cifra.dataset.ddTotal = clave;
    caja.append(el('p', 'dd-indicador__titulo mb-1', titulo), cifra);
    col.append(caja);
    totales.append(col);
  }

  const ranking = el('div');
  ranking.dataset.ddRanking = '';
  ranking.append(reporte.ranking.length ? tablaRanking(reporte.ranking) : vacioRanking());

  cuerpo.replaceChildren(linea, totales, el('h3', 'h3 mb-2', T.ranking), ranking);
  cuerpo.setAttribute('aria-busy', 'false');
}

function plantilla(selectorPlantilla) {
  return document.querySelector(selectorPlantilla).content.cloneNode(true);
}

function urlCsv(periodo) {
  return `/api/v1/informes/reporte.csv?periodo=${encodeURIComponent(periodo)}`;
}

function actualizarUrl(periodo) {
  const url = new URL(window.location.href);
  url.searchParams.set('periodo', periodo);
  window.history.replaceState(null, '', url);
}

async function cargarReporte(periodo) {
  const n = ++peticion;
  cuerpo.setAttribute('aria-busy', 'true');
  cuerpo.replaceChildren(plantilla('[data-dd-plantilla-esqueleto]'));
  enlaceCsv.href = urlCsv(periodo);
  actualizarUrl(periodo);
  try {
    let respuesta;
    try {
      respuesta = await fetch(`/api/v1/informes/reporte?periodo=${encodeURIComponent(periodo)}`, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch {
      throw new Error(mensaje('M-GEN-05'));
    }
    const cuerpoJson = await respuesta.json().catch(() => null);
    if (!respuesta.ok) {
      // Sesión vencida o sin sesión: la recarga lleva a iniciar sesión con "expirada" (guardias de 04).
      if (respuesta.status === 401) {
        window.location.reload();
        return;
      }
      throw new Error(cuerpoJson?.error?.mensaje || mensaje('M-GEN-06'));
    }
    if (n !== peticion) return; // llegó una respuesta vieja
    pintarReporte(cuerpoJson);
  } catch (error) {
    if (n !== peticion) return;
    const nodo = plantilla('[data-dd-plantilla-error]');
    const texto = nodo.querySelector('.dd-estado__texto');
    if (texto && error?.message) texto.textContent = error.message;
    cuerpo.replaceChildren(nodo);
    cuerpo.setAttribute('aria-busy', 'false');
  }
}

if (form && selector && cuerpo) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    cargarReporte(selector.value);
  });
  selector.addEventListener('change', () => cargarReporte(selector.value));
  cuerpo.addEventListener('click', (e) => {
    if (e.target.closest('[data-dd-reintentar]')) cargarReporte(selector.value);
  });
}

botonPdf?.addEventListener('click', () => window.print());

// "Ventas realizadas hoy": hasta 20 filas visibles en escritorio (tabla); en celular son tarjetas sin límite.
const contenedorVentas = document.querySelector('[data-dd-ventas-hoy] .dd-tabla-contenedor');
const escritorio = window.matchMedia('(min-width: 768px)');
function limitarVentas() {
  if (!contenedorVentas) return;
  const filas = contenedorVentas.querySelectorAll('tbody tr');
  contenedorVentas.style.maxHeight = '';
  contenedorVentas.style.overflowY = '';
  if (!escritorio.matches || filas.length <= FILAS_VISIBLES) return;
  const cabeza = contenedorVentas.querySelector('thead')?.getBoundingClientRect().height ?? 0;
  const inicio = filas[0].getBoundingClientRect().top;
  const fin = filas[FILAS_VISIBLES - 1].getBoundingClientRect().bottom;
  contenedorVentas.style.maxHeight = `${Math.ceil(cabeza + (fin - inicio)) + 2}px`;
  contenedorVentas.style.overflowY = 'auto';
  contenedorVentas.tabIndex = 0; // desplazable con teclado
  contenedorVentas.setAttribute('aria-label', T.ventasHoy);
}
limitarVentas();
escritorio.addEventListener('change', limitarVentas);
window.addEventListener('resize', () => window.requestAnimationFrame(limitarVentas));
