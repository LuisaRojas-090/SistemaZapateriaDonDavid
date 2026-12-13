// Estado "cargando" de los botones: spinner + "Procesando…" y botón deshabilitado.
const TEXTO_CARGANDO = 'Procesando…';

/**
 * @param {HTMLButtonElement} boton
 * @param {boolean} cargando
 * @param {string} [texto] texto mientras carga
 */
export function ponerCargando(boton, cargando, texto = TEXTO_CARGANDO) {
  if (!boton) return;
  if (cargando) {
    if (boton.classList.contains('dd-cargando')) return;
    boton.dataset.ddContenido = boton.innerHTML;
    boton.dataset.ddDeshabilitado = boton.disabled ? '1' : '0';
    boton.disabled = true;
    boton.classList.add('dd-cargando');
    boton.setAttribute('aria-busy', 'true');
    boton.innerHTML = '';
    const spinner = document.createElement('span');
    spinner.className = 'spinner-border';
    spinner.setAttribute('aria-hidden', 'true');
    const etiqueta = document.createElement('span');
    etiqueta.textContent = texto;
    boton.append(spinner, etiqueta);
  } else {
    if (!boton.classList.contains('dd-cargando')) return;
    boton.innerHTML = boton.dataset.ddContenido ?? '';
    boton.disabled = boton.dataset.ddDeshabilitado === '1';
    boton.classList.remove('dd-cargando');
    boton.removeAttribute('aria-busy');
    delete boton.dataset.ddContenido;
    delete boton.dataset.ddDeshabilitado;
  }
}

/** Ejecuta `trabajo` con el botón en estado cargando y lo restablece al terminar (aunque falle). */
export async function conCargando(boton, trabajo, texto) {
  ponerCargando(boton, true, texto);
  try {
    return await trabajo();
  } finally {
    ponerCargando(boton, false);
  }
}
