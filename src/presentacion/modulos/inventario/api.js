// API del Inventario multisucursal (docs/contratos/api.md §4.3). Montada en /api/v1.
// `requierePantalla('inventario')` corta antes de trabajar (401/403); los casos de uso vuelven a validar
// (sucursales manejables, fotos solo admin).
import multer from 'multer';
import {
  agregarProducto,
  darDeBajaExistencias,
  editarProducto,
  listarInventario,
  quitarFoto,
  subirFoto,
} from '../../../aplicacion/casos-uso/inventario/index.js';
import { ErrorValidacion } from '../../../dominio/errores.js';
import { requierePantalla } from '../../middlewares/guardias.js';

const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Un archivo en memoria, campo `foto`. El tope de multer es holgado: el límite real (2 MB) lo aplica el caso de uso. */
const LIMITE_MULTER = 4 * 1024 * 1024;
const recibirFoto = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITE_MULTER, files: 1, fields: 5 } }).single('foto');

function unArchivo(req, res, next) {
  recibirFoto(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      return next(new ErrorValidacion({ foto: 'La imagen debe ser JPEG, PNG o WebP de hasta 2 MB.' }, 'M-PR-09'));
    }
    return next(error);
  });
}

export default function rutasApiInventario(router, { contenedor }) {
  const pantalla = requierePantalla('inventario');

  router.get(
    '/productos',
    pantalla,
    manejar(async (req, res) => {
      const r = await listarInventario(contenedor, req.contexto, req.query ?? {});
      res.set('Cache-Control', 'no-store').json({ productos: r.productos, indicadores: r.indicadores, sucursales: r.sucursales });
    }),
  );

  router.post(
    '/productos',
    pantalla,
    manejar(async (req, res) => {
      const r = await agregarProducto(contenedor, req.contexto, req.body ?? {});
      res.status(r.sumado ? 200 : 201).json(r);
    }),
  );

  router.put(
    '/productos/:sku',
    pantalla,
    manejar(async (req, res) => {
      res.json(await editarProducto(contenedor, req.contexto, { ...(req.body ?? {}), sku: req.params.sku }));
    }),
  );

  router.delete(
    '/productos/:sku/existencias',
    pantalla,
    manejar(async (req, res) => {
      res.json(await darDeBajaExistencias(contenedor, req.contexto, { sku: req.params.sku }));
    }),
  );

  router.put(
    '/productos/:sku/fotos/:ranura',
    pantalla,
    unArchivo,
    manejar(async (req, res) => {
      const f = req.file;
      const archivo = f ? { contenido: f.buffer, tipoMime: f.mimetype, tamano: f.size, nombre: f.originalname } : null;
      res.json(await subirFoto(contenedor, req.contexto, { sku: req.params.sku, ranura: req.params.ranura, archivo }));
    }),
  );

  router.delete(
    '/productos/:sku/fotos/:ranura',
    pantalla,
    manejar(async (req, res) => {
      res.json(await quitarFoto(contenedor, req.contexto, { sku: req.params.sku, ranura: req.params.ranura }));
    }),
  );
}
