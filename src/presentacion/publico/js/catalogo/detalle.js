// P3 Detalle del producto (agente 06). La página llega pintada por el servidor con la selección inicial.
// Aquí: elegir sucursal (tarjetas-radio) y talla (botones con aria-pressed) actualiza la página sin recargar y la
// URL (?suc=<sucursal>&talla=N) con las reglas de /js/catalogo/seleccion.js; galería con miniaturas, ampliación
// 1.8× que sigue al puntero (solo con cursor) y modal a pantalla completa en táctil; barra de apartar fija.
import { cambiarSucursal, cambiarTalla, vistaDetalle } from '/js/catalogo/seleccion.js';
import { abrirModal } from '/js/ui/modal.js';

const raizDatos = document.getElementById('dd-datos-detalle');
if (raizDatos) {
  const datos = JSON.parse(raizDatos.dataset.json);
  conectarSeleccion(datos);
  conectarGaleria();
  conectarBarra();
}

function conectarSeleccion({ producto, activas, seleccion: inicial }) {
  const form = document.querySelector('[data-dd-detalle-form]');
  const tituloTallas = document.querySelector('[data-dd-titulo-tallas]');
  const caja = document.querySelector('[data-dd-sugerencia]');
  const apartar = document.querySelector('[data-dd-boton-apartar]');
  const base = `/producto/${encodeURIComponent(producto.sku)}`;
  let seleccion = inicial;

  function pintarSugerencia(sugerencia) {
    if (!sugerencia) {
      caja.replaceChildren();
      return;
    }
    const alerta = document.createElement('div');
    alerta.className = 'alert alert-info mb-0';
    const texto = document.createElement('p');
    texto.className = 'fw-semibold mb-2';
    texto.textContent = sugerencia.texto;
    const botones = document.createElement('div');
    botones.className = 'd-flex flex-wrap gap-2';
    for (const s of sugerencia.sucursales) {
      const a = document.createElement('a');
      a.className = 'btn btn-outline-primary btn-sm';
      a.href = `${base}?${new URLSearchParams({ suc: s.nombre, talla: String(sugerencia.talla) })}`;
      a.dataset.ddCambiarSucursal = String(s.id);
      const icono = document.createElement('span');
      icono.className = 'material-symbols-rounded dd-icono';
      icono.setAttribute('aria-hidden', 'true');
      icono.textContent = 'storefront';
      const nombre = document.createElement('span');
      nombre.textContent = s.nombre;
      a.append(icono, nombre);
      botones.append(a);
    }
    alerta.append(texto, botones);
    caja.replaceChildren(alerta);
  }

  function pintarBoton(boton) {
    const texto = apartar.querySelector('span:last-child') ?? apartar;
    texto.textContent = boton.texto;
    if (boton.habilitado) {
      apartar.href = boton.href;
      apartar.classList.remove('disabled');
      apartar.removeAttribute('aria-disabled');
      apartar.removeAttribute('tabindex');
      apartar.removeAttribute('role');
    } else {
      apartar.removeAttribute('href');
      apartar.classList.add('disabled');
      apartar.setAttribute('aria-disabled', 'true');
      apartar.setAttribute('tabindex', '-1');
      apartar.setAttribute('role', 'link');
    }
  }

  function pintar() {
    const v = vistaDetalle(producto, activas, seleccion);
    for (const s of v.sucursales) {
      const radio = form.querySelector(`input[data-dd-sucursal="${CSS.escape(String(s.id))}"]`);
      if (!radio) continue;
      radio.checked = s.marcada;
      const insignia = radio.parentElement.querySelector('.dd-insignia');
      if (insignia) {
        insignia.className = `dd-insignia dd-insignia--${s.insignia.tono}`;
        insignia.textContent = s.insignia.texto;
      }
    }
    tituloTallas.textContent = v.tituloTallas;
    for (const t of v.tallas) {
      const b = form.querySelector(`[data-dd-talla="${t.talla}"]`);
      if (!b) continue;
      b.setAttribute('aria-pressed', String(t.presionada));
      b.classList.toggle('btn-primary', t.presionada);
      b.classList.toggle('btn-outline-primary', !t.presionada);
      b.classList.toggle('text-decoration-line-through', !t.disponible);
      b.classList.toggle('opacity-50', !t.disponible);
      if (t.disponible) b.removeAttribute('aria-describedby');
      else b.setAttribute('aria-describedby', 'dd-nota-tallas');
    }
    pintarSugerencia(v.sugerencia);
    pintarBoton(v.boton);
    history.replaceState(history.state, '', `${base}${v.query ? `?${v.query}` : ''}`);
  }

  form.addEventListener('change', (e) => {
    const radio = e.target.closest('input[data-dd-sucursal]');
    if (!radio) return;
    const s = activas.find((x) => String(x.id) === radio.dataset.ddSucursal);
    if (!s) return;
    seleccion = cambiarSucursal(producto, seleccion, s.id);
    pintar();
  });

  // Enter en una tarjeta-radio no envía el formulario (el envío implícito "pulsaría" la primera talla)
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input[type="radio"]')) e.preventDefault();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const boton = e.submitter?.closest?.('[data-dd-talla]');
    if (!boton) return;
    seleccion = cambiarTalla(producto, seleccion, boton.dataset.ddTalla);
    pintar();
  });

  caja.addEventListener('click', (e) => {
    const enlace = e.target.closest('[data-dd-cambiar-sucursal]');
    if (!enlace) return;
    e.preventDefault();
    const s = activas.find((x) => String(x.id) === enlace.dataset.ddCambiarSucursal);
    if (!s) return;
    seleccion = cambiarSucursal(producto, seleccion, s.id);
    pintar();
    form.querySelector(`input[data-dd-sucursal="${CSS.escape(String(s.id))}"]`)?.focus();
  });

  pintar();
}

