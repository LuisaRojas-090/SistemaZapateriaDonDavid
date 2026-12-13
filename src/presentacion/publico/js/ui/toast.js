// Notificaciones: avisar(texto, tono). Esquina superior derecha en escritorio, ancho completo arriba
// en celular, ícono de estado, se cierran solas a los 4 s, aria-live="polite".
const DURACION_MS = 4000;
const ICONOS = Object.freeze({ exito: 'check_circle', peligro: 'cancel', advertencia: 'info', info: 'info' });
const TONOS = Object.keys(ICONOS);

function contenedor() {
  let c = document.querySelector('.dd-toasts');
  if (!c) {
    c = document.createElement('div');
    c.className = 'dd-toasts';
    c.setAttribute('aria-live', 'polite');
    c.setAttribute('aria-atomic', 'false');
    c.setAttribute('role', 'status');
    document.body.append(c);
  }
  return c;
}

function cerrar(toast) {
  if (!toast.isConnected || toast.dataset.cerrando) return;
  toast.dataset.cerrando = '1';
  toast.classList.remove('animate__fadeInUp');
  toast.classList.add('animate__fadeOut');
  const quitar = () => toast.remove();
  toast.addEventListener('animationend', quitar, { once: true });
  setTimeout(quitar, 400); // por si las animaciones están desactivadas
}

/**
 * Muestra una notificación.
 * @param {string} texto
 * @param {'exito'|'peligro'|'advertencia'|'info'} [tono='exito']
 * @param {{ duracion?: number }} [opciones] duración en ms (0 = no se cierra sola)
 * @returns {{ cerrar: () => void }}
 */
export function avisar(texto, tono = 'exito', { duracion = DURACION_MS } = {}) {
  const t = TONOS.includes(tono) ? tono : 'info';
  const toast = document.createElement('div');
  toast.className = `dd-toast dd-toast--${t} animate__animated animate__fadeInUp`;

  const icono = document.createElement('span');
  icono.className = 'material-symbols-rounded dd-icono dd-icono--relleno dd-toast__icono';
  icono.setAttribute('aria-hidden', 'true');
  icono.textContent = ICONOS[t];

  const mensaje = document.createElement('div');
  mensaje.className = 'dd-toast__texto';
  mensaje.textContent = texto;

  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'btn btn-dd-fantasma btn-sm dd-boton-icono dd-toast__cerrar';
  boton.setAttribute('aria-label', 'Cerrar notificación');
  boton.innerHTML = '<span class="material-symbols-rounded dd-icono" aria-hidden="true">close</span>';
  boton.addEventListener('click', () => cerrar(toast));

  toast.append(icono, mensaje, boton);
  contenedor().append(toast);

  let temporizador = duracion > 0 ? setTimeout(() => cerrar(toast), duracion) : null;
  // Pausa mientras el cursor o el foco están encima (da tiempo a leer)
  const pausar = () => clearTimeout(temporizador);
  const reanudar = () => { if (duracion > 0) temporizador = setTimeout(() => cerrar(toast), duracion); };
  toast.addEventListener('mouseenter', pausar);
  toast.addEventListener('mouseleave', reanudar);
  toast.addEventListener('focusin', pausar);
  toast.addEventListener('focusout', reanudar);

  return { cerrar: () => cerrar(toast) };
}
