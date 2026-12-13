// Mensajes de la sección 10 de la especificación. Fuente única de los textos.
// Los códigos marcados como "extensión" no están en la §10: los agregó el arquitecto
// porque la §9 pide esas validaciones sin dar texto (pendientes de aprobación, ver reporte).

export const MENSAJES = Object.freeze({
  'M-GEN-01': 'Este campo es obligatorio.',
  'M-GEN-02': 'Debe tener al menos {min} caracteres.',
  'M-GEN-03': 'Debe tener como máximo {max} caracteres.',
  'M-GEN-04': 'Escribe un número válido.',
  'M-GEN-05': 'Sin conexión con el servidor. Revisa tu red e inténtalo de nuevo.',
  'M-GEN-06': 'Ocurrió un error inesperado. Inténtalo de nuevo.',
  'M-GEN-07': 'Debe ser un número entre {min} y {max}.', // extensión
  'M-GEN-08': 'Elige una opción válida.', // extensión
  'M-GEN-09': 'No encontramos lo que buscas.', // extensión
  'M-AUT-01': 'Usuario o contraseña incorrectos.',
  'M-AUT-02': 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.',
  'M-AUT-03': 'Ese usuario ya existe. Elige otro.',
  'M-AUT-04': 'El usuario debe tener 3 o más letras o números, sin espacios.',
  'M-AUT-05': 'El teléfono debe tener 10 dígitos.',
  'M-AUT-06': 'La contraseña debe tener al menos 6 caracteres.',
  'M-AUT-07': 'Escribe tu nombre completo.',
  'M-AUT-08': 'Las contraseñas no coinciden.',
  'M-AUT-09': 'Tu sesión expiró por inactividad. Inicia sesión de nuevo.',
  'M-AUT-10': 'Esta cuenta está desactivada.',
  'M-AUT-11': 'La nueva contraseña debe ser distinta de la actual.', // extensión
  'M-AUT-12': 'Inicia sesión para continuar.', // extensión
  'M-AP-01': 'Elige primero un modelo.',
  'M-AP-02': 'Este modelo no tiene existencia disponible para apartar.',
  'M-AP-03': 'El anticipo mínimo es ${min} (10% del total).',
  'M-AP-04': 'No hay existencia suficiente de esa talla en {sucursal}.',
  'M-AP-05': 'No hay existencia suficiente para entregar.',
  'M-AP-06': 'Tu cuenta está bloqueada para apartar.',
  'M-AP-07': 'Este apartado ya no admite esa acción (estado: {estado}).',
  'M-AP-08': 'El plazo ya se extendió una vez.',
  'M-AP-09': 'El anticipo no puede ser mayor que el total (${max}).', // extensión
  'M-PR-01': 'Cada talla debe ser un número entre 18 y 35.',
  'M-PR-02': 'La talla {t} está repetida.',
  'M-PR-03': 'La talla {t} no tiene pares en ninguna sucursal. Escribe la cantidad o quita la fila.',
  'M-PR-04': 'Agrega al menos una talla con existencia.',
  'M-PR-05': 'Marca al menos una sucursal donde existe el producto.',
  'M-PR-06': '{sucursal} está marcada pero no tiene pares. Escribe cantidades o desmárcala.',
  'M-PR-07': 'El precio debe ser mayor a 0.',
  'M-PR-08': 'La cantidad de la talla {t} en {sucursal} no es válida.',
  'M-PR-09': 'La imagen debe ser JPEG, PNG o WebP de hasta 2 MB.',
  'M-PR-10': 'El SKU solo admite letras, números y guiones.', // extensión
  'M-PR-11': 'El SKU {sku} ya existe.', // extensión
  'M-VE-01': 'Agrega al menos un artículo al ticket.',
  'M-VE-02': 'Ya no hay existencia suficiente de {modelo} talla {t}.',
  'M-TR-01': 'Elige la sucursal destino.',
  'M-TR-02': 'El destino debe ser distinto al origen.',
  'M-TR-03': 'Elige modelo y talla con existencia.',
  'M-TR-04': 'La cantidad debe ser al menos 1.',
  'M-TR-05': 'Solo hay {n} par(es) de esa talla en {sucursal}.',
  'M-TR-06': 'Este traspaso ya no admite esa acción (estado: {estado}).', // extensión
  'M-SU-01': 'Escribe el nombre de la sucursal.',
  'M-SU-02': 'Esa sucursal ya existe.',
  'M-SU-03': 'La sucursal principal no se puede desactivar.',
  'M-EM-01': 'Escribe el nombre completo del empleado.',
  'M-EM-02': 'Elige la sucursal.',
  'M-EM-03': 'No puedes eliminar tu propia cuenta ni la de un administrador.',
  'M-PERM-01': 'No tienes permiso para realizar esta acción.',
});

export const EXITOS = Object.freeze({
  productoGuardado: 'Producto guardado',
  ventaRealizada: 'Venta realizada. Folio {folio} · {total} · {formaPago}',
  apartadoConfirmado: 'Apartado confirmado',
  anticipoRegistrado: 'Anticipo registrado',
  apartadoEntregado: 'Apartado entregado',
  plazoExtendido: 'Plazo extendido',
  apartadoCancelado: 'Apartado cancelado',
  traspasoEnviado: 'Traspaso enviado',
  recepcionConfirmada: 'Recepción confirmada',
  traspasoCancelado: 'Traspaso cancelado',
  sucursalAgregada: 'Sucursal agregada',
  empleadoCreado: 'Empleado creado',
  clienteDesbloqueado: 'Cliente desbloqueado',
  contrasenaActualizada: 'Contraseña actualizada',
});

/**
 * Sustituye `{nombre}` por `datos.nombre`. Si el código no existe devuelve el código
 * tal cual, para que un error de programación sea visible en lugar de silencioso.
 * @param {string} codigo
 * @param {Record<string, string|number>} [datos]
 * @returns {string}
 */
export function mensaje(codigo, datos = {}) {
  const plantilla = MENSAJES[codigo] ?? EXITOS[codigo] ?? codigo;
  return plantilla.replace(/\{(\w+)\}/g, (completo, clave) =>
    datos[clave] === undefined || datos[clave] === null ? completo : String(datos[clave]),
  );
}
