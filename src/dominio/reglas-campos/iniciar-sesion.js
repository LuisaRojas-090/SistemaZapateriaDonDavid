// F1 Iniciar sesión (P6).
import { definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F1', titulo: 'Iniciar sesión' });

export const reglas = definirReglas({
  usuario: {
    etiqueta: 'Usuario',
    control: 'texto',
    obligatorio: true,
    minimo: 3,
    maximo: 30,
    transformar: ['recortar', 'minusculas'],
    placeholder: 'Ej. admin o tu usuario',
    autocompletar: 'username',
    html: { autocapitalize: 'none', spellcheck: 'false' },
  },
  contrasena: {
    etiqueta: 'Contraseña',
    control: 'contrasena',
    obligatorio: true,
    minimo: 1,
    maximo: 72,
    placeholder: '••••••••',
    autocompletar: 'current-password',
  },
});

/** @returns {{ valido, campos, valores, errores }} */
export function validar(datos) {
  return validarFormulario(reglas, datos);
}
