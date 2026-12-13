// K9 Sucursales (agente 09): GET/POST /sucursales y PATCH /sucursales/:id (api.md §4.4).
// Reglas: F10 (nombre único sin distinguir mayúsculas, M-SU-02), la principal no se desactiva (M-SU-03),
// WhatsApp de 10 dígitos o vacío (D-04). Una sucursal inactiva desaparece de apartar, de la disponibilidad
// pública, de los destinos de traspaso y de las sucursales para empleados nuevos (6.16): esos módulos leen
// `activa` del repositorio, así que basta con cambiar el dato aquí.
import { claveNombreSucursal } from '../../../dominio/entidades/sucursal.js';
import { ErrorConflicto, ErrorNoEncontrado, ErrorSinPermiso, ErrorValidacion } from '../../../dominio/errores.js';
import { mensaje } from '../../../dominio/mensajes.js';
import { exigir } from '../../../dominio/permisos.js';
import * as F10 from '../../../dominio/reglas-campos/sucursal.js';
import { mismo } from './_comun.js';

const ACCION = 'sucursales.gestionar';

/** Orden de K9: la principal primero y las demás por nombre. */
export function ordenarSucursales(lista) {
  return [...lista].sort((a, b) => Number(b.principal) - Number(a.principal) || a.nombre.localeCompare(b.nombre, 'es-MX'));
}

/**
 * Agrega a cada sucursal `modelos` (con al menos un par) y `pares`; con `conModelos` también
 * `listaModelos`: `{ sku, nombre, pares, tambienEn: string[] }[]` ("También en: …", otras sucursales con pares).
 * Función pura (la prueban las unitarias).
 */
export function resumirSucursales(sucursales, existencias, productos, { conModelos = false } = {}) {
  const nombres = new Map(productos.map((p) => [p.sku, p.nombre]));
  // pares por sucursal y SKU
  const porSucursal = new Map();
  for (const e of existencias) {
    if (e.pares <= 0) continue;
    const clave = String(e.sucursalId);
    if (!porSucursal.has(clave)) porSucursal.set(clave, new Map());
    const skus = porSucursal.get(clave);
    skus.set(e.sku, (skus.get(e.sku) ?? 0) + e.pares);
  }
  const etiqueta = (s) => (s.activa ? s.nombre : `${s.nombre} (inactiva)`);
  return ordenarSucursales(sucursales).map((s) => {
    const skus = porSucursal.get(String(s.id)) ?? new Map();
    const resumen = { ...s, modelos: skus.size, pares: [...skus.values()].reduce((t, n) => t + n, 0) };
    if (conModelos) {
      resumen.listaModelos = [...skus.entries()]
        .map(([sku, pares]) => ({
          sku,
          nombre: nombres.get(sku) ?? '',
          pares,
          tambienEn: ordenarSucursales(sucursales)
            .filter((otra) => !mismo(otra.id, s.id) && (porSucursal.get(String(otra.id))?.get(sku) ?? 0) > 0)
            .map(etiqueta),
        }))
        .sort((a, b) => a.sku.localeCompare(b.sku, 'es-MX'));
    }
    return resumen;
  });
}

/**
 * Lista de sucursales (principal primero). Personal: `Sucursal[]`; admin: `SucursalResumen[]`
 * (+ `listaModelos` si `conModelos`, solo la página K9).
 * @param {{ activas?: boolean|string, conModelos?: boolean }} [opciones]
 * @returns {Promise<{ sucursales: object[] }>}
 */
export async function listarSucursales(contenedor, contexto, { activas = false, conModelos = false } = {}) {
  if (!contexto?.esPersonal) throw new ErrorSinPermiso('M-PERM-01', { rol: contexto?.rol ?? null });
  const { repos } = contenedor;
  const soloActivas = activas === true || String(activas) === '1' || String(activas) === 'true';
  const sucursales = await repos.sucursales.listar(soloActivas ? { activas: true } : {});
  if (contexto.rol !== 'admin') return { sucursales: ordenarSucursales(sucursales).map((s) => ({ ...s })) };
  const [existencias, productos] = await Promise.all([repos.existencias.listar({ conPares: true }), conModelos ? repos.productos.listar() : []]);
  return { sucursales: resumirSucursales(sucursales, existencias, productos, { conModelos }) };
}

/**
 * F10 Nueva sucursal: activa y no principal.
 * @returns {Promise<{ sucursal: object }>}
 * @throws {ErrorValidacion} F10 · {ErrorConflicto} M-SU-02 en `campos.nombre`
 */
export async function crearSucursal(contenedor, contexto, datos = {}) {
  exigir(contexto?.rol, ACCION);
  const { repos } = contenedor;
  const v = F10.validar({ nombre: datos.nombre, whatsapp: datos.whatsapp ?? '' });
  if (!v.valido) throw new ErrorValidacion(v.campos);
  const repetida = await repos.sucursales.buscarPorNombre(v.valores.nombre);
  if (repetida && claveNombreSucursal(repetida.nombre) === claveNombreSucursal(v.valores.nombre)) {
    throw new ErrorConflicto('M-SU-02', {}, { nombre: mensaje('M-SU-02') });
  }
  const sucursal = await repos.sucursales.crear({
    nombre: v.valores.nombre,
    whatsapp: v.valores.whatsapp ?? '',
    principal: false,
    activa: true,
    creadaEn: contenedor.reloj.ahora().toISOString(),
  });
  return { sucursal: { ...sucursal } };
}

async function obtenerSucursal(repos, id) {
  const sucursal = id === undefined || id === null || id === '' ? null : await repos.sucursales.obtener(id);
  if (!sucursal) throw new ErrorNoEncontrado('M-GEN-09');
  return sucursal;
}

/**
 * Activar / desactivar. La principal no se desactiva (M-SU-03, 409). Las existencias se conservan.
 * @param {{ id: any, activa: boolean }} datos
 * @returns {Promise<{ sucursal: object }>}
 */
export async function cambiarEstadoSucursal(contenedor, contexto, { id, activa } = {}) {
  exigir(contexto?.rol, ACCION);
  if (typeof activa !== 'boolean') throw new ErrorValidacion({ activa: mensaje('M-GEN-08') });
  const { repos } = contenedor;
  const sucursal = await obtenerSucursal(repos, id);
  if (sucursal.principal && !activa) throw new ErrorConflicto('M-SU-03', {}, { activa: mensaje('M-SU-03') });
  if (sucursal.activa === activa) return { sucursal: { ...sucursal } };
  return { sucursal: { ...(await repos.sucursales.actualizar(sucursal.id, { activa })) } };
}

/**
 * "Editar WhatsApp" (F10.whatsapp, D-04): 10 dígitos o vacío (sin WhatsApp).
 * @returns {Promise<{ sucursal: object }>}
 */
export async function actualizarWhatsappSucursal(contenedor, contexto, { id, whatsapp } = {}) {
  exigir(contexto?.rol, ACCION);
  const v = F10.validarWhatsapp({ whatsapp: whatsapp ?? '' });
  if (!v.valido) throw new ErrorValidacion(v.campos);
  const { repos } = contenedor;
  const sucursal = await obtenerSucursal(repos, id);
  return { sucursal: { ...(await repos.sucursales.actualizar(sucursal.id, { whatsapp: v.valores.whatsapp ?? '' })) } };
}
