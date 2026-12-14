// K8 Empleados (agente 09). F11 "Nuevo empleado" → modal "Empleado creado" con la contraseña temporal (una sola
// vez); "Personal registrado" con selector de sucursal que reasigna al momento, "Contraseña temporal" (confirmación
// y el mismo modal) y "Eliminar" (no para administradores ni para la cuenta propia).
import * as F11 from '/js/dominio/reglas-campos/empleado.js';
import { conectarFormulario, enviarJson } from '/js/ui/formularios.js';
import { confirmar } from '/js/ui/confirmar.js';
import { avisar } from '/js/ui/toast.js';
import { ponerCargando } from '/js/ui/botones.js';
import { boton, el, esqueleto, estadoError, icono, insignia, mismo, mostrarContrasena, plantilla, rellenar } from './_comun.js';

const nodoDatos = document.getElementById('dd-datos-empleados');
const estado = JSON.parse(nodoDatos?.dataset.json || '{"empleados":[],"sucursales":[],"textos":{}}');
const lista = document.querySelector('[data-dd-lista-empleados]');
const contador = document.querySelector('[data-dd-contador-empleados]');
const form = document.querySelector('[data-dd-form-empleado]');

const puedeEliminar = (e) => e.rol !== 'admin' && !mismo(e.id, estado.usuarioActualId);
const TONO_ROL = { admin: 'acento', encargado: 'info', vendedor: 'neutro' };

/** Activas + la actual del empleado (aunque esté inactiva). */
function opcionesSucursal(e) {
  return estado.sucursales.filter((s) => s.activa || mismo(s.id, e.sucursalId));
}

function selectorSucursal(e) {
  const caja = el('div', 'dd-campo mb-0 min-w-0');
  const id = `dd-empleado-suc-${e.id}`;
  const label = el('label', 'form-label', 'Sucursal');
  label.htmlFor = id;
  const control = el('div', 'dd-campo__control dd-campo__control--con-icono');
  const select = el('select', 'form-select');
  select.id = id;
  select.dataset.ddReasignar = e.usuario;
  select.dataset.valorAnterior = String(e.sucursalId ?? '');
  select.setAttribute('aria-label', `Sucursal de ${e.nombre}`);
  for (const s of opcionesSucursal(e)) {
    const o = el('option', null, s.activa ? s.nombre : `${s.nombre} (inactiva)`);
    o.value = String(s.id);
    o.selected = mismo(s.id, e.sucursalId);
    o.disabled = !s.activa;
    select.append(o);
  }
  const ico = icono('store');
  ico.classList.add('dd-campo__icono');
  control.append(select, ico);
  caja.append(label, control);
  return caja;
}

function tarjeta(e) {
  const art = el('article', 'dd-tarjeta p-3 p-lg-4');
  art.dataset.ddEmpleado = e.usuario;
  art.setAttribute('aria-labelledby', `dd-k8-${e.id}`);
  const fila = el('div', 'row g-3 align-items-center');

  const datos = el('div', 'col-12 col-lg-5 min-w-0');
  const titulo = el('h3', 'h3 mb-1 text-break');
  titulo.id = `dd-k8-${e.id}`;
  titulo.tabIndex = -1;
  titulo.append(document.createTextNode(e.nombre), el('span', 'fw-medium text-atenuado', ` (${e.usuario})`));
  const sub = el('p', 'mb-0 d-flex flex-wrap align-items-center gap-2');
  sub.append(insignia(e.nombreRol, TONO_ROL[e.rol] ?? 'neutro'));
  if (mismo(e.id, estado.usuarioActualId)) sub.append(el('span', 'small text-atenuado', 'Tu cuenta'));
  if (e.contrasenaTemporal) sub.append(el('span', 'small text-atenuado', 'Contraseña temporal pendiente de cambiar'));
  datos.append(titulo, sub);

  const suc = el('div', 'col-12 col-sm-6 col-lg-3');
  if (e.rol === 'admin') {
    const p = el('p', 'mb-0 d-flex align-items-center gap-1 fw-medium');
    p.append(icono('storefront'), document.createTextNode('Todas las sucursales'));
    suc.append(p);
  } else {
    suc.append(selectorSucursal(e));
  }

  const acciones = el('div', 'col-12 col-sm-6 col-lg-4 d-flex flex-wrap gap-2 justify-content-lg-end');
  acciones.append(boton('Contraseña temporal', 'key', 'btn-outline-primary', { 'data-dd-restablecer': e.usuario, 'aria-label': `Contraseña temporal para ${e.usuario}` }));
  if (puedeEliminar(e)) acciones.append(boton('Eliminar', 'person_remove', 'btn-outline-danger', { 'data-dd-eliminar': e.usuario, 'aria-label': `Eliminar a ${e.usuario}` }));

  fila.append(datos, suc, acciones);
  art.append(fila);
  return art;
}

