// K3 Punto de venta (agente 10). Rejilla de productos con existencia en la sucursal (filtros en el navegador),
// ticket con tallas y cantidades, forma de pago y cobro con `enviarVenta` (que el agente 13 envuelve para la
// cola sin conexión). Reglas del dominio servidas en /js/dominio/: F13, M-VE-01, disponibles y totales.
import { disponiblesConTicket, subtotalPartida, totalTicket } from '/js/dominio/reglas-negocio/ventas.js';
import { mensaje } from '/js/dominio/mensajes.js';
import { ErrorApi } from '/js/ui/formularios.js';
import { confirmar } from '/js/ui/confirmar.js';
import { avisar } from '/js/ui/toast.js';
import { ponerCargando } from '/js/ui/botones.js';
import { contieneTexto, dinero } from '/js/ui/formato.js';
import { enviarVenta, nuevoIdOperacion } from './enviar-venta.js';

const nodoDatos = document.getElementById('dd-datos-punto-de-venta');
const estado = JSON.parse(nodoDatos?.dataset.json || '{}');
const T = estado.textos ?? {};

const filtros = document.querySelector('[data-dd-filtros-pdv]');
const selectorSucursal = document.querySelector('[data-dd-pdv-sucursal]');
const selectorMarca = document.querySelector('[data-dd-pdv-marca]');
const buscador = filtros?.elements.buscar;
const contador = document.querySelector('[data-dd-pdv-contador]');
const contenedorRejilla = document.querySelector('[data-dd-pdv-rejilla-contenedor]');
const rejilla = document.querySelector('[data-dd-pdv-rejilla]');
const seccionTicket = document.querySelector('[data-dd-pdv-ticket]');
const contenedorLineas = document.querySelector('[data-dd-pdv-lineas-contenedor]');
const lineas = document.querySelector('[data-dd-pdv-lineas]');
const conteo = document.querySelector('[data-dd-pdv-conteo]');
const formTicket = document.querySelector('[data-dd-pdv-form-ticket]');
const selectorFormaPago = formTicket?.elements.formaPago;
const salidaTotal = document.querySelector('[data-dd-pdv-total]');
const caja = document.querySelector('[data-dd-pdv-mensaje]');
const botonCobrar = document.querySelector('[data-dd-pdv-cobrar]');
const botonVerTicket = document.querySelector('[data-dd-pdv-ver-ticket]');
const textoVerTicket = document.querySelector('[data-dd-pdv-ver-ticket-texto]');

const ESCRITORIO = window.matchMedia('(min-width: 992px)');
const mismo = (a, b) => String(a) === String(b);
const rellenar = (plantilla, datos) => String(plantilla ?? '').replace(/\{(\w+)\}/g, (_, c) => String(datos[c] ?? ''));

/** Partidas del ticket: { sku, nombre, talla, pares, precio }. */
let ticket = [];
/** idOperacion del cobro en curso: se conserva para reintentar sin duplicar (sin red o 5xx). */
let idPendiente = null;
let cargando = false;
let errorCarga = null;
let enviando = false;
let pedidoActual = 0;

// ───────────────────────── Utilidades DOM ─────────────────────────

function el(etiqueta, clase, texto) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
}

function icono(nombre) {
  const s = el('span', 'material-symbols-rounded dd-icono', nombre);
  s.setAttribute('aria-hidden', 'true');
  return s;
}

function boton(texto, nombreIcono, clase, atributos = {}) {
  const b = el('button', `btn ${clase}`);
  b.type = 'button';
  if (nombreIcono) b.append(icono(nombreIcono));
  if (texto) b.append(document.createTextNode(` ${texto}`));
  for (const [k, v] of Object.entries(atributos)) b.setAttribute(k, v);
  return b;
}

function plantilla(nombre) {
  return document.querySelector(`template[data-dd-plantilla-${nombre}]`)?.content.cloneNode(true) ?? document.createDocumentFragment();
}

// ───────────────────────── Datos ─────────────────────────

