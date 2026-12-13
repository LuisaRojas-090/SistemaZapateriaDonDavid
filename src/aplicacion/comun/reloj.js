// Reloj inyectable: todo caso de uso obtiene la hora con `reloj.ahora()` (nunca `new Date()`)
// para que las pruebas puedan fijar la fecha o simular el paso del tiempo.

let desfaseMs = 0;
let fijo = null;

export const reloj = Object.freeze({
  /** @returns {Date} */
  ahora() {
    return fijo ? new Date(fijo.getTime() + desfaseMs) : new Date(Date.now() + desfaseMs);
  },
});

/** @returns {Date} */
export function ahora() {
  return reloj.ahora();
}

/** Congela el reloj en una fecha (pruebas). */
export function fijarAhora(fecha) {
  fijo = new Date(fecha);
  desfaseMs = 0;
}

/** Adelanta el reloj (pruebas de vencimientos). */
export function avanzar(ms) {
  desfaseMs += ms;
}

export function avanzarDias(dias) {
  avanzar(dias * 24 * 60 * 60 * 1000);
}

/** Vuelve a la hora real. */
export function restablecerReloj() {
  fijo = null;
  desfaseMs = 0;
}
