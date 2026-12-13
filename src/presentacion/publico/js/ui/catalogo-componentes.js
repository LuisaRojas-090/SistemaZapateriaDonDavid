// Demostraciones interactivas de /dev/componentes (solo desarrollo).
import { F2, F7 } from '/js/dominio/reglas-campos/index.js';
import { conectarFormulario, ErrorApi } from './formularios.js';
import { conCargando } from './botones.js';
import { avisar } from './toast.js';
import { confirmar } from './confirmar.js';
import { cerrarModal } from './modal.js';
import * as formato from './formato.js';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Botón cargando
document.getElementById('demo-cargando')?.addEventListener('click', (e) => conCargando(e.currentTarget, () => esperar(2000)));

// Toasts
document.querySelectorAll('[data-demo-toast]').forEach((b) => b.addEventListener('click', () => avisar(b.dataset.texto, b.dataset.demoToast)));

// Confirmación por código
document.getElementById('demo-confirmar')?.addEventListener('click', async () => {
  const ok = await confirmar({ titulo: 'Cerrar sesión', mensaje: '¿Estás seguro de cerrar sesión?', textoAceptar: 'Cerrar sesión' });
  avisar(ok ? 'Aceptó: se cerraría la sesión.' : 'Canceló: no pasa nada.', ok ? 'exito' : 'info');
});
document.addEventListener('dd:confirmado', () => avisar('Existencias dadas de baja (demostración).', 'exito'));

// F2 conectado a las reglas del dominio
const f2 = document.getElementById('demo-f2');
if (f2) {
  let simular400 = false;
  const formulario = conectarFormulario(f2, F2.reglas, {
    validar: F2.validar,
    alEnviar: async () => {
      await esperar(1200);
      if (simular400) {
        simular400 = false;
        throw new ErrorApi({ tipo: 'validacion', mensaje: 'Revisa los datos marcados.', campos: { usuario: 'Ese usuario ya existe. Elige otro.' } }, 400);
      }
      return { ok: true };
    },
    alTerminar: () => avisar('Cuenta creada (demostración).', 'exito'),
  });
  document.getElementById('demo-f2-400')?.addEventListener('click', () => {
    simular400 = true;
    if (!formulario.validar()) avisar('Llena el formulario con datos válidos para simular la respuesta 400.', 'info');
    else f2.requestSubmit();
  });
}

// F7 dentro del modal
const f7 = document.getElementById('demo-f7');
if (f7) {
  const contexto = { total: 1299, anticipoSugerido: 195 };
  conectarFormulario(f7, F7.reglas, {
    validar: (d) => F7.validar(d, contexto),
    contexto,
    alEnviar: () => esperar(1000),
    alTerminar: () => { cerrarModal('demo-modal-anticipo', 'guardado'); avisar('Anticipo registrado', 'exito'); },
  });
}

// Chips de filtro removibles
document.getElementById('demo-filtros')?.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-dd-quitar-filtro]');
  if (!chip) return;
  const siguiente = chip.nextElementSibling || chip.previousElementSibling;
  chip.remove();
  avisar(`Filtro quitado: ${chip.textContent.trim()}`, 'info');
  siguiente?.focus();
});

// Reintentar del estado de error
document.getElementById('demo-error')?.addEventListener('click', async (e) => {
  const boton = e.target.closest('[data-dd-reintentar]');
  if (!boton) return;
  await conCargando(boton, () => esperar(1200));
  avisar('Sin conexión todavía (demostración).', 'advertencia');
});

// Formatos en el navegador
document.querySelectorAll('[data-demo-formato]').forEach((el) => {
  const fn = formato[el.dataset.demoFormato];
  const v = el.dataset.valor;
  el.textContent = fn ? fn(/^[\d.]+$/.test(v) ? Number(v) : v) : '';
});