/** Existencias planas de la sucursal: { sku, talla, pares }[] (las que devuelve el servidor, > 0). */
const existenciasPlanas = () => estado.productos.flatMap((p) => p.tallas.map((t) => ({ sku: p.sku, talla: t.talla, pares: t.pares })));
const existenciaDe = (sku, talla) => estado.productos.find((p) => p.sku === sku)?.tallas.find((t) => t.talla === Number(talla))?.pares ?? 0;
const nombreSucursal = (id) => estado.sucursales.find((s) => mismo(s.id, id))?.nombre ?? estado.sucursal?.nombre ?? '';
const partidasParaTotal = () => ticket.map((p) => ({ ...p, precioUnitario: p.precio }));
const totalActual = () => totalTicket(partidasParaTotal());
const paresEnTicket = () => ticket.reduce((s, p) => s + p.pares, 0);

function filtrados() {
  const texto = buscador?.value ?? '';
  const marca = selectorMarca?.value ?? '';
  return estado.productos.filter(
    (p) => (!marca || p.marca === marca) && (!texto.trim() || contieneTexto(p.sku, texto) || contieneTexto(p.nombre, texto)),
  );
}

// ───────────────────────── Rejilla ─────────────────────────

function tarjeta(p) {
  const art = el('article', 'dd-tarjeta p-3 h-100 d-flex flex-column gap-1');
  art.dataset.ddPdvProducto = p.sku;
  const idTitulo = `dd-pdv-prod-${p.sku}`;
  art.setAttribute('aria-labelledby', idTitulo);

  const sku = el('p', 'small mb-0 font-monospace fw-semibold', p.sku);
  const marca = el('p', 'small text-atenuado text-uppercase mb-0', `${p.marca} (${p.categoria})`);
  const titulo = el('h3', 'h5 mb-0', p.nombre);
  titulo.id = idTitulo;
  const genero = el('p', 'small mb-0', `Género: ${p.genero}`);
  const precio = el('p', 'fs-5 fw-bold mb-2', dinero(p.precio));
  art.append(sku, marca, titulo, genero, precio);

  const tallas = disponiblesConTicket(existenciasPlanas(), ticket, p.sku);
  if (!tallas.length) {
    const lleno = el('p', 'mt-auto mb-0 d-flex align-items-center gap-2 text-atenuado fw-medium', '');
    lleno.tabIndex = -1;
    lleno.dataset.ddPdvTodo = '';
    lleno.append(icono('check_circle'), document.createTextNode(T.todoEnTicket));
    art.append(lleno);
    return art;
  }

  const form = el('form', 'mt-auto d-flex flex-wrap align-items-end gap-2');
  form.noValidate = true;
  form.dataset.ddPdvAgregar = p.sku;
  const campo = el('div', 'dd-campo mb-0 flex-grow-1 min-w-0');
  const idTalla = `dd-pdv-talla-${p.sku}`;
  const etiqueta = el('label', 'form-label', 'Talla');
  etiqueta.htmlFor = idTalla;
  const select = el('select', 'form-select');
  select.id = idTalla;
  select.name = 'talla';
  for (const t of tallas) {
    const o = el('option', '', `Talla ${t.talla} (${t.disponibles} disp)`);
    o.value = String(t.talla);
    select.append(o);
  }
  campo.append(etiqueta, select);
  const agregar = boton('Agregar', 'add_shopping_cart', 'btn-primary', { 'aria-describedby': idTitulo });
  agregar.type = 'submit';
  agregar.dataset.ddPdvBotonAgregar = '';
  form.append(campo, agregar);
  art.append(form);
  return art;
}

