// Tarjeta de producto (agente 06). Parcial: vistas/componentes/tarjeta-producto.ejs.
// Contrato: docs/contratos/componentes.md §8. Se conecta sola al importarse (una vez por página):
//   agregarScript('/js/catalogo/tarjeta-producto.js')   o   import '/js/catalogo/tarjeta-producto.js'
//
// - Botón "Más información": muestra u oculta la capa azul (nombre, material y tallas) sobre la foto.
//   En dispositivos con cursor la capa también aparece al pasar el cursor por la foto. Esc la cierra.
// - Foto: mientras carga se ve el esqueleto (dd-esqueleto); al terminar (o fallar) se quita.
// - fijarSucursalPreseleccionada(tarjeta, nombre|null): resalta el chip de esa sucursal y pone ?suc en el enlace
//   principal (el catálogo lo usa cuando se filtra por una sola sucursal).

const SELECTOR = '[data-dd-tarjeta-producto]';
const conCursor = window.matchMedia('(hover: hover) and (pointer: fine)');
const clave = (t) => String(t ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-MX');

function mostrarCapa(tarjeta, visible, { fijada } = {}) {
  const capa = tarjeta.querySelector('[data-dd-capa-info]');
  const boton = tarjeta.querySelector('[data-dd-boton-info]');
  if (!capa || !boton) return;
  if (fijada !== undefined) tarjeta.dataset.ddInfoFijada = fijada ? '1' : '';
  capa.hidden = !visible;
  boton.setAttribute('aria-expanded', String(visible));
}

function conectarFoto(tarjeta) {
  const caja = tarjeta.querySelector('[data-dd-foto-cargando]');
  const img = caja?.querySelector('img');
  if (!caja || !img) return;
  const listo = () => {
    caja.classList.remove('dd-esqueleto');
    caja.removeAttribute('data-dd-foto-cargando');
  };
  if (img.complete) listo();
  else {
    img.addEventListener('load', listo, { once: true });
    img.addEventListener('error', listo, { once: true });
  }
}

function conectarTarjeta(tarjeta) {
  if (tarjeta.dataset.ddConectada) return;
  tarjeta.dataset.ddConectada = '1';
  conectarFoto(tarjeta);
  const foto = tarjeta.querySelector('[data-dd-tarjeta-foto]');
  if (!foto) return;
  foto.addEventListener('mouseenter', () => {
    if (conCursor.matches) mostrarCapa(tarjeta, true);
  });
  foto.addEventListener('mouseleave', () => {
    if (conCursor.matches && !tarjeta.dataset.ddInfoFijada) mostrarCapa(tarjeta, false);
  });
}

/** Conecta las tarjetas de `raiz` (también las que se agreguen después, por delegación de clics). */
export function conectarTarjetas(raiz = document) {
  for (const t of raiz.querySelectorAll(SELECTOR)) conectarTarjeta(t);
}

/**
 * Resalta el chip de la sucursal `nombre` (o ninguno con null) y ajusta el enlace principal de la tarjeta.
 * @param {HTMLElement} tarjeta
 * @param {string|null} nombre
 */
export function fijarSucursalPreseleccionada(tarjeta, nombre) {
  let resaltada = null;
  for (const chip of tarjeta.querySelectorAll('[data-dd-chip-sucursal]')) {
    const si = nombre !== null && nombre !== undefined && clave(chip.dataset.ddChipSucursal) === clave(nombre);
    chip.classList.toggle('dd-chip--resaltado', si);
    if (si) {
      chip.setAttribute('aria-current', 'true');
      resaltada = chip.dataset.ddChipSucursal;
    } else chip.removeAttribute('aria-current');
  }
  const enlace = tarjeta.querySelector('[data-dd-enlace-detalle]');
  if (enlace) {
    const destino = resaltada ?? nombre ?? null;
    enlace.href = enlace.dataset.hrefBase + (destino ? `?suc=${encodeURIComponent(destino)}` : '');
  }
}

let conectado = false;
function iniciar() {
  if (conectado) return;
  conectado = true;
  conectarTarjetas(document);
  document.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-dd-boton-info]');
    if (!boton) return;
    const tarjeta = boton.closest(SELECTOR);
    if (!tarjeta) return;
    conectarTarjeta(tarjeta);
    const abrir = boton.getAttribute('aria-expanded') !== 'true' || (conCursor.matches && !tarjeta.dataset.ddInfoFijada);
    mostrarCapa(tarjeta, abrir, { fijada: abrir });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const tarjeta = e.target.closest?.(SELECTOR);
    const boton = tarjeta?.querySelector('[data-dd-boton-info][aria-expanded="true"]');
    if (!boton) return;
    mostrarCapa(tarjeta, false, { fijada: false });
    boton.focus();
  });
}

iniciar();
