// K1 Informes — /panel/informes (admin y encargado). La página se pinta completa en el servidor
// (funciona sin JS: el periodo es un formulario GET `?periodo=`). /js/informes/informes.js cambia el periodo
// sin recargar (esqueleto, error con "Reintentar"), conecta "PDF" (window.print) y limita "Ventas realizadas hoy"
// a 20 filas visibles en escritorio.
import { consultarReporte, consultarResumen } from '../../../aplicacion/casos-uso/informes/index.js';
import { reglasPeriodo } from '../../../dominio/reglas-campos/filtros-panel.js';
import { requierePantalla } from '../../middlewares/guardias.js';
import { TEXTOS_K1, datosCliente, filasCorte, filasRanking, filasStockCritico, filasVentasHoy, jsonSeguro, rellenar, vistaInformes } from './modelos-vista.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default function rutasInformes(router, { contenedor }) {
  router.get(
    '/panel/informes',
    requierePantalla('informes'),
    manejar(async (req, res) => {
      const contexto = req.contexto;
      const ahora = contenedor.reloj.ahora();
      // El resumen revisa vencimientos (6.6) antes de contar; el reporte va después para leer lo mismo.
      const resumen = await consultarResumen(contenedor, contexto, ahora);
      const reporte = await consultarReporte(contenedor, contexto, req.query?.periodo, ahora);
      const k1 = vistaInformes({ resumen, reporte, contexto });
      res.set('Cache-Control', 'no-store').render('paginas/informes/informes', {
        k1,
        textosK1: TEXTOS_K1,
        rellenarK1: rellenar,
        filasK1: { corte: filasCorte(resumen.corteDeCaja), ventasHoy: filasVentasHoy(resumen.ventasHoy), stock: filasStockCritico(resumen.stockCritico), ranking: filasRanking(reporte.ranking) },
        reglasPeriodo,
        datosJson: jsonSeguro(datosCliente(k1)),
      });
    }),
  );
}
