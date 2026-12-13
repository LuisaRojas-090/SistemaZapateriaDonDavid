// K4 Apartados del panel (agente 07). Pinta las tarjetas con los botones que manda el servidor (`acciones`,
// tabla 7.1) y, tras cada acción, vuelve a pintar SOLO esa tarjeta con la respuesta de la API.
// Confirmar, anticipo, entrega, extensión y cancelación envían `idOperacion` (UUID v4) para que el agente 13
// pueda encolarlas sin conexión y reenviarlas sin aplicarlas dos veces.
import { F7, F8 } from '/js/dominio/reglas-campos/index.js';
import { anticipoMinimo } from '/js/dominio/reglas-negocio/apartados.js';
import { conectarFormulario, enviarJson } from '/js/ui/formularios.js';
import { abrirModal, bloquearModal, cerrarModal } from '/js/ui/modal.js';
import { confirmar } from '/js/ui/confirmar.js';
import { avisar } from '/js/ui/toast.js';
import { ponerCargando } from '/js/ui/botones.js';
import { tonoApartado } from '/js/ui/estados.js';
import { dinero, fecha } from '/js/ui/formato.js';

const nodoDatos = document.getElementById('dd-datos-apartados');
const estado = nodoDatos ? JSON.parse(nodoDatos.dataset.json || '{}') : { apartados: [] };
const lista = document.querySelector('[data-dd-lista-apartados]');
const contador = document.querySelector('[data-dd-contador-apartados]');
const formFiltros = document.querySelector('[data-dd-filtros-apartados]');
let actual = null; // apartado del modal abierto

/** UUID v4 (crypto.randomUUID solo existe en contextos seguros). */
export function nuevoIdOperacion() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const BOTONES = {
  confirmar: { texto: 'Confirmar', icono: 'check', clase: 'btn-primary' },
  anticipo: { texto: 'Anticipo recibido', icono: 'savings', clase: 'btn-outline-primary' },
  entregar: { texto: 'Marcar recogido', icono: 'shopping_bag', clase: 'btn-success' },
  extender: { texto: 'Extender plazo', icono: 'event_repeat', clase: 'btn-outline-primary' },
  cancelar: { texto: 'Cancelar', icono: 'cancel', clase: 'btn-outline-danger' },
  vencerSimulado: { texto: 'Vencer (simulación)', icono: 'timer_off', clase: 'btn-dd-fantasma' },
};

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

/** Tarjeta de un apartado (K4). */
function tarjeta(a) {
  const art = el('article', 'dd-tarjeta p-4');
  art.dataset.ddApartado = a.folio;
  art.setAttribute('aria-labelledby', `dd-k4-${a.folio}`);
  const cabeza = el('div', 'd-flex flex-wrap align-items-start justify-content-between gap-2 mb-2');
  const titulo = el('h3', 'h3 mb-0 min-w-0', `${a.folio} · cliente ${a.cliente.usuario}`);
  titulo.id = `dd-k4-${a.folio}`;
  const insignia = el('span', `dd-insignia dd-insignia--${tonoApartado(a.estadoVisible)}`, a.estadoVisible);
  cabeza.append(titulo, insignia);

  const modelo = el('p', 'fw-medium mb-1', `${a.nombre} · talla ${a.talla} × ${a.pares}`);
  const partes = [
    a.sucursal,
    `Total ${dinero(a.total)}`,
    `Anticipo sugerido ${dinero(a.anticipoSugerido)}`,
    `pagado ${dinero(a.anticipoPagado)}`,
    `Límite ${fecha(a.fechaLimite)}${a.extendido ? ' (extendido)' : ''}`,
  ];
  const detalle = el('p', 'small text-atenuado mb-0', partes.join(' · '));
  art.append(cabeza, modelo, detalle);

  if (a.acciones.length) {
    const botones = el('div', 'd-flex flex-wrap gap-2 mt-3');
    for (const accion of a.acciones) {
      const def = BOTONES[accion];
      if (!def) continue;
      const b = el('button', `btn btn-sm ${def.clase}`);
      b.type = 'button';
      b.dataset.ddAccion = accion;
      b.dataset.folio = a.folio;
      b.append(icono(def.icono), el('span', '', def.texto));
      botones.append(b);
    }
    art.append(botones);
  }
  return art;
}

