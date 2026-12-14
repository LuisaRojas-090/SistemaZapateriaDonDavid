// Piezas comunes de K7, K8 y K9 (agente 09). No toca el DOM al importarse (lo prueban las unitarias en Node).
import { abrirModal } from '/js/ui/modal.js';
import { avisar } from '/js/ui/toast.js';

/** Sustituye {clave} por su valor (mismo algoritmo que modulos/administracion/modelos-vista.js). */
export function rellenar(plantilla, datos) {
  return plantilla.replace(/\{(\w+)\}/g, (_, c) => String(datos[c] ?? ''));
}

/** "4181234567" → "418 123 4567". */
export function telefonoLegible(numero) {
  const d = String(numero ?? '').replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : String(numero ?? '');
}

export const mismo = (a, b) => String(a) === String(b);

export function el(etiqueta, clase, texto) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto !== undefined && texto !== null) n.textContent = texto;
  return n;
}

export function icono(nombre, relleno = false) {
  const s = el('span', `material-symbols-rounded dd-icono${relleno ? ' dd-icono--relleno' : ''}`, nombre);
  s.setAttribute('aria-hidden', 'true');
  return s;
}

/** Botón con ícono y texto visible (`btn-sm` completa los 44 px con ::after, componentes.md §7). */
export function boton(texto, nombreIcono, clase, atributos = {}) {
  const b = el('button', `btn btn-sm ${clase}`);
  b.type = 'button';
  if (nombreIcono) b.append(icono(nombreIcono));
  b.append(el('span', '', texto));
  for (const [k, v] of Object.entries(atributos)) b.setAttribute(k, v);
  return b;
}

/** Enlace con aspecto de botón. */
export function enlaceBoton(texto, nombreIcono, clase, href, atributos = {}) {
  const a = el('a', `btn btn-sm ${clase}`);
  a.href = href;
  if (nombreIcono) a.append(icono(nombreIcono));
  a.append(el('span', '', texto));
  for (const [k, v] of Object.entries(atributos)) a.setAttribute(k, v);
  return a;
}

export function insignia(texto, tono) {
  return el('span', `dd-insignia dd-insignia--${tono}`, texto);
}

/** Copia de una plantilla `<template data-dd-plantilla-<nombre>>`. */
export function plantilla(nombre) {
  return document.querySelector(`template[data-dd-plantilla-${nombre}]`).content.cloneNode(true);
}

/** Esqueleto de lista mientras se recarga (componentes.md §7.9). */
export function esqueleto(lista, texto) {
  lista.setAttribute('aria-busy', 'true');
  const caja = el('div', 'dd-esqueletos dd-esqueletos--lista');
  caja.setAttribute('role', 'status');
  caja.append(el('span', 'dd-visualmente-oculto', texto));
  for (let i = 0; i < 3; i++) caja.append(el('div', 'dd-esqueleto dd-esqueleto--fila'));
  lista.replaceChildren(caja);
}

/** Estado de error con "Reintentar" (el botón lleva data-dd-reintentar). */
export function estadoError(lista, error) {
  lista.setAttribute('aria-busy', 'false');
  const p = plantilla('error');
  const texto = p.querySelector('.dd-estado__texto');
  if (texto && error?.message) texto.textContent = error.message;
  lista.replaceChildren(p);
}

/**
 * Muestra la contraseña temporal UNA vez en el modal compartido; al cerrarlo se borra del DOM.
 * @param {{ titulo: string, usuario: string, contrasena: string, aviso: string, disparador?: Element }} datos
 */
export async function mostrarContrasena({ titulo, usuario, contrasena, aviso, disparador }) {
  const modal = document.getElementById('dd-modal-contrasena');
  const texto = modal.querySelector('[data-dd-contrasena-texto]');
  modal.querySelector('#dd-modal-contrasena-titulo').textContent = titulo;
  modal.querySelector('[data-dd-contrasena-usuario]').textContent = usuario;
  modal.querySelector('[data-dd-contrasena-aviso]').textContent = aviso;
  texto.textContent = contrasena;
  const copiar = modal.querySelector('[data-dd-copiar-contrasena]');
  copiar.onclick = () => copiarTexto(contrasena, texto);
  await abrirModal(modal, { disparador, enfocar: '[data-dd-copiar-contrasena]' });
  texto.textContent = '';
  copiar.onclick = null;
}

/** Copia al portapapeles; si el navegador no lo permite, selecciona el texto para copiarlo a mano. */
export async function copiarTexto(valor, nodo) {
  try {
    await navigator.clipboard.writeText(valor);
    avisar('Contraseña copiada', 'exito');
  } catch {
    const rango = document.createRange();
    rango.selectNodeContents(nodo);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(rango);
    avisar('Selecciona y copia la contraseña con el teclado.', 'info');
  }
}
