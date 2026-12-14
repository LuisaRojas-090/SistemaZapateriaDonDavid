// Indicador de sincronización del panel (agente 13 · §12). Lo carga parciales/sincronizacion/indicador.ejs en todas
// las páginas del panel. Hace:
//   1. fija la sesión de la cola (usuario, rol, sucursal de trabajo) y conecta Punto de venta y Apartados;
//   2. registra el Service Worker (/sw.js?v=<versión>, alcance /panel/) en HTTPS o localhost;
//   3. pinta la insignia "Sin conexión" / "n pendientes" y el modal de la cola (Sincronizar ahora, Reintentar, Descartar);
//   4. arranca el sincronizador y muestra sus avisos; recarga los datos de la pantalla al terminar;
//   5. avisa al cerrar sesión si quedan operaciones sin sincronizar.
import { abrirModal } from '/js/ui/modal.js';
import { confirmar } from '/js/ui/confirmar.js';
import { avisar } from '/js/ui/toast.js';
import { hora, fecha } from '/js/ui/formato.js';
import { ESTADOS, NOMBRE_TIPO, contar, eliminar, fijarSesion, listar, reintentar } from './cola.js';
import { TEXTOS_SINCRONIZADOR, iniciarSincronizador, sincronizar } from './sincronizador.js';
import { conectarApartados, conectarPuntoDeVenta, recargarPantalla } from './integraciones.js';

export const TEXTOS_INDICADOR = Object.freeze({
  sinConexion: 'Sin conexión',
  pendientes: (n) => (n === 1 ? '1 pendiente' : `${n} pendientes`),
  etiqueta: ({ enLinea, n }) =>
    `${enLinea ? '' : 'Sin conexión. '}${n === 1 ? '1 operación pendiente de sincronizar' : `${n} operaciones pendientes de sincronizar`}. Ver la cola`,
  redSi: 'Con conexión. Las operaciones pendientes se envían solas; también puedes enviarlas ahora.',
  redNo: 'Sin conexión. Lo que registres se guarda en este equipo y se enviará al recuperar la red.',
  vacia: 'No hay operaciones pendientes en este equipo.',
  anuncioSinRed: 'Sin conexión. Las operaciones se guardarán en este equipo.',
  anuncioConRed: 'Conexión recuperada.',
  anuncioEnviando: 'Enviando operaciones pendientes…',
  cerrarSesion: (n) =>
    `Tienes ${n} ${n === 1 ? 'operación' : 'operaciones'} sin sincronizar. Si cierras sesión se enviarán cuando vuelvas a entrar en este equipo.`,
  descartarTitulo: 'Descartar operación',
  descartar: (op) => `¿Descartar "${NOMBRE_TIPO[op.tipo]}${op.folio ? ` ${op.folio}` : ''}"? No se enviará al servidor y no se podrá recuperar.`,
  descartada: 'Operación descartada',
  folios: (lista) => lista.map((o) => `${o.folio} → ${o.folioDefinitivo}`).join(', '),
});

const raiz = document.querySelector('[data-dd-sinc]');
const boton = raiz?.querySelector('[data-dd-sinc-boton]');
const insignia = raiz?.querySelector('[data-dd-sinc-insignia]');
const icono = raiz?.querySelector('[data-dd-sinc-icono]');
const cifra = raiz?.querySelector('[data-dd-sinc-cifra]');
const texto = raiz?.querySelector('[data-dd-sinc-texto]');
const anuncio = raiz?.querySelector('[data-dd-sinc-anuncio]');
const modal = document.getElementById('dd-modal-sincronizacion');
const lista = modal?.querySelector('[data-dd-sinc-lista]');
const red = modal?.querySelector('[data-dd-sinc-red]');
const botonAhora = modal?.querySelector('[data-dd-sinc-ahora]');

const estado = { enLinea: navigator.onLine !== false, enviando: false, cuenta: { total: 0, pendientes: 0, enviando: 0, conflictos: 0 } };
let animacion = null;

