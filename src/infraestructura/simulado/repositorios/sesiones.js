/** Modo simulado: las sesiones viven en memoria; no hay nada que revocar aquí. */
/** @returns {import('../../../aplicacion/puertos/repositorio-sesiones.js').RepositorioSesiones} */
export function crearRepositorioSesiones() {
  return {
    async revocarDeUsuario() {
      return 0;
    },
  };
}
