// Campos dirigidos por reglas: valida en el navegador con las MISMAS reglas del dominio (/js/dominio/).
//
//   import { F2 } from '/js/dominio/reglas-campos/index.js';
//   import { conectarFormulario, enviarJson } from '/js/ui/formularios.js';
//   conectarFormulario(form, F2.reglas, {
//     validar: F2.validar,                                   // opcional: validación completa del formulario
//     alEnviar: ({ valores }) => enviarJson('/api/v1/cuentas', valores),   // opcional: sin él, envío tradicional
//   });
//
// - Valida al salir de cada campo y al enviar; pinta el anillo rojo (.is-invalid), el mensaje bajo el campo
//   ([data-dd-error-de="<campo>"]) y un resumen al inicio con TODOS los errores (§10).
// - Errores 400 de la API (`error.campos`) se pintan en los mismos campos.
// - Enfoca el primer campo con error. Nunca borra lo capturado.
// - Botón de envío deshabilitado y con spinner mientras se envía.
import { validarCampo, validarFormulario } from '/js/dominio/reglas-campos/motor.js';
import { mensaje } from '/js/dominio/mensajes.js';
import { ponerCargando } from './botones.js';

/** Error de la API con el formato §11: `{ error: { tipo, mensaje, campos } }`. */
export class ErrorApi extends Error {
  constructor({ tipo = 'interno', mensaje: texto = mensaje('M-GEN-06'), campos = {} } = {}, estado = 0) {
    super(texto);
    this.name = 'ErrorApi';
    this.tipo = tipo;
    this.campos = campos ?? {};
    this.estado = estado;
  }
}

/**
 * fetch JSON con el formato de errores de la API. Sin red → ErrorApi tipo "sin_conexion" con M-GEN-05.
 * @returns {Promise<any>} cuerpo JSON de la respuesta (o null si 204)
 */
export async function enviarJson(url, cuerpo, { metodo = 'POST', encabezados = {} } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(url, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...encabezados },
      credentials: 'same-origin',
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi({ tipo: 'sin_conexion', mensaje: mensaje('M-GEN-05') }, 0);
  }
  if (respuesta.status === 204) return null;
  let datos = null;
  try { datos = await respuesta.json(); } catch { /* cuerpo vacío o no JSON */ }
  if (!respuesta.ok) throw new ErrorApi(datos?.error ?? {}, respuesta.status);
  return datos;
}

function controlesDe(form, nombre) {
  return [...form.elements].filter((el) => el.name === nombre);
}

function leerValor(form, nombre, regla) {
  const controles = controlesDe(form, nombre);
  if (!controles.length) return undefined;
  const primero = controles[0];
  if (regla?.tipo === 'array') {
    return controles.filter((c) => (c.type === 'checkbox' || c.type === 'radio' ? c.checked : true)).map((c) => c.value).filter((v) => v !== '');
  }
  if (primero.type === 'checkbox' && controles.length === 1) return primero.checked;
  if (primero.type === 'radio') return controles.find((c) => c.checked)?.value ?? '';
  if (primero.tagName === 'SELECT' && primero.multiple) return [...primero.selectedOptions].map((o) => o.value);
  if (primero.type === 'file') return primero.files;
  return primero.value;
}

/** Valores crudos de todos los campos del formulario que tienen regla. */
export function leerValores(form, reglas) {
  return Object.fromEntries(Object.keys(reglas).map((id) => [id, leerValor(form, id, reglas[id])]));
}

function contenedorError(form, nombre) {
  return form.querySelector(`[data-dd-error-de="${CSS.escape(nombre)}"]`);
}

function pintarCampo(form, nombre, texto) {
  const controles = controlesDe(form, nombre);
  const caja = contenedorError(form, nombre);
  for (const c of controles) {
    if (texto) {
      c.classList.add('is-invalid');
      c.setAttribute('aria-invalid', 'true');
    } else {
      c.classList.remove('is-invalid');
      c.removeAttribute('aria-invalid');
    }
  }
  // grupo (chips-casilla, radios): marca el contenedor del grupo
  const grupo = form.querySelector(`[data-dd-grupo="${CSS.escape(nombre)}"]`);
  grupo?.classList.toggle('dd-grupo--invalido', Boolean(texto));
  if (caja) caja.textContent = texto || '';
}

function resumen(form) {
  let caja = form.querySelector('[data-dd-resumen-errores]');
  if (!caja) {
    caja = document.createElement('div');
    caja.className = 'dd-resumen-errores';
    caja.setAttribute('data-dd-resumen-errores', '');
    caja.setAttribute('role', 'alert');
    caja.setAttribute('tabindex', '-1');
    caja.hidden = true;
    form.prepend(caja);
  }
  return caja;
}

function idDeControl(form, nombre) {
  const c = controlesDe(form, nombre)[0];
  if (!c) return null;
  if (!c.id) c.id = `${form.id || 'f'}-${nombre}`.replace(/[^\w-]/g, '-');
  return c.id;
}

/**
 * Pinta errores en los campos y en el resumen.
 * @param {HTMLFormElement} form
 * @param {Record<string,string>} campos errores por campo
 * @param {string[]} [generales] errores sin campo (o mensaje de la API)
 */
