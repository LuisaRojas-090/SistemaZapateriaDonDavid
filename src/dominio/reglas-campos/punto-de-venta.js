// F13 Punto de venta (K3) — provisional (D-03, docs/plan.md §2.2).
// La existencia se valida con reglas-negocio/ventas.js (M-VE-02) en el caso de uso.
// contexto opcional: { sucursales } (las que puede elegir el usuario)
import { FORMAS_PAGO, FORMA_PAGO_PREDETERMINADA } from '../entidades/venta.js';
import { definirReglas, validarFormulario } from './motor.js';
import { mensaje } from '../mensajes.js';

export const FORMULARIO = Object.freeze({ clave: 'F13', titulo: 'Punto de venta' });

export const reglas = definirReglas({
  sucursal: {
    etiqueta: 'Sucursal',
    control: 'selector',
    obligatorio: true,
    placeholder: 'Selecciona sucursal',
    opciones: (c) => (c.sucursales ? c.sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre })) : undefined),
    mensajes: { opciones: 'M-PERM-01' },
  },
  buscar: {
    etiqueta: 'Buscar por SKU o nombre',
    control: 'busqueda',
    minimo: 0,
    maximo: 60,
    transformar: ['recortar'],
    placeholder: 'Ej. DD-1110 o Bota',
  },
  marca: { etiqueta: 'Filtrar por marca', control: 'selector', placeholder: 'Todas las marcas' },
  talla: { etiqueta: 'Talla', control: 'selector', tipo: 'number', entero: true, obligatorio: true },
  pares: {
    etiqueta: 'Cant.',
    control: 'contador',
    tipo: 'number',
    entero: true,
    obligatorio: true,
    minimo: 1,
    maximo: (c) => c.disponible,
  },
  formaPago: {
    etiqueta: 'Forma de pago',
    control: 'selector',
    obligatorio: true,
    opciones: [...FORMAS_PAGO],
    porOmision: FORMA_PAGO_PREDETERMINADA,
  },
});

const enteroPositivo = (v) => Number.isInteger(Number(v)) && Number(v) >= 1;

/**
 * Valida el cuerpo de POST /ventas: `{ sucursalId, formaPago, partidas: [{ sku, talla, pares }] }`.
 * @returns {{ valido, campos, valores: { sucursalId, formaPago, partidas }, errores }}
 */
export function validarVenta(datos = {}, contexto = {}) {
  const r = validarFormulario(
    { sucursal: reglas.sucursal, formaPago: reglas.formaPago },
    { sucursal: datos.sucursalId, formaPago: datos.formaPago || FORMA_PAGO_PREDETERMINADA },
    { contexto },
  );
  const partidas = Array.isArray(datos.partidas) ? datos.partidas : [];
  const valores = {
    sucursalId: r.valores.sucursal,
    formaPago: r.valores.formaPago,
    partidas: partidas.map((p) => ({ sku: String(p?.sku ?? '').trim().toUpperCase(), talla: Number(p?.talla), pares: Number(p?.pares) })),
  };
  const campos = { ...r.campos };
  if (campos.sucursal) {
    campos.sucursalId = campos.sucursal;
    delete campos.sucursal;
  }
  if (valores.partidas.length === 0) campos.partidas = mensaje('M-VE-01');
  else if (valores.partidas.some((p) => !p.sku || !Number.isInteger(p.talla) || !enteroPositivo(p.pares))) campos.partidas = mensaje('M-GEN-04');
  const errores = Object.values(campos);
  return { valido: errores.length === 0, campos, valores, errores };
}
