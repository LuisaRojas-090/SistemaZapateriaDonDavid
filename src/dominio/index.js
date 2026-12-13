// Punto de entrada del dominio (también se sirve al navegador en /js/dominio/index.js).
export * from './errores.js';
export * from './mensajes.js';
export * from './permisos.js';
export * from './entidades/index.js';
export * as reglasCampos from './reglas-campos/index.js';
export * as configuracion from './reglas-negocio/configuracion.js';
export * as formato from './reglas-negocio/formato.js';
export * as fechas from './reglas-negocio/fechas.js';
export * as apartados from './reglas-negocio/apartados.js';
export * as clientes from './reglas-negocio/clientes.js';
export * as inventario from './reglas-negocio/inventario.js';
export * as ventas from './reglas-negocio/ventas.js';
export * as traspasos from './reglas-negocio/traspasos.js';
export * as catalogo from './reglas-negocio/catalogo.js';
export * as informes from './reglas-negocio/informes.js';
export * as folios from './reglas-negocio/folios.js';
export * as contrasenas from './reglas-negocio/contrasenas.js';
export * as sesion from './reglas-negocio/sesion.js';
