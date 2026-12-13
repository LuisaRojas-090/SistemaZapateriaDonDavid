// Panel de accesibilidad (§13.5) para componentes/panel-accesibilidad.ejs.
// Tamaño de texto 90 %–130 % de 10 en 10, guardado en localStorage "dd.tamanoTexto".
// Cierra con Esc (devuelve el foco al botón), con la X o al tocar fuera.

export const CLAVE = 'dd.tamanoTexto';
export const MINIMO = 90;
export const MAXIMO = 130;
export const PASO = 10;
export const PREDETERMINADO = 100;

/** Valor guardado válido o 100. */
export function leerTamano() {
  try {
    const v = parseInt(localStorage.getItem(CLAVE), 10);
    return v >= MINIMO && v <= MAXIMO && v % PASO === 0 ? v : PREDETERMINADO;
  } catch {
    return PREDETERMINADO;
  }
}

/** Aplica el tamaño guardado en <html>. (En el <head> se usa la copia clásica accesibilidad-inicial.js.) */
export function aplicarTamanoGuardado() {
  aplicar(leerTamano());
}

function aplicar(valor) {
  document.documentElement.style.fontSize = valor === PREDETERMINADO ? '' : `${valor}%`;
}

/** Fija, guarda y aplica un tamaño (se acota a 90–130). Devuelve el valor aplicado. */
export function fijarTamano(valor) {
  const v = Math.min(MAXIMO, Math.max(MINIMO, Math.round(valor / PASO) * PASO));
  try {
    if (v === PREDETERMINADO) localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, String(v));
  } catch { /* sin almacenamiento: solo se aplica en esta página */ }
  aplicar(v);
  return v;
}

function conectar(raiz) {
  if (raiz.dataset.ddConectado) return;
  raiz.dataset.ddConectado = '1';
  const boton = raiz.querySelector('[data-dd-accesibilidad-boton]');
  const panel = raiz.querySelector('[data-dd-accesibilidad-panel]');
  const reducir = raiz.querySelector('[data-dd-accesibilidad="reducir"]');
  const aumentar = raiz.querySelector('[data-dd-accesibilidad="aumentar"]');
  const restablecer = raiz.querySelector('[data-dd-accesibilidad="restablecer"]');
  const porcentaje = raiz.querySelector('[data-dd-accesibilidad="porcentaje"]');
  const cerrarX = raiz.querySelector('[data-dd-accesibilidad="cerrar"]');

  const pintar = (v) => {
    porcentaje.textContent = `${v}%`;
    reducir.disabled = v <= MINIMO;
    aumentar.disabled = v >= MAXIMO;
    restablecer.disabled = v === PREDETERMINADO;
  };
  const abierto = () => !panel.hidden;
  const abrir = () => {
    panel.hidden = false;
    boton.setAttribute('aria-expanded', 'true');
    // la altura de la barra (para el panel de ancho completo en celular)
    const barra = boton.closest('header, nav');
    if (barra) document.documentElement.style.setProperty('--dd-alto-barra', `${barra.getBoundingClientRect().bottom + 8}px`);
    else document.documentElement.style.setProperty('--dd-alto-barra', `${boton.getBoundingClientRect().bottom + 8}px`);
    (reducir.disabled ? aumentar : reducir).focus();
  };
  const cerrar = (devolverFoco = true) => {
    if (!abierto()) return;
    panel.hidden = true;
    boton.setAttribute('aria-expanded', 'false');
    if (devolverFoco) boton.focus();
  };

  pintar(leerTamano());
  boton.addEventListener('click', () => (abierto() ? cerrar() : abrir()));
  reducir.addEventListener('click', () => {
    pintar(fijarTamano(leerTamano() - PASO));
    if (reducir.disabled) aumentar.focus();
  });
  aumentar.addEventListener('click', () => {
    pintar(fijarTamano(leerTamano() + PASO));
    if (aumentar.disabled) reducir.focus();
  });
  restablecer.addEventListener('click', () => {
    pintar(fijarTamano(PREDETERMINADO));
    reducir.focus();
  });
  cerrarX?.addEventListener('click', () => cerrar());
  raiz.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && abierto()) { e.stopPropagation(); cerrar(); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (abierto() && !raiz.contains(e.target)) cerrar(false);
  });
  // Si el foco sale del componente con Tab, se cierra
  raiz.addEventListener('focusout', (e) => {
    if (abierto() && e.relatedTarget && !raiz.contains(e.relatedTarget)) cerrar(false);
  });
  // Sincroniza entre pestañas
  window.addEventListener('storage', (e) => {
    if (e.key === CLAVE) { aplicarTamanoGuardado(); pintar(leerTamano()); }
  });
}

/** Conecta todos los paneles [data-dd-accesibilidad-raiz] de la página. */
export function conectarAccesibilidad(raiz = document) {
  raiz.querySelectorAll('[data-dd-accesibilidad-raiz]').forEach(conectar);
}