function pintarRejilla({ conservarFoco = true } = {}) {
  const activo = document.activeElement;
  const skuFoco = conservarFoco && rejilla.contains(activo) ? activo.closest('[data-dd-pdv-producto]')?.dataset.ddPdvProducto : null;
  const eraSelect = activo?.tagName === 'SELECT';
  const tallaFoco = eraSelect ? activo.value : null;

  rejilla.setAttribute('aria-busy', cargando ? 'true' : 'false');
  if (cargando) {
    rejilla.replaceChildren(plantilla('esqueleto'));
    contador.textContent = '';
    return;
  }
  if (errorCarga) {
    const f = plantilla('error');
    const texto = f.querySelector('.dd-estado__texto');
    if (texto) texto.textContent = errorCarga.message || mensaje('M-GEN-06');
    if (errorCarga.tipo === 'sin_conexion') {
      const titulo = f.querySelector('.dd-estado__titulo');
      if (titulo) titulo.textContent = 'Sin conexión';
    }
    rejilla.replaceChildren(f);
    contador.textContent = '';
    return;
  }

  const lista = filtrados();
  contador.textContent = `${lista.length} ${lista.length === 1 ? 'modelo' : 'modelos'} en ${estado.sucursal?.nombre ?? ''}`;
  if (!lista.length) {
    rejilla.replaceChildren(plantilla('vacio'));
    return;
  }
  const fila = el('div', 'row row-cols-1 row-cols-md-2 g-3');
  for (const p of lista) {
    const col = el('div', 'col');
    col.append(tarjeta(p));
    fila.append(col);
  }
  rejilla.replaceChildren(fila);

  if (skuFoco) {
    const art = rejilla.querySelector(`[data-dd-pdv-producto="${CSS.escape(skuFoco)}"]`);
    const select = art?.querySelector('select');
    if (eraSelect && select) {
      if ([...select.options].some((o) => o.value === tallaFoco)) select.value = tallaFoco;
      select.focus();
    } else {
      (art?.querySelector('[data-dd-pdv-boton-agregar]') ?? art?.querySelector('[data-dd-pdv-todo]') ?? seccionTicket)?.focus();
    }
  }
}

function pintarMarcas() {
  if (!selectorMarca) return;
  const actual = selectorMarca.value;
  const vacia = selectorMarca.querySelector('option[value=""]');
  selectorMarca.replaceChildren(...(vacia ? [vacia] : []));
  for (const m of estado.marcas) {
    const o = el('option', '', m);
    o.value = m;
    selectorMarca.append(o);
  }
  selectorMarca.value = estado.marcas.includes(actual) ? actual : '';
}

// ───────────────────────── Ticket ─────────────────────────

function celda(etiqueta, clase = '') {
  const td = el('td', clase);
  td.dataset.etiqueta = etiqueta;
  return td;
}

/**
 * Modo compacto del ticket: cuando su caja mide menos de 34rem (columna de 1/3 en escritorio, celular o texto
 * al 130 %) la tabla de 5 columnas no cabe. Se conserva la misma <table> y el mismo orden de celdas, pero cada
 * fila se acomoda en dos renglones (artículo + quitar · talla, cantidad y subtotal) con utilidades de Bootstrap y
 * cada dato lleva su etiqueta. No usa `dd-tabla` para no mezclarse con su versión de tarjetas en < 768 px.
 */
const ANCHO_COMPACTO_REM = 34;
let compacto = false;
const calcularCompacto = () =>
  contenedorLineas.clientWidth < ANCHO_COMPACTO_REM * parseFloat(getComputedStyle(document.documentElement).fontSize || '16');

function lineaTicketCompacta(p, i) {
  const tr = el('tr', 'd-flex flex-wrap align-items-center column-gap-2 row-gap-1 py-2 border-bottom');
  tr.dataset.ddPdvLinea = `${p.sku}|${p.talla}`;
  const idArticulo = `dd-pdv-linea-${i}`;
  const td = (clase) => el('td', `d-block border-0 p-0 ${clase}`);

  const tdArt = td('order-0 min-w-0 fw-semibold');
  tdArt.style.flex = '1 1 calc(100% - 3rem)';
  const art = el('div', 'min-w-0');
  art.id = idArticulo;
  art.append(el('span', 'd-block', p.nombre), el('span', 'd-block small text-atenuado font-monospace fw-normal', p.sku));
  tdArt.append(art);

  const tdTalla = td('order-2');
  tdTalla.textContent = `Talla ${p.talla}`;

  const tdCant = td('order-3');
  tdCant.append(el('span', 'dd-visualmente-oculto', 'Cant. '), controlesCantidad(p, i, idArticulo));

  const tdSub = td('order-4 ms-auto fw-semibold text-end');
  tdSub.append(el('span', 'dd-visualmente-oculto', 'Subtotal '), document.createTextNode(dinero(subtotalPartida({ precioUnitario: p.precio, pares: p.pares }))));

  const tdQuitar = td('order-1');
  tdQuitar.append(botonQuitar(i, idArticulo));

  tr.append(tdArt, tdTalla, tdCant, tdSub, tdQuitar);
  return tr;
}

