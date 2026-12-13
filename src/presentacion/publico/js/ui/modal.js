// Modal accesible sobre <dialog> nativo (parcial componentes/modal.ejs).
// - Centrado, fondo oscuro con desenfoque (::backdrop), animación de entrada estándar (Animate.css fadeInUp).
// - Foco atrapado dentro (showModal vuelve inerte el resto de la página) y ciclo de Tab explícito.
// - Esc, la X, los botones [data-dd-cerrar] y el clic en el fondo cierran; el foco vuelve al disparador.
// - Disparadores declarativos: <button data-dd-abrir-modal="id-del-dialog">.

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const retornos = new WeakMap();

function enfocables(dialogo) {
  return [...dialogo.querySelectorAll(ENFOCABLES)].filter((el) => el.offsetParent !== null || el === document.activeElement);
}

function preparar(dialogo) {
  if (dialogo.dataset.ddPreparado) return;
  dialogo.dataset.ddPreparado = '1';
  dialogo.addEventListener('cancel', (e) => {
    // Esc: cerramos nosotros (para animar y devolver el foco)
    e.preventDefault();
    if (dialogo.dataset.ddBloqueado !== '1') cerrarModal(dialogo, 'cancelar');
  });
  dialogo.addEventListener('click', (e) => {
    if (e.target === dialogo && dialogo.dataset.ddBloqueado !== '1') {
      // clic en el fondo (fuera de la caja)
      const r = dialogo.getBoundingClientRect();
      const fuera = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (fuera) cerrarModal(dialogo, 'fondo');
    }
    const cerrar = e.target.closest('[data-dd-cerrar]');
    if (cerrar && dialogo.contains(cerrar)) cerrarModal(dialogo, cerrar.dataset.ddCerrar || 'cerrar');
  });
  dialogo.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const lista = enfocables(dialogo);
    if (!lista.length) return;
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  });
}

/**
 * Abre un modal.
 * @param {HTMLDialogElement|string} dialogoOId
 * @param {{ disparador?: HTMLElement, enfocar?: string }} [opciones] `enfocar`: selector del elemento inicial
 * @returns {Promise<string>} se resuelve con el motivo de cierre ('cancelar', 'fondo', 'cerrar', valor de data-dd-cerrar…)
 */
export function abrirModal(dialogoOId, { disparador, enfocar } = {}) {
  const dialogo = typeof dialogoOId === 'string' ? document.getElementById(dialogoOId) : dialogoOId;
  if (!dialogo) throw new Error(`No existe el modal ${dialogoOId}`);
  preparar(dialogo);
  retornos.set(dialogo, disparador ?? document.activeElement);
  dialogo.classList.remove('dd-modal--cerrando', 'animate__fadeInUp');
  dialogo.showModal();
  document.body.classList.add('dd-sin-desplazamiento');
  void dialogo.offsetWidth; // reinicia la animación
  dialogo.classList.add('animate__animated', 'animate__fadeInUp');
  const inicial = (enfocar && dialogo.querySelector(enfocar)) || dialogo.querySelector('[autofocus]') || dialogo.querySelector('.dd-modal__cuerpo ' + ENFOCABLES) || enfocables(dialogo)[0];
  inicial?.focus();
  return new Promise((resolver) => {
    dialogo.addEventListener('dd:cerrado', (e) => resolver(e.detail.motivo), { once: true });
  });
}

/** Cierra el modal con animación y devuelve el foco a quien lo abrió. */
export function cerrarModal(dialogoOId, motivo = 'cerrar') {
  const dialogo = typeof dialogoOId === 'string' ? document.getElementById(dialogoOId) : dialogoOId;
  if (!dialogo?.open || dialogo.classList.contains('dd-modal--cerrando')) return;
  let terminado = false;
  const terminar = () => {
    // Una sola vez: si el respaldo de 400 ms se adelanta a `animationend`, ese listener no debe quedar
    // colgado y cerrar el modal al terminar la animación de la SIGUIENTE apertura.
    if (terminado) return;
    terminado = true;
    dialogo.removeEventListener('animationend', terminar);
    dialogo.classList.remove('dd-modal--cerrando', 'animate__animated', 'animate__fadeInUp');
    dialogo.close(motivo);
    if (!document.querySelector('dialog[open]')) document.body.classList.remove('dd-sin-desplazamiento');
    const retorno = retornos.get(dialogo);
    if (retorno && retorno.isConnected && typeof retorno.focus === 'function') retorno.focus();
    dialogo.dispatchEvent(new CustomEvent('dd:cerrado', { detail: { motivo } }));
  };
  const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducido) return terminar();
  dialogo.classList.add('dd-modal--cerrando');
  dialogo.addEventListener('animationend', terminar, { once: true });
  setTimeout(() => dialogo.open && dialogo.classList.contains('dd-modal--cerrando') && terminar(), 400);
}

/** Impide cerrar con Esc o fondo mientras se envía (p. ej. un formulario dentro del modal). */
export function bloquearModal(dialogoOId, bloqueado) {
  const dialogo = typeof dialogoOId === 'string' ? document.getElementById(dialogoOId) : dialogoOId;
  if (dialogo) dialogo.dataset.ddBloqueado = bloqueado ? '1' : '0';
}

/** Conecta los disparadores declarativos [data-dd-abrir-modal]. */
export function conectarModales(raiz = document) {
  raiz.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-dd-abrir-modal]');
    if (!boton) return;
    e.preventDefault();
    abrirModal(boton.dataset.ddAbrirModal, { disparador: boton });
  });
}
