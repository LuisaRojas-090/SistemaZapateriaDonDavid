// Motor de reglas de campos: una sola definición por campo sirve para validar en el servidor,
// validar en el navegador y pintar los atributos HTML del control.
//
// Propiedades de una regla:
//   identificador, etiqueta, control, placeholder, ayuda, tipo ('string'|'number'|'boolean'|'array'),
//   obligatorio, minimo, maximo (número o función(contexto)), entero, decimales, paso,
//   formato (RegExp o función(valor, contexto) → boolean), patronHtml, opciones (lista o función(contexto)),
//   transformar (lista de nombres de TRANSFORMACIONES), mensajes { obligatorio, tipo, minimo, maximo, formato, opciones },
//   porOmision, autocompletar, html (atributos que reemplazan a los calculados; null los quita).
//
// Orden de validación de un campo: transformar → obligatorio → tipo → longitud/rango → formato/opciones.
import { mensaje } from '../mensajes.js';
import { numero } from '../reglas-negocio/formato.js';

export const TRANSFORMACIONES = Object.freeze({
  recortar: (v) => (typeof v === 'string' ? v.trim() : v),
  minusculas: (v) => (typeof v === 'string' ? v.toLowerCase() : v),
  mayusculas: (v) => (typeof v === 'string' ? v.toUpperCase() : v),
  soloDigitos: (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\D/g, '') : v),
  espaciosSimples: (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ') : v),
});

const MENSAJES_POR_OMISION = Object.freeze({
  obligatorio: 'M-GEN-01',
  tipo: 'M-GEN-04',
  minimoTexto: 'M-GEN-02',
  maximoTexto: 'M-GEN-03',
  rango: 'M-GEN-07',
  opciones: 'M-GEN-08',
  formato: 'M-GEN-08',
});

/** Define una regla congelada (ayuda a escribir los archivos de formularios). */
export function definirRegla(regla) {
  return Object.freeze({ tipo: 'string', obligatorio: false, transformar: [], mensajes: {}, ...regla });
}

/** Define el conjunto de reglas de un formulario: `{ campo: regla }`. */
export function definirReglas(reglas) {
  return Object.freeze(
    Object.fromEntries(Object.entries(reglas).map(([id, r]) => [id, definirRegla({ identificador: id, ...r })])),
  );
}

const resolverValor = (v, contexto) => (typeof v === 'function' ? v(contexto) : v);

function estaVacio(valor) {
  return valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '') || (Array.isArray(valor) && valor.length === 0);
}

function valorVacio(regla) {
  if (regla.porOmision !== undefined) return regla.porOmision;
  if (regla.tipo === 'number') return null;
  if (regla.tipo === 'array') return [];
  if (regla.tipo === 'boolean') return false;
  return '';
}

function valoresDeOpciones(opciones) {
  return (opciones ?? []).map((o) => (o !== null && typeof o === 'object' ? o.valor : o)).map(String);
}

/**
 * Valida un campo.
 * @returns {{ valor: any, error: string|null, codigo: string|null }}
 */
