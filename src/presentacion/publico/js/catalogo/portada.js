// P1 Portada (agente 06): carrusel "Más vendidos" con desplazamiento por toque (nativo) y, en escritorio,
// botones Anterior / Siguiente. Las tarjetas se conectan con tarjeta-producto.js.
import '/js/catalogo/tarjeta-producto.js';

const reducido = window.matchMedia('(prefers-reduced-motion: reduce)');

function conectarCarrusel(carrusel) {
  const botones = document.querySelector('[data-dd-carrusel-botones]');
  if (!botones) return;
  const anterior = botones.querySelector('[data-dd-carrusel-mover="-1"]');
  const siguiente = botones.querySelector('[data-dd-carrusel-mover="1"]');

  const actualizar = () => {
    const max = carrusel.scrollWidth - carrusel.clientWidth;
    const cabe = max <= 24; // el canal de la rejilla (g-3) desborda unos px aunque quepan todas
    botones.classList.toggle('d-md-inline-flex', !cabe);
    anterior.disabled = carrusel.scrollLeft <= 2;
    siguiente.disabled = carrusel.scrollLeft >= max - 24;
  };

  botones.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-dd-carrusel-mover]');
    if (!boton) return;
    const paso = Math.max(carrusel.clientWidth * 0.9, 200) * Number(boton.dataset.ddCarruselMover);
    carrusel.scrollBy({ left: paso, behavior: reducido.matches ? 'auto' : 'smooth' });
  });
  carrusel.addEventListener('scroll', () => window.requestAnimationFrame(actualizar), { passive: true });
  new ResizeObserver(actualizar).observe(carrusel);
  actualizar();
}

const carrusel = document.querySelector('[data-dd-carrusel]');
if (carrusel) conectarCarrusel(carrusel);
