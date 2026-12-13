// K9 Sucursales (agente 09). Tarjeta por sucursal (principal primero), desplegable "Ver modelos en esta
// sucursal", activar/desactivar con confirmación, "Editar WhatsApp" (modal F10.whatsapp) y F10 "Nueva sucursal".
// Reglas de los campos: /js/dominio/reglas-campos/sucursal.js (las mismas que valida el servidor).
import * as F10 from '/js/dominio/reglas-campos/sucursal.js';
import { conectarFormulario, enviarJson } from '/js/ui/formularios.js';
import { abrirModal, bloquearModal, cerrarModal } from '/js/ui/modal.js';
import { confirmar } from '/js/ui/confirmar.js';
import { avisar } from '/js/ui/toast.js';
import { ponerCargando } from '/js/ui/botones.js';
import { boton, el, enlaceBoton, esqueleto, estadoError, icono, insignia, mismo, plantilla, rellenar, telefonoLegible } from './_comun.js';

const nodoDatos = document.getElementById('dd-datos-sucursales');
const estado = JSON.parse(nodoDatos?.dataset.json || '{"sucursales":[],"textos":{}}');
const lista = document.querySelector('[data-dd-lista-sucursales]');
const contador = document.querySelector('[data-dd-contador-sucursales]');
const abiertos = new Set(); // desplegables abiertos (se conservan al volver a pintar)
const REDUCIR_MOVIMIENTO = window.matchMedia?.('(prefers-reduced-motion: reduce)');

const textoModelos = (s) => `${s.modelos === 1 ? '1 modelo' : `${s.modelos} modelos`} con existencia · ${s.pares === 1 ? '1 par' : `${s.pares} pares`}`;

/** Ícono `expand_more` que gira al abrir (tokens de duración y curva del tema; sin giro animado con movimiento reducido). */
function girar(ico, abierto) {
  ico.style.display = 'inline-block';
  ico.style.transition = REDUCIR_MOVIMIENTO?.matches ? 'none' : 'transform var(--dd-duracion-rapida) var(--dd-curva)';
  ico.style.transform = abierto ? 'rotate(180deg)' : 'none';
}

function listaModelos(s) {
  const panel = el('div', 'mt-3');
  panel.id = `dd-modelos-${s.id}`;
  panel.hidden = !abiertos.has(String(s.id));
  if (!s.listaModelos?.length) {
    panel.append(el('p', 'small text-atenuado mb-0', estado.textos.sinModelos));
    return panel;
  }
  const ul = el('ul', 'list-unstyled row row-cols-1 row-cols-lg-2 g-2 mb-0');
  ul.setAttribute('aria-label', `Modelos en ${s.nombre}`);
  for (const m of s.listaModelos) {
    const li = el('li', 'col');
    const caja = el('div', 'border rounded p-2 h-100 min-w-0');
    const linea = el('p', 'mb-0 d-flex flex-wrap align-items-baseline column-gap-2');
    const pares = el('strong', 'ms-auto text-nowrap', m.pares === 1 ? '1 par' : `${m.pares} pares`);
    linea.append(el('span', 'font-monospace small', m.sku), el('span', 'min-w-0 text-break', m.nombre), pares);
    caja.append(linea);
    if (m.tambienEn.length) caja.append(el('p', 'small text-atenuado mb-0', `También en: ${m.tambienEn.join(', ')}`));
    li.append(caja);
    ul.append(li);
  }
  panel.append(ul);
  return panel;
}