function el(etiqueta, clase, contenido) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (contenido !== undefined) n.textContent = contenido;
  return n;
}
function iconoDe(nombre) {
  const s = el('span', 'material-symbols-rounded dd-icono', nombre);
  s.setAttribute('aria-hidden', 'true');
  return s;
}
function botonDe(contenido, nombreIcono, clase, datos = {}) {
  const b = el('button', `btn btn-sm ${clase}`);
  b.type = 'button';
  b.append(iconoDe(nombreIcono), el('span', '', contenido));
  Object.assign(b.dataset, datos);
  return b;
}
const anunciar = (mensaje) => {
  if (!anuncio) return;
  anuncio.textContent = '';
  setTimeout(() => { anuncio.textContent = mensaje; }, 50);
};

// ───────────────────────── Insignia ─────────────────────────

function girar(activo) {
  const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (activo && !animacion && !reducir && icono?.animate) {
    animacion = icono.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 1000, iterations: Infinity });
  } else if (!activo && animacion) {
    animacion.cancel();
    animacion = null;
  }
}

function pintarInsignia() {
  if (!boton) return;
  const n = estado.cuenta.total;
  const visible = !estado.enLinea || n > 0;
  boton.hidden = !visible;
  if (!visible) return girar(false);
  let tono = 'acento';
  if (!estado.enLinea) tono = 'advertencia';
  else if (estado.cuenta.conflictos > 0) tono = 'peligro';
  insignia.className = `dd-insignia dd-insignia--${tono}`;
  icono.textContent = estado.enLinea ? (estado.cuenta.conflictos && !estado.enviando ? 'sync_problem' : 'sync') : 'cloud_off';
  cifra.textContent = n > 0 ? String(n) : '';
  cifra.hidden = n === 0;
  texto.textContent = estado.enLinea ? ` ${n === 1 ? 'pendiente' : 'pendientes'}` : TEXTOS_INDICADOR.sinConexion;
  if (!estado.enLinea && n > 0) texto.textContent = ` · ${TEXTOS_INDICADOR.sinConexion}`;
  boton.setAttribute('aria-label', n > 0 ? TEXTOS_INDICADOR.etiqueta({ enLinea: estado.enLinea, n }) : `${TEXTOS_INDICADOR.sinConexion}. Ver la cola`);
  boton.title = n > 0 ? (estado.enLinea ? TEXTOS_INDICADOR.pendientes(n) : `${TEXTOS_INDICADOR.sinConexion} · ${TEXTOS_INDICADOR.pendientes(n)}`) : TEXTOS_INDICADOR.sinConexion;
  girar(estado.enviando && estado.enLinea);
}

// ───────────────────────── Modal de la cola ─────────────────────────

const TONO_ESTADO = { pendiente: 'neutro', enviando: 'info', conflicto: 'peligro' };

function filaDe(op) {
  const li = el('li', 'dd-tarjeta p-3');
  li.dataset.ddSincOperacion = op.idOperacion;
  const cabeza = el('div', 'd-flex flex-wrap align-items-start justify-content-between gap-2');
  const titulo = el('p', 'fw-medium mb-0 min-w-0', `${NOMBRE_TIPO[op.tipo] ?? op.tipo}${op.folio ? ` · ${op.folio}` : ''}`);
  const insigniaEstado = el('span', `dd-insignia dd-insignia--${TONO_ESTADO[op.estado] ?? 'neutro'}`, ESTADOS[op.estado] ?? op.estado);
  cabeza.append(titulo, insigniaEstado);
  li.append(cabeza);
  if (op.resumen) li.append(el('p', 'small mb-1', op.resumen));
  const creada = new Date(op.creadaEn);
  const hoy = new Date().toDateString() === creada.toDateString();
  li.append(el('p', 'small text-atenuado mb-0', `Registrada ${hoy ? 'a las' : 'el'} ${hoy ? hora(op.creadaEn) : `${fecha(op.creadaEn)} ${hora(op.creadaEn)}`}`));
  if (op.estado === 'conflicto') {
    const aviso = el('p', 'small text-danger fw-medium mt-2 mb-0', op.error?.mensaje || 'El servidor rechazó la operación.');
    aviso.setAttribute('role', 'note');
    const acciones = el('div', 'd-flex flex-wrap gap-2 mt-2');
    acciones.append(
      botonDe('Reintentar', 'refresh', 'btn-outline-primary', { ddSincReintentar: op.idOperacion }),
      botonDe('Descartar', 'delete', 'btn-outline-danger', { ddSincDescartar: op.idOperacion }),
    );
    li.append(aviso, acciones);
  }
  return li;
}