function pintarLista() {
  lista.setAttribute('aria-busy', 'false');
  const n = estado.empleados.length;
  contador.textContent = n === 1 ? '1 cuenta activa' : `${n} cuentas activas`;
  if (!n) return lista.replaceChildren(plantilla('vacio'));
  const ul = el('ul', 'list-unstyled d-grid gap-3 mb-0');
  for (const e of estado.empleados) {
    const li = el('li');
    li.append(tarjeta(e));
    ul.append(li);
  }
  lista.replaceChildren(ul);
}

async function cargar() {
  esqueleto(lista, 'Cargando personal…');
  try {
    const r = await enviarJson('/api/v1/empleados', undefined, { metodo: 'GET' });
    estado.empleados = r.empleados;
    pintarLista();
  } catch (error) {
    estadoError(lista, error);
  }
}

const buscar = (usuario) => estado.empleados.find((e) => e.usuario === usuario);

async function reasignar(select) {
  const e = buscar(select.dataset.ddReasignar);
  if (!e) return;
  select.disabled = true;
  try {
    const r = await enviarJson(`/api/v1/empleados/${encodeURIComponent(e.usuario)}`, { sucursalId: select.value }, { metodo: 'PATCH' });
    Object.assign(e, r.empleado);
    select.dataset.valorAnterior = select.value;
    avisar('Sucursal asignada', 'exito');
  } catch (error) {
    select.value = select.dataset.valorAnterior;
    avisar(error.message, 'peligro');
  } finally {
    select.disabled = false;
  }
}

async function restablecer(b) {
  const e = buscar(b.dataset.ddRestablecer);
  if (!e) return;
  const ok = await confirmar({ titulo: 'Contraseña temporal', mensaje: rellenar(estado.textos.restablecer, { usuario: e.usuario }), textoAceptar: 'Generar contraseña' });
  if (!ok) return;
  ponerCargando(b, true);
  try {
    const r = await enviarJson(`/api/v1/usuarios/${encodeURIComponent(e.usuario)}/contrasena-temporal`, {});
    ponerCargando(b, false);
    e.contrasenaTemporal = true;
    await mostrarContrasena({ titulo: 'Contraseña temporal', usuario: e.usuario, contrasena: r.contrasenaTemporal, aviso: estado.textos.aviso, disparador: b });
    reemplazar(e);
  } catch (error) {
    ponerCargando(b, false);
    avisar(error.message, 'peligro');
  }
}

function reemplazar(e) {
  const vieja = lista.querySelector(`[data-dd-empleado="${CSS.escape(e.usuario)}"]`);
  if (vieja) vieja.replaceWith(tarjeta(e));
}

async function eliminar(b) {
  const e = buscar(b.dataset.ddEliminar);
  if (!e) return;
  const ok = await confirmar({ titulo: 'Eliminar acceso', mensaje: rellenar(estado.textos.eliminar, { usuario: e.usuario }), textoAceptar: 'Eliminar', peligro: true });
  if (!ok) return;
  ponerCargando(b, true);
  try {
    await enviarJson(`/api/v1/empleados/${encodeURIComponent(e.usuario)}`, undefined, { metodo: 'DELETE' });
    estado.empleados = estado.empleados.filter((x) => x.usuario !== e.usuario);
    pintarLista();
    avisar(`Se eliminó el acceso de ${e.usuario}`, 'exito');
    // La tarjeta ya no existe: el foco va al encabezado "Personal registrado".
    const encabezado = contador.previousElementSibling;
    encabezado.tabIndex = -1;
    encabezado.focus();
  } catch (error) {
    ponerCargando(b, false);
    avisar(error.message, 'peligro');
  }
}

lista.addEventListener('click', (ev) => {
  if (ev.target.closest('[data-dd-reintentar]')) return cargar();
  const r = ev.target.closest('[data-dd-restablecer]');
  if (r) return restablecer(r);
  const x = ev.target.closest('[data-dd-eliminar]');
  if (x) return eliminar(x);
  return undefined;
});
lista.addEventListener('change', (ev) => {
  if (ev.target.matches('[data-dd-reasignar]')) reasignar(ev.target);
});

// ── F11 Nuevo empleado ──────────────────────────────────────────────────────────────────────────────────
const contexto = () => ({ sucursales: estado.sucursales });
conectarFormulario(form, F11.reglas, {
  contexto,
  validar: (crudos) => F11.validar(crudos, contexto()),
  alEnviar: ({ valores }) => enviarJson('/api/v1/empleados', valores),
  alTerminar: async (r) => {
    form.reset();
    estado.empleados = [...estado.empleados, r.empleado];
    avisar(estado.textos.creado, 'exito');
    await mostrarContrasena({ titulo: estado.textos.creado, usuario: r.empleado.usuario, contrasena: r.contrasenaTemporal, aviso: estado.textos.aviso, disparador: form.querySelector('[type="submit"]') });
    await cargar();
  },
});

pintarLista();
