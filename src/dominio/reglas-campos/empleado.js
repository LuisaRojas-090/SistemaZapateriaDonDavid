// F11 Nuevo empleado (K8). La reasignación de sucursal reutiliza la regla `sucursal` (D-04).
// contexto: { sucursales: Sucursal[] } (solo las activas son válidas)
import { PATRON_USUARIO, PATRON_USUARIO_HTML } from './crear-cuenta.js';
import { definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F11', titulo: 'Nuevo empleado' });

export const reglas = definirReglas({
  nombre: {
    etiqueta: 'Nombre completo',
    control: 'texto',
    obligatorio: true,
    minimo: 3,
    maximo: 80,
    transformar: ['recortar', 'espaciosSimples'],
    mensajes: { obligatorio: 'M-EM-01', minimo: 'M-EM-01' },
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
    ayuda: 'Sin espacios',
    mensajes: { minimo: 'M-AUT-04', formato: 'M-AUT-04' },
    html: { autocapitalize: 'none', spellcheck: 'false', autocomplete: 'off' },
  },
  rol: {
    etiqueta: 'Rol',
    control: 'selector',
    obligatorio: true,
    opciones: [
      { valor: 'vendedor', etiqueta: 'Vendedor' },
      { valor: 'encargado', etiqueta: 'Encargado' },
    ],
    porOmision: 'vendedor',
  },
  sucursal: {
    etiqueta: 'Sucursal',
    control: 'selector',
    obligatorio: true,
    placeholder: 'Selecciona sucursal',
    opciones: (c) => (c.sucursales ? c.sucursales.filter((s) => s.activa).map((s) => ({ valor: s.id, etiqueta: s.nombre })) : undefined),
    mensajes: { obligatorio: 'M-EM-02', opciones: 'M-EM-02' },
  },
});

export function validar(datos, contexto = {}) {
  const r = validarFormulario(reglas, { rol: 'vendedor', ...datos }, { contexto });
  return r;
}

/** Solo la sucursal (reasignar). */
export function validarSucursal(datos, contexto = {}) {
  return validarFormulario({ sucursal: reglas.sucursal }, datos, { contexto });
}
