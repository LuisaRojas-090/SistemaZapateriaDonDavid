// Regla 6.20: sesión de 30 minutos sin actividad, renovada en cada petición.

export const SESION = Object.freeze({
  nombreCookie: 'dd.sid',
  inactividadMs: 30 * 60 * 1000,
  /** Ventana y límite del inicio de sesión (M-AUT-02). */
  ventanaIntentosMs: 15 * 60 * 1000,
  intentosMaximos: 5,
});

/** ¿La sesión venció por inactividad? */
export function sesionExpirada(ultimaActividad, ahora) {
  if (!ultimaActividad) return true;
  return new Date(ahora).getTime() - new Date(ultimaActividad).getTime() > SESION.inactividadMs;
}