function pintarLista() {
  lista.setAttribute('aria-busy', 'false');
  const n = estado.apartados.length;
  contador.textContent = n === 1 ? '1 solicitud' : `${n} solicitudes`;
  if (!n) {
    lista.replaceChildren(document.querySelector('[data-dd-plantilla-vacio]').content.cloneNode(true));
    return;
  }
  const ul = el('ul', 'list-unstyled d-grid gap-3 mb-0');
  for (const a of estado.apartados) {
    const li = el('li');
    li.append(tarjeta(a));
    ul.append(li);
  }
  lista.replaceChildren(ul);
}

/** Reemplaza la tarjeta del apartado por su nuevo estado (sin recargar la página). */
function actualizar(apartado) {
  const i = estado.apartados.findIndex((x) => x.folio === apartado.folio);
  if (i >= 0) estado.apartados[i] = apartado;
  const vieja = lista.querySelector(`[data-dd-apartado="${CSS.escape(apartado.folio)}"]`);
  if (vieja) vieja.replaceWith(tarjeta(apartado));
  else pintarLista();
  lista.querySelector(`[data-dd-apartado="${CSS.escape(apartado.folio)}"] h3`)?.setAttribute('tabindex', '-1');
}

function esqueleto() {
  lista.setAttribute('aria-busy', 'true');
  const caja = el('div', 'dd-esqueletos dd-esqueletos--lista');
  caja.setAttribute('role', 'status');
  caja.append(el('span', 'dd-visualmente-oculto', 'Cargando apartados…'));
  for (let i = 0; i < 3; i++) caja.append(el('div', 'dd-esqueleto dd-esqueleto--fila'));
  lista.replaceChildren(caja);
}

async function cargar() {
  const params = new URLSearchParams(new FormData(formFiltros));
  esqueleto();
  try {
    const r = await enviarJson(`/api/v1/apartados?${params}`, undefined, { metodo: 'GET' });
    estado.apartados = r.apartados;
    history.replaceState(null, '', `/panel/apartados?${params}`);
    pintarLista();
  } catch (error) {
    lista.setAttribute('aria-busy', 'false');
    const plantilla = document.querySelector('[data-dd-plantilla-error]').content.cloneNode(true);
    const texto = plantilla.querySelector('.dd-estado__texto');
    if (texto) texto.textContent = error.message;
    lista.replaceChildren(plantilla);
  }
}

formFiltros?.addEventListener('submit', (e) => {
  e.preventDefault();
  cargar();
});
lista.addEventListener('click', (e) => {
  if (e.target.closest('[data-dd-reintentar]')) cargar();
});

const buscar = (folio) => estado.apartados.find((a) => a.folio === folio);
const url = (folio, ruta) => `/api/v1/apartados/${encodeURIComponent(folio)}/${ruta}`;

/** Acción directa (con o sin confirmación) que devuelve `{ apartado }`. */
async function accionDirecta(boton, folio, ruta, exito, cuerpo = {}) {
  ponerCargando(boton, true);
  try {
    const r = await enviarJson(url(folio, ruta), cuerpo);
    actualizar(r.apartado);
    avisar(exito, 'exito');
    return r;
  } catch (error) {
    ponerCargando(boton, false);
    avisar(error.message, 'peligro');
    return null;
  }
}

lista.addEventListener('click', async (e) => {
  const boton = e.target.closest('[data-dd-accion]');
  if (!boton) return;
  const a = buscar(boton.dataset.folio);
  if (!a) return;
  switch (boton.dataset.ddAccion) {
    case 'confirmar':
      await accionDirecta(boton, a.folio, 'confirmacion', 'Apartado confirmado', { idOperacion: nuevoIdOperacion() });
      break;
    case 'anticipo':
      abrirAnticipo(a, boton);
      break;
    case 'entregar':
      abrirEntrega(a, boton);
      break;
    case 'extender':
      if (await confirmar({ titulo: 'Extender plazo', mensaje: `¿Extender 30 días el plazo de ${a.folio}? Solo se puede extender una vez.`, textoAceptar: 'Extender plazo' })) {
        await accionDirecta(boton, a.folio, 'extension', 'Plazo extendido', { idOperacion: nuevoIdOperacion() });
      }
      break;
    case 'cancelar':
      if (await confirmar({ titulo: 'Cancelar apartado', mensaje: '¿Cancelar este apartado? Si tiene pares separados regresan al inventario.', textoAceptar: 'Cancelar apartado', textoCancelar: 'Volver', peligro: true })) {
        await accionDirecta(boton, a.folio, 'cancelacion', 'Apartado cancelado', { idOperacion: nuevoIdOperacion() });
      }
      break;
    case 'vencerSimulado':
      if (await confirmar({ titulo: 'Vencer (simulación)', mensaje: 'Esto simula que pasó la fecha límite.', textoAceptar: 'Vencer', peligro: true })) {
        const r = await accionDirecta(boton, a.folio, 'vencimiento-simulado', 'Apartado vencido (simulación)');
        if (r?.cliente?.bloqueado) avisar(`El cliente ${r.cliente.usuario} quedó bloqueado: ${r.cliente.motivoBloqueo}`, 'advertencia');
      }
      break;
    default:
  }
});

