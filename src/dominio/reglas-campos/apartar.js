// F4 Apartar, paso 1 (P4).
// contexto: { sucursales: Sucursal[] (todas), existencias: Existencia[] del modelo }
import { CONFIGURACION } from '../reglas-negocio/configuracion.js';
import { existenciaDe, sucursalesConExistencia, tallasDisponibles } from '../reglas-negocio/inventario.js';
import { definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F4', titulo: 'Apartar' });

export const reglas = definirReglas({
  sucursal: {
    etiqueta: 'Sucursal donde recogerlo',
    control: 'selector',
    obligatorio: true,
    // activa y con existencia del modelo
    opciones: (c) =>
      c.existencias && c.sucursales
        ? sucursalesConExistencia(c.existencias, c.sucursales).map((s) => ({ valor: s.id, etiqueta: s.nombre }))
        : undefined,
  },
  talla: {
    etiqueta: 'Talla',
    control: 'selector',
    tipo: 'number',
    entero: true,
    obligatorio: true,
  },
  pares: {
    etiqueta: 'Cantidad',
    control: 'numero',
    tipo: 'number',
    entero: true,
    obligatorio: true,
    minimo: 1,
    maximo: CONFIGURACION.maxParesPorApartado,
    placeholder: '1',
    porOmision: 1,
  },
});

/** Tallas con existencia en la sucursal elegida (se recalcula al cambiar la sucursal). */
export function tallasDeSucursal(existencias, sucursalId) {
  return tallasDisponibles(existencias, sucursalId);
}

export function validar(datos, contexto = {}) {
  return validarFormulario(reglas, datos, {
    contexto,
    consistencia(valores, agregarError, c, campos) {
      if (!c.existencias || campos.sucursal || campos.talla) return;
      if (!tallasDisponibles(c.existencias, valores.sucursal).includes(valores.talla)) {
        agregarError('talla', 'M-GEN-08');
        return;
      }
      const disponibles = existenciaDe(c.existencias, valores.sucursal, valores.talla);
      if (!campos.pares && valores.pares > disponibles) {
        const sucursal = c.sucursales?.find((s) => String(s.id) === String(valores.sucursal));
        agregarError('pares', 'M-AP-04', { sucursal: sucursal?.nombre ?? '' });
      }
    },
  });
}
