// K2 Inventario (agente 08). Lista filtrable en el navegador, modal F5 de alta/edición con la matriz de tallas
// por sucursal, baja con confirmación y fotos (solo admin, reducidas a 800 px JPEG 0.8 con canvas).
// Todas las reglas (F5, matriz M-PR-01…08, fotos 6.17) vienen del dominio servido en /js/dominio/.
import * as F5 from '/js/dominio/reglas-campos/producto.js';
import { validarFoto } from '/js/dominio/reglas-negocio/inventario.js';
import { mensaje } from '/js/dominio/mensajes.js';
import { ErrorApi, enviarJson, leerValores, limpiarErrores, pintarErrores } from '/js/ui/formularios.js';
import { abrirModal, bloquearModal, cerrarModal } from '/js/ui/modal.js';
import { confirmar } from '/js/ui/confirmar.js';
import { avisar } from '/js/ui/toast.js';
import { ponerCargando } from '/js/ui/botones.js';
import { contieneTexto, dinero } from '/js/ui/formato.js';

const nodoDatos = document.getElementById('dd-datos-inventario');
const estado = JSON.parse(nodoDatos?.dataset.json || '{}');
const lista = document.querySelector('[data-dd-lista-inventario]');
const contador = document.querySelector('[data-dd-contador-productos]');
const filtros = document.querySelector('[data-dd-filtros-inventario]');
const modal = document.getElementById('dd-modal-producto');
const form = document.getElementById('dd-form-producto');
const matriz = form?.querySelector('[data-dd-matriz]');
const avisoSinSucursales = form?.querySelector('[data-dd-matriz-sin-sucursales]');
const botonGuardar = document.querySelector('[data-dd-guardar-producto]');
const TEXTO_FOTO = mensaje('M-PR-09');
const LADO_FOTO = 800;
const CALIDAD_FOTO = 0.8;
const GENERALES = ['sku', 'nombre', 'marca', 'categoria', 'genero', 'material', 'precio', 'descripcion'];
const mismo = (a, b) => String(a) === String(b);

/** Estado del modal: modo, producto editado, filas de la matriz y fotos pendientes. */
const edicion = { modo: 'alta', producto: null, marcadasIniciales: [], filas: [], fotos: [] };

export function rellenar(plantilla, datos) {
  return plantilla.replace(/\{(\w+)\}/g, (_, c) => String(datos[c] ?? ''));
}

function el(etiqueta, clase, texto) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
}

function icono(nombre, relleno = false) {
  const s = el('span', `material-symbols-rounded dd-icono${relleno ? ' dd-icono--relleno' : ''}`, nombre);
  s.setAttribute('aria-hidden', 'true');
  return s;
}

function boton(texto, nombreIcono, clase, atributos = {}) {
  const b = el('button', `btn ${clase}`);
  b.type = 'button';
  if (nombreIcono) b.append(icono(nombreIcono));
  b.append(document.createTextNode(` ${texto}`));
  for (const [k, v] of Object.entries(atributos)) b.setAttribute(k, v);
  return b;
}

const nombreSucursal = (id) => estado.sucursales.find((s) => mismo(s.id, id))?.nombre ?? String(id);
const manejable = (id) => estado.sucursales.some((s) => mismo(s.id, id));
const esEncargado = () => estado.rol === 'encargado';

// ───────────────────────── Lista ─────────────────────────

function celda(etiqueta, clase) {
  const td = el('td', clase);
  td.dataset.etiqueta = etiqueta;
  return td;
}