export function validarCampo(regla, crudo, contexto = {}) {
  const error = (clave, codigoPorOmision, datos = {}) => {
    const codigo = regla.mensajes?.[clave] ?? codigoPorOmision;
    return { valor: crudo, error: mensaje(codigo, datos), codigo };
  };

  // 1. Transformar
  let valor = crudo;
  if (Array.isArray(valor) && regla.tipo !== 'array') valor = valor[valor.length - 1];
  for (const nombre of regla.transformar ?? []) valor = TRANSFORMACIONES[nombre]?.(valor) ?? valor;

  // 2. Obligatorio
  if (regla.tipo === 'boolean') {
    valor = valor === true || ['true', '1', 'on', 'si', 'sí'].includes(String(valor ?? '').toLowerCase());
    if (regla.obligatorio && !valor) return error('obligatorio', MENSAJES_POR_OMISION.obligatorio);
    return { valor, error: null, codigo: null };
  }
  if (estaVacio(valor)) {
    if (regla.obligatorio) return error('obligatorio', MENSAJES_POR_OMISION.obligatorio);
    return { valor: valorVacio(regla), error: null, codigo: null };
  }

  const minimo = resolverValor(regla.minimo, contexto);
  const maximo = resolverValor(regla.maximo, contexto);
  const datosRango = {
    min: minimo === undefined || minimo === null ? '' : numero(minimo),
    max: maximo === undefined || maximo === null ? '' : numero(maximo),
  };

  // 3. Tipo
  if (regla.tipo === 'number') {
    const texto = typeof valor === 'string' ? valor.trim().replace(/,/g, '') : valor;
    const n = typeof texto === 'number' ? texto : texto === '' ? NaN : Number(texto);
    if (!Number.isFinite(n)) return error('tipo', MENSAJES_POR_OMISION.tipo);
    if (regla.entero && !Number.isInteger(n)) return error('tipo', MENSAJES_POR_OMISION.tipo);
    if (regla.decimales !== undefined && Math.abs(n * 10 ** regla.decimales - Math.round(n * 10 ** regla.decimales)) > 1e-6) {
      return error('tipo', MENSAJES_POR_OMISION.tipo);
    }
    valor = n;
    // 4. Rango
    if (minimo !== undefined && minimo !== null && n < minimo) return error('minimo', MENSAJES_POR_OMISION.rango, datosRango);
    if (maximo !== undefined && maximo !== null && n > maximo) return error('maximo', MENSAJES_POR_OMISION.rango, datosRango);
  } else if (regla.tipo === 'array') {
    valor = Array.isArray(valor) ? valor : [valor];
    if (minimo !== undefined && minimo !== null && valor.length < minimo) return error('minimo', MENSAJES_POR_OMISION.obligatorio, datosRango);
    if (maximo !== undefined && maximo !== null && valor.length > maximo) return error('maximo', MENSAJES_POR_OMISION.opciones, datosRango);
  } else {
    if (typeof valor !== 'string') valor = String(valor);
    // 4. Longitud
    if (minimo !== undefined && minimo !== null && valor.length < minimo) return error('minimo', MENSAJES_POR_OMISION.minimoTexto, { min: minimo });
    if (maximo !== undefined && maximo !== null && valor.length > maximo) return error('maximo', MENSAJES_POR_OMISION.maximoTexto, { max: maximo });
  }

  // 5. Formato y opciones
  if (regla.formato) {
    const valido = regla.formato instanceof RegExp ? regla.formato.test(String(valor)) : regla.formato(valor, contexto);
    if (!valido) return error('formato', MENSAJES_POR_OMISION.formato);
  }
  const opciones = resolverValor(regla.opciones, contexto);
  if (opciones) {
    const permitidos = valoresDeOpciones(opciones);
    const elegidos = Array.isArray(valor) ? valor : [valor];
    if (!elegidos.every((v) => permitidos.includes(String(v)))) return error('opciones', MENSAJES_POR_OMISION.opciones);
    if (regla.tipo !== 'number' && !Array.isArray(valor)) {
      // conserva el tipo original de la opción (p. ej. ids numéricos)
      const original = opciones.map((o) => (o !== null && typeof o === 'object' ? o.valor : o)).find((o) => String(o) === String(valor));
      if (original !== undefined) valor = original;
    }
  }
  return { valor, error: null, codigo: null };
}

/**
 * Valida todo el formulario: cada campo por separado (acumulando errores) y luego las reglas
 * de consistencia entre campos.
 * @param {Record<string, object>} reglas
 * @param {object} datos
 * @param {{ contexto?: object, consistencia?: (valores, agregarError, contexto) => void }} [opciones]
 * @returns {{ valido: boolean, campos: Record<string,string>, valores: object, errores: string[] }}
 */
