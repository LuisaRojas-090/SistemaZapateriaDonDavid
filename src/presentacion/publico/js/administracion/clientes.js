// K7 Clientes (agente 09). Tarjeta por cliente (bloqueados primero), búsqueda por nombre, usuario o teléfono
// (la API vuelve a revisar vencimientos antes de listar), "Desbloquear" con confirmación y "Contraseña temporal".
import { enviarJson } from '/js/ui/formularios.js';
import { confirmar } from '/js/ui/confirmar.js';
import { avisar } from '/js/ui/toast.js';
import { ponerCargando } from '/js/ui/botones.js';
import { boton, el, esqueleto, estadoError, insignia, mostrarContrasena, plantilla, rellenar, telefonoLegible } from './_comun.js';

const nodoDatos = document.getElementById('dd-datos-clientes');
const estado = JSON.parse(nodoDatos?.dataset.json || '{"clientes":[],"total":0,"textos":{}}');
const lista = document.querySelector('[data-dd-lista-clientes]');
const contador = document.querySelector('[data-dd-contador-clientes]');
const formBuscar = document.querySelector('[data-dd-filtros-clientes]');
const ESPERA_BUSQUEDA = 350;

function textoCliente(c) {
  const apartados = c.apartados === 1 ? '1 apartado' : `${c.apartados} apartados`;
  return `Tel. ${telefonoLegible(c.telefono) || '—'} · ${apartados} · Incumplimientos activos ${c.incumplimientosActivos}/${estado.limite}`;
}

function tarjeta(c) {
  const art = el('article', 'dd-tarjeta p-4');
  art.dataset.ddCliente = c.usuario;
  art.setAttribute('aria-labelledby', `dd-k7-${c.usuario}`);
  const cabeza = el('div', 'd-flex flex-wrap align-items-start justify-content-between gap-2 mb-2');
  const titulo = el('h3', 'h3 mb-0 min-w-0 text-break');
  titulo.id = `dd-k7-${c.usuario}`;
  titulo.tabIndex = -1;
  titulo.append(document.createTextNode(c.nombre), el('span', 'fw-medium text-atenuado', ` (${c.usuario})`));
  cabeza.append(titulo, insignia(c.bloqueado ? 'Bloqueado' : 'Activo', c.bloqueado ? 'peligro' : 'exito'));
  art.append(cabeza, el('p', 'mb-1', textoCliente(c)));

  if (c.bloqueado && c.motivoBloqueo) {
    const motivo = el('p', 'small mb-1');
    motivo.append(el('span', 'fw-semibold', 'Motivo: '), document.createTextNode(c.motivoBloqueo));
    art.append(motivo);
  }
  if (c.incumplimientos.length) {
    art.append(el('p', 'small text-atenuado mb-0', `Historial: ${c.incumplimientos.join(', ')}`));
  }

  const botones = el('div', 'd-flex flex-wrap gap-2 mt-3');
  if (c.bloqueado) botones.append(boton('Desbloquear', 'lock_open', 'btn-success', { 'data-dd-desbloquear': c.usuario, 'aria-label': `Desbloquear a ${c.usuario}` }));
  botones.append(boton('Contraseña temporal', 'key', 'btn-outline-primary', { 'data-dd-restablecer': c.usuario, 'aria-label': `Contraseña temporal para ${c.usuario}` }));
  art.append(botones);
  return art;
}

function pintarLista() {
  lista.setAttribute('aria-busy', 'false');
  pintarContador();
  const n = estado.clientes.length;
  if (!estado.total) return lista.replaceChildren(plantilla('vacio'));
  if (!n) return lista.replaceChildren(plantilla('sin-resultados'));
  const ul = el('ul', 'list-unstyled d-grid gap-3 mb-0');
  for (const c of estado.clientes) {
    const li = el('li');
    li.append(tarjeta(c));
    ul.append(li);
  }
  lista.replaceChildren(ul);
}

let pedido = 0;
async function cargar() {
  const buscar = formBuscar.elements.buscar.value.trim();
  const params = new URLSearchParams(buscar ? { buscar } : {});
  const mio = ++pedido;
  esqueleto(lista, 'Cargando clientes…');
  try {
    const r = await enviarJson(`/api/v1/clientes?${params}`, undefined, { metodo: 'GET' });
    if (mio !== pedido) return; // llegó una búsqueda más reciente
    estado.clientes = r.clientes;
    if (!buscar) estado.total = r.clientes.length;
    history.replaceState(null, '', `/panel/clientes${buscar ? `?${params}` : ''}`);
    pintarLista();
  } catch (error) {
    if (mio === pedido) estadoError(lista, error);
  }
}

function reemplazar(c) {
  const i = estado.clientes.findIndex((x) => x.usuario === c.usuario);
  if (i >= 0) estado.clientes[i] = c;
  const vieja = lista.querySelector(`[data-dd-cliente="${CSS.escape(c.usuario)}"]`);
  const nueva = tarjeta(c);
  if (vieja) vieja.replaceWith(nueva);
  return nueva;
}

async function desbloquear(b) {
  const c = estado.clientes.find((x) => x.usuario === b.dataset.ddDesbloquear);
  if (!c) return;
  const ok = await confirmar({ titulo: 'Desbloquear cliente', mensaje: rellenar(estado.textos.desbloquear, { usuario: c.usuario }), textoAceptar: 'Desbloquear' });
  if (!ok) return;
  ponerCargando(b, true);
  try {
    const r = await enviarJson(`/api/v1/clientes/${encodeURIComponent(c.usuario)}/desbloqueo`, {});
    const nueva = reemplazar(r.cliente);
    pintarContador();
    avisar('Cliente desbloqueado', 'exito');
    nueva.querySelector('h3')?.focus();
  } catch (error) {
    ponerCargando(b, false);
    avisar(error.message, 'peligro');
  }
}

function pintarContador() {
  const n = estado.clientes.length;
  const bloqueados = estado.clientes.filter((c) => c.bloqueado).length;
  contador.textContent = `${n === 1 ? '1 cliente' : `${n} clientes`}${bloqueados ? ` · ${bloqueados === 1 ? '1 bloqueado' : `${bloqueados} bloqueados`}` : ''}`;
}

async function restablecer(b) {
  const usuario = b.dataset.ddRestablecer;
  const ok = await confirmar({ titulo: 'Contraseña temporal', mensaje: rellenar(estado.textos.restablecer, { usuario }), textoAceptar: 'Generar contraseña' });
  if (!ok) return;
  ponerCargando(b, true);
  try {
    const r = await enviarJson(`/api/v1/usuarios/${encodeURIComponent(usuario)}/contrasena-temporal`, {});
    ponerCargando(b, false);
    await mostrarContrasena({ titulo: 'Contraseña temporal', usuario, contrasena: r.contrasenaTemporal, aviso: estado.textos.aviso, disparador: b });
  } catch (error) {
    ponerCargando(b, false);
    avisar(error.message, 'peligro');
  }
}

lista.addEventListener('click', (e) => {
  if (e.target.closest('[data-dd-reintentar]')) return cargar();
  const d = e.target.closest('[data-dd-desbloquear]');
  if (d) return desbloquear(d);
  const r = e.target.closest('[data-dd-restablecer]');
  if (r) return restablecer(r);
  return undefined;
});

let espera = null;
formBuscar.addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(espera);
  cargar();
});
formBuscar.addEventListener('input', () => {
  clearTimeout(espera);
  espera = setTimeout(cargar, ESPERA_BUSQUEDA);
});
formBuscar.addEventListener('dd:buscador-limpio', () => {
  clearTimeout(espera);
  cargar();
});

pintarLista();