// ── F7 Anticipo recibido ────────────────────────────────────────────────────────────────────────────
const modalAnticipo = document.getElementById('dd-modal-anticipo');
const formAnticipo = document.querySelector('[data-dd-form-anticipo]');
const contextoAnticipo = () => ({ total: actual?.total ?? 0, anticipoSugerido: actual?.anticipoSugerido ?? 0 });
let idAnticipo = null;

function abrirAnticipo(a, disparador) {
  actual = a;
  idAnticipo = nuevoIdOperacion();
  modalAnticipo.querySelector('[data-dd-modal-folio]').textContent = `${a.folio} · cliente ${a.cliente.usuario}`;
  modalAnticipo.querySelector('[data-dd-modal-detalle]').textContent = `${a.nombre} · talla ${a.talla} × ${a.pares} · Total ${dinero(a.total)}`;
  const monto = formAnticipo.elements.monto;
  monto.value = String(a.anticipoSugerido);
  monto.min = String(anticipoMinimo(a.total));
  monto.max = String(a.total);
  const ayuda = document.getElementById(`${monto.id}-ayuda`);
  if (ayuda) ayuda.textContent = `Mínimo ${dinero(anticipoMinimo(a.total))} (10 %), sugerido ${dinero(a.anticipoSugerido)} (15 %)`;
  formAnticipo.elements.formaPago.value = 'Efectivo';
  conexionAnticipo.limpiarErrores();
  abrirModal(modalAnticipo, { disparador, enfocar: '#dd-anticipo-monto' });
}

const conexionAnticipo = conectarFormulario(formAnticipo, F7.reglas, {
  contexto: contextoAnticipo,
  validar: (crudos) => F7.validar(crudos, contextoAnticipo()),
  alEnviar: async ({ valores }) => {
    bloquearModal(modalAnticipo, true);
    try {
      return await enviarJson(url(actual.folio, 'anticipo'), { ...valores, idOperacion: idAnticipo });
    } finally {
      bloquearModal(modalAnticipo, false);
    }
  },
  alTerminar: (r) => {
    actualizar(r.apartado);
    cerrarModal(modalAnticipo, 'enviado');
    avisar('Anticipo registrado', 'exito');
  },
});

// ── F8 Entregar apartado ─────────────────────────────────────────────────────────────────────────────
const modalEntrega = document.getElementById('dd-modal-entrega');
const formEntrega = document.querySelector('[data-dd-form-entrega]');
let idEntrega = null;

function abrirEntrega(a, disparador) {
  actual = a;
  idEntrega = nuevoIdOperacion();
  const resumen = F8.resumenEntrega(a);
  modalEntrega.querySelector('[data-dd-modal-folio]').textContent = `${a.folio} · ${a.nombre} · talla ${a.talla} × ${a.pares}`;
  modalEntrega.querySelector('[data-dd-entrega="total"]').textContent = dinero(resumen.total);
  modalEntrega.querySelector('[data-dd-entrega="anticipo"]').textContent = dinero(resumen.anticipoPagado);
  modalEntrega.querySelector('[data-dd-entrega="saldo"]').textContent = dinero(resumen.saldo);
  formEntrega.elements.formaPago.value = 'Efectivo';
  conexionEntrega.limpiarErrores();
  abrirModal(modalEntrega, { disparador, enfocar: '#dd-entrega-forma' });
}

const conexionEntrega = conectarFormulario(formEntrega, F8.reglas, {
  alEnviar: async ({ valores }) => {
    bloquearModal(modalEntrega, true);
    try {
      return await enviarJson(url(actual.folio, 'entrega'), { ...valores, idOperacion: idEntrega });
    } finally {
      bloquearModal(modalEntrega, false);
    }
  },
  alTerminar: (r) => {
    actualizar(r.apartado);
    cerrarModal(modalEntrega, 'enviado');
    avisar('Apartado entregado', 'exito');
  },
});

pintarLista();
