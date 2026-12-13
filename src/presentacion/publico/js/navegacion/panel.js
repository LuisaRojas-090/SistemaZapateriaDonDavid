// Barra del panel (agente 05). La carga layouts/panel.ejs. Contrato: docs/contratos/layouts.md.
//  - Botón de menú (< 1280 px): abre/cierra la cuadrícula; cierra con Esc, al elegir un enlace o al pasar a ≥ 1280 px.
//  - Si en ≥ 1280 px los enlaces no caben (p. ej. texto al 130 %), la barra pasa a modo menú
//    (.dd-barra-panel--compacta) en lugar de cortarse o desbordarse.
//  - "Trabajando en": PUT /api/v1/sesion/sucursal-trabajo, recarga y muestra "Ahora trabajas en <sucursal>".
import { enviarJson } from '/js/ui/formularios.js';
import { avisar } from '/js/ui/toast.js';
import { ajustarAlAncho, desborda } from '/js/navegacion/ajuste.js';

const CLAVE_AVISO = 'dd.avisoPendiente';
const ESCRITORIO = window.matchMedia('(min-width: 1280px)');

const barra = document.querySelector('[data-dd-barra-panel]');

function conectarMenu() {
  const boton = barra.querySelector('[data-dd-menu-boton]');
  const panel = barra.querySelector('[data-dd-menu-panel]');
  const icono = barra.querySelector('[data-dd-menu-icono]');
  if (!boton || !panel) return { cerrar: () => {} };

  const abierto = () => !panel.hidden;
  const abrir = () => {
    panel.hidden = false;
    boton.setAttribute('aria-expanded', 'true');
    if (icono) icono.textContent = 'close';
  };
  const cerrar = (devolverFoco = false) => {
    if (!abierto()) return;
    panel.hidden = true;
    boton.setAttribute('aria-expanded', 'false');
    if (icono) icono.textContent = 'menu';
    if (devolverFoco) boton.focus();
  };

  boton.addEventListener('click', () => (abierto() ? cerrar() : abrir()));
  panel.addEventListener('click', (e) => {
    if (e.target.closest('a[href]')) cerrar();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && abierto()) cerrar(true);
  });
  return { cerrar, abierto };
}

/** Modo menú forzado cuando los enlaces no caben en la barra de escritorio. */
function conectarAjuste(menu) {
  const fila = barra.querySelector('[data-dd-barra-fila]');
  const nav = barra.querySelector('[data-dd-barra-nav]');
  if (!fila || !nav) return;
  const programar = ajustarAlAncho({
    barra,
    clase: 'dd-barra-panel--compacta',
    aplica: () => ESCRITORIO.matches,
    // la lista se mide contra la columna del <nav> (que puede encogerse) y la fila completa contra la pantalla
    medir: () => desborda(fila) || nav.firstElementChild.scrollWidth > nav.clientWidth + 1,
    alCambiar: (compacta) => { if (ESCRITORIO.matches && !compacta) menu.cerrar(); },
  });
  ESCRITORIO.addEventListener('change', programar);
}

function conectarTrabajandoEn() {
  for (const selector of document.querySelectorAll('[data-dd-trabajando-en]')) {
    let anterior = selector.value;
    selector.addEventListener('change', async () => {
      const nombre = selector.selectedOptions[0]?.textContent.trim() ?? '';
      const valor = selector.value;
      selector.disabled = true;
      try {
        await enviarJson('/api/v1/sesion/sucursal-trabajo', { sucursalId: /^\d+$/.test(valor) ? Number(valor) : valor }, { metodo: 'PUT' });
        try {
          sessionStorage.setItem(CLAVE_AVISO, JSON.stringify({ texto: `Ahora trabajas en ${nombre}`, tono: 'exito' }));
        } catch { /* sin almacenamiento: se recarga sin aviso */ }
        window.location.reload();
      } catch (error) {
        selector.value = anterior;
        selector.disabled = false;
        avisar(error.message, 'peligro');
        selector.focus();
        return;
      }
      anterior = valor;
    });
  }
}

/** Aviso que quedó pendiente antes de recargar ("Ahora trabajas en …"). */
function avisoPendiente() {
  try {
    const guardado = sessionStorage.getItem(CLAVE_AVISO);
    if (!guardado) return;
    sessionStorage.removeItem(CLAVE_AVISO);
    const { texto, tono } = JSON.parse(guardado);
    if (texto) avisar(texto, tono || 'exito');
  } catch { /* nada que mostrar */ }
}

if (barra) {
  const menu = conectarMenu();
  conectarAjuste(menu);
  conectarTrabajandoEn();
}
avisoPendiente();
