// Conexión automática de los componentes con comportamiento declarativo (data-dd-*).
// Lo carga componentes/recursos-pie.ejs en todas las páginas: <script type="module" src="/js/ui/iniciar.js">.
//   - Mostrar/ocultar contraseña  [data-dd-alternar-contrasena]
//   - Buscador: botón limpiar       [data-dd-buscador]
//   - Modales                       [data-dd-abrir-modal="id"]
//   - Confirmaciones                [data-dd-confirmar="mensaje"]
//   - Panel de accesibilidad        [data-dd-accesibilidad-raiz]
//   - Toast inicial del servidor    <div data-dd-toast="texto" data-dd-toast-tono="exito" hidden>
import { conectarModales } from './modal.js';
import { conectarConfirmaciones } from './confirmar.js';
import { conectarAccesibilidad } from './accesibilidad.js';
import { avisar } from './toast.js';

function conectarContrasenas(raiz) {
  raiz.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-dd-alternar-contrasena]');
    if (!boton) return;
    const campo = document.getElementById(boton.getAttribute('aria-controls'));
    if (!campo) return;
    const mostrar = campo.type === 'password';
    campo.type = mostrar ? 'text' : 'password';
    boton.setAttribute('aria-pressed', String(mostrar));
    boton.setAttribute('aria-label', mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña');
    const icono = boton.querySelector('.dd-icono');
    if (icono) icono.textContent = mostrar ? 'visibility_off' : 'visibility';
  });
}

function conectarBuscadores(raiz) {
  for (const caja of raiz.querySelectorAll('[data-dd-buscador]')) {
    const campo = caja.querySelector('input[type="search"]');
    const limpiar = caja.querySelector('.dd-buscador__limpiar');
    if (!campo || !limpiar) continue;
    const pintar = () => { limpiar.hidden = campo.value === ''; };
    campo.addEventListener('input', pintar);
    limpiar.addEventListener('click', () => {
      campo.value = '';
      pintar();
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      campo.dispatchEvent(new CustomEvent('dd:buscador-limpio', { bubbles: true }));
      campo.focus();
    });
    pintar();
  }
}

function toastsIniciales(raiz) {
  for (const el of raiz.querySelectorAll('[data-dd-toast]')) {
    avisar(el.dataset.ddToast, el.dataset.ddToastTono || 'exito');
    el.remove();
  }
}

conectarContrasenas(document);
conectarBuscadores(document);
conectarModales(document);
conectarConfirmaciones(document);
conectarAccesibilidad(document);
toastsIniciales(document);