function fila(p) {
  const tr = el('tr');
  tr.dataset.ddProducto = p.sku;

  const tdImg = celda('Imagen');
  if (p.fotos[0]) {
    const img = el('img', 'rounded object-fit-cover border');
    img.src = p.fotos[0];
    img.alt = p.nombre;
    img.width = 56;
    img.height = 56;
    img.loading = 'lazy';
    tdImg.append(img);
  } else {
    const vacio = el('span', 'd-inline-flex align-items-center justify-content-center rounded border bg-body-tertiary text-atenuado');
    vacio.style.width = vacio.style.height = '56px';
    vacio.append(icono('image'));
    tdImg.append(vacio);
  }

  const tdSku = celda('SKU / Marca', 'dd-principal');
  tdSku.append(el('span', 'd-block fw-bold dd-nowrap', p.sku), el('span', 'd-block', p.nombre), el('span', 'd-block small text-atenuado', p.marca));

  const tdCat = celda('Categoría / Género');
  tdCat.append(el('span', 'd-block', p.categoria), el('span', 'd-block small text-atenuado', p.genero));

  const tdDesc = celda('Descripción');
  const desc = el('span', 'd-inline-block text-truncate small', p.descripcion || '—');
  desc.style.maxWidth = '14rem';
  desc.title = p.descripcion || '';
  tdDesc.append(desc);

  const tdEx = celda('Existencias por sucursal');
  for (const b of p.existencias) {
    const bloque = el('div', 'mb-2');
    const cab = el('p', 'small fw-semibold mb-1 d-flex flex-wrap align-items-center gap-1');
    cab.append(icono('storefront'), document.createTextNode(`${b.nombre} · ${b.pares} ${b.pares === 1 ? 'par' : 'pares'}`));
    if (!b.activa) cab.append(el('span', 'dd-insignia dd-insignia--neutro', 'inactiva'));
    const chips = el('div', 'dd-chips');
    for (const t of b.tallas.filter((x) => x.pares > 0)) chips.append(el('span', 'dd-chip', `T${t.talla}: ${t.pares}`));
    bloque.append(cab, chips);
    tdEx.append(bloque);
  }

  const tdPrecio = celda('Precio', 'dd-num dd-nowrap');
  tdPrecio.textContent = dinero(p.precio);

  const tdAcc = el('td', 'dd-acciones');
  const grupo = el('div', 'd-flex flex-wrap gap-2');
  grupo.append(
    boton('Editar', 'edit', 'btn-outline-primary btn-sm', { 'data-dd-editar': p.sku, 'aria-label': `Editar ${p.nombre}` }),
    boton('Eliminar', 'delete', 'btn-outline-danger btn-sm', { 'data-dd-eliminar': p.sku, 'aria-label': `Eliminar ${p.nombre}` }),
  );
  tdAcc.append(grupo);

  // En celular (tarjetas) la celda es una rejilla etiqueta/valor: el contenido debe ir en UN solo hijo.
  for (const td of [tdSku, tdCat, tdEx]) {
    const envoltura = el('div', 'min-w-0');
    envoltura.append(...td.childNodes);
    td.append(envoltura);
  }
  tr.append(tdImg, tdSku, tdCat, tdDesc, tdEx, tdPrecio, tdAcc);
  return tr;
}

function filtrados() {
  const buscar = filtros?.elements.buscar?.value ?? '';
  const categoria = filtros?.elements.categoria?.value ?? '';
  return estado.productos.filter(
    (p) => (!categoria || p.categoria === categoria) && (!buscar.trim() || contieneTexto(p.sku, buscar) || contieneTexto(p.nombre, buscar) || contieneTexto(p.marca, buscar)),
  );
}

function plantilla(nombre) {
  return document.querySelector(`template[data-dd-plantilla-${nombre}]`).content.cloneNode(true);
}

export function pintarLista() {
  const productos = filtrados();
  document.querySelector('[data-dd-indicador="productos"]').textContent = estado.indicadores.productos;
  document.querySelector('[data-dd-indicador="pares"]').textContent = estado.indicadores.pares;
  contador.textContent = `${productos.length} ${productos.length === 1 ? 'producto' : 'productos'}`;
  lista.removeAttribute('aria-busy');
  if (!estado.productos.length) return lista.replaceChildren(plantilla('vacio'));
  if (!productos.length) return lista.replaceChildren(plantilla('sin-resultados'));
  const contenedor = el('div', 'dd-tabla-contenedor');
  const tabla = el('table', 'dd-tabla');
  const cap = el('caption', 'visually-hidden', 'Productos en inventario');
  const thead = el('thead');
  const tr = el('tr');
  for (const [t, c] of [['Imagen'], ['SKU / Marca'], ['Categoría / Género'], ['Descripción'], ['Existencias por sucursal'], ['Precio', 'dd-num'], ['Acciones', 'dd-acciones']]) {
    const th = el('th', c, t);
    th.scope = 'col';
    tr.append(th);
  }
  thead.append(tr);
  const tbody = el('tbody');
  for (const p of productos) tbody.append(fila(p));
  tabla.append(cap, thead, tbody);
  contenedor.append(tabla);
  lista.replaceChildren(contenedor);
}

