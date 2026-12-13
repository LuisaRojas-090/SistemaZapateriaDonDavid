// Barra pública (agente 05). La carga layouts/publico.ejs.
// En ≥ 768 px, si logo + enlaces + acciones no caben en una fila, los enlaces pasan a una segunda fila.
import { ajustarAlAncho, desborda } from '/js/navegacion/ajuste.js';

const barra = document.querySelector('.dd-barra-publica');
const fila = barra?.querySelector('.dd-barra-publica__fila');
if (barra && fila) {
  const tableta = window.matchMedia('(min-width: 768px)');
  const programar = ajustarAlAncho({
    barra,
    clase: 'dd-barra-publica--dos-filas',
    aplica: () => tableta.matches,
    medir: () => desborda(fila),
  });
  tableta.addEventListener('change', programar);
}