function tarjeta(s) {
  const art = el('article', 'dd-tarjeta p-4');
  art.dataset.ddSucursal = String(s.id);
  art.setAttribute('aria-labelledby', `dd-k9-${s.id}`);

  const cabeza = el('div', 'd-flex flex-wrap align-items-center gap-2 mb-2');
  const titulo = el('h3', 'h3 mb-0 min-w-0 text-break', s.nombre);
  titulo.id = `dd-k9-${s.id}`;
  titulo.tabIndex = -1;
  cabeza.append(titulo);
  if (s.principal) cabeza.append(insignia('Principal', 'acento'));
  const estadoInsignia = insignia(s.activa ? 'Activa' : 'Inactiva', s.activa ? 'exito' : 'neutro');
  estadoInsignia.classList.add('ms-auto');
  cabeza.append(estadoInsignia);

  const resumen = el('p', 'fw-medium mb-1', textoModelos(s));
  const wa = el('p', 'small text-atenuado mb-0 d-flex align-items-center gap-1');
  wa.append(icono('chat'), document.createTextNode(s.whatsapp ? `WhatsApp: ${telefonoLegible(s.whatsapp)}` : 'Sin WhatsApp'));

  const botones = el('div', 'd-flex flex-wrap gap-2 mt-3');
  if (s.activa) {
    botones.append(enlaceBoton('Agregar producto', 'add', 'btn-primary', `/panel/inventario?nuevo=1&suc=${encodeURIComponent(s.id)}`, { 'aria-label': `Agregar producto en ${s.nombre}` }));
  }
  botones.append(boton('Editar WhatsApp', 'edit', 'btn-outline-primary', { 'data-dd-editar-whatsapp': String(s.id), 'aria-label': `Editar WhatsApp de ${s.nombre}` }));
  if (!s.principal) {
    botones.append(
      s.activa
        ? boton('Desactivar', 'toggle_off', 'btn-outline-danger', { 'data-dd-estado-sucursal': 'desactivar', 'data-id': String(s.id), 'aria-label': `Desactivar ${s.nombre}` })
        : boton('Activar', 'toggle_on', 'btn-success', { 'data-dd-estado-sucursal': 'activar', 'data-id': String(s.id), 'aria-label': `Activar ${s.nombre}` }),
    );
  }

  const abierto = abiertos.has(String(s.id));
  const desplegar = boton(estado.textos.verModelos, null, 'btn-dd-fantasma px-0 mt-3', {
    'aria-expanded': String(abierto),
    'aria-controls': `dd-modelos-${s.id}`,
    'data-dd-desplegar': String(s.id),
  });
  const flecha = icono('expand_more');
  desplegar.append(flecha);
  girar(flecha, abierto);

  art.append(cabeza, resumen, wa, botones, desplegar, listaModelos(s));
  return art;
}

function pintarLista() {
  lista.setAttribute('aria-busy', 'false');
  pintarContador();
  if (!estado.sucursales.length) return lista.replaceChildren(plantilla('vacio'));
  const ul = el('ul', 'list-unstyled d-grid gap-3 mb-0');
  for (const s of estado.sucursales) {
    const li = el('li');
    li.append(tarjeta(s));
    ul.append(li);
  }
  lista.replaceChildren(ul);
}

async function cargar() {
  esqueleto(lista, 'Cargando sucursales…');
  try {
    const r = await enviarJson('/api/v1/sucursales?detalle=1', undefined, { metodo: 'GET' });
    estado.sucursales = r.sucursales;
    pintarLista();
  } catch (error) {
    estadoError(lista, error);
  }
}

const buscar = (id) => estado.sucursales.find((s) => mismo(s.id, id));

/** Reemplaza solo la tarjeta de la sucursal con lo que devuelve la API (conserva modelos y pares). */
function actualizar(sucursal) {
  const i = estado.sucursales.findIndex((s) => mismo(s.id, sucursal.id));
  if (i < 0) return;
  estado.sucursales[i] = { ...estado.sucursales[i], ...sucursal };
  const vieja = lista.querySelector(`[data-dd-sucursal="${CSS.escape(String(sucursal.id))}"]`);
  const nueva = tarjeta(estado.sucursales[i]);
  if (vieja) vieja.replaceWith(nueva);
  else pintarLista();
  pintarContador();
  return nueva;
}

function pintarContador() {
  const n = estado.sucursales.length;
  const activas = estado.sucursales.filter((s) => s.activa).length;
  contador.textContent = `${n === 1 ? '1 sucursal' : `${n} sucursales`} · ${activas === 1 ? '1 activa' : `${activas} activas`}`;
}