async function recargar() {
  lista.setAttribute('aria-busy', 'true');
  try {
    const r = await enviarJson('/api/v1/productos', undefined, { metodo: 'GET' });
    estado.productos = r.productos;
    estado.indicadores = r.indicadores;
  } finally {
    pintarLista();
  }
}

// ───────────────────────── Matriz de tallas ─────────────────────────

const marcadas = () => [...form.querySelectorAll('input[name="sucursales"]')].filter((c) => c.checked).map((c) => estado.sucursales.find((s) => mismo(s.id, c.value))?.id ?? c.value);

/** Guarda en `edicion.filas` lo que hay en pantalla (también de columnas que se van a ocultar). */
function capturarMatriz() {
  for (const caja of matriz.querySelectorAll('[data-dd-fila]')) {
    const f = edicion.filas[Number(caja.dataset.ddFila)];
    if (!f) continue;
    f.talla = caja.querySelector('[data-dd-talla]').value;
    for (const entrada of caja.querySelectorAll('[data-dd-pares]')) f.pares[entrada.dataset.ddPares] = entrada.value;
  }
}

function entradaNumero(regla, id, valor, etiqueta) {
  const envoltura = el('div', 'dd-campo mb-0');
  const label = el('label', 'form-label', etiqueta);
  label.htmlFor = id;
  const input = el('input', 'form-control');
  input.id = id;
  input.type = 'number';
  input.inputMode = 'numeric';
  input.min = regla.minimo;
  input.max = regla.maximo;
  input.step = 1;
  input.placeholder = regla.placeholder ?? '';
  input.value = valor ?? '';
  envoltura.append(label, input);
  return { envoltura, input };
}

export function pintarMatriz() {
  const columnas = marcadas();
  avisoSinSucursales.hidden = columnas.length > 0;
  matriz.replaceChildren();
  edicion.filas.forEach((f, i) => {
    const caja = el('div', 'border rounded p-3 mb-2');
    caja.dataset.ddFila = String(i);
    const rejilla = el('div', 'row g-2 align-items-end');
    const colTalla = el('div', 'col-6 col-lg-4');
    const talla = entradaNumero(F5.reglasMatriz.talla, `dd-talla-${i}`, f.talla, F5.reglasMatriz.talla.etiqueta);
    talla.input.dataset.ddTalla = '';
    colTalla.append(talla.envoltura);
    rejilla.append(colTalla);
    for (const id of columnas) {
      const col = el('div', 'col-6 col-lg-4');
      const pares = entradaNumero(F5.reglasMatriz.pares, `dd-pares-${i}-${id}`, f.pares[String(id)], `Pares · ${nombreSucursal(id)}`);
      pares.input.dataset.ddPares = String(id);
      col.append(pares.envoltura);
      rejilla.append(col);
    }
    const colQuitar = el('div', 'col-auto ms-auto');
    const quitar = boton('', 'close', 'btn-dd-fantasma dd-boton-icono', { 'data-dd-quitar-fila': String(i), 'aria-label': `Quitar la fila ${i + 1}${f.talla ? ` (talla ${f.talla})` : ''}` });
    quitar.disabled = edicion.filas.length === 1;
    colQuitar.append(quitar);
    rejilla.append(colQuitar);
    caja.append(rejilla);
    matriz.append(caja);
  });
}

function agregarFila() {
  capturarMatriz();
  edicion.filas.push({ talla: '', pares: {} });
  pintarMatriz();
  matriz.querySelector(`[data-dd-fila="${edicion.filas.length - 1}"] [data-dd-talla]`)?.focus();
}

// ───────────────────────── Fotos (solo admin) ─────────────────────────

/** Reduce la imagen a 800 px por lado (máximo) y la convierte en JPEG 0.8. */
export function reducirImagen(archivo) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, LADO_FOTO / Math.max(img.naturalWidth, img.naturalHeight));
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.max(1, Math.round(img.naturalWidth * escala));
      lienzo.height = Math.max(1, Math.round(img.naturalHeight * escala));
      const ctx = lienzo.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);
      ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
      URL.revokeObjectURL(url);
      lienzo.toBlob((blob) => (blob ? resolver(blob) : rechazar(new Error('canvas'))), 'image/jpeg', CALIDAD_FOTO);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rechazar(new Error('imagen'));
    };
    img.src = url;
  });
}

