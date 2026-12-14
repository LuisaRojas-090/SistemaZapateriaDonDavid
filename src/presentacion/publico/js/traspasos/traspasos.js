// K5 Traspasos (agente 11). F9 "Nuevo envío" con las mismas reglas del dominio que el servidor y el historial con
// los botones que permite 4.2 (`puedeRecibir` / `puedeCancelar`, calculados en el servidor con la sucursal de
// trabajo). Tras cada acción se vuelve a pintar solo esa tarjeta y se ajustan las existencias mostradas en F9.
import { F9 } from '/js/dominio/reglas-campos/index.js';
import { NOMBRES_ROL } from '/js/dominio/entidades/usuario.js';
import { conectarFormulario, enviarJson } from '/js/ui/formularios.js';
import { confirmar } from '/js/ui/confirmar.js';
import { avisar } from '/js/ui/toast.js';
import { ponerCargando } from '/js/ui/botones.js';
import { tonoTraspaso } from '/js/ui/estados.js';
import { fechaHora, numero } from '/js/ui/formato.js';

const nodoDatos = document.getElementById('dd-datos-traspasos');
const estado = nodoDatos ? JSON.parse(nodoDatos.dataset.json || '{}') : { traspasos: [], textos: {} };
const T = estado.textos;
const mismo = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);
const vacio = (v) => v === undefined || v === null || String(v).trim() === '';

/** Sustituye {clave} por su valor (mismo algoritmo que modulos/traspasos/modelos-vista.js). */
export const rellenar = (plantilla, datos) => plantilla.replace(/\{(\w+)\}/g, (_, c) => String(datos[c] ?? ''));

const form = document.querySelector('[data-dd-form-traspaso]');
const selOrigen = form.querySelector('[data-dd-tr-origen]');
const selDestino = form.querySelector('[data-dd-tr-destino]');
const selSku = form.querySelector('[data-dd-tr-sku]');
const selTalla = form.querySelector('[data-dd-tr-talla]');
const campoPares = form.querySelector('[data-dd-tr-pares]');
const selPara = form.querySelector('[data-dd-tr-para]');
const lista = document.querySelector('[data-dd-tr-lista]');
const insigniaTransito = document.querySelector('[data-dd-tr-en-transito]');
const formFiltro = document.querySelector('[data-dd-filtro-traspasos]');

let empleadosDestino = [];
let peticionEmpleados = 0;

// ── Utilidades de DOM ───────────────────────────────────────────────────────────────────────────────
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
function opciones(select, lista, placeholder) {
  const nodos = [];
  if (placeholder !== null && placeholder !== undefined) nodos.push(new Option(placeholder, ''));
  for (const o of lista) nodos.push(new Option(o.etiqueta, String(o.valor)));
  select.replaceChildren(...nodos);
}

// ── Datos de F9 ─────────────────────────────────────────────────────────────────────────────────────
const todasLasSucursales = () => {
  const mapa = new Map();
  for (const s of [...estado.origenes, ...estado.destinos]) mapa.set(String(s.id), s);
  return [...mapa.values()];
};
const nombreSucursal = (id) => todasLasSucursales().find((s) => mismo(s.id, id))?.nombre ?? '';
const modelosDe = (origenId) => (estado.modelos[String(origenId)] ?? []).filter((m) => m.tallas.some((t) => t.pares > 0));
const modeloActual = () => modelosDe(selOrigen.value).find((m) => m.sku === selSku.value) ?? null;
function existenciaActual() {
  const t = modeloActual()?.tallas.find((x) => String(x.talla) === selTalla.value);
  return t ? t.pares : null;
}
const contextoF9 = () => ({ sucursales: todasLasSucursales(), existenciaOrigen: existenciaActual(), empleadosDestino });

/** F9 con M-TR-05 en lugar del genérico de rango (igual que validarNuevoEnvio del servidor). */
function validarF9(crudos) {
  const ctx = contextoF9();
  const v = F9.validar(crudos, ctx);
  const n = ctx.existenciaOrigen;
  const pares = Number(crudos.pares);
  if (v.campos.pares && Number.isInteger(pares) && Number.isInteger(n) && n >= 1 && pares > n) {
    const texto = rellenar(T.mTr05, { n, sucursal: nombreSucursal(crudos.origen) });
    return { ...v, campos: { ...v.campos, pares: texto }, errores: v.errores.map((e) => (e === v.campos.pares ? texto : e)) };
  }
  return v;
}

