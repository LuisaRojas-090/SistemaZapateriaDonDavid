// Ajuste de las barras al ancho (agente 05): si el contenido no cabe en una fila (p. ej. con el texto al
// 130 %), pone una clase de respaldo en lugar de cortar o desbordar. Mide sin la clase, en el mismo cuadro
// (sin parpadeo), al cargar, al redimensionar, al cambiar el tamaño de texto y cuando cargan las fuentes.

/** ¿El elemento desborda su propio ancho? */
export const desborda = (el) => Boolean(el) && el.scrollWidth > el.clientWidth + 1;

/**
 * @param {{ barra: HTMLElement, clase: string, aplica: () => boolean, medir: () => boolean, alCambiar?: (activa: boolean) => void }} opciones
 *   aplica: ¿corresponde revisar en este ancho? · medir: ¿no cabe? (se llama sin la clase puesta)
 */
export function ajustarAlAncho({ barra, clase, aplica, medir, alCambiar = () => {} }) {
  let pendiente = false;
  const ajustar = () => {
    pendiente = false;
    barra.classList.remove(clase);
    const activa = aplica() && medir();
    barra.classList.toggle(clase, activa);
    alCambiar(activa);
  };
  const programar = () => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(ajustar);
  };
  ajustar();
  window.addEventListener('resize', programar);
  // El panel de accesibilidad cambia font-size en <html> (también desde otra pestaña)
  new MutationObserver(programar).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  window.addEventListener('storage', programar);
  document.fonts?.ready.then(programar);
  return programar;
}