function conectarGaleria() {
  const principal = document.querySelector('[data-dd-galeria-principal]');
  if (!principal) return;
  const marco = principal.querySelector('[data-dd-galeria-marco]');
  const imagen = principal.querySelector('[data-dd-galeria-imagen]');
  const modalImagen = document.querySelector('[data-dd-modal-imagen]');
  const miniaturas = [...document.querySelectorAll('[data-dd-miniatura]')];
  const conCursor = window.matchMedia('(hover: hover) and (pointer: fine)');

  const listo = () => marco.classList.remove('dd-esqueleto');
  imagen.addEventListener('load', listo);
  imagen.addEventListener('error', listo);
  if (imagen.complete) listo();

  function activar(i, { enfocar = false } = {}) {
    const m = miniaturas[i];
    if (!m) return;
    miniaturas.forEach((x, j) => {
      const activa = j === i;
      x.setAttribute('aria-pressed', String(activa));
      x.tabIndex = activa ? 0 : -1;
      x.classList.toggle('border-primary', activa);
      x.classList.toggle('border-light', !activa);
    });
    if (imagen.getAttribute('src') !== m.dataset.src) {
      marco.classList.add('dd-esqueleto');
      imagen.src = m.dataset.src;
    }
    imagen.alt = m.dataset.alt;
    principal.setAttribute('aria-label', m.dataset.alt.replace(' · ', ': '));
    if (modalImagen) {
      modalImagen.src = m.dataset.src;
      modalImagen.alt = m.dataset.alt;
    }
    if (enfocar) m.focus();
  }

  miniaturas.forEach((m, i) => {
    m.addEventListener('click', () => activar(i));
    m.addEventListener('mouseenter', () => {
      if (conCursor.matches) activar(i);
    });
    m.addEventListener('keydown', (e) => {
      const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        activar(e.key === 'Home' ? 0 : miniaturas.length - 1, { enfocar: true });
      } else if (paso) {
        e.preventDefault();
        activar((i + paso + miniaturas.length) % miniaturas.length, { enfocar: true });
      }
    });
  });

  // Ampliación 1.8× que sigue al puntero (solo dispositivos con cursor)
  principal.addEventListener('mousemove', (e) => {
    if (!conCursor.matches) return;
    const r = marco.getBoundingClientRect();
    const x = Math.min(Math.max(((e.clientX - r.left) / r.width) * 100, 0), 100);
    const y = Math.min(Math.max(((e.clientY - r.top) / r.height) * 100, 0), 100);
    imagen.style.transformOrigin = `${x}% ${y}%`;
    imagen.style.transform = 'scale(1.8)';
  });
  principal.addEventListener('mouseleave', () => {
    imagen.style.transform = '';
    imagen.style.transformOrigin = '';
  });

  // Táctil (o teclado): la imagen se abre en un modal a pantalla completa
  principal.addEventListener('click', (e) => {
    if (conCursor.matches && e.detail !== 0) return;
    abrirModal('dd-modal-foto', { disparador: principal });
  });
}

/**
 * Barra de apartar fija abajo; en celular queda encima de la barra de navegación inferior (§13.4).
 * Pendiente D-31c / D-32: cuando 05 publique la clase dd-fijo-sobre-barra-inferior, la posición se toma de ella y
 * aquí solo queda el espaciador. Sin JavaScript la barra queda al final de la página (en el flujo).
 */
function conectarBarra() {
  const barra = document.querySelector('[data-dd-barra-apartar]');
  const espaciador = document.querySelector('[data-dd-espaciador-barra]');
  if (!barra || !espaciador) return;
  const inferior = document.querySelector('.dd-barra-inferior');
  barra.classList.add('fixed-bottom');
  barra.classList.remove('mt-4');
  const ajustar = () => {
    const visible = inferior && window.getComputedStyle(inferior).display !== 'none';
    barra.style.bottom = `${visible ? inferior.offsetHeight : 0}px`;
    espaciador.style.height = `${barra.offsetHeight + 16}px`;
  };
  const observador = new ResizeObserver(ajustar);
  observador.observe(barra);
  if (inferior) observador.observe(inferior);
  window.addEventListener('resize', ajustar);
  ajustar();
}
