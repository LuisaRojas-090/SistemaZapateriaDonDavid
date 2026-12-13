// DELETE /sesion y "Cerrar sesión" del menú. La sesión la destruye la presentación
// (req.session.destroy); aquí solo se decide a dónde ir después.

/**
 * @param {object} contenedor
 * @param {object} contexto
 * @returns {Promise<{ redireccion: string }>}
 */
export async function cerrarSesion(contenedor, contexto) {
  return { redireccion: contexto?.esPersonal ? '/iniciar-sesion' : '/' };
}
