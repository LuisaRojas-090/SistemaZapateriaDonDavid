// F5 Producto (alta y edición) (K2).
// contexto: { sucursales: Sucursal[] manejables por el usuario (activas; encargado: solo la suya),
//             edicion?: boolean, rol?: string, sucursalTrabajo?: Sucursal }
import { CATEGORIAS, GENEROS } from '../reglas-negocio/configuracion.js';
import { validarMatrizExistencias } from '../reglas-negocio/inventario.js';
import { definirRegla, definirReglas, validarFormulario } from './motor.js';

export const FORMULARIO = Object.freeze({ clave: 'F5', titulo: 'Producto' });

export const TITULOS = Object.freeze({
  alta: 'Agregar nuevo producto',
  edicion: 'Editar producto, sucursales y tallas',
});

export const reglas = definirReglas({
  sku: {
    etiqueta: 'SKU',
    control: 'texto',
    obligatorio: true,
    minimo: 3,
    maximo: 20,
    formato: /^[A-Z0-9-]+$/,
    patronHtml: '[A-Za-z0-9\\-]+',
    transformar: ['recortar', 'mayusculas'],
    placeholder: 'Ej. DD-1050',
    mensajes: { formato: 'M-PR-10' },
    html: { autocapitalize: 'characters', spellcheck: 'false' },
  },
  nombre: {
    etiqueta: 'Nombre del modelo',
    control: 'texto',
    obligatorio: true,
    minimo: 3,
    maximo: 60,
    transformar: ['recortar', 'espaciosSimples'],
    placeholder: 'Ej. Bota Roper Piel Miel',
  },
  marca: {
    etiqueta: 'Marca',
    control: 'texto',
    obligatorio: true,
    minimo: 2,
    maximo: 40,
    transformar: ['recortar', 'espaciosSimples'],
    placeholder: 'Ej. Yukon, Duran…',
  },
  categoria: {
    etiqueta: 'Categoría',
    control: 'selector',
    obligatorio: true,
    opciones: [...CATEGORIAS],
    placeholder: 'Selecciona categoría',
  },
  genero: {
    etiqueta: 'Género',
    control: 'selector',
    obligatorio: true,
    opciones: [...GENEROS],
    placeholder: 'Selecciona género',
  },
  material: {
    etiqueta: 'Material',
    control: 'texto',
    minimo: 3,
    maximo: 40,
    transformar: ['recortar', 'espaciosSimples'],
    placeholder: 'Ej. Piel vacuno',
  },
  precio: {
    etiqueta: 'Precio de venta ($)',
    control: 'numero',
    tipo: 'number',
    obligatorio: true,
    minimo: 1,
    maximo: 99999,
    decimales: 2,
    paso: 0.01,
    placeholder: 'Ej. 799.00',
    mensajes: { minimo: 'M-PR-07' },
  },
  descripcion: {
    etiqueta: 'Descripción del producto',
    control: 'area',
    minimo: 0,
    maximo: 500,
    transformar: ['recortar'],
    placeholder: 'Ej. Calzado cómodo con detalles en costura reforzada…',
    ayuda: 'Se muestra en el detalle del producto',
    html: { rows: 2 },
  },
  sucursales: {
    etiqueta: 'Sucursales donde existe el producto',
    control: 'chips',
    tipo: 'array',
    obligatorio: true,
    minimo: 1,
    opciones: (c) => (c.sucursales ? c.sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre })) : undefined),
    ayuda: (c) => {
      if (c.rol === 'encargado') {
        return `Como encargado solo registras existencias en ${c.sucursalTrabajo?.nombre ?? 'tu sucursal'} (la sucursal donde trabajas hoy).`;
      }
      return c.edicion
        ? 'Marca una o varias sucursales. Al desmarcar una sucursal se dan de baja sus existencias de este producto.'
        : 'Marca una o varias sucursales y escribe los pares por talla en cada una.';
    },
    mensajes: { obligatorio: 'M-PR-05', minimo: 'M-PR-05', opciones: 'M-PERM-01' },
  },
});

/** Reglas de las celdas de la matriz (solo para pintar los controles). */
export const reglasMatriz = Object.freeze({
  talla: definirRegla({
    identificador: 'talla',
    etiqueta: 'Talla',
    control: 'numerico',
    tipo: 'number',
    entero: true,
    obligatorio: true,
    minimo: 18,
    maximo: 35,
    placeholder: 'Ej. 25',
    mensajes: { tipo: 'M-PR-01', minimo: 'M-PR-01', maximo: 'M-PR-01', obligatorio: 'M-PR-01' },
    html: { type: 'number', inputmode: 'numeric' },
  }),
  pares: definirRegla({
    identificador: 'pares',
    etiqueta: 'Pares',
    control: 'numero',
    tipo: 'number',
    entero: true,
    minimo: 0,
    maximo: 999,
    placeholder: 'Pares',
    ayuda: 'Deja en blanco las sucursales que no tengan esa talla',
  }),
});

export const NOTA_MATRIZ = 'Deja en blanco (o en 0) las sucursales que no tengan esa talla.';

export const FOTOS = Object.freeze({
  etiquetas: Object.freeze(['Imagen principal', 'Miniatura 1', 'Miniatura 2', 'Miniatura 3']),
  placeholder: 'Ningún archivo seleccionado',
  ayuda: 'Solo el administrador sube fotos. Se reducen a 800 px y se ven en el catálogo.',
  aceptar: 'image/jpeg,image/png,image/webp',
});

/**
 * @param {{ sku, nombre, marca, categoria, genero, material, precio, descripcion, sucursales: any[],
 *           filas: { talla, pares: Record<sucursalId, number|string> }[] }} datos
 * @returns {{ valido, campos, valores (incluye `existencias`), errores }}
 */
export function validar(datos = {}, contexto = {}) {
  const resultado = validarFormulario(reglas, datos, {
    contexto,
    consistencia(valores, agregarError, c, campos) {
      const marcadas = (valores.sucursales ?? []).map((id) => {
        const s = c.sucursales?.find((x) => String(x.id) === String(id));
        return { id: s?.id ?? id, nombre: s?.nombre ?? String(id) };
      });
      const matriz = validarMatrizExistencias(Array.isArray(datos.filas) ? datos.filas : [], campos.sucursales ? [] : marcadas);
      valores.existencias = matriz.existencias;
      valores.filas = datos.filas ?? [];
      const propios = campos.sucursales ? matriz.errores.filter((e) => !e.startsWith('Marca al menos')) : matriz.errores;
      if (propios.length) {
        agregarError('existencias', propios[0]);
        for (const e of propios.slice(1)) agregarError(null, e);
      }
    },
  });
  return resultado;
}