function pintarRanura(i) {
  const caja = form.querySelector(`[data-dd-ranura="${i}"]`);
  if (!caja) return;
  const f = edicion.fotos[i];
  const vista = caja.querySelector('[data-dd-vista]');
  const url = f.blob ? f.vistaPrevia : f.quitar ? null : f.url;
  vista.hidden = !url;
  if (url) vista.src = url;
  else vista.removeAttribute('src');
  caja.querySelector('[data-dd-sin-foto]').hidden = Boolean(url);
  caja.querySelector('[data-dd-nombre-archivo]').textContent = f.nombre || (url ? 'Foto actual' : F5.FOTOS.placeholder);
  caja.querySelector('[data-dd-quitar-foto]').hidden = !url;
  caja.querySelector('[data-dd-error-foto]').textContent = f.error || '';
}

async function elegirFoto(entrada) {
  const i = Number(entrada.closest('[data-dd-ranura]').dataset.ddRanura);
  const archivo = entrada.files?.[0];
  entrada.value = '';
  if (!archivo) return;
  const f = edicion.fotos[i];
  try {
    if (!F5.FOTOS.aceptar.split(',').includes(archivo.type)) throw new Error('tipo');
    const blob = await reducirImagen(archivo);
    if (validarFoto({ tipoMime: 'image/jpeg', tamano: blob.size })) throw new Error('tamaño');
    if (f.vistaPrevia) URL.revokeObjectURL(f.vistaPrevia);
    Object.assign(f, { blob, vistaPrevia: URL.createObjectURL(blob), nombre: archivo.name, quitar: false, error: '' });
  } catch {
    f.error = TEXTO_FOTO;
  }
  pintarRanura(i);
}

function quitarFotoLocal(i) {
  const f = edicion.fotos[i];
  if (f.vistaPrevia) URL.revokeObjectURL(f.vistaPrevia);
  Object.assign(f, { blob: null, vistaPrevia: null, nombre: '', quitar: Boolean(f.url), error: '' });
  pintarRanura(i);
}

/** Tras guardar el producto: sube las nuevas y quita las marcadas. Devuelve cuántas fallaron. */
async function sincronizarFotos(sku) {
  let fallidas = 0;
  for (const [i, f] of edicion.fotos.entries()) {
    try {
      if (f.blob) {
        const datos = new FormData();
        datos.append('foto', f.blob, `${sku}-${i}.jpg`);
        const r = await fetch(`/api/v1/productos/${encodeURIComponent(sku)}/fotos/${i}`, { method: 'PUT', body: datos, credentials: 'same-origin', headers: { Accept: 'application/json' } });
        if (!r.ok) throw new Error(String(r.status));
      } else if (f.quitar) {
        await enviarJson(`/api/v1/productos/${encodeURIComponent(sku)}/fotos/${i}`, undefined, { metodo: 'DELETE' });
      }
    } catch {
      fallidas += 1;
    }
  }
  return fallidas;
}

// ───────────────────────── Modal F5 ─────────────────────────

function fijarSucursales(ids) {
  for (const c of form.querySelectorAll('input[name="sucursales"]')) {
    c.checked = esEncargado() || ids.some((id) => mismo(id, c.value));
  }
}

function fijarAyudaSucursales() {
  const ayuda = F5.reglas.sucursales.ayuda;
  const texto = typeof ayuda === 'function' ? ayuda({ rol: estado.rol, edicion: edicion.modo === 'edicion', sucursalTrabajo: estado.sucursalTrabajo }) : ayuda;
  form.querySelector('[data-dd-ayuda-sucursales]').textContent = texto ?? '';
}

/** Sucursales manejables con pares y filas de la matriz para editar (misma regla que obtenerProductoParaEditar). */
export function datosEdicion(producto) {
  const bloques = producto.existencias.filter((b) => manejable(b.sucursalId) && b.pares > 0);
  const ids = bloques.map((b) => b.sucursalId);
  const tallas = [...new Set(bloques.flatMap((b) => b.tallas.filter((t) => t.pares > 0).map((t) => t.talla)))].sort((a, b) => a - b);
  const filas = tallas.map((talla) => ({
    talla: String(talla),
    pares: Object.fromEntries(bloques.map((b) => {
      const n = b.tallas.find((t) => t.talla === talla)?.pares ?? 0;
      return [String(b.sucursalId), n > 0 ? String(n) : ''];
    })),
  }));
  return { ids, filas };
}

