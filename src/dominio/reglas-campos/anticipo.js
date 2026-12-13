// F7 Anticipo recibido (K4). contexto: { total, anticipoSugerido }
import { FORMAS_PAGO } from '../entidades/venta.js';
import { anticipoMinimo } from '../reglas-negocio/apartados.js';
import { dinero } from '../reglas-negocio/formato.js';
import { definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F7', titulo: 'Anticipo recibido' });

export const reglas = definirReglas({
  monto: {
    etiqueta: 'Anticipo recibido ($)',
    control: 'numero',
    tipo: 'number',
    obligatorio: true,
    decimales: 2,
    paso: 0.01,
    minimo: (c) => (c.total !== undefined ? anticipoMinimo(c.total) : undefined),
    maximo: (c) => c.total,
    valorInicial: (c) => c.anticipoSugerido,
    ayuda: (c) =>
      c.total !== undefined
        ? `Mínimo ${dinero(anticipoMinimo(c.total))} (10 %), sugerido ${dinero(c.anticipoSugerido ?? 0)} (15 %)`
        : '',
    mensajes: { minimo: 'M-AP-03', maximo: 'M-AP-09' },
  },
  formaPago: {
    etiqueta: 'Forma de pago',
    control: 'selector',
    obligatorio: true,
    opciones: [...FORMAS_PAGO],
    porOmision: 'Efectivo',
  },
});

export function validar(datos, contexto = {}) {
  return validarFormulario(reglas, datos, { contexto });
}
