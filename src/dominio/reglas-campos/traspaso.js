// F9 Nuevo traspaso (K5).
// contexto: { sucursales: Sucursal[] (todas), existenciaOrigen: pares de esa talla en el origen,
//             empleadosDestino?: { id, nombre }[] }
import { validarEnvio } from '../reglas-negocio/traspasos.js';
import { definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F9', titulo: 'Nuevo envío' });

export const reglas = definirReglas({
  origen: { etiqueta: 'Sucursal origen', control: 'selector', obligatorio: true },
  destino: {
    etiqueta: 'Sucursal destino',
    control: 'selector',
    obligatorio: true,
    placeholder: 'Selecciona destino',
    mensajes: { obligatorio: 'M-TR-01', opciones: 'M-TR-01' },
  },
  sku: {
    etiqueta: 'Modelo',
    control: 'selector',
    obligatorio: true,
    transformar: ['recortar', 'mayusculas'],
    placeholder: 'Sin existencia en esa sucursal',
    mensajes: { obligatorio: 'M-TR-03' },
  },
  talla: {
    etiqueta: 'Talla',
    control: 'selector',
    tipo: 'number',
    entero: true,
    obligatorio: true,
    mensajes: { obligatorio: 'M-TR-03', tipo: 'M-TR-03' },
  },
  pares: {
    etiqueta: 'Pares',
    control: 'numero',
    tipo: 'number',
    entero: true,
    obligatorio: true,
    minimo: 1,
    maximo: (c) => (c.existenciaOrigen ?? undefined) || undefined,
    placeholder: '1',
    porOmision: 1,
    mensajes: { obligatorio: 'M-TR-04', tipo: 'M-TR-04', minimo: 'M-TR-04' },
  },
  paraUsuario: {
    etiqueta: 'Para (empleado que recibe)',
    control: 'selector',
    placeholder: 'Cualquiera de la sucursal',
    opciones: (c) => (c.empleadosDestino ? c.empleadosDestino.map((e) => ({ valor: e.id, etiqueta: e.nombre })) : undefined),
  },
  nota: {
    etiqueta: 'Nota (opcional)',
    control: 'texto',
    minimo: 0,
    maximo: 120,
    transformar: ['recortar'],
    placeholder: 'Ej. lo lleva Pedro en la tarde',
  },
});

export function validar(datos, contexto = {}) {
  return validarFormulario(reglas, datos, {
    contexto,
    consistencia(valores, agregarError, c, campos) {
      if (!c.sucursales) return;
      const r = validarEnvio(
        { origenId: valores.origen, destinoId: valores.destino, sku: valores.sku, talla: valores.talla, pares: valores.pares },
        { sucursales: c.sucursales, existenciaOrigen: c.existenciaOrigen ?? null },
      );
      for (const [campo, texto] of Object.entries(r.campos)) {
        if (!campos[campo] && !(campo === 'sku' && campos.talla)) agregarError(campo, texto);
      }
    },
  });
}