function pintarDestinos() {
  const anterior = selDestino.value;
  const destinos = estado.destinos.filter((s) => !mismo(s.id, selOrigen.value));
  opciones(selDestino, destinos.map((s) => ({ valor: s.id, etiqueta: s.nombre })), F9.reglas.destino.placeholder);
  if (destinos.some((s) => mismo(s.id, anterior))) selDestino.value = anterior;
  else if (anterior) cargarEmpleados();
}

function pintarModelos() {
  const anterior = selSku.value;
  const modelos = modelosDe(selOrigen.value);
  if (!modelos.length) opciones(selSku, [], T.sinModelos);
  else opciones(selSku, modelos.map((m) => ({ valor: m.sku, etiqueta: rellenar(T.opcionModelo, m) })), null);
  if (modelos.some((m) => m.sku === anterior)) selSku.value = anterior;
  pintarTallas();
}

function pintarTallas() {
  const anterior = selTalla.value;
  const tallas = (modeloActual()?.tallas ?? []).filter((t) => t.pares > 0);
  opciones(selTalla, tallas.map((t) => ({ valor: t.talla, etiqueta: rellenar(T.opcionTalla, t) })), null);
  selTalla.disabled = !tallas.length;
  if (tallas.some((t) => String(t.talla) === anterior)) selTalla.value = anterior;
  ajustarPares();
}

function ajustarPares() {
  const n = existenciaActual();
  if (n) campoPares.max = String(n);
  else campoPares.removeAttribute('max');
}

async function cargarEmpleados() {
  const destino = selDestino.value;
  const mia = ++peticionEmpleados;
  empleadosDestino = [];
  opciones(selPara, [], T.cualquiera);
  if (vacio(destino)) return;
  selPara.setAttribute('aria-busy', 'true');
  try {
    const r = await enviarJson(`/api/v1/empleados?sucursal=${encodeURIComponent(destino)}`, undefined, { metodo: 'GET' });
    if (mia !== peticionEmpleados) return;
    empleadosDestino = r.empleados ?? [];
    opciones(selPara, empleadosDestino.map((e) => ({ valor: e.id, etiqueta: rellenar(T.opcionEmpleado, { nombre: e.nombre, rol: NOMBRES_ROL[e.rol] ?? e.rol }) })), T.cualquiera);
  } catch {
    // Sin la lista, "Para" se queda en "Cualquiera de la sucursal" (el campo es opcional).
  } finally {
    if (mia === peticionEmpleados) selPara.removeAttribute('aria-busy');
  }
}

selOrigen.addEventListener('change', () => {
  pintarDestinos();
  pintarModelos();
});
selDestino.addEventListener('change', cargarEmpleados);
selSku.addEventListener('change', pintarTallas);
selTalla.addEventListener('change', ajustarPares);

/** Ajusta las existencias mostradas en F9 (solo de los orígenes que este usuario puede elegir). */
function moverExistencia(sucursalId, sku, talla, delta) {
  const modelos = estado.modelos[String(sucursalId)];
  if (!modelos) return;
  let m = modelos.find((x) => x.sku === sku);
  if (!m) {
    if (delta <= 0) return;
    m = { sku, nombre: estado.traspasos.find((t) => t.sku === sku)?.nombre ?? sku, tallas: [] };
    modelos.push(m);
    modelos.sort((a, b) => a.sku.localeCompare(b.sku));
  }
  let t = m.tallas.find((x) => x.talla === talla);
  if (!t) {
    t = { talla, pares: 0 };
    m.tallas.push(t);
    m.tallas.sort((a, b) => a.talla - b.talla);
  }
  t.pares = Math.max(0, t.pares + delta);
  if (mismo(selOrigen.value, sucursalId)) pintarModelos();
}

