// F3 Cambiar contraseña (P8). Que `actual` coincida lo verifica el caso de uso.
import { definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F3', titulo: 'Cambiar contraseña' });

export const reglas = definirReglas({
  actual: {
    etiqueta: 'Contraseña actual',
    control: 'contrasena',
    obligatorio: true,
    minimo: 1,
    maximo: 72,
    ayuda: 'La temporal que te dieron',
    autocompletar: 'current-password',
  },
  nueva: {
    etiqueta: 'Nueva contraseña',
    control: 'contrasena',
    obligatorio: true,
    minimo: 6,
    maximo: 72,
    ayuda: 'Mínimo 6 caracteres',
    autocompletar: 'new-password',
    mensajes: { minimo: 'M-AUT-06' },
  },
  confirmacion: {
    etiqueta: 'Confirma la nueva contraseña',
    control: 'contrasena',
    obligatorio: true,
    minimo: 6,
    maximo: 72,
    autocompletar: 'new-password',
    mensajes: { minimo: 'M-AUT-06' },
  },
});

export function validar(datos) {
  return validarFormulario(reglas, datos, {
    consistencia(valores, agregarError) {
      if (valores.nueva && valores.actual && valores.nueva === valores.actual) agregarError('nueva', 'M-AUT-11');
      if (valores.confirmacion && valores.nueva !== valores.confirmacion) agregarError('confirmacion', 'M-AUT-08');
    },
  });
}