async function pintarLista() {
  if (!lista) return;
  red.textContent = estado.enLinea ? TEXTOS_INDICADOR.redSi : TEXTOS_INDICADOR.redNo;
  botonAhora.disabled = !estado.enLinea || estado.enviando || estado.cuenta.total === estado.cuenta.conflictos;
  const ops = await listar();
  if (!ops.length) {
    lista.replaceChildren(el('p', 'text-atenuado mb-0', TEXTOS_INDICADOR.vacia));
    return;
  }
  const ul = el('ul', 'list-unstyled d-grid gap-2 mb-0');
  ul.setAttribute('aria-label', 'Operaciones en este equipo, de la más antigua a la más reciente');
  for (const op of ops) ul.append(filaDe(op));
  lista.replaceChildren(ul);
}

// ───────────────────────── Estado ─────────────────────────

const avisoCerrarSesion = new WeakMap();
function pintarCerrarSesion() {
  const n = estado.cuenta.total;
  for (const b of document.querySelectorAll('form[action="/cerrar-sesion"] [data-dd-confirmar]')) {
    if (!avisoCerrarSesion.has(b)) avisoCerrarSesion.set(b, { mensaje: b.dataset.ddConfirmar, peligro: 'ddConfirmarPeligro' in b.dataset });
    const original = avisoCerrarSesion.get(b);
    b.dataset.ddConfirmar = n > 0 ? TEXTOS_INDICADOR.cerrarSesion(n) : original.mensaje;
    if (n > 0) b.dataset.ddConfirmarPeligro = '';
    else if (!original.peligro) delete b.dataset.ddConfirmarPeligro;
  }
}

async function refrescar() {
  const antes = estado.cuenta.total;
  estado.cuenta = await contar();
  pintarInsignia();
  pintarCerrarSesion();
  if (modal?.open) await pintarLista();
  if (estado.cuenta.total !== antes && estado.cuenta.total > 0 && !estado.enviando) {
    anunciar(TEXTOS_INDICADOR.etiqueta({ enLinea: estado.enLinea, n: estado.cuenta.total }).replace(/\. Ver la cola$/, '.'));
  }
}

// ───────────────────────── Service Worker ─────────────────────────

const CLAVE_USUARIO = 'dd.sincronizacion.usuario';

async function registrarServiceWorker(usuario, version) {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  let anterior = null;
  try { anterior = localStorage.getItem(CLAVE_USUARIO); } catch { /* sin almacenamiento */ }
  const cambioUsuario = Boolean(anterior) && anterior.toLowerCase() !== usuario.toLowerCase();
  try { localStorage.setItem(CLAVE_USUARIO, usuario); } catch { /* sin almacenamiento */ }
  const controlada = Boolean(navigator.serviceWorker.controller);
  try {
    await navigator.serviceWorker.register(`/sw.js?v=${encodeURIComponent(version)}`, { scope: '/panel/' });
  } catch {
    // Sin red o sin permiso: el que ya estaba registrado sigue funcionando.
  }
  const listo = await navigator.serviceWorker.ready;
  // Páginas y datos guardados son de quien los abrió: si cambió el usuario en este equipo, se borran.
  if (cambioUsuario) listo.active?.postMessage({ tipo: 'limpiar-datos' });
  // Primera visita: esta página se cargó antes de que el SW la controlara, así que se guarda ahora.
  if (!controlada || cambioUsuario) listo.active?.postMessage({ tipo: 'guardar-pagina', url: location.href });
}

