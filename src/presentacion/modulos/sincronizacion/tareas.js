// Tarea programada de Sincronización (backend/08, §12): limpieza diaria de los registros de idempotencia con más
// de 90 días. El ejecutor llega por el contenedor (`contenedor.tareas.limpiezaOperaciones`): con PostgreSQL solo
// una instancia la corre a la vez (pg_try_advisory_lock); en el simulado no hace nada.
export const UN_DIA_MS = 24 * 60 * 60 * 1000;

export default [
  {
    nombre: 'limpiar-operaciones',
    alIniciar: true,
    cadaMs: UN_DIA_MS,
    ejecutar: async ({ contenedor }) => {
      if (typeof contenedor.tareas?.limpiezaOperaciones === 'function') return contenedor.tareas.limpiezaOperaciones();
      return { ejecutada: false, borradas: 0 };
    },
  },
];