function controlesCantidad(p, i, idArticulo) {
  const grupo = el('div', 'd-inline-flex align-items-center gap-1');
  const menos = boton('', 'remove', 'btn-dd-fantasma btn-sm dd-boton-icono', { 'aria-label': 'Quitar un par', 'aria-describedby': idArticulo, 'data-dd-pdv-menos': String(i) });
  const mas = boton('', 'add', 'btn-dd-fantasma btn-sm dd-boton-icono', { 'aria-label': 'Agregar un par', 'aria-describedby': idArticulo, 'data-dd-pdv-mas': String(i) });
  menos.disabled = p.pares <= 1;
  mas.disabled = p.pares >= existenciaDe(p.sku, p.talla);
  const cantidad = el('span', 'fw-semibold text-center', String(p.pares));
  cantidad.style.minWidth = '1.5rem';
  grupo.append(menos, cantidad, mas);
  return grupo;
}

const botonQuitar = (i, idArticulo) =>
  boton('', 'close', 'btn-dd-fantasma btn-sm dd-boton-icono', { 'aria-label': 'Quitar del ticket', title: 'Quitar del ticket', 'aria-describedby': idArticulo, 'data-dd-pdv-quitar': String(i) });

function lineaTicket(p, i) {
  const tr = el('tr');
  tr.dataset.ddPdvLinea = `${p.sku}|${p.talla}`;
  const idArticulo = `dd-pdv-linea-${i}`;

  const tdArt = celda('Artículo', 'dd-principal px-1');
  const art = el('div', 'min-w-0');
  art.id = idArticulo;
  art.append(el('span', 'd-block', p.nombre), el('span', 'd-block small text-atenuado font-monospace fw-normal', p.sku));
  tdArt.append(art);

  const tdTalla = celda('Talla', 'dd-num px-1');
  tdTalla.textContent = String(p.talla);

  const tdCant = celda('Cant.', 'dd-num px-1');
  tdCant.append(controlesCantidad(p, i, idArticulo));

  const tdSub = celda('Subtotal', 'dd-num px-1');
  tdSub.textContent = dinero(subtotalPartida({ precioUnitario: p.precio, pares: p.pares }));

  const tdQuitar = el('td', 'dd-acciones px-1');
  tdQuitar.append(botonQuitar(i, idArticulo));

  tr.append(tdArt, tdTalla, tdCant, tdSub, tdQuitar);
  return tr;
}

function tablaCompacta() {
  const tabla = el('table', 'd-block w-100 small');
  const caption = el('caption', 'dd-visualmente-oculto', 'Artículos del ticket');
  const tbody = el('tbody', 'd-block');
  ticket.forEach((p, i) => tbody.append(lineaTicketCompacta(p, i)));
  tabla.append(caption, tbody);
  return tabla;
}

function tablaCompleta() {
  const contenedor = el('div', 'dd-tabla-contenedor');
  const tabla = el('table', 'dd-tabla small');
  const caption = el('caption', 'dd-visualmente-oculto', 'Artículos del ticket');
  const thead = el('thead');
  const filaCab = el('tr');
  for (const [texto, clase] of [['Artículo', 'px-1'], ['Talla', 'dd-num px-1'], ['Cant.', 'dd-num px-1'], ['Subtotal', 'dd-num px-1'], ['', 'px-1 position-relative']]) {
    const th = el('th', clase, texto);
    th.scope = 'col';
    if (!texto) th.append(el('span', 'dd-visualmente-oculto', 'Quitar'));
    filaCab.append(th);
  }
  thead.append(filaCab);
  const tbody = el('tbody');
  ticket.forEach((p, i) => tbody.append(lineaTicket(p, i)));
  tabla.append(caption, thead, tbody);
  contenedor.append(tabla);
  return contenedor;
}