export function pintarErrores(form, campos = {}, generales = []) {
  const nombres = new Set([...form.querySelectorAll('[data-dd-error-de]')].map((e) => e.dataset.ddErrorDe));
  for (const n of nombres) pintarCampo(form, n, campos[n]);
  for (const [n, t] of Object.entries(campos)) if (!nombres.has(n)) pintarCampo(form, n, t);

  const caja = resumen(form);
  const lista = [];
  for (const [n, t] of Object.entries(campos)) lista.push({ texto: t, id: idDeControl(form, n) });
  for (const t of generales) if (t && !lista.some((x) => x.texto === t)) lista.push({ texto: t, id: null });
  caja.replaceChildren();
  if (!lista.length) { caja.hidden = true; return; }
  const titulo = document.createElement('p');
  titulo.className = 'dd-resumen-errores__titulo';
  titulo.innerHTML = '<span class="material-symbols-rounded dd-icono dd-icono--relleno" aria-hidden="true">cancel</span>';
  titulo.append(document.createTextNode(lista.length === 1 ? 'Corrige este dato para continuar:' : `Corrige estos ${lista.length} datos para continuar:`));
  const ul = document.createElement('ul');
  for (const { texto, id } of lista) {
    const li = document.createElement('li');
    if (id) {
      const a = document.createElement('a');
      a.href = `#${id}`;
      a.textContent = texto;
      a.addEventListener('click', (e) => { e.preventDefault(); document.getElementById(id)?.focus(); });
      li.append(a);
    } else li.textContent = texto;
    ul.append(li);
  }
  caja.append(titulo, ul);
  caja.hidden = false;
}

/** Quita todos los errores pintados. */
export function limpiarErrores(form) {
  pintarErrores(form, {}, []);
}

function enfocarPrimerError(form, campos) {
  const primero = [...form.elements].find((el) => el.name && campos[el.name] && !el.disabled && el.type !== 'hidden');
  if (primero) primero.focus();
  else resumen(form).focus();
}

/**
 * Conecta un formulario a sus reglas.
 * @param {HTMLFormElement} form
 * @param {Record<string, object>} reglas reglas del dominio (F1…F14 .reglas)
 * @param {{
 *   alEnviar?: (args: { valores: object, crudos: object, form: HTMLFormElement, boton: HTMLButtonElement|null }) => Promise<any>,
 *   validar?: (crudos: object) => { valido: boolean, campos: object, valores: object, errores: string[] },
 *   contexto?: object | (() => object),
 *   alTerminar?: (resultado: any) => void,
 *   alFallar?: (error: Error) => void,
 * }} [opciones]
 * @returns {{ validar: () => boolean, pintarErrores: Function, limpiarErrores: Function, valores: () => object }}
 */
export function conectarFormulario(form, reglas, { alEnviar, validar, contexto = {}, alTerminar, alFallar } = {}) {
  form.setAttribute('novalidate', '');
  const ctx = () => (typeof contexto === 'function' ? contexto() : contexto);
  const tocados = new Set();
  let enviando = false;

  const validarTodo = () => {
    const crudos = leerValores(form, reglas);
    return validar ? validar(crudos, ctx()) : validarFormulario(reglas, crudos, { contexto: ctx() });
  };

  // Al salir de cada campo
  form.addEventListener('focusout', (e) => {
    const nombre = e.target?.name;
    if (!nombre || !reglas[nombre]) return;
    tocados.add(nombre);
    const r = validarCampo(reglas[nombre], leerValor(form, nombre, reglas[nombre]), ctx());
    pintarCampo(form, nombre, r.error);
  });
  // Mientras escribe en un campo que ya tenía error: se limpia en cuanto es válido
  form.addEventListener('input', (e) => {
    const nombre = e.target?.name;
    if (!nombre || !reglas[nombre] || !e.target.classList.contains('is-invalid')) return;
    const r = validarCampo(reglas[nombre], leerValor(form, nombre, reglas[nombre]), ctx());
    if (!r.error) pintarCampo(form, nombre, null);
  });

  form.addEventListener('submit', async (e) => {
    if (enviando) { e.preventDefault(); return; }
    const resultado = validarTodo();
    if (!resultado.valido) {
      e.preventDefault();
      pintarErrores(form, resultado.campos, resultado.errores);
      enfocarPrimerError(form, resultado.campos);
      return;
    }
    limpiarErrores(form);
    const boton = e.submitter ?? form.querySelector('[type="submit"]');
    if (!alEnviar) {
      // Envío tradicional (POST de página): solo spinner; el servidor vuelve a pintar si hay error.
      ponerCargando(boton, true);
      return;
    }
    e.preventDefault();
    enviando = true;
    ponerCargando(boton, true);
    try {
      const r = await alEnviar({ valores: resultado.valores, crudos: leerValores(form, reglas), form, boton });
      alTerminar?.(r);
    } catch (error) {
      const campos = error?.campos ?? {};
      pintarErrores(form, campos, [error?.message || mensaje('M-GEN-06')]);
      enfocarPrimerError(form, campos);
      alFallar?.(error);
    } finally {
      enviando = false;
      ponerCargando(boton, false);
    }
  });

  // Errores que vienen pintados por el servidor (POST tradicional) → también al resumen
  const iniciales = Object.fromEntries(
    [...form.querySelectorAll('[data-dd-error-de]')].filter((c) => c.textContent.trim()).map((c) => [c.dataset.ddErrorDe, c.textContent.trim()]),
  );
  if (Object.keys(iniciales).length) {
    pintarErrores(form, iniciales);
    enfocarPrimerError(form, iniciales);
  }

  return {
    validar: () => {
      const r = validarTodo();
      pintarErrores(form, r.campos, r.errores);
      return r.valido;
    },
    pintarErrores: (campos, generales) => pintarErrores(form, campos, generales),
    limpiarErrores: () => limpiarErrores(form),
    valores: () => validarTodo().valores,
  };
}
