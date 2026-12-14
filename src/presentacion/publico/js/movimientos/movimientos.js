// K6 Movimientos (agente 11). Lista de solo lectura, 50 por página con "Cargar más"; los filtros F12
// (sucursal, empleado, tipo) se aplican al cambiar o al enviar y se reflejan en la URL.
import { enviarJson } from '/js/ui/formularios.js';
import { ponerCargando } from '/js/ui/botones.js';
import { avisar } from '/js/ui/toast.js';
import { tonoMovimiento } from '/js/ui/estados.js';
import { fechaHora, numero } from '/js/ui/formato.js';

const nodoDatos = document.getElementById('dd-datos-movimientos');
const estado = nodoDatos ? JSON.parse(nodoDatos.dataset.json || '{}') : { movimientos: [], textos: {}, nombresRol: {} };
const T = estado.textos;
const form = document.querySelector('[data-dd-filtros-movimientos]');
const lista = document.querySelector('[data-dd-mv-lista]');
const contador = document.querySelector('[data-dd-mv-contador]');
const contMas = document.querySelector('[data-dd-mv-mas-contenedor]');
const botonMas = document.querySelector('[data-dd-mv-mas]');

function el(etiqueta, clase, texto) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
}
function icono(nombre) {
  const s = el('span', 'material-symbols-rounded dd-icono', nombre);
  s.setAttribute('aria-hidden', 'true');
  return s;
}
const fuerte = (texto) => el('strong', 'fw-semibold', texto);

/** Tarjeta de un movimiento (mismas partes que partesMovimiento del servidor). */
function tarjeta(m) {
  const art = el('article', 'dd-tarjeta p-3 p-lg-4');
  const cabeza = el('div', 'd-flex flex-wrap align-items-start justify-content-between gap-2 mb-1');
  const conProducto = Boolean(m.sku);
  const titulo = conProducto ? `${m.nombreProducto || m.sku} · talla ${m.talla ?? '—'} × ${m.pares ?? 0}` : m.motivo;
  cabeza.append(el('h3', 'h3 mb-0 min-w-0 text-break', titulo), el('span', `dd-insignia dd-insignia--${tonoMovimiento(m.tipo)}`, m.tipo));
  art.append(cabeza);
  if (conProducto) art.append(el('p', 'mb-2', m.motivo));

  const autor = el('p', 'small mb-1');
  autor.append(icono('person'), document.createTextNode(' Hecho por '), fuerte(m.nombre));
  autor.append(document.createTextNode(` (${m.usuario} · ${estado.nombresRol[m.rol] ?? m.rol} · sucursal base: ${m.sucursalBase || '—'}) · ${fechaHora(m.fecha)}`));
  const donde = el('p', 'small mb-0');
  donde.append(icono('store'), document.createTextNode(' En sucursal: '), fuerte(m.sucursal || '—'));
  if (m.destino) donde.append(document.createTextNode(' → destino: '), fuerte(m.destino));
  if (m.recibe) donde.append(document.createTextNode(' · recibe: '), fuerte(m.recibe));
  art.append(autor, donde);
  return art;
}

function pintarContador() {
  contador.textContent = estado.total ? T.contador.replace('{mostrados}', numero(estado.movimientos.length)).replace('{total}', numero(estado.total)) : '';
  contMas.hidden = !estado.hayMas;
}

function pintarLista() {
  lista.setAttribute('aria-busy', 'false');
  pintarContador();
  if (!estado.movimientos.length) {
    lista.replaceChildren(document.querySelector('[data-dd-plantilla-vacio]').content.cloneNode(true));
    return;
  }
  const ul = el('ul', 'list-unstyled d-grid gap-3 mb-0');
  ul.dataset.ddMvUl = '';
  for (const m of estado.movimientos) {
    const li = el('li');
    li.append(tarjeta(m));
    ul.append(li);
  }
  lista.replaceChildren(ul);
}

function esqueleto() {
  lista.setAttribute('aria-busy', 'true');
  contMas.hidden = true;
  const caja = el('div', 'dd-esqueletos dd-esqueletos--lista');
  caja.setAttribute('role', 'status');
  caja.append(el('span', 'dd-visualmente-oculto', 'Cargando movimientos…'));
  for (let i = 0; i < 4; i++) caja.append(el('div', 'dd-esqueleto dd-esqueleto--fila'));
  lista.replaceChildren(caja);
}

function mostrarError(error) {
  lista.setAttribute('aria-busy', 'false');
  const plantilla = document.querySelector('[data-dd-plantilla-error]').content.cloneNode(true);
  const texto = plantilla.querySelector('.dd-estado__texto');
  if (texto) texto.textContent = error.message;
  lista.replaceChildren(plantilla);
}

/** Filtros con valor (los vacíos no van en la URL). */
function parametros(pagina) {
  const p = new URLSearchParams();
  for (const nombre of ['sucursal', 'empleado', 'tipo']) {
    const v = form.elements[nombre].value;
    if (v) p.set(nombre, v);
  }
  if (pagina) p.set('pagina', String(pagina));
  return p;
}

async function filtrar() {
  esqueleto();
  try {
    const r = await enviarJson(`/api/v1/movimientos?${parametros()}`, undefined, { metodo: 'GET' });
    Object.assign(estado, { movimientos: r.movimientos, total: r.total, pagina: r.pagina, hayMas: r.hayMas });
    const p = parametros().toString();
    history.replaceState(null, '', p ? `/panel/movimientos?${p}` : '/panel/movimientos');
    pintarLista();
  } catch (error) {
    mostrarError(error);
  }
}

async function cargarMas() {
  ponerCargando(botonMas, true);
  try {
    const r = await enviarJson(`/api/v1/movimientos?${parametros(estado.pagina + 1)}`, undefined, { metodo: 'GET' });
    const vistos = new Set(estado.movimientos.map((m) => String(m.id)));
    const nuevos = r.movimientos.filter((m) => !vistos.has(String(m.id)));
    estado.movimientos.push(...nuevos);
    Object.assign(estado, { total: r.total, pagina: r.pagina, hayMas: r.hayMas });
    const ul = lista.querySelector('[data-dd-mv-ul]');
    let primero = null;
    for (const m of nuevos) {
      const li = el('li');
      const t = tarjeta(m);
      li.append(t);
      ul?.append(li);
      primero ??= t.querySelector('h3');
    }
    pintarContador();
    // El foco pasa al primer registro nuevo para que el teclado siga donde se quedó.
    if (primero) {
      primero.setAttribute('tabindex', '-1');
      primero.focus();
    }
  } catch (error) {
    avisar(error.message, 'peligro');
  } finally {
    ponerCargando(botonMas, false);
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  filtrar();
});
for (const nombre of ['sucursal', 'empleado', 'tipo']) form.elements[nombre].addEventListener('change', filtrar);
botonMas.addEventListener('click', cargarMas);
lista.addEventListener('click', (e) => {
  if (e.target.closest('[data-dd-reintentar]')) filtrar();
});

pintarLista();