const esAdmin = estado.esAdmin;
conectarFormulario(form, F9.reglas, {
  contexto: contextoF9,
  validar: (crudos) => validarF9(crudos),
  alEnviar: ({ valores }) => {
    const cuerpo = { destino: valores.destino, sku: valores.sku, talla: valores.talla, pares: valores.pares, paraUsuario: valores.paraUsuario || null, nota: valores.nota || '' };
    if (esAdmin) cuerpo.origen = valores.origen;
    return enviarJson('/api/v1/traspasos', cuerpo);
  },
  alTerminar: ({ traspaso }) => {
    avisar(T.exitoEnvio, 'exito');
    moverExistencia(traspaso.origenId, traspaso.sku, traspaso.talla, -traspaso.pares);
    estado.enTransito += 1;
    if (['todos', 'En tránsito'].includes(estado.filtros.estado)) estado.traspasos.unshift(traspaso);
    // Formulario limpio (conserva el origen)
    selDestino.value = '';
    cargarEmpleados();
    form.elements.nota.value = '';
    campoPares.value = '1';
    pintarModelos();
    pintarLista();
    lista.querySelector(`[data-dd-traspaso="${CSS.escape(traspaso.folio)}"]`)?.classList.add('animate__animated', 'animate__fadeInDown');
  },
  alFallar: (error) => {
    // 409 M-TR-05: alguien más se llevó los pares entre tanto. El mensaje ya queda en el resumen y en "Pares";
    // el toast lo hace visible aunque el formulario esté fuera de la vista.
    if (error?.estado === 409) avisar(error.message, 'peligro');
  },
});

// ── Historial ──────────────────────────────────────────────────────────────────────────────────────
function firmaTexto(plantilla, f) {
  return rellenar(plantilla, { nombre: f.nombre, usuario: f.usuario, base: f.sucursalBase, fecha: f.fecha ? fechaHora(f.fecha) : '' });
}

function tarjeta(t) {
  const art = el('article', 'dd-tarjeta p-4');
  art.dataset.ddTraspaso = t.folio;
  art.setAttribute('aria-labelledby', `dd-k5-${t.folio}`);

  const cabeza = el('div', 'd-flex flex-wrap align-items-start justify-content-between gap-2 mb-2');
  const titulo = el('h3', 'h3 mb-0 min-w-0');
  titulo.id = `dd-k5-${t.folio}`;
  titulo.append(el('span', '', t.folio), el('span', 'small fw-normal text-atenuado ms-2', t.envio?.fecha ? fechaHora(t.envio.fecha) : ''));
  cabeza.append(titulo, el('span', `dd-insignia dd-insignia--${tonoTraspaso(t.estado)}`, t.estado));

  const linea = el('p', 'fw-medium mb-1', rellenar(T.linea, { modelo: t.nombre, talla: t.talla, pares: t.pares }));
  const ruta = el('p', 'mb-2');
  ruta.append(icono('route'), document.createTextNode(` ${rellenar(T.ruta, t)}${t.para ? rellenar(T.para, t) : ''}`));
  const detalle = el('ul', 'list-unstyled small text-atenuado mb-0');
  if (t.envio) detalle.append(el('li', '', firmaTexto(T.envio, t.envio)));
  if (t.recepcion) detalle.append(el('li', '', firmaTexto(T.recepcion, t.recepcion)));
  if (t.cancelacion) detalle.append(el('li', '', firmaTexto(T.cancelacion, t.cancelacion)));
  if (t.nota) detalle.append(el('li', 'fst-italic', rellenar(T.nota, t)));
  art.append(cabeza, linea, ruta, detalle);

  if (t.estado === 'En tránsito') {
    const botones = el('div', 'd-flex flex-wrap gap-2 mt-3');
    if (t.puedeRecibir) {
      const b = el('button', 'btn btn-success');
      b.type = 'button';
      b.dataset.ddAccion = 'recibir';
      b.dataset.folio = t.folio;
      b.append(icono('inventory'), el('span', '', rellenar(T.recibir, t)));
      botones.append(b);
    }
    if (t.puedeCancelar) {
      const b = el('button', 'btn btn-outline-danger');
      b.type = 'button';
      b.dataset.ddAccion = 'cancelar';
      b.dataset.folio = t.folio;
      b.append(icono('undo'), el('span', '', T.cancelar));
      botones.append(b);
    }
    if (botones.children.length) art.append(botones);
    if (!t.puedeRecibir) {
      const ayuda = el('p', 'small text-atenuado d-flex gap-1 mt-3 mb-0');
      ayuda.append(icono('info'), el('span', '', rellenar(T.ayudaRecibir, t)));
      art.append(ayuda);
    }
  }
  return art;
}

function pintarContador() {
  insigniaTransito.textContent = rellenar(T.enTransito, { n: numero(estado.enTransito) });
}

function pintarLista() {
  lista.setAttribute('aria-busy', 'false');
  pintarContador();
  if (!estado.traspasos.length) {
    const sel = estado.filtros.estado === 'todos' ? '[data-dd-plantilla-vacio]' : '[data-dd-plantilla-vacio-filtro]';
    lista.replaceChildren(document.querySelector(sel).content.cloneNode(true));
    return;
  }
  const ul = el('ul', 'list-unstyled d-grid gap-3 mb-0');
  for (const t of estado.traspasos) {
    const li = el('li');
    li.append(tarjeta(t));
    ul.append(li);
  }
  lista.replaceChildren(ul);
}