function abrirProducto(producto = null, { sucursalId = null, disparador } = {}) {
  limpiarErrores(form);
  form.reset();
  edicion.modo = producto ? 'edicion' : 'alta';
  edicion.producto = producto;
  document.getElementById('dd-modal-producto-titulo').textContent = estado.textos.titulos[edicion.modo];
  const sku = form.elements.sku;
  sku.readOnly = Boolean(producto);
  sku.setAttribute('aria-readonly', producto ? 'true' : 'false');
  for (const c of GENERALES) {
    if (form.elements[c]) form.elements[c].value = producto ? String(producto[c] ?? '') : '';
  }
  if (producto) {
    const { ids, filas } = datosEdicion(producto);
    edicion.marcadasIniciales = ids;
    edicion.filas = filas.length ? filas : [{ talla: '', pares: {} }];
    fijarSucursales(ids);
  } else {
    edicion.marcadasIniciales = [];
    edicion.filas = [{ talla: '', pares: {} }];
    fijarSucursales(sucursalId !== null ? [sucursalId] : []);
  }
  edicion.fotos = Array.from({ length: 4 }, (_, i) => ({ url: producto?.fotos[i] ?? null, blob: null, vistaPrevia: null, nombre: '', quitar: false, error: '' }));
  if (estado.puedeFotos) edicion.fotos.forEach((_, i) => pintarRanura(i));
  fijarAyudaSucursales();
  pintarMatriz();
  abrirModal(modal, { disparador, enfocar: producto ? '#dd-producto-nombre' : '#dd-producto-sku' });
}

function leerFormulario() {
  capturarMatriz();
  const valores = leerValores(form, Object.fromEntries(GENERALES.map((c) => [c, F5.reglas[c]])));
  const ids = marcadas();
  const filas = edicion.filas.map((f) => ({
    talla: f.talla,
    pares: Object.fromEntries(ids.map((id) => [String(id), f.pares[String(id)] ?? ''])),
  }));
  return { ...valores, sucursales: ids, filas };
}

function validarLocal(datos) {
  const v = F5.validar(datos, { sucursales: estado.sucursales, edicion: edicion.modo === 'edicion', rol: estado.rol, sucursalTrabajo: estado.sucursalTrabajo });
  if (v.valido) return true;
  const generales = v.errores.filter((e) => !Object.values(v.campos).includes(e));
  pintarErrores(form, v.campos, generales);
  return false;
}

async function guardar(evento) {
  evento.preventDefault();
  limpiarErrores(form);
  const datos = leerFormulario();
  if (edicion.modo === 'edicion') delete datos.sku;
  if (!validarLocal({ ...datos, sku: edicion.producto?.sku ?? datos.sku })) return;
  if (edicion.modo === 'edicion') {
    const quitadas = edicion.marcadasIniciales.filter((id) => !datos.sucursales.some((x) => mismo(x, id)));
    if (quitadas.length) {
      const ok = await confirmar({ titulo: 'Quitar sucursales', mensaje: rellenar(estado.textos.desmarcadas, { sucursales: quitadas.map(nombreSucursal).join(', ') }), textoAceptar: 'Sí, continuar', peligro: true });
      if (!ok) return;
    }
  }
  await enviar(datos);
}

