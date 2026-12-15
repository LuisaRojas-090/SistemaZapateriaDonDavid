// Tarea diaria de limpieza de registros de idempotencia (dueño: backend/08). postgres.md §14.5.
//
// Borra de `operaciones` lo que tiene más de 90 días. Con PostgreSQL toma `pg_try_advisory_lock` en una conexión
// propia (mismo mecanismo que la tarea de vencimientos de backend/06): si otra instancia ya está limpiando, esta
// vuelta se omite. Una operación reciente nunca se borra; un reenvío de algo más viejo que 90 días sigue sin
// duplicarse por la segunda barrera (ventas/anticipos.id_operacion únicos, repositorios/operaciones.js).
// Sin pool (modo simulado, memoria que se reinicia) no hay nada que limpiar.
import { conBloqueoConsultivo } from './vencimientos.js';
import { crearRepositorioOperaciones, DIAS_CONSERVACION } from '../postgres/repositorios/operaciones.js';

/** Clave del bloqueo consultivo de la tarea (una clave de 64 bits, distinta de la de vencimientos). */
export const CLAVE_BLOQUEO_LIMPIEZA = 8_080_808;

/**
 * @param {{ pool?: import('pg').Pool|null, registro?: { log?: Function, info?: Function }, dias?: number }} [opciones]
 * @returns {() => Promise<{ ejecutada: boolean, borradas: number }>}
 */
export function crearTareaLimpiezaOperaciones({ pool = null, registro = console, dias = DIAS_CONSERVACION } = {}) {
  const escribir = (texto) => (registro.info ?? registro.log ?? console.log).call(registro, texto);
  return async function limpiarOperaciones() {
    if (!pool) return { ejecutada: true, borradas: 0 };
    const vuelta = await conBloqueoConsultivo(pool, CLAVE_BLOQUEO_LIMPIEZA, () => crearRepositorioOperaciones(pool).limpiarAntiguas(dias));
    if (!vuelta.ejecutada) {
      escribir('[operaciones] otra instancia está limpiando los registros de idempotencia; se omite esta vuelta.');
      return { ejecutada: false, borradas: 0 };
    }
    escribir(`[operaciones] ${vuelta.resultado} registro(s) de idempotencia con más de ${dias} días borrado(s).`);
    return { ejecutada: true, borradas: vuelta.resultado };
  };
}