function pintarTicket() {
  const n = paresEnTicket();
  conteo.textContent = String(n);
  conteo.setAttribute('aria-label', `${n} ${n === 1 ? 'par' : 'pares'} en el ticket`);
  const total = dinero(totalActual());
  salidaTotal.textContent = total;

  compacto = calcularCompacto();
  if (!ticket.length) lineas.replaceChildren(el('p', 'text-atenuado mb-0 py-3 text-center', T.ticketVacio));
  else lineas.replaceChildren(compacto ? tablaCompacta() : tablaCompleta());

  textoVerTicket.textContent = `${rellenar(T.verTicket, { n })} · ${total}`;
  actualizarBotonFlotante();
}

let ticketVisible = false;
function actualizarBotonFlotante() {
  if (!botonVerTicket) return;
  botonVerTicket.hidden = ESCRITORIO.matches || ticket.length === 0 || ticketVisible;
}

function limpiarMensaje() {
  caja.replaceChildren();
}

/** Mensaje dentro del ticket: tono 'exito' | 'peligro' | 'advertencia'. */
function mostrarMensaje(texto, tono) {
  const clases = { exito: 'alert-success', peligro: 'alert-danger', advertencia: 'alert-warning' };
  const iconos = { exito: 'check_circle', peligro: 'cancel', advertencia: 'cloud_off' };
  const alerta = el('div', `alert ${clases[tono]} d-flex gap-2 align-items-start mb-3`);
  alerta.setAttribute('role', tono === 'peligro' ? 'alert' : 'status');
  // Folios (V-000123, V-PEND-1) sin partirse al final de un renglón.
  const cuerpo = el('span', 'min-w-0');
  for (const parte of String(texto).split(/(V-(?:PEND-)?\d+)/)) {
    if (parte) cuerpo.append(/^V-(?:PEND-)?\d+$/.test(parte) ? el('span', 'text-nowrap', parte) : document.createTextNode(parte));
  }
  alerta.append(icono(iconos[tono]), cuerpo);
  caja.replaceChildren(alerta);
}

/** Cualquier cambio en el contenido del ticket es otra operación: nuevo idOperacion al cobrar. */
function ticketCambio() {
  idPendiente = null;
  limpiarMensaje();
  pintarTicket();
  pintarRejilla();
}

function agregar(sku, talla) {
  const producto = estado.productos.find((p) => p.sku === sku);
  if (!producto) return;
  const t = Number(talla);
  const disponible = existenciaDe(sku, t);
  const linea = ticket.find((p) => p.sku === sku && p.talla === t);
  if (linea) {
    if (linea.pares >= disponible) return;
    linea.pares += 1;
  } else {
    if (disponible < 1) return;
    ticket.push({ sku, nombre: producto.nombre, talla: t, pares: 1, precio: producto.precio });
  }
  ticketCambio();
}

function cambiarCantidad(i, delta) {
  const p = ticket[i];
  if (!p) return;
  const nuevo = p.pares + delta;
  if (nuevo < 1 || nuevo > existenciaDe(p.sku, p.talla)) return;
  p.pares = nuevo;
  const clave = delta > 0 ? 'mas' : 'menos';
  ticketCambio();
  const b = lineas.querySelector(`[data-dd-pdv-${clave}="${i}"]`);
  (b && !b.disabled ? b : lineas.querySelector(`[data-dd-pdv-${clave === 'mas' ? 'menos' : 'mas'}="${i}"]`))?.focus();
}

function quitar(i) {
  if (!ticket[i]) return;
  ticket.splice(i, 1);
  ticketCambio();
  const siguiente = lineas.querySelector(`[data-dd-pdv-quitar="${Math.min(i, ticket.length - 1)}"]`);
  (siguiente ?? seccionTicket).focus();
}

// ───────────────────────── Carga desde el servidor ─────────────────────────

