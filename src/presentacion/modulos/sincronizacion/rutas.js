// Páginas de Sincronización (agente 13). GET /panel/sin-conexion: página "Sin conexión" (layout simple) que el
// Service Worker guarda al instalarse y muestra cuando una página del panel no responde y no tiene copia.
import { requierePersonal } from '../../middlewares/guardias.js';

export const TEXTOS_SIN_CONEXION = Object.freeze({
  necesitaInternet: 'Esta pantalla necesita haberse abierto al menos una vez con internet.',
  mientras: 'Mientras vuelve la red puedes seguir en Punto de venta y Apartados si ya los abriste en este equipo: lo que registres se guardará y se enviará solo.',
});

export default function rutasSincronizacion(router) {
  router.get('/panel/sin-conexion', requierePersonal, (req, res, next) => {
    try {
      res.render('paginas/sincronizacion/sin-conexion', { textos: TEXTOS_SIN_CONEXION });
    } catch (error) {
      next(error);
    }
  });
}
