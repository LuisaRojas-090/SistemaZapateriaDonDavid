// Precarga SOLO para las pruebas e2e (agente 14). Se carga con `node --import` antes de src/servidor.js.
// Permite a la prueba adelantar el reloj inyectable del servidor (`aplicacion/comun/reloj.js`) por IPC,
// sin tocar el código de la aplicación: { tipo: 'avanzar', ms } → reloj.avanzar(ms).
// Se usa en el escenario 20 (sesión de 30 min) y para vencimientos. Nunca se carga en producción.
import { avanzar, restablecerReloj } from '../../../src/aplicacion/comun/reloj.js';

if (typeof process.send === 'function') {
  process.on('message', (mensaje) => {
    if (!mensaje || typeof mensaje !== 'object') return;
    if (mensaje.tipo === 'avanzar') avanzar(Number(mensaje.ms) || 0);
    if (mensaje.tipo === 'restablecer') restablecerReloj();
    process.send({ tipo: 'listo', id: mensaje.id });
  });
  // El canal IPC no debe impedir que el proceso termine.
  process.channel?.unref?.();
}
