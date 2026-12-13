// F2 Crear cuenta (cliente) (P7). La unicidad del usuario la verifica el caso de uso (M-AUT-03).
import { definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F2', titulo: 'Crear cuenta' });

export const PATRON_USUARIO = /^[a-z0-9._-]+$/;
export const PATRON_USUARIO_HTML = '[A-Za-z0-9._\\-]+';
export const PATRON_NOMBRE = /^[\p{L}\p{M}' .-]+$/u;

export const reglas = definirReglas({
  nombre: {
    etiqueta: 'Nombre completo',
    control: 'texto',
    obligatorio: true,
    minimo: 3,
    maximo: 80,
    formato: PATRON_NOMBRE,
    transformar: ['recortar', 'espaciosSimples'],
    placeholder: 'Ej. Ana López',
    autocompletar: 'name',
    mensajes: { minimo: 'M-AUT-07', formato: 'M-AUT-07' },
  },
  usuario: {
    etiqueta: 'Usuario',
    control: 'texto',
    obligatorio: true,
    minimo: 3,
    maximo: 30,
    formato: PATRON_USUARIO,
    patronHtml: PATRON_USUARIO_HTML,
    transformar: ['recortar', 'minusculas'],
    placeholder: 'Ej. ana.lopez',
    ayuda: '3 o más letras o números, sin espacios',
    autocompletar: 'username',
    mensajes: { minimo: 'M-AUT-04', formato: 'M-AUT-04' },
    html: { autocapitalize: 'none', spellcheck: 'false' },
  },
  telefono: {
    etiqueta: 'Teléfono (10 dígitos)',
    control: 'numerico',
    obligatorio: true,
    minimo: 10,
    maximo: 10,
    formato: /^\d{10}$/,
    transformar: ['soloDigitos'],
    placeholder: 'Ej. 4181234567',
    autocompletar: 'tel',
    mensajes: { minimo: 'M-AUT-05', maximo: 'M-AUT-05', formato: 'M-AUT-05' },
    // se aceptan espacios y guiones al escribir: el largo real se valida tras quitarlos
    html: { minlength: null, maxlength: 14, type: 'tel' },
  },
  contrasena: {
    etiqueta: 'Contraseña (mín. 6)',
    control: 'contrasena',
    obligatorio: true,
    minimo: 6,
    maximo: 72,
    autocompletar: 'new-password',
    mensajes: { minimo: 'M-AUT-06' },
  },
});

export function validar(datos) {
  return validarFormulario(reglas, datos);
}
