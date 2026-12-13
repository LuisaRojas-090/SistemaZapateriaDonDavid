// EJEMPLO / PLANTILLA de caso de uso (no lo montes en una ruta real).
// Suma o resta pares de una talla en una sucursal y deja el movimiento en la bitácora.
import { exigir } from '../../../dominio/permisos.js';
import { ErrorNoEncontrado, ErrorValidacion } from '../../../dominio/errores.js';
import { definirReglas, validarFormulario } from '../../../dominio/reglas-campos/motor.js';
import { ejecutar } from '../../comun/unidad-de-trabajo.js';
import { registrarMovimiento } from '../../comun/bitacora.js';

// En un caso real las reglas vienen de src/dominio/reglas-campos/<formulario>.js
const reglas = definirReglas({
  sku: { etiqueta: 'SKU', obligatorio: true, transformar: ['recortar', 'mayusculas'] },
  sucursalId: { etiqueta: 'Sucursal', obligatorio: true },
  talla: { etiqueta: 'Talla', tipo: 'number', entero: true, obligatorio: true, minimo: 18, maximo: 35 },
  cambio: { etiqueta: 'Cambio', tipo: 'number', entero: true, obligatorio: true },
});

/**
 * @param {import('../../puertos/index.js').Contenedor} contenedor
 * @param {import('../../comun/contexto.js').Contexto} contexto
 * @param {{ sku, sucursalId, talla, cambio }} datos
 * @returns {Promise<{ existencia: object, movimiento: object }>}
 */
export async function ajustarExistencia(contenedor, contexto, datos) {
  // 1. Permiso (siempre en el servidor)
  exigir(contexto.rol, 'productos.gestionar', {
    sucursalId: datos?.sucursalId,
    sucursalTrabajoId: contexto.sucursalTrabajo?.id,
  });

  // 2. Validación de campos
  const { valido, campos, valores } = validarFormulario(reglas, datos);
  if (!valido) throw new ErrorValidacion(campos);
  if (valores.cambio === 0) throw new ErrorValidacion({ cambio: 'El cambio no puede ser 0.' });

  // 3–5. Unidad de trabajo + reglas + bitácora
  return ejecutar(contenedor, async (repos) => {
    const producto = await repos.productos.obtener(valores.sku);
    if (!producto) throw new ErrorNoEncontrado('M-GEN-09');

    const existencia =
      valores.cambio > 0
        ? await repos.existencias.sumar(valores.sku, valores.sucursalId, valores.talla, valores.cambio)
        : await repos.existencias.descontar(valores.sku, valores.sucursalId, valores.talla, -valores.cambio);

    const movimiento = await registrarMovimiento(repos, contexto.usuario, {
      tipo: valores.cambio > 0 ? 'Entrada' : 'Salida',
      sucursalId: valores.sucursalId,
      sku: producto.sku,
      nombreProducto: producto.nombre,
      talla: valores.talla,
      pares: Math.abs(valores.cambio),
      motivo: 'Ajuste de ejemplo',
    });

    // 6. Resultado serializable
    return { existencia, movimiento };
  });
}
