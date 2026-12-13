// Casos de uso del Inventario multisucursal (agente 08). Firma: (contenedor, contexto, datos).
export { listarInventario, obtenerProductoParaEditar } from './consultas.js';
export { agregarProducto, editarProducto, darDeBajaExistencias, textoConfirmarSuma } from './guardar.js';
export { subirFoto, quitarFoto, tipoPorFirma } from './fotos.js';
export { sucursalesManejables, aProductoInventario } from './_comun.js';