async function recargar(sucursalId = estado.sucursal.id) {
  const pedido = ++pedidoActual;
  cargando = true;
  errorCarga = null;
  pintarRejilla({ conservarFoco: false });
  let datos;
  try {
    let respuesta;
    try {
      respuesta = await fetch(`/api/v1/punto-de-venta/productos?sucursal=${encodeURIComponent(sucursalId)}`, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      });
    } catch {
      throw new ErrorApi({ tipo: 'sin_conexion', mensaje: mensaje('M-GEN-05') }, 0);
    }
    try { datos = await respuesta.json(); } catch { datos = null; }
    if (!respuesta.ok || !datos?.productos) throw new ErrorApi(datos?.error ?? {}, respuesta.status);
  } catch (error) {
    if (pedido !== pedidoActual) return false;
    cargando = false;
    errorCarga = error;
    pintarRejilla({ conservarFoco: false });
    return false;
  }
  if (pedido !== pedidoActual) return false;
  estado.sucursal = datos.sucursal;
  estado.productos = datos.productos;
  estado.marcas = datos.marcas;
  cargando = false;
  pintarMarcas();
  pintarRejilla({ conservarFoco: false });
  pintarTicket();
  return true;
}

/** Venta guardada en la cola (13): descuenta lo vendido de las existencias mostradas. */
function descontarLocal(partidas) {
  for (const v of partidas) {
    const p = estado.productos.find((x) => x.sku === v.sku);
    const t = p?.tallas.find((x) => x.talla === Number(v.talla));
    if (t) t.pares = Math.max(t.pares - Number(v.pares), 0);
  }
  for (const p of estado.productos) p.tallas = p.tallas.filter((t) => t.pares > 0);
  estado.productos = estado.productos.filter((p) => p.tallas.length > 0);
}

// ───────────────────────── Cobro ─────────────────────────

async function cobrar() {
  if (enviando) return;
  if (!ticket.length) {
    mostrarMensaje(mensaje('M-VE-01'), 'peligro');
    return;
  }
  enviando = true;
  ponerCargando(botonCobrar, true);
  idPendiente ??= nuevoIdOperacion();
  const formaPago = selectorFormaPago?.value || estado.formaPagoPredeterminada;
  const partidas = ticket.map(({ sku, talla, pares }) => ({ sku, talla, pares }));
  const venta = { sucursalId: estado.sucursal.id, formaPago, partidas, idOperacion: idPendiente };
  const totalCalculado = totalActual();
  try {
    const r = await enviarVenta(venta);
    const v = r?.venta ?? {};
    const idOperacion = idPendiente;
    idPendiente = null;
    ticket = [];
    if (selectorFormaPago) selectorFormaPago.value = estado.formaPagoPredeterminada;
    const exito = rellenar(T.exito, { folio: v.folio ?? '', total: dinero(v.total ?? totalCalculado), formaPago: v.formaPago ?? formaPago });
    if (r?.pendiente) {
      descontarLocal(partidas);
      pintarTicket();
      pintarRejilla({ conservarFoco: false });
      const texto = v.folio ? `${T.sinConexion} Folio ${v.folio} · ${dinero(v.total ?? totalCalculado)} · ${v.formaPago ?? formaPago}` : T.sinConexion;
      mostrarMensaje(texto, 'advertencia');
      avisar(T.sinConexion, 'advertencia');
    } else {
      pintarTicket();
      mostrarMensaje(exito, 'exito');
      avisar(exito, 'exito');
      await recargar();
    }
    document.dispatchEvent(new CustomEvent('dd:venta-registrada', { detail: { venta: v, pendiente: Boolean(r?.pendiente), repetida: Boolean(r?.repetida), idOperacion } }));
  } catch (error) {
    // El ticket se conserva siempre. Un rechazo del servidor (4xx) ya quedó guardado con ese id: el siguiente
    // intento es otra operación. Sin red o 5xx: se reintenta con el mismo id (no duplica).
    if (error?.estado >= 400 && error?.estado < 500) idPendiente = null;
    if (error?.estado === 401) {
      mostrarMensaje(`${error.message} Tu ticket sigue aquí; inicia sesión en otra pestaña y vuelve a cobrar.`, 'peligro');
    } else {
      mostrarMensaje(error?.message || mensaje('M-GEN-06'), 'peligro');
    }
    if (error?.tipo === 'conflicto') await recargar();
  } finally {
    enviando = false;
    ponerCargando(botonCobrar, false);
  }
}

// ───────────────────────── Sucursal (admin) ─────────────────────────

