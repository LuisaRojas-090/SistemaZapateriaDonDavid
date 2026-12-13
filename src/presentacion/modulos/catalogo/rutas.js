// Páginas públicas del catálogo (agente 06): P1 Portada, P2 Catálogo y P3 Detalle.
// Usan los mismos casos de uso que la API (api.md §5). Layout `publico` (layouts.md §2.1).
import {
  consultarCatalogo,
  consultarDetalle,
  consultarFiltros,
  consultarPortada,
} from '../../../aplicacion/casos-uso/catalogo/index.js';
import { ErrorNegocio } from '../../../dominio/errores.js';
import { reglas as F6 } from '../../../dominio/reglas-campos/filtros-catalogo.js';
import { jsonSeguro, vistaCatalogo, vistaDetalleInicial } from './modelos-vista.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Error inesperado al leer los datos: la pantalla muestra su estado de error (M-GEN-06 + "Reintentar") dentro del
 * layout público con HTTP 500. Los errores de negocio (404 del detalle) siguen al manejador de 02.
 */
function conEstadoDeError(vista, titulo) {
  return (error, req, res, next) => {
    if (error instanceof ErrorNegocio) return next(error);
    console.error(`[catalogo] ${req.originalUrl}`, error);
    res.status(500);
    return res.render('paginas/catalogo/error', { tituloPagina: titulo, vistaFallida: vista, urlReintentar: req.originalUrl }, (e, html) =>
      e ? next(error) : res.send(html),
    );
  };
}

export default function rutasCatalogo(router, { contenedor }) {
  // P1 Portada
  router.get(
    '/',
    manejar(async (req, res) => {
      const portada = await consultarPortada(contenedor, req.contexto);
      res.render('paginas/catalogo/portada', { portada, F6 });
    }),
    conEstadoDeError('portada', 'Inicio'),
  );

  // P2 Catálogo (filtros F6 en la URL; funciona sin JavaScript)
  router.get(
    '/catalogo',
    manejar(async (req, res) => {
      const [todos, filtrado, opciones] = await Promise.all([
        consultarCatalogo(contenedor, req.contexto, {}, { porPagina: Infinity }),
        consultarCatalogo(contenedor, req.contexto, req.query ?? {}, { porPagina: Infinity }),
        consultarFiltros(contenedor, req.contexto),
      ]);
      const catalogo = vistaCatalogo({ todos, filtrado, opciones, consulta: req.query ?? {} });
      res.render('paginas/catalogo/catalogo', { catalogo, F6, datosJson: jsonSeguro(catalogo.datos) });
    }),
    conEstadoDeError('catalogo', 'Catálogo'),
  );

  // P3 Detalle (?suc=<sucursal>&talla=N). SKU inexistente → 404 "Modelo no encontrado." (manejador de 02, vista de 05)
  router.get(
    '/producto/:sku',
    manejar(async (req, res) => {
      const [detalle, opciones] = await Promise.all([
        consultarDetalle(contenedor, req.contexto, { sku: req.params.sku }),
        consultarFiltros(contenedor, req.contexto),
      ]);
      const detallePagina = vistaDetalleInicial({ detalle, activas: opciones.sucursales, consulta: req.query ?? {} });
      res.render('paginas/catalogo/detalle', { detallePagina, datosJson: jsonSeguro(detallePagina.datos) });
    }),
    conEstadoDeError('detalle', 'Detalle del producto'),
  );
}