async function enviar(datos) {
  ponerCargando(botonGuardar, true);
  bloquearModal(modal, true);
  try {
    const url = edicion.modo === 'edicion' ? `/api/v1/productos/${encodeURIComponent(edicion.producto.sku)}` : '/api/v1/productos';
    const r = await enviarJson(url, datos, { metodo: edicion.modo === 'edicion' ? 'PUT' : 'POST' });
    const fallidas = estado.puedeFotos ? await sincronizarFotos(r.producto.sku) : 0;
    bloquearModal(modal, false);
    cerrarModal(modal, 'guardado');
    avisar(edicion.modo === 'edicion' ? 'Producto actualizado' : r.sumado ? 'Pares sumados al producto existente' : 'Producto agregado');
    if (fallidas) avisar(`${TEXTO_FOTO} (${fallidas} sin subir)`, 'advertencia');
    await recargar();
  } catch (e) {
    bloquearModal(modal, false);
    if (e instanceof ErrorApi && e.estado === 409 && e.campos?.sku && edicion.modo === 'alta' && !datos.confirmarSuma) {
      ponerCargando(botonGuardar, false);
      const ok = await confirmar({ titulo: 'El SKU ya existe', mensaje: e.message, textoAceptar: 'Sí, sumar pares' });
      if (ok) return enviar({ ...datos, confirmarSuma: true });
      return pintarErrores(form, { sku: e.message });
    }
    if (e instanceof ErrorApi && e.tipo === 'validacion') {
      const generales = e.campos && Object.keys(e.campos).length ? [] : [e.message];
      pintarErrores(form, e.campos ?? {}, generales);
    } else {
      avisar(e.message || mensaje('M-GEN-06'), 'peligro');
    }
  } finally {
    ponerCargando(botonGuardar, false);
  }
}

async function eliminar(sku, disparador) {
  const p = estado.productos.find((x) => x.sku === sku);
  if (!p) return;
  const nombres = p.existencias.filter((b) => manejable(b.sucursalId) && b.pares > 0).map((b) => b.nombre);
  if (!nombres.length) return avisar(mensaje('M-PERM-01'), 'advertencia');
  const ok = await confirmar({ titulo: 'Dar de baja existencias', mensaje: rellenar(estado.textos.eliminar, { modelo: p.nombre, sucursales: nombres.join(', ') }), textoAceptar: 'Dar de baja', peligro: true });
  if (!ok) return;
  ponerCargando(disparador, true);
  try {
    await enviarJson(`/api/v1/productos/${encodeURIComponent(sku)}/existencias`, undefined, { metodo: 'DELETE' });
    avisar(`Existencias de ${p.nombre} dadas de baja`);
    await recargar();
  } catch (e) {
    avisar(e.message || mensaje('M-GEN-06'), 'peligro');
    ponerCargando(disparador, false);
  }
}

// ───────────────────────── Eventos ─────────────────────────

document.addEventListener('click', (e) => {
  const agregar = e.target.closest('[data-dd-agregar-producto]');
  if (agregar) return abrirProducto(null, { disparador: agregar });
  const editar = e.target.closest('[data-dd-editar]');
  if (editar) return abrirProducto(estado.productos.find((p) => p.sku === editar.dataset.ddEditar), { disparador: editar });
  const borrar = e.target.closest('[data-dd-eliminar]');
  if (borrar) return eliminar(borrar.dataset.ddEliminar, borrar);
  if (!form?.contains(e.target)) return;
  if (e.target.closest('[data-dd-agregar-talla]')) return agregarFila();
  const quitar = e.target.closest('[data-dd-quitar-fila]');
  if (quitar) {
    capturarMatriz();
    edicion.filas.splice(Number(quitar.dataset.ddQuitarFila), 1);
    pintarMatriz();
    return matriz.querySelector('[data-dd-talla]')?.focus();
  }
  const quitarFoto = e.target.closest('[data-dd-quitar-foto]');
  if (quitarFoto) quitarFotoLocal(Number(quitarFoto.closest('[data-dd-ranura]').dataset.ddRanura));
});

form?.addEventListener('change', (e) => {
  if (e.target.name === 'sucursales') {
    capturarMatriz();
    pintarMatriz();
  } else if (e.target.matches('[data-dd-archivo]')) {
    elegirFoto(e.target);
  }
});
form?.addEventListener('submit', guardar);
filtros?.addEventListener('input', pintarLista);
filtros?.addEventListener('change', pintarLista);
filtros?.addEventListener('submit', (e) => {
  e.preventDefault();
  pintarLista();
});
filtros?.addEventListener('dd:buscador-limpio', pintarLista);

pintarLista();

// ?nuevo=1&suc=<sucursal> (lo usa Sucursales): abre el alta y limpia la URL.
if (estado.alta?.abrir) {
  history.replaceState(null, '', location.pathname);
  abrirProducto(null, { sucursalId: estado.alta.sucursalId });
}