function esqueleto() {
  lista.setAttribute('aria-busy', 'true');
  const caja = el('div', 'dd-esqueletos dd-esqueletos--lista');
  caja.setAttribute('role', 'status');
  caja.append(el('span', 'dd-visualmente-oculto', 'Cargando traspasos…'));
  for (let i = 0; i < 3; i++) caja.append(el('div', 'dd-esqueleto dd-esqueleto--fila'));
  lista.replaceChildren(caja);
}

async function cargarHistorial() {
  const filtro = formFiltro.elements.estado.value || 'todos';
  esqueleto();
  try {
    const r = await enviarJson(`/api/v1/traspasos?estado=${encodeURIComponent(filtro)}`, undefined, { metodo: 'GET' });
    estado.traspasos = r.traspasos;
    estado.enTransito = r.enTransito;
    estado.filtros.estado = filtro;
    history.replaceState(null, '', filtro === 'todos' ? '/panel/traspasos' : `/panel/traspasos?estado=${encodeURIComponent(filtro)}`);
    pintarLista();
  } catch (error) {
    lista.setAttribute('aria-busy', 'false');
    const plantilla = document.querySelector('[data-dd-plantilla-error]').content.cloneNode(true);
    const texto = plantilla.querySelector('.dd-estado__texto');
    if (texto) texto.textContent = error.message;
    lista.replaceChildren(plantilla);
  }
}

formFiltro.addEventListener('submit', (e) => {
  e.preventDefault();
  cargarHistorial();
});
formFiltro.elements.estado.addEventListener('change', cargarHistorial);

function reemplazar(traspaso) {
  const i = estado.traspasos.findIndex((x) => x.folio === traspaso.folio);
  const sigueEnFiltro = estado.filtros.estado === 'todos' || estado.filtros.estado === traspaso.estado;
  if (i >= 0 && sigueEnFiltro) estado.traspasos[i] = traspaso;
  else if (i >= 0) estado.traspasos.splice(i, 1);
  const vieja = lista.querySelector(`[data-dd-traspaso="${CSS.escape(traspaso.folio)}"]`);
  if (vieja && sigueEnFiltro) {
    const nueva = tarjeta(traspaso);
    vieja.replaceWith(nueva);
    const h = nueva.querySelector('h3');
    h.setAttribute('tabindex', '-1');
    h.focus();
    pintarContador();
  } else pintarLista();
}

lista.addEventListener('click', async (e) => {
  if (e.target.closest('[data-dd-reintentar]')) {
    cargarHistorial();
    return;
  }
  const boton = e.target.closest('[data-dd-accion]');
  if (!boton) return;
  const t = estado.traspasos.find((x) => x.folio === boton.dataset.folio);
  if (!t) return;
  const accion = boton.dataset.ddAccion;
  if (accion === 'cancelar') {
    const ok = await confirmar({ titulo: T.confirmarCancelarTitulo, mensaje: rellenar(T.confirmarCancelar, t), textoAceptar: T.confirmarCancelarAceptar, textoCancelar: T.volver, peligro: true });
    if (!ok) return;
  }
  ponerCargando(boton, true);
  try {
    const ruta = accion === 'recibir' ? 'recepcion' : 'cancelacion';
    const { traspaso } = await enviarJson(`/api/v1/traspasos/${encodeURIComponent(t.folio)}/${ruta}`, {});
    estado.enTransito = Math.max(0, estado.enTransito - 1);
    if (accion === 'recibir') moverExistencia(traspaso.destinoId, traspaso.sku, traspaso.talla, traspaso.pares);
    else moverExistencia(traspaso.origenId, traspaso.sku, traspaso.talla, traspaso.pares);
    reemplazar(traspaso);
    avisar(accion === 'recibir' ? T.exitoRecepcion : T.exitoCancelacion, 'exito');
  } catch (error) {
    ponerCargando(boton, false);
    avisar(error.message, 'peligro');
    // 409: otra persona ya lo recibió o canceló → se refresca el historial con su estado real.
    if (error.estado === 409 || error.estado === 403) cargarHistorial();
  }
});

// ── Inicio ─────────────────────────────────────────────────────────────────────────────────────────
pintarDestinos();
pintarModelos();
pintarLista();
