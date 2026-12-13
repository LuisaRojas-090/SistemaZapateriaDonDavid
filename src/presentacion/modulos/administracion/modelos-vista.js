// Modelos de vista de K7 Clientes, K8 Empleados y K9 Sucursales (agente 09).
// Funciones puras: pruebas/unitarias/administracion/vistas.test.js. Los textos literales son los de la §8.2.
import { CONFIGURACION } from '../../../dominio/reglas-negocio/configuracion.js';

export { jsonSeguro } from '../apartados/modelos-vista.js';

export const TEXTOS_K9 = Object.freeze({
  titulo: 'Sucursales',
  intro: 'Un producto puede existir en varias sucursales. Desde aquí puedes darlo de alta en una o en varias a la vez.',
  agregarASucursales: 'Agregar producto a sucursales',
  nota: 'Una sucursal inactiva no aparece para apartar ni cuenta en la disponibilidad pública.',
  verModelos: 'Ver modelos en esta sucursal',
  sinModelos: 'Esta sucursal no tiene modelos con existencia.',
  desactivar: '{sucursal} dejará de aparecer para apartar y en la disponibilidad pública. Sus existencias se conservan.',
  vacioTitulo: 'Aún no hay sucursales.',
});

export const TEXTOS_K8 = Object.freeze({
  titulo: 'Empleados',
  intro: 'Solo el administrador crea cuentas de encargado o vendedor. Cada uno trabaja con la sucursal asignada.',
  personal: 'Personal registrado',
  creado: 'Empleado creado',
  aviso: 'Anótala y entrégala al empleado; no se volverá a mostrar.',
  eliminar: '¿Eliminar el acceso de {usuario}? Ya no podrá iniciar sesión.',
  restablecer: '¿Generar una contraseña temporal para {usuario}? La actual dejará de funcionar y deberá cambiarla al entrar.',
  vacioTitulo: 'Aún no hay personal registrado.',
});

export const TEXTOS_K7 = Object.freeze({
  titulo: 'Clientes y bloqueos',
  regla: 'Con 2 apartados incumplidos el cliente queda bloqueado para apartar. Solo el administrador lo desbloquea.',
  desbloquear: '¿Desbloquear a {usuario}? Sus incumplimientos anteriores quedan en el historial pero ya no cuentan.',
  restablecer: '¿Generar una contraseña temporal para {usuario}? La actual dejará de funcionar y deberá cambiarla al entrar.',
  aviso: 'Anótala y entrégala al cliente; no se volverá a mostrar.',
  vacioTitulo: 'Aún no hay clientes registrados.',
  sinResultados: 'Ningún cliente coincide con la búsqueda.',
});

/** Sustituye {clave} por su valor (mismo algoritmo que /js/administracion/_comun.js). */
export function rellenar(plantilla, datos) {
  return plantilla.replace(/\{(\w+)\}/g, (_, c) => String(datos[c] ?? ''));
}

/** "4181234567" → "418 123 4567" (otros valores tal cual). */
export function telefonoLegible(numero) {
  const d = String(numero ?? '').replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : String(numero ?? '');
}

/** "WhatsApp: 418 123 4567" o "Sin WhatsApp" (K9). */
export const textoWhatsapp = (numero) => (numero ? `WhatsApp: ${telefonoLegible(numero)}` : 'Sin WhatsApp');

/** "n modelos con existencia · n pares" (K9). */
export function textoExistencia(s) {
  const modelos = s.modelos === 1 ? '1 modelo con existencia' : `${s.modelos} modelos con existencia`;
  const pares = s.pares === 1 ? '1 par' : `${s.pares} pares`;
  return `${modelos} · ${pares}`;
}

/** "Tel. 418 123 4567 · 2 apartados · Incumplimientos activos 1/2" (K7). */
export function textoCliente(c) {
  const apartados = c.apartados === 1 ? '1 apartado' : `${c.apartados} apartados`;
  return `Tel. ${telefonoLegible(c.telefono) || '—'} · ${apartados} · Incumplimientos activos ${c.incumplimientosActivos}/${CONFIGURACION.incumplimientosParaBloqueo}`;
}

/** Opciones del selector de sucursal de un empleado: activas + la actual (aunque esté inactiva). */
export function opcionesSucursalEmpleado(empleado, sucursales) {
  return sucursales
    .filter((s) => s.activa || String(s.id) === String(empleado.sucursalId))
    .map((s) => ({ valor: s.id, etiqueta: s.activa ? s.nombre : `${s.nombre} (inactiva)` }));
}

/** ¿Se muestra "Eliminar"? No para administradores ni para la cuenta propia (M-EM-03). */
export const puedeEliminar = (empleado, usuarioActualId) => empleado.rol !== 'admin' && String(empleado.id) !== String(usuarioActualId);

/** Datos incrustados para /js/administracion/sucursales.js. */
export function vistaSucursales({ sucursales }) {
  return { sucursales, textos: { desactivar: TEXTOS_K9.desactivar, verModelos: TEXTOS_K9.verModelos, sinModelos: TEXTOS_K9.sinModelos } };
}

/** Datos incrustados para /js/administracion/empleados.js. */
export function vistaEmpleados({ empleados, sucursales, contexto }) {
  return {
    empleados,
    sucursales: sucursales.map((s) => ({ id: s.id, nombre: s.nombre, activa: s.activa })),
    usuarioActualId: contexto?.usuario?.id ?? null,
    textos: { creado: TEXTOS_K8.creado, aviso: TEXTOS_K8.aviso, eliminar: TEXTOS_K8.eliminar, restablecer: TEXTOS_K8.restablecer },
  };
}

/** Datos incrustados para /js/administracion/clientes.js. */
export function vistaClientes({ clientes, total, buscar }) {
  return {
    clientes,
    total,
    buscar: buscar ?? '',
    limite: CONFIGURACION.incumplimientosParaBloqueo,
    textos: { desbloquear: TEXTOS_K7.desbloquear, restablecer: TEXTOS_K7.restablecer, aviso: TEXTOS_K7.aviso, vacioTitulo: TEXTOS_K7.vacioTitulo, sinResultados: TEXTOS_K7.sinResultados },
  };
}
