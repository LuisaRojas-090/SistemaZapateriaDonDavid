// P4 Apartar (agente 07): flujo de 3 pasos. Los pasos 1 y 2 viven en el navegador; solo "Registrar solicitud"
// llama a POST /api/v1/apartados. El paso 3 abre WhatsApp (enlace en pestaña nueva) y avisa al servidor para
// pasar a "WhatsApp abierto". Mismas reglas que el servidor: F4 y apartados.js del dominio.
import { F4 } from '/js/dominio/reglas-campos/index.js';
import { anticipoSugerido, fechaLimite, mensajeWhatsApp, totalApartado, urlWhatsApp } from '/js/dominio/reglas-negocio/apartados.js';
import { conectarFormulario, enviarJson } from '/js/ui/formularios.js';
import { ponerCargando } from '/js/ui/botones.js';
import { dinero, fecha, pares as textoPares } from '/js/ui/formato.js';
import { avisar } from '/js/ui/toast.js';

const nodoDatos = document.getElementById('dd-datos-apartar');
const datos = nodoDatos ? JSON.parse(nodoDatos.dataset.json || 'null') : null;

if (datos) iniciar(datos);

function iniciar(d) {
  const form = document.querySelector('[data-dd-form-apartar]');
  const selSucursal = form.elements.sucursal;
  const selTalla = form.elements.talla;
  const campoPares = form.elements.pares;
  const pasos = [...document.querySelectorAll('[data-dd-pasos] li')];
  const secciones = Object.fromEntries([...document.querySelectorAll('[data-dd-paso]')].map((s) => [s.dataset.ddPaso, s]));
  const botonRegistrar = document.querySelector('[data-dd-registrar]');
  const cajaError = document.querySelector('[data-dd-error-envio]');
  let eleccion = null;
  let apartado = null;
  let enviando = false;

  const sucursalElegida = () => d.sucursales.find((s) => String(s.id) === String(selSucursal.value));
  /** Existencias del modelo en la forma del dominio (para F4.validar). */
  const existencias = () => d.sucursales.flatMap((s) => s.tallas.map((t) => ({ sku: d.sku, sucursalId: s.id, talla: t.talla, pares: t.pares })));
  const contexto = () => ({ sucursales: d.sucursales.map((s) => ({ id: s.id, nombre: s.nombre, activa: true })), existencias: existencias() });

  // Talla: se recalcula al cambiar la sucursal (conserva la talla si existe allí).
  function pintarTallas() {
    const s = sucursalElegida();
    const anterior = Number(selTalla.value);
    selTalla.replaceChildren(
      ...(s?.tallas ?? []).map((t) => {
        const o = document.createElement('option');
        o.value = String(t.talla);
        o.textContent = `Talla ${t.talla} (${textoPares(t.pares)})`;
        return o;
      }),
    );
    const tallas = (s?.tallas ?? []).map((t) => t.talla);
    selTalla.value = String(tallas.includes(anterior) ? anterior : tallas[0] ?? '');
    ajustarMaximo();
  }

  function ajustarMaximo() {
    const s = sucursalElegida();
    const t = s?.tallas.find((x) => String(x.talla) === String(selTalla.value));
    campoPares.max = String(Math.min(d.maxPares, t?.pares ?? d.maxPares));
  }

  selSucursal.addEventListener('change', pintarTallas);
  selTalla.addEventListener('change', ajustarMaximo);

  function mostrarPaso(n) {
    for (const [clave, seccion] of Object.entries(secciones)) seccion.hidden = clave !== String(n);
    pasos.forEach((li, i) => {
      li.classList.toggle('dd-hecho', i + 1 < n);
      if (i + 1 === n) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
    const titulo = secciones[n]?.querySelector('h2');
    if (n > 1 && titulo) titulo.focus();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // Paso 1 → 2: validación con las mismas reglas F4 que el servidor.
  conectarFormulario(form, F4.reglas, {
    contexto,
    validar: (crudos) => F4.validar(crudos, contexto()),
    alEnviar: async ({ valores }) => {
      const s = d.sucursales.find((x) => String(x.id) === String(valores.sucursal));
      eleccion = { sucursalId: s.id, sucursal: s.nombre, talla: valores.talla, pares: valores.pares };
      pintarResumen();
      mostrarPaso(2);
    },
  });

  function pintarResumen() {
    const total = totalApartado(d.precio, eleccion.pares);
    const texto = (clave, valor) => {
      document.querySelector(`[data-dd-resumen="${clave}"]`).textContent = valor;
    };
    texto('producto', `${d.nombre} · talla ${eleccion.talla} × ${eleccion.pares}`);
    texto('total', dinero(total));
    texto('sucursal', eleccion.sucursal);
    texto('anticipo', dinero(anticipoSugerido(d.precio, eleccion.pares)));
    texto('limite', fecha(fechaLimite(new Date())));
    cajaError.hidden = true;
  }

  // "Atrás" conserva lo elegido (el formulario no se toca).
  document.querySelector('[data-dd-atras]').addEventListener('click', () => {
    mostrarPaso(1);
    selSucursal.focus();
  });

  botonRegistrar.addEventListener('click', async () => {
    if (enviando || !eleccion) return;
    enviando = true;
    ponerCargando(botonRegistrar, true);
    cajaError.hidden = true;
    try {
      const r = await enviarJson('/api/v1/apartados', { sku: d.sku, sucursalId: eleccion.sucursalId, talla: eleccion.talla, pares: eleccion.pares });
      apartado = r.apartado;
      pintarPaso3(r.duplicado);
      mostrarPaso(3);
    } catch (error) {
      cajaError.textContent = Object.values(error.campos ?? {})[0] || error.message;
      cajaError.hidden = false;
      cajaError.focus();
      if (error.estado === 401) avisar('Tu sesión terminó. Inicia sesión de nuevo para apartar.', 'advertencia');
    } finally {
      enviando = false;
      ponerCargando(botonRegistrar, false);
    }
  });

  const verificacion = (clave) => document.querySelector(`[data-dd-verificacion-paso="${clave}"]`);
  function marcar(clave) {
    const icono = verificacion(clave)?.querySelector('.material-symbols-rounded');
    if (!icono) return;
    icono.textContent = 'check_circle';
    icono.classList.add('dd-icono--relleno', 'text-success');
    icono.classList.remove('text-atenuado');
  }

  function pintarPaso3(duplicado) {
    const titulo = document.querySelector('[data-dd-titulo-folio]');
    titulo.textContent = `${duplicado ? 'Ya tenías esta solicitud' : 'Solicitud registrada'} · ${apartado.folio}`;
    document.querySelector('[data-dd-falta-anticipo]').textContent = `Falta el anticipo de ${dinero(apartado.anticipoSugerido)} en sucursal.`;
    if (apartado.estado !== 'Registrada') marcar('whatsapp');
    if (['Confirmada', 'Apartado', 'Recogido'].includes(apartado.estado)) marcar('confirmada');

    const s = d.sucursales.find((x) => String(x.id) === String(apartado.sucursalId));
    const texto = mensajeWhatsApp({
      nombre: d.cliente.nombre,
      usuario: d.cliente.usuario,
      modelo: apartado.nombre,
      sku: apartado.sku,
      talla: apartado.talla,
      pares: apartado.pares,
      sucursal: apartado.sucursal,
      folio: apartado.folio,
      anticipo: apartado.anticipoSugerido,
    });
    const url = urlWhatsApp(s?.whatsapp, d.whatsappGeneral, texto);
    const enlace = document.querySelector('[data-dd-abrir-whatsapp]');
    if (url) {
      enlace.href = url;
    } else {
      enlace.classList.add('disabled');
      enlace.setAttribute('aria-disabled', 'true');
      enlace.removeAttribute('href');
      document.querySelector('[data-dd-sin-whatsapp]').hidden = false;
    }
  }

  // El enlace abre WhatsApp en una pestaña nueva (sin bloqueo de ventanas emergentes) y avisamos al servidor.
  document.querySelector('[data-dd-abrir-whatsapp]').addEventListener('click', async (e) => {
    const enlace = e.currentTarget;
    if (!apartado || !enlace.getAttribute('href')) {
      e.preventDefault();
      return;
    }
    try {
      const r = await enviarJson(`/api/v1/apartados/${encodeURIComponent(apartado.folio)}/whatsapp`, {});
      apartado = r.apartado;
      if (r.urlWhatsApp) enlace.href = r.urlWhatsApp;
      marcar('whatsapp');
    } catch (error) {
      avisar(error.message, 'peligro');
    }
  });

  // Estado inicial: la talla preseleccionada por ?talla ya viene del servidor; solo se ajusta el máximo.
  ajustarMaximo();
}
