import { TIPOS_FOLIO } from '../../../dominio/reglas-negocio/folios.js';

/** @returns {import('../../../aplicacion/puertos/repositorio-folios.js').RepositorioFolios} */
export function crearRepositorioFolios(almacen) {
  const verificar = (tipo) => {
    if (!TIPOS_FOLIO.includes(tipo)) throw new Error(`Tipo de folio desconocido: ${tipo}`);
  };
  return {
    async siguiente(tipo) {
      verificar(tipo);
      return almacen.escribir((e) => {
        e.folios[tipo] = (e.folios[tipo] ?? 0) + 1;
        return e.folios[tipo];
      });
    },
    async actual(tipo) {
      verificar(tipo);
      return almacen.leer((e) => e.folios[tipo] ?? 0);
    },
  };
}
