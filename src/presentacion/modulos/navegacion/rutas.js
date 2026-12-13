// Módulo de Navegación (agente 05). Contratos: docs/contratos/layouts.md y docs/contratos/rutas.md.
//  1. Instala los layouts (res.render con usarLayout) y res.locals.nav en TODAS las peticiones.
//  2. /panel → pantalla inicial del rol.
//  3. Solo fuera de producción: /dev/navegacion/* para revisar los tres layouts con cada rol.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requierePersonal } from '../../middlewares/guardias.js';
import { instalarLayouts } from './layout.js';
import { datosNavegacion, nombreCorto, pantallaActiva, textoChip } from './menu.js';

/**
 * Justo después de `dev` (-100, instala res.locals.ui, que usan los layouts) y antes que cualquier otro
 * módulo de páginas, para que todo render de los módulos tenga layouts.
 */
export const orden = -90;

const VISTAS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'vistas');
/** Indicador de sincronización del panel (agente 13). Se incluye solo si existe. */
export const VISTA_INDICADOR = 'parciales/sincronizacion/indicador';

export default function rutasNavegacion(router, { entorno }) {
  const indicadorSincronizacion = fs.existsSync(path.join(VISTAS, `${VISTA_INDICADOR}.ejs`));

  router.use(instalarLayouts);
  router.use((req, res, next) => {
    res.locals.nav = { ...datosNavegacion(req, { indicadorSincronizacion }), pantallaActiva, nombreCorto, textoChip };
    next();
  });

  // /panel → pantalla inicial del rol (sin sesión de personal: "solo personal", guardias.md §3)
  router.get('/panel', requierePersonal, (req, res) => res.redirect(303, req.contexto.pantallaInicial));

  if (entorno.produccion) return;

  // ---- Demostración de layouts (solo desarrollo y pruebas) ----
  const demo = (layout) => (req, res, next) => {
    try {
      res.render('parciales/navegacion/demostracion', { layoutDemo: layout });
    } catch (error) {
      next(error);
    }
  };
  router.get('/dev/navegacion/publico', demo('publico'));
  router.get('/dev/navegacion/simple', demo('simple'));
  router.get('/dev/navegacion/panel', requierePersonal, demo('panel'));
  router.get('/dev/navegacion/error', () => {
    throw new Error('Error de demostración (solo desarrollo)');
  });
}
