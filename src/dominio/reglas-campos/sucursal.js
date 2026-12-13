// F10 Nueva sucursal (K9). "Editar WhatsApp" reutiliza la regla `whatsapp` (D-04).
// contexto opcional: { sucursales } para avisar de un nombre repetido (el caso de uso lo vuelve a verificar).
import { claveNombreSucursal } from '../entidades/sucursal.js';
import { definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F10', titulo: 'Nueva sucursal' });

export const reglas = definirReglas({
  nombre: {
    etiqueta: 'Nueva sucursal',
    control: 'texto',
    obligatorio: true,
    minimo: 2,
    maximo: 60,
    transformar: ['recortar', 'espaciosSimples'],
    placeholder: 'Nombre comercial',
    mensajes: { obligatorio: 'M-SU-01', minimo: 'M-SU-01' },
  },
  whatsapp: {
    etiqueta: 'WhatsApp de la sucursal',
    control: 'numerico',
    minimo: 10,
    maximo: 10,
    formato: /^\d{10}$/,
    transformar: ['soloDigitos'],
    placeholder: 'Ej. 4181234567',
    ayuda: 'Recibe los mensajes de apartado',
    mensajes: { minimo: 'M-AUT-05', maximo: 'M-AUT-05', formato: 'M-AUT-05' },
    html: { minlength: null, maxlength: 14, type: 'tel' },
  },
});

export function validar(datos, contexto = {}) {
  return validarFormulario(reglas, datos, {
    contexto,
    consistencia(valores, agregarError, c) {
      if (c.sucursales?.some((s) => claveNombreSucursal(s.nombre) === claveNombreSucursal(valores.nombre))) {
        agregarError('nombre', 'M-SU-02');
      }
    },
  });
}

/** Solo el campo WhatsApp ("Editar WhatsApp"). */
export function validarWhatsapp(datos) {
  return validarFormulario({ whatsapp: reglas.whatsapp }, datos);
}
