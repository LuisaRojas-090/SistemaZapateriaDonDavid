// Unidad de trabajo del modo simulado: ejecuta en exclusiva y restaura el estado si hay error.

/**
 * @param {import('./almacen.js').AlmacenSimulado} almacen
 * @param {import('../../aplicacion/puertos/index.js').Repositorios} repos
 * @returns {import('../../aplicacion/puertos/unidad-de-trabajo.js').UnidadDeTrabajo}
 */
export function crearUnidadDeTrabajo(almacen, repos) {
  return {
    ejecutar(trabajo) {
      return almacen.ejecutarEnExclusiva(() => trabajo(repos));
    },
  };
}