let confirmando = false;
async function cambiarSucursal() {
  const nueva = selectorSucursal.value;
  if (confirmando || mismo(nueva, estado.sucursal.id)) return;
  if (ticket.length) {
    confirmando = true;
    const ok = await confirmar({
      titulo: T.cambiarSucursalTitulo,
      mensaje: rellenar(T.cambiarSucursal, { actual: estado.sucursal.nombre, nueva: nombreSucursal(nueva) }),
      textoAceptar: T.cambiarSucursalAceptar,
      textoCancelar: 'Cancelar',
      peligro: true,
    }).finally(() => { confirmando = false; });
    if (!ok) {
      selectorSucursal.value = String(estado.sucursal.id);
      selectorSucursal.focus();
      return;
    }
  }
  ticket = [];
  idPendiente = null;
  limpiarMensaje();
  pintarTicket();
  const url = new URL(window.location.href);
  url.searchParams.set('sucursal', nueva);
  window.history.replaceState(null, '', url);
  await recargar(nueva);
}

// ───────────────────────── Diseño responsivo ─────────────────────────

/** ≥ 992 px: la rejilla y las líneas del ticket se desplazan dentro de su caja; en celular, la página. */
function ajustarDesplazamiento() {
  const escritorio = ESCRITORIO.matches;
  contenedorRejilla.style.maxHeight = escritorio ? 'calc(100vh - 15rem)' : '';
  contenedorRejilla.style.overflowY = escritorio ? 'auto' : '';
  contenedorRejilla.style.paddingRight = escritorio ? '0.25rem' : '';
  contenedorLineas.style.maxHeight = escritorio ? 'max(10rem, calc(100vh - 27rem))' : '';
  contenedorLineas.style.overflowY = escritorio ? 'auto' : '';
  actualizarBotonFlotante();
}

// ───────────────────────── Eventos ─────────────────────────

function conectar() {
  filtros?.addEventListener('submit', (e) => e.preventDefault());
  // El botón "Limpiar búsqueda" de iniciar.js también emite `input`.
  buscador?.addEventListener('input', () => pintarRejilla());
  selectorMarca?.addEventListener('change', () => pintarRejilla());
  if (estado.esAdmin) selectorSucursal?.addEventListener('change', cambiarSucursal);

  rejilla.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-dd-pdv-agregar]');
    if (!form) return;
    e.preventDefault();
    agregar(form.dataset.ddPdvAgregar, form.elements.talla.value);
  });
  rejilla.addEventListener('click', (e) => {
    if (e.target.closest('[data-dd-reintentar]')) recargar();
  });

  lineas.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.ddPdvMas !== undefined) cambiarCantidad(Number(b.dataset.ddPdvMas), 1);
    else if (b.dataset.ddPdvMenos !== undefined) cambiarCantidad(Number(b.dataset.ddPdvMenos), -1);
    else if (b.dataset.ddPdvQuitar !== undefined) quitar(Number(b.dataset.ddPdvQuitar));
  });

  selectorFormaPago?.addEventListener('change', () => {
    idPendiente = null;
    limpiarMensaje();
  });
  formTicket.addEventListener('submit', (e) => {
    e.preventDefault();
    cobrar();
  });

  botonVerTicket?.addEventListener('click', () => {
    seccionTicket.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    seccionTicket.focus({ preventScroll: true });
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entradas) => {
      ticketVisible = entradas.some((x) => x.isIntersecting);
      actualizarBotonFlotante();
    }).observe(seccionTicket);
  }
  ESCRITORIO.addEventListener('change', ajustarDesplazamiento);
  // Cambia entre tabla completa y compacta cuando la caja del ticket cruza 34rem (ancho o tamaño de texto).
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      if (ticket.length && calcularCompacto() !== compacto) {
        const enLineas = lineas.contains(document.activeElement) ? document.activeElement : null;
        const clave = enLineas && ['ddPdvMas', 'ddPdvMenos', 'ddPdvQuitar'].find((k) => enLineas.dataset[k] !== undefined);
        const valor = clave ? enLineas.dataset[clave] : null;
        pintarTicket();
        if (clave) lineas.querySelector(`[data-${clave.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="${valor}"]`)?.focus();
      }
    }).observe(contenedorLineas);
  }
}

conectar();
ajustarDesplazamiento();
pintarRejilla({ conservarFoco: false });
pintarTicket();
