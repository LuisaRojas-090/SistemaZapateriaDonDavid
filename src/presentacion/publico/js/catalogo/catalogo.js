// P2 Catálogo (agente 06). La página llega pintada por el servidor con los filtros de la URL aplicados.
// Aquí los filtros se aplican al momento, sin recargar, con filtrarCatalogo / ordenarCatalogo del dominio sobre los
// datos ya cargados, y la URL se actualiza con history.replaceState (se restaura al recargar o compartir).
import { fijarSucursalPreseleccionada } from '/js/catalogo/tarjeta-producto.js';
import { listaChips, textoConteo } from '/js/catalogo/chips.js';
import { filtrarCatalogo, ordenarCatalogo } from '/js/dominio/reglas-negocio/catalogo.js';
import { contarActivos, escribir, leer } from '/js/dominio/reglas-campos/filtros-catalogo.js';
import { dinero } from '/js/ui/formato.js';

const raizDatos = document.getElementById('dd-datos-catalogo');
const form = document.querySelector('[data-dd-filtros-form]');
if (raizDatos && form) iniciar(JSON.parse(raizDatos.dataset.json), form);

function iniciar(datos, form) {
  const clave = (t) => String(t ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-MX');
  const activas = datos.sucursales.map((s) => ({ ...s, activa: true }));
  const filtrables = datos.productos.map((p) => ({
    ...p,
    existencias: p.sucursales.flatMap((s) => s.tallas.map((t) => ({ sku: p.sku, sucursalId: s.sucursalId, talla: t.talla, pares: t.pares }))),
  }));

  const lista = document.querySelector('[data-dd-resultados]');
  const conteo = document.querySelector('[data-dd-conteo]');
  const chips = document.querySelector('[data-dd-chips-activos]');
  const vacio = document.querySelector('[data-dd-vacio]');
  const numeroFiltros = document.querySelector('[data-dd-filtros-activos]');
  const botonFiltros = document.querySelector('[data-dd-boton-filtros]');
  const panel = document.getElementById('dd-filtros');
  const pie = document.querySelector('[data-dd-pie-filtros]');
  const elementos = new Map([...lista.querySelectorAll('li[data-sku]')].map((li) => [li.dataset.sku, li]));
  conteo.tabIndex = -1;

  // Con JS los filtros se aplican al momento: "Ver resultados" solo hace falta en el panel de pantalla completa.
  pie?.classList.add('d-lg-none');

  /** Filtros del formulario (mismas reglas F6 que el servidor); las sucursales quedan como nombres de activas. */
  function leerFormulario() {
    const params = new URLSearchParams();
    for (const [k, v] of new FormData(form)) if (typeof v === 'string') params.append(k, v);
    const f = leer(params);
    const sucursales = [];
    for (const v of f.suc) {
      const s = activas.find((x) => clave(x.nombre) === clave(v) || String(x.id) === String(v));
      if (s && !sucursales.includes(s)) sucursales.push(s);
    }
    return { filtros: { ...f, suc: sucursales.map((s) => s.nombre) }, sucursales };
  }

  function crearChip(c) {
    const li = document.createElement('li');
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'dd-chip dd-chip--filtro';
    boton.setAttribute('aria-label', `Quitar filtro ${c.texto}`);
    boton.dataset.ddQuitarFiltro = c.clave;
    boton.dataset.valor = c.valor;
    const texto = document.createElement('span');
    texto.textContent = c.texto;
    const quitar = document.createElement('span');
    quitar.className = 'dd-chip__quitar';
    const icono = document.createElement('span');
    icono.className = 'material-symbols-rounded dd-icono';
    icono.setAttribute('aria-hidden', 'true');
    icono.textContent = 'close';
    quitar.append(icono);
    boton.append(texto, quitar);
    li.append(boton);
    return li;
  }

  function aplicar() {
    const { filtros, sucursales } = leerFormulario();
    const filtrados = filtrarCatalogo(filtrables, { ...filtros, suc: sucursales.map((s) => s.id) }, { sucursales: activas, masVendidos: datos.masVendidos });
    const ordenados = ordenarCatalogo(filtrados, filtros.ord, datos.masVendidos);
    const visibles = new Set(ordenados.map((p) => p.sku));

    // Orden y visibilidad de las tarjetas ya pintadas por el servidor
    for (const p of ordenados) lista.append(elementos.get(p.sku));
    for (const [sku, li] of elementos) {
      li.hidden = !visibles.has(sku);
      if (li.hidden) lista.append(li);
    }

    // Una sola sucursal filtrada → resaltada en todas las tarjetas
    const preseleccionada = sucursales.length === 1 ? sucursales[0].nombre : null;
    for (const tarjeta of lista.querySelectorAll('[data-dd-tarjeta-producto]')) fijarSucursalPreseleccionada(tarjeta, preseleccionada);

    conteo.textContent = textoConteo(ordenados.length, datos.totalModelos);
    chips.replaceChildren(...listaChips(filtros, dinero).map(crearChip));
    numeroFiltros.textContent = String(contarActivos(filtros));
    vacio.hidden = ordenados.length > 0;

    const q = escribir(filtros);
    history.replaceState(history.state, '', `/catalogo${q ? `?${q}` : ''}`);
  }

  function limpiarTodo() {
    for (const el of form.elements) {
      if (el.type === 'checkbox') el.checked = false;
      else if (el.type === 'number' || el.type === 'search') el.value = '';
      else if (el.tagName === 'SELECT') el.selectedIndex = 0;
    }
    form.querySelector('[data-dd-buscador] .dd-buscador__limpiar')?.setAttribute('hidden', '');
    aplicar();
  }

  function quitarFiltro(k, valor) {
    if (k === 'min' || k === 'max') {
      const campo = form.elements.namedItem(k);
      if (campo) campo.value = '';
    } else {
      for (const el of form.querySelectorAll(`input[type="checkbox"][name="${k}"]`)) {
        if (k === 'solo' || k === 'top' || clave(el.value) === clave(valor)) el.checked = false;
      }
    }
    aplicar();
  }

  let espera = null;
  const aplicarLuego = () => {
    clearTimeout(espera);
    espera = setTimeout(aplicar, 250);
  };

  form.addEventListener('change', (e) => {
    if (e.target.type === 'search' || e.target.type === 'number') return; // ya se aplicaron al escribir
    aplicar();
  });
  form.addEventListener('input', (e) => {
    if (e.target.type === 'search' || e.target.type === 'number') aplicarLuego();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(espera);
    aplicar();
    if (panel && window.bootstrap?.Offcanvas) window.bootstrap.Offcanvas.getInstance(panel)?.hide();
  });

  document.addEventListener('click', (e) => {
    const limpiar = e.target.closest('[data-dd-limpiar-todo]');
    if (limpiar) {
      e.preventDefault();
      limpiarTodo();
      return;
    }
    const chip = e.target.closest('[data-dd-quitar-filtro]');
    if (!chip || !chips.contains(chip)) return;
    e.preventDefault();
    const todos = [...chips.querySelectorAll('[data-dd-quitar-filtro]')];
    const i = todos.indexOf(chip);
    quitarFiltro(chip.dataset.ddQuitarFiltro, chip.dataset.valor);
    // El foco pasa al chip que ocupó su lugar o, si no queda ninguno, al texto "n de m modelos"
    const restantes = chips.querySelectorAll('[data-dd-quitar-filtro]');
    (restantes[Math.min(i, restantes.length - 1)] ?? conteo).focus();
  });

  // Al cerrar el panel de pantalla completa el foco regresa a "Filtros (n)"
  panel?.addEventListener('hidden.bs.offcanvas', () => {
    if (botonFiltros && botonFiltros.offsetParent !== null) botonFiltros.focus();
  });

  aplicar();
}
