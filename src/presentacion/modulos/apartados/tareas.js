// Tarea programada de Apartados (D-11): revisión de vencimientos al iniciar el servidor y cada hora (6.6).
// La regla es del caso de uso `revisarVencimientos`; el contenedor aporta el ejecutor
// (`contenedor.tareas.vencimientos`, backend/06): con PostgreSQL solo una instancia la corre a la vez
// (pg_try_advisory_lock) y cada vuelta registra cuántos apartados venció y cuántos clientes bloqueó.
import { revisarVencimientos } from '../../../aplicacion/casos-uso/apartados/index.js';

export const UNA_HORA_MS = 60 * 60 * 1000;

export default [
  {
    nombre: 'revisar-vencimientos',
    alIniciar: true,
    cadaMs: UNA_HORA_MS,
    ejecutar: async ({ contenedor }) => {
      const revisar = () => revisarVencimientos(contenedor);
      if (typeof contenedor.tareas?.vencimientos === 'function') return contenedor.tareas.vencimientos(revisar);
      // Contenedor sin ejecutor (p. ej. uno armado a mano en pruebas): mismo comportamiento de antes.
      const r = await revisar();
      if (r.vencidos.length) console.log(`[apartados] vencidos: ${r.vencidos.join(', ')}`);
      return r;
    },
  },
];
