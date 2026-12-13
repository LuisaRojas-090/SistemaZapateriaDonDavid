// Contenedores de prueba para Autenticación (semilla en memoria, bcrypt costo 4).
// Contraseña de todas las cuentas de la semilla: "semilla".
import { crearContenedor } from '../../../src/configuracion/contenedor.js';
import { leerEntorno } from '../../../src/configuracion/entorno.js';
import { crearCifrador } from '../../../src/seguridad/contrasenas.js';
import { estadoSemilla } from '../comun/_infra.js';

export const CONTRASENA = 'semilla';
export const cifrador = crearCifrador({ costo: 4 });
export const ENTORNO_PRUEBA = { NODE_ENV: 'test', CONTRASENA_SEMILLA: 'x', SECRETO_SESION: 's'.repeat(32) };

/** Reloj controlable: `reloj.avanzar(ms)`. */
export function crearReloj() {
  let desfase = 0;
  return {
    ahora: () => new Date(Date.now() + desfase),
    avanzar(ms) {
      desfase += ms;
    },
  };
}

/**
 * Estado de la semilla con variantes:
 *  - temporales: las cuentas semilla conservan contrasenaTemporal = true (por omisión false)
 *  - extras: cliente "cliente1" (activo), "inactivo" (vendedor desactivado) y sucursal 4 "Cerrada" (inactiva)
 */
export function estadoDePrueba({ temporales = false } = {}) {
  const base = JSON.parse(JSON.stringify(estadoSemilla));
  const hash = base.usuarios[0].hashContrasena;
  base.usuarios = base.usuarios.map((u) => ({ ...u, contrasenaTemporal: temporales }));
  base.usuarios.push(
    { id: 4, usuario: 'cliente1', nombre: 'Clienta Uno', rol: 'cliente', sucursalId: null, telefono: '4181234567', hashContrasena: hash, contrasenaTemporal: false, activo: true, creadoEn: base.usuarios[0].creadoEn },
    { id: 5, usuario: 'inactivo', nombre: 'Vendedor Inactivo', rol: 'vendedor', sucursalId: 1, telefono: '', hashContrasena: hash, contrasenaTemporal: false, activo: false, creadoEn: base.usuarios[0].creadoEn },
  );
  base.clientes.push({ usuarioId: 4, bloqueado: false, bloqueadoDesde: null, motivoBloqueo: '', incumplimientos: [], incumplimientosBase: 0 });
  base.sucursales.push({ ...base.sucursales[2], id: 4, nombre: 'Cerrada', principal: false, activa: false });
  base.secuencias = { ...base.secuencias, usuarios: 5, sucursales: 4 };
  return base;
}

export async function crearContenedorDePrueba(opciones = {}) {
  const entorno = leerEntorno(ENTORNO_PRUEBA);
  const reloj = opciones.reloj ?? crearReloj();
  const contenedor = await crearContenedor(entorno, { estadoInicial: estadoDePrueba(opciones), rutaDatos: null, reloj });
  return { contenedor, entorno, reloj };
}
