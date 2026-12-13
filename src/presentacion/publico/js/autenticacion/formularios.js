// P6, P7 y P8: validación en el navegador con las MISMAS reglas del dominio (F1, F2, F3).
// El envío es POST tradicional: si el servidor rechaza, vuelve a pintar la página con los errores.
import { F1, F2, F3 } from '/js/dominio/reglas-campos/index.js';
import { conectarFormulario } from '/js/ui/formularios.js';

const FORMULARIOS = { F1, F2, F3 };

for (const form of document.querySelectorAll('form[data-dd-formulario]')) {
  const F = FORMULARIOS[form.dataset.ddFormulario];
  if (F) conectarFormulario(form, F.reglas, { validar: (crudos) => F.validar(crudos) });
}
