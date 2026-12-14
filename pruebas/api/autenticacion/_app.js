// App de prueba: módulos reales `dev` (ayudantes ui), `navegacion` (layouts) y `autenticacion`, más un módulo `demo` con
// páginas y endpoints protegidos por cada guardia.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { crearApp } from '../../../src/app.js';
import { crearContenedorDePrueba } from '../../unitarias/autenticacion/_infra.js';

const MODULOS = fileURLToPath(new URL('../../../src/presentacion/modulos/', import.meta.url));
const guardias = pathToFileURL(path.join(MODULOS, '..', 'middlewares', 'guardias.js')).href;

const DEMO_API = `import { requiereSesion, requierePersonal, requiereCliente, requierePantalla, requiereAccion } from '${guardias}';
export default function (router) {
  const ok = (req, res) => res.json({ ok: true, rol: req.contexto.rol, guardiaCliente: req.guardiaCliente ?? null });
  router.get('/demo/sesion', requiereSesion, ok);
  router.get('/demo/personal', requierePersonal, ok);
  router.get('/demo/cliente', requiereCliente, ok);
  router.post('/productos', requierePantalla('inventario'), ok);
  router.post('/demo/fotos', requiereAccion('fotos.gestionar'), ok);
  router.post('/demo/recibir/:destino', requiereAccion('traspasos.recibir', (req) => ({ destinoId: req.params.destino })), ok);
}`;

const DEMO_RUTAS = `import { requiereSesion, requierePersonal, requiereCliente, requierePantalla } from '${guardias}';
export default function (router) {
  router.get('/demo-sesion', requiereSesion, (req, res) => res.send('pagina con sesion'));
  router.get('/panel/informes', requierePantalla('informes'), (req, res) => res.send('informes ' + req.contexto.rol));
  router.get('/panel/punto-de-venta', requierePantalla('punto-de-venta'), (req, res) => res.send('pos ' + req.contexto.rol));
  router.get('/panel/inventario', requierePantalla('inventario'), (req, res) => res.send('inventario'));
  router.get('/panel/x', requierePersonal, (req, res) => res.send('panel x'));
  router.get('/apartar/:sku', requiereCliente, (req, res) => res.json(req.guardiaCliente));
  router.get('/catalogo', (req, res) => res.send('catalogo ' + (res.locals.sesion ? res.locals.sesion.usuario.usuario : 'anonimo') + (res.locals.aviso ? ' aviso:' + res.locals.aviso.texto : '')));
}`;

function reexportar(dir, modulo, archivo) {
  fs.mkdirSync(path.join(dir, modulo), { recursive: true });
  const destino = pathToFileURL(path.join(MODULOS, modulo, archivo)).href;
  fs.writeFileSync(path.join(dir, modulo, archivo), `export { default } from '${destino}';\nexport * from '${destino}';\n`);
}

/**
 * @param {{ temporales?: boolean }} [opciones]
 * @returns {Promise<{ app, contenedor, reloj, limpiar: () => void }>}
 */
export async function crearAppDePrueba(opciones = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-aut-'));
  reexportar(dir, 'dev', 'rutas.js');
  reexportar(dir, 'navegacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'api.js');
  fs.mkdirSync(path.join(dir, 'demo'));
  fs.writeFileSync(path.join(dir, 'demo', 'api.js'), DEMO_API);
  fs.writeFileSync(path.join(dir, 'demo', 'rutas.js'), DEMO_RUTAS);
  const { contenedor, entorno, reloj } = await crearContenedorDePrueba(opciones);
  const app = await crearApp({ contenedor, entorno }, { directorioModulos: dir });
  return { app, contenedor, reloj, limpiar: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** Busca una cookie en la respuesta. */
export function cookie(respuesta, nombre) {
  return (respuesta.headers['set-cookie'] ?? []).find((c) => c.startsWith(`${nombre}=`)) ?? null;
}

export const sinHash = (texto) => !/hashContrasena|\$2[aby]\$/.test(typeof texto === 'string' ? texto : JSON.stringify(texto));