// ───────────────────────── Arranque ─────────────────────────

function iniciar() {
  if (!raiz) return;
  const usuario = raiz.dataset.usuario || '';
  if (!usuario) return;
  fijarSesion({ usuario, rol: raiz.dataset.rol || null, sucursalId: raiz.dataset.sucursal ? Number(raiz.dataset.sucursal) : null });
  conectarPuntoDeVenta();
  if (document.getElementById('dd-datos-apartados')) conectarApartados();
  registrarServiceWorker(usuario, raiz.dataset.version || '0');

  boton?.addEventListener('click', async () => {
    await pintarLista();
    abrirModal(modal, { disparador: boton });
  });

  botonAhora?.addEventListener('click', () => sincronizar({ motivo: 'manual' }));

  lista?.addEventListener('click', async (e) => {
    const reintento = e.target.closest('[data-dd-sinc-reintentar]');
    const descarte = e.target.closest('[data-dd-sinc-descartar]');
    if (reintento) {
      await reintentar(reintento.dataset.ddSincReintentar);
      sincronizar({ motivo: 'reintentar' });
    } else if (descarte) {
      const op = (await listar()).find((o) => o.idOperacion === descarte.dataset.ddSincDescartar);
      if (!op) return;
      const ok = await confirmar({ titulo: TEXTOS_INDICADOR.descartarTitulo, mensaje: TEXTOS_INDICADOR.descartar(op), textoAceptar: 'Descartar', textoCancelar: 'Conservar', peligro: true });
      if (!ok) return;
      await eliminar(op.idOperacion);
      avisar(TEXTOS_INDICADOR.descartada, 'info');
      recargarPantalla();
    }
  });

  window.addEventListener('dd:cola-cambio', refrescar);
  window.addEventListener('online', () => {
    estado.enLinea = true;
    anunciar(TEXTOS_INDICADOR.anuncioConRed);
    refrescar();
  });
  window.addEventListener('offline', () => {
    estado.enLinea = false;
    anunciar(TEXTOS_INDICADOR.anuncioSinRed);
    refrescar();
  });
  window.addEventListener('dd:sincronizacion-estado', (e) => {
    estado.enviando = Boolean(e.detail?.enviando);
    if (estado.enviando) anunciar(TEXTOS_INDICADOR.anuncioEnviando);
    pintarInsignia();
    if (modal?.open) pintarLista();
  });
  window.addEventListener('dd:sincronizacion-completada', (e) => {
    const { aplicadas = [], rechazadas = [], texto: resumen } = e.detail ?? {};
    if (aplicadas.length) {
      const ventas = aplicadas.filter((o) => o.tipo === 'venta' && o.folio && o.folioDefinitivo);
      const detalle = ventas.length ? ` · ${TEXTOS_INDICADOR.folios(ventas.slice(0, 3))}${ventas.length > 3 ? '…' : ''}` : '';
      avisar(`${resumen}${detalle}`, 'exito', { duracion: 6000 });
      anunciar(`${resumen}${detalle}`);
    }
    if (rechazadas.length) avisar(TEXTOS_SINCRONIZADOR.conflictos(rechazadas.length), 'peligro', { duracion: 8000 });
    recargarPantalla();
  });
  window.addEventListener('dd:sincronizacion-sesion', (e) => avisar(e.detail?.texto, 'peligro', { duracion: 10000 }));
  window.addEventListener('dd:sincronizacion-fallo', (e) => avisar(e.detail?.texto, 'advertencia'));

  refrescar();
  iniciarSincronizador();
}

iniciar();
