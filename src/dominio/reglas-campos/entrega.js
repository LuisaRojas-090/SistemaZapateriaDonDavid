// F8 Entregar apartado (Marcar recogido) (K4).
import { FORMAS_PAGO } from '../entidades/venta.js';
import { saldo } from '../reglas-negocio/apartados.js';
import { definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F8', titulo: 'Entregar apartado', boton: 'Cobrar saldo y entregar' });

export const reglas = definirReglas({
  formaPago: {
    etiqueta: 'Forma de pago',
    control: 'selector',
    obligatorio: true,
    opciones: [...FORMAS_PAGO],
    porOmision: 'Efectivo',
  },
});

/** Total, Anticipo pagado y Saldo a cobrar que muestra el modal. */
export function resumenEntrega(apartado) {
  return { total: apartado.total, anticipoPagado: apartado.anticipoPagado, saldo: saldo(apartado) };
}

export function validar(datos) {
  return validarFormulario(reglas, datos);
}
