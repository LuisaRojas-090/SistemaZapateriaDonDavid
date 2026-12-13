// Confirmación de acciones (reemplaza a window.confirm, prohibido en el proyecto).
//   const ok = await confirmar({ titulo: 'Cerrar sesión', mensaje: '¿Estás seguro de cerrar sesión?', textoAceptar: 'Cerrar sesión', peligro: false });
import { abrirModal } from './modal.js';

let contador = 0;

function icono(nombre) {
  const s = document.createElement('span');
  s.className = 'material-symbols-rounded dd-icono';
  s.setAttribute('aria-hidden', 'true');
  s.textContent = nombre;
  return s;
}

/**
 * @param {{ titulo: string, mensaje: string, textoAceptar?: string, textoCancelar?: string, peligro?: boolean }} opciones
 * @returns {Promise<boolean>} true si acepta; false si cancela, cierra con Esc, X o fondo
 */
export function confirmar({ titulo, mensaje, textoAceptar = 'Aceptar', textoCancelar = 'Cancelar', peligro = false }) {
  contador += 1;
  const id = `dd-confirmar-${contador}`;
  const dialogo = document.createElement('dialog');
  dialogo.className = `dd-modal${peligro ? ' dd-modal--peligro' : ''}`;
  dialogo.id = id;
  dialogo.setAttribute('aria-labelledby', `${id}-titulo`);
  dialogo.setAttribute('aria-describedby', `${id}-mensaje`);
  if (peligro) dialogo.setAttribute('role', 'alertdialog');

  const encabezado = document.createElement('div');
  encabezado.className = 'dd-modal__encabezado';
  const h = document.createElement('h2');
  h.className = 'dd-modal__titulo d-flex align-items-center gap-2';
  h.id = `${id}-titulo`;
  if (peligro) h.append(icono('delete'));
  h.append(document.createTextNode(titulo));
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'btn btn-dd-fantasma dd-boton-icono';
  x.dataset.ddCerrar = 'cancelar';
  x.setAttribute('aria-label', 'Cerrar');
  x.append(icono('close'));
  encabezado.append(h, x);

  const cuerpo = document.createElement('div');
  cuerpo.className = 'dd-modal__cuerpo';
  const p = document.createElement('p');
  p.className = 'mb-0';
  p.id = `${id}-mensaje`;
  p.textContent = mensaje;
  cuerpo.append(p);

  const pie = document.createElement('div');
  pie.className = 'dd-modal__pie';
  const cancelar = document.createElement('button');
  cancelar.type = 'button';
  cancelar.className = 'btn btn-outline-primary';
  cancelar.dataset.ddCerrar = 'cancelar';
  cancelar.textContent = textoCancelar;
  const aceptar = document.createElement('button');
  aceptar.type = 'button';
  aceptar.className = `btn ${peligro ? 'btn-danger' : 'btn-primary'}`;
  aceptar.dataset.ddCerrar = 'aceptar';
  aceptar.textContent = textoAceptar;
  pie.append(cancelar, aceptar);

  dialogo.append(encabezado, cuerpo, pie);
  document.body.append(dialogo);

  // En acciones destructivas el foco inicial va a "Cancelar" (la opción segura)
  return abrirModal(dialogo, { enfocar: peligro ? '[data-dd-cerrar="cancelar"].btn-outline-primary' : '[data-dd-cerrar="aceptar"]' }).then((motivo) => {
    dialogo.remove();
    return motivo === 'aceptar';
  });
}

/**
 * Conecta confirmaciones declarativas: <button data-dd-confirmar="¿Seguro?" data-dd-confirmar-titulo="…"
 * data-dd-confirmar-aceptar="Eliminar" data-dd-confirmar-peligro> dentro de un <form> o <a href>.
 * Si acepta, envía el formulario (o sigue el enlace).
 */
export function conectarConfirmaciones(raiz = document) {
  raiz.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-dd-confirmar]');
    if (!el || el.dataset.ddConfirmado === '1') return;
    e.preventDefault();
    const ok = await confirmar({
      titulo: el.dataset.ddConfirmarTitulo || 'Confirmar',
      mensaje: el.dataset.ddConfirmar,
      textoAceptar: el.dataset.ddConfirmarAceptar || 'Aceptar',
      peligro: 'ddConfirmarPeligro' in el.dataset,
    });
    if (!ok) return;
    if (el.tagName === 'A') { window.location.href = el.href; return; }
    const form = el.form ?? el.closest('form');
    if (form) { el.dataset.ddConfirmado = '1'; form.requestSubmit(el.type === 'submit' ? el : undefined); delete el.dataset.ddConfirmado; }
    else el.dispatchEvent(new CustomEvent('dd:confirmado', { bubbles: true }));
  });
}
