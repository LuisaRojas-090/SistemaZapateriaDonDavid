// F12 Filtros de movimientos y periodo de reporte (K6, K1) y
// F14 Filtros del panel (K2, K4, K5, K7) — F14 provisional (D-03, docs/plan.md §2.3).
// Los filtros no fallan: un valor inválido vuelve a su valor por omisión (`leer…`).
import { ESTADOS_APARTADO } from '../entidades/apartado.js';
import { TIPOS_MOVIMIENTO } from '../entidades/movimiento.js';
import { CATEGORIAS } from '../reglas-negocio/configuracion.js';
import { PERIODOS } from '../reglas-negocio/fechas.js';
import { definirReglas, leerFiltros } from './motor.js';

export const FORMULARIOS = Object.freeze({
  movimientos: { clave: 'F12', titulo: 'Filtros de movimientos' },
  periodo: { clave: 'F12', titulo: 'Periodo de reporte' },
  inventario: { clave: 'F14', titulo: 'Filtros de inventario' },
  apartados: { clave: 'F14', titulo: 'Filtros de apartados' },
  traspasos: { clave: 'F14', titulo: 'Filtro del historial de traspasos' },
  clientes: { clave: 'F14', titulo: 'Buscar clientes' },
});

const busqueda = (placeholder) => ({
  etiqueta: 'Buscar',
  control: 'busqueda',
  minimo: 0,
  maximo: 60,
  transformar: ['recortar'],
  placeholder,
});

// F12 · K6 Movimientos. contexto opcional: { sucursales, empleados } para listar opciones.
export const reglasMovimientos = definirReglas({
  sucursal: {
    etiqueta: 'Sucursal',
    control: 'selector',
    opciones: (c) => (c.sucursales ? [{ valor: '', etiqueta: 'Todas' }, ...c.sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre }))] : undefined),
  },
  empleado: {
    etiqueta: 'Empleado',
    control: 'selector',
    opciones: (c) => (c.empleados ? [{ valor: '', etiqueta: 'Todos' }, ...c.empleados.map((e) => ({ valor: e.id, etiqueta: e.nombre }))] : undefined),
  },
  tipo: {
    etiqueta: 'Tipo',
    control: 'selector',
    opciones: [{ valor: '', etiqueta: 'Todos' }, ...TIPOS_MOVIMIENTO.map((t) => ({ valor: t, etiqueta: t }))],
  },
  pagina: { etiqueta: 'Página', control: 'oculto', tipo: 'number', entero: true, minimo: 1, porOmision: 1 },
});

export const MOVIMIENTOS_POR_PAGINA = 50;

// F12 · K1 Periodo del reporte.
export const reglasPeriodo = definirReglas({
  periodo: {
    etiqueta: 'Periodo',
    control: 'selector',
    opciones: Object.entries(PERIODOS).map(([valor, etiqueta]) => ({ valor, etiqueta })),
    porOmision: 'hoy',
  },
});

// F14 · K2 Inventario.
export const reglasInventario = definirReglas({
  buscar: busqueda('Buscar por SKU, nombre o marca'),
  categoria: {
    etiqueta: 'Categoría',
    control: 'selector',
    opciones: [{ valor: '', etiqueta: 'Todas las categorías' }, ...CATEGORIAS.map((c) => ({ valor: c, etiqueta: c }))],
    placeholder: 'Todas las categorías',
  },
});

// F14 · K4 Apartados. 'vivos' (predeterminado), 'todos' o cada estado.
export const reglasApartados = definirReglas({
  estado: {
    etiqueta: 'Estado',
    control: 'selector',
    opciones: [
      { valor: 'vivos', etiqueta: 'Vivos' },
      { valor: 'todos', etiqueta: 'Todos' },
      ...ESTADOS_APARTADO.map((e) => ({ valor: e, etiqueta: e })),
    ],
    porOmision: 'vivos',
  },
  buscar: busqueda('Folio o cliente'),
});

// F14 · K5 Traspasos.
export const reglasTraspasos = definirReglas({
  estado: {
    etiqueta: 'Mostrar',
    control: 'selector',
    opciones: [
      { valor: 'todos', etiqueta: 'Todos' },
      { valor: 'En tránsito', etiqueta: 'En tránsito' },
      { valor: 'Recibido', etiqueta: 'Recibidos' },
      { valor: 'Cancelado', etiqueta: 'Cancelados' },
    ],
    porOmision: 'todos',
  },
});

// F14 · K7 Clientes.
export const reglasClientes = definirReglas({
  buscar: busqueda('Nombre, usuario o teléfono'),
});

export const leerMovimientos = (consulta, contexto) => leerFiltros(reglasMovimientos, consulta, contexto);
export const leerPeriodo = (consulta) => leerFiltros(reglasPeriodo, consulta);
export const leerInventario = (consulta) => leerFiltros(reglasInventario, consulta);
export const leerApartados = (consulta) => leerFiltros(reglasApartados, consulta);
export const leerTraspasos = (consulta) => leerFiltros(reglasTraspasos, consulta);
export const leerClientes = (consulta) => leerFiltros(reglasClientes, consulta);
