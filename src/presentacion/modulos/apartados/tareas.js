// Tarea programada de Apartados (D-11): revisión de vencimientos al iniciar el servidor y cada hora (6.6).
import { revisarVencimientos } from '../../../aplicacion/casos-uso/apartados/index.js';

export const UNA_HORA_MS = 60 * 60 * 1000;

export default [
  {
    nombre: 'revisar-vencimientos',
    alIniciar: true,
    cadaMs: UNA_HORA_MS,
    ejecutar: async ({ contenedor }) => {
      const r = await revisarVencimientos(contenedor);
      if (r.vencidos.length) console.log(`[apartados] vencidos: ${r.vencidos.join(', ')}`);
      return r;
    },
  },
];