async function cambiarEstado(b) {
  const s = buscar(b.dataset.id);
  if (!s) return;
  const activar = b.dataset.ddEstadoSucursal === 'activar';
  if (!activar) {
    const ok = await confirmar({ titulo: `Desactivar ${s.nombre}`, mensaje: rellenar(estado.textos.desactivar, { sucursal: s.nombre }), textoAceptar: 'Desactivar', peligro: true });
    if (!ok) return;
  }
  ponerCargando(b, true);
  try {
    const r = await enviarJson(`/api/v1/sucursales/${encodeURIComponent(s.id)}`, { activa: activar }, { metodo: 'PATCH' });
    const nueva = actualizar(r.sucursal);
    avisar(activar ? `${s.nombre} está activa` : `${s.nombre} quedó inactiva`, 'exito');
    nueva?.querySelector('[data-dd-estado-sucursal]')?.focus();
  } catch (error) {
    ponerCargando(b, false);
    avisar(error.message, 'peligro');
  }
}

function alternarModelos(b) {
  const id = b.dataset.ddDesplegar;
  const abrir = b.getAttribute('aria-expanded') !== 'true';
  if (abrir) abiertos.add(id);
  else abiertos.delete(id);
  b.setAttribute('aria-expanded', String(abrir));
  girar(b.querySelector('.dd-icono:last-child'), abrir);
  document.getElementById(`dd-modelos-${id}`).hidden = !abrir;
}

lista.addEventListener('click', (e) => {
  if (e.target.closest('[data-dd-reintentar]')) return cargar();
  const desplegar = e.target.closest('[data-dd-desplegar]');
  if (desplegar) return alternarModelos(desplegar);
  const est = e.target.closest('[data-dd-estado-sucursal]');
  if (est) return cambiarEstado(est);
  const wa = e.target.closest('[data-dd-editar-whatsapp]');
  if (wa) return abrirWhatsapp(buscar(wa.dataset.ddEditarWhatsapp), wa);
  return undefined;
});

// ── Editar WhatsApp ────────────────────────────────────────────────────────────────────────────────────
const modalWa = document.getElementById('dd-modal-whatsapp');
const formWa = document.querySelector('[data-dd-form-whatsapp]');
let actual = null;

function abrirWhatsapp(s, disparador) {
  if (!s) return;
  actual = s;
  modalWa.querySelector('[data-dd-whatsapp-sucursal]').textContent = s.nombre;
  formWa.elements.whatsapp.value = s.whatsapp ?? '';
  conexionWa.limpiarErrores();
  abrirModal(modalWa, { disparador, enfocar: '#dd-whatsapp-numero' });
}

const conexionWa = conectarFormulario(formWa, { whatsapp: F10.reglas.whatsapp }, {
  validar: (crudos) => F10.validarWhatsapp(crudos),
  alEnviar: async ({ valores }) => {
    bloquearModal(modalWa, true);
    try {
      return await enviarJson(`/api/v1/sucursales/${encodeURIComponent(actual.id)}`, { whatsapp: valores.whatsapp ?? '' }, { metodo: 'PATCH' });
    } finally {
      bloquearModal(modalWa, false);
    }
  },
  alTerminar: (r) => {
    cerrarModal(modalWa, 'guardado');
    actualizar(r.sucursal);
    avisar(r.sucursal.whatsapp ? 'WhatsApp actualizado' : 'WhatsApp quitado', 'exito');
  },
});

// ── F10 Nueva sucursal ──────────────────────────────────────────────────────────────────────────────────
const formNueva = document.querySelector('[data-dd-form-sucursal]');
conectarFormulario(formNueva, F10.reglas, {
  // El nombre repetido se avisa también en el navegador (M-SU-02); el servidor lo vuelve a verificar (409).
  validar: (crudos) => F10.validar(crudos, { sucursales: estado.sucursales }),
  alEnviar: ({ valores }) => enviarJson('/api/v1/sucursales', { nombre: valores.nombre, whatsapp: valores.whatsapp ?? '' }),
  alTerminar: async (r) => {
    formNueva.reset();
    avisar('Sucursal agregada', 'exito');
    await cargar();
    lista.querySelector(`[data-dd-sucursal="${CSS.escape(String(r.sucursal.id))}"] h3`)?.focus();
  },
});

pintarLista();