export function validarFormulario(reglas, datos = {}, { contexto = {}, consistencia } = {}) {
  const campos = {};
  const valores = {};
  for (const [id, regla] of Object.entries(reglas)) {
    const r = validarCampo(regla, datos?.[id], contexto);
    valores[id] = r.valor;
    if (r.error) campos[id] = r.error;
  }
  const errores = [];
  const agregarError = (campo, codigoOTexto, datosMensaje = {}) => {
    const texto = /^M-[A-Z]+-\d+$/.test(codigoOTexto) ? mensaje(codigoOTexto, datosMensaje) : codigoOTexto;
    if (campo && !campos[campo]) campos[campo] = texto;
    if (!campo) errores.push(texto);
  };
  if (consistencia) consistencia(valores, agregarError, contexto, campos);
  for (const texto of Object.values(campos)) if (!errores.includes(texto)) errores.push(texto);
  return { valido: Object.keys(campos).length === 0 && errores.length === 0, campos, valores, errores };
}

/**
 * Lee filtros (query string): un valor inválido se reemplaza por su valor por omisión, sin error.
 * @returns {object} valores
 */
export function leerFiltros(reglas, datos = {}, contexto = {}) {
  const valores = {};
  for (const [id, regla] of Object.entries(reglas)) {
    const r = validarCampo(regla, datos?.[id], contexto);
    valores[id] = r.error ? valorVacio(regla) : r.valor;
  }
  return valores;
}

const TIPOS_INPUT = Object.freeze({
  texto: 'text',
  contrasena: 'password',
  numero: 'number',
  numerico: 'text',
  busqueda: 'search',
  archivo: 'file',
  casilla: 'checkbox',
});

/**
 * Atributos HTML del control a partir de la regla (sin repetir valores en las vistas).
 * @returns {Record<string, string|number|boolean>}
 */
export function atributosHtml(regla, contexto = {}) {
  const minimo = resolverValor(regla.minimo, contexto);
  const maximo = resolverValor(regla.maximo, contexto);
  const a = { name: regla.identificador };
  if (TIPOS_INPUT[regla.control]) a.type = TIPOS_INPUT[regla.control];
  if (regla.obligatorio) a.required = true;
  if (regla.tipo === 'number') {
    if (minimo !== undefined && minimo !== null) a.min = minimo;
    if (maximo !== undefined && maximo !== null) a.max = maximo;
    a.step = regla.paso ?? (regla.entero ? 1 : regla.decimales ? 10 ** -regla.decimales : 'any');
    a.inputmode = regla.entero ? 'numeric' : 'decimal';
  } else if (regla.tipo === 'string' && regla.control !== 'selector') {
    if (minimo !== undefined && minimo !== null && minimo > 0) a.minlength = minimo;
    if (maximo !== undefined && maximo !== null) a.maxlength = maximo;
  }
  if (regla.control === 'numerico') a.inputmode = 'numeric';
  if (regla.patronHtml) a.pattern = regla.patronHtml;
  const placeholder = resolverValor(regla.placeholder, contexto);
  if (placeholder) a.placeholder = placeholder;
  if (regla.autocompletar) a.autocomplete = regla.autocompletar;
  for (const [k, v] of Object.entries(regla.html ?? {})) {
    if (v === null || v === undefined || v === false) delete a[k];
    else a[k] = v;
  }
  return a;
}

const escapar = (v) =>
  String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Los mismos atributos como texto listo para EJS (`<input <%- atributosHtmlTexto(regla) %>>`). */
export function atributosHtmlTexto(regla, contexto = {}) {
  return Object.entries(atributosHtml(regla, contexto))
    .map(([k, v]) => (v === true ? k : `${k}="${escapar(v)}"`))
    .join(' ');
}

/** Texto de ayuda resuelto (puede depender del contexto). */
export function ayuda(regla, contexto = {}) {
  return resolverValor(regla.ayuda, contexto) ?? '';
}

/** Opciones resueltas `{ valor, etiqueta }[]` para pintar un selector. */
export function opciones(regla, contexto = {}) {
  return (resolverValor(regla.opciones, contexto) ?? []).map((o) =>
    o !== null && typeof o === 'object' ? o : { valor: o, etiqueta: String(o) },
  );
}
