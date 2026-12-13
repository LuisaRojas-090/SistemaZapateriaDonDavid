// App de prueba de Navegación: módulos reales `navegacion`, `dev` (ayudantes ui) y `autenticacion`, más un
// módulo `demo` con páginas del panel y públicas que usan los layouts reales (vistas en una carpeta temporal).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { crearApp } from '../../../src/app.js';
import { crearContenedorDePrueba, CONTRASENA } from '../../unitarias/autenticacion/_infra.js';

const MODULOS = fileURLToPath(new URL('../../../src/presentacion/modulos/', import.meta.url));
const guardias = pathToFileURL(path.join(MODULOS, '..', 'middlewares', 'guardias.js')).href;
const errores = pathToFileURL(path.join(MODULOS, '..', '..', 'dominio', 'errores.js')).href;

function reexportar(dir, modulo, archivo) {
  fs.mkdirSync(path.join(dir, modulo), { recursive: true });
  const destino = pathToFileURL(path.join(MODULOS, modulo, archivo)).href;
  fs.writeFileSync(path.join(dir, modulo, archivo), `export { default } from '${destino}';\nexport * from '${destino}';\n`);
}

/** Vistas de prueba: una página del panel, una pública y una con bloques. */
const VISTAS = {
  'pantalla-panel.ejs': `<% usarLayout('panel', { titulo: tituloPantalla }) %><h1>Pantalla <%= tituloPantalla %></h1>`,
  'publica.ejs': `<% usarLayout('publico', { titulo: 'Catálogo' }) %><h1>Página pública</h1>`,
  'publica-sin-pie.ejs': `<% usarLayout('publico', { titulo: 'Portada', contenedor: false, pie: false, activo: 'inicio' }) %><h1>Portada</h1>`,
  'con-bloques.ejs': `<% usarLayout('simple', { titulo: 'Bloques', tarjeta: false }) %><% agregarScript('/js/demo/pagina.js') %><% agregarEstilo('/css/demo.css') %><% bloque('scripts', '<script type="module" src="/js/demo/otro.js"></script>') %><p>cuerpo con bloques</p>`,
  'externo.ejs': `<% usarLayout('simple', { titulo: 'X' }) %><% agregarScript('https://malo.example/x.js') %>`,
  'sin-layout.ejs': `<!DOCTYPE html><html><body>sin layout</body></html>`,
  'layout-malo.ejs': `<% usarLayout('otro', { titulo: 'X' }) %>`,
};

function demoRutas(vistas) {
  const v = (n) => JSON.stringify(path.join(vistas, n));
  return `import { requierePantalla } from '${guardias}';
import { ErrorNoEncontrado } from '${errores}';
const PANTALLAS = ['informes', 'inventario', 'punto-de-venta', 'apartados', 'movimientos', 'traspasos', 'clientes', 'empleados', 'sucursales'];
export default function (router) {
  for (const clave of PANTALLAS) {
    router.get('/panel/' + clave, requierePantalla(clave), (req, res) => res.render(${v('pantalla-panel.ejs')}, { tituloPantalla: clave }));
  }
  router.get('/catalogo', (req, res) => res.render(${v('publica.ejs')}));
  router.get('/producto/:sku', (req, res, next) => (req.params.sku === 'NO' ? next(new ErrorNoEncontrado('Modelo no encontrado.')) : res.render(${v('publica.ejs')})));
  router.get('/portada-demo', (req, res) => res.render(${v('publica-sin-pie.ejs')}));
  router.get('/con-bloques', (req, res) => res.render(${v('con-bloques.ejs')}));
  router.get('/externo', (req, res) => res.render(${v('externo.ejs')}));
  router.get('/sin-layout', (req, res) => res.render(${v('sin-layout.ejs')}));
  router.get('/layout-malo', (req, res) => res.render(${v('layout-malo.ejs')}));
  router.get('/con-callback', (req, res, next) => res.render(${v('publica.ejs')}, {}, (e, html) => (e ? next(e) : res.send('CB:' + html))));
}`;
}

/**
 * @param {{ temporales?: boolean, produccion?: boolean }} [opciones]
 */
export async function crearAppDePrueba(opciones = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-modulos-nav-'));
  const vistas = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-vistas-nav-'));
  for (const [nombre, contenido] of Object.entries(VISTAS)) fs.writeFileSync(path.join(vistas, nombre), contenido);
  reexportar(dir, 'navegacion', 'rutas.js');
  reexportar(dir, 'dev', 'rutas.js');
  reexportar(dir, 'autenticacion', 'rutas.js');
  reexportar(dir, 'autenticacion', 'api.js');
  fs.mkdirSync(path.join(dir, 'demo'));
  fs.writeFileSync(path.join(dir, 'demo', 'rutas.js'), demoRutas(vistas));
  const { contenedor, entorno, reloj } = await crearContenedorDePrueba(opciones);
  const app = await crearApp({ contenedor, entorno: opciones.produccion ? { ...entorno, produccion: true } : entorno }, { directorioModulos: dir });
  return {
    app,
    contenedor,
    reloj,
    limpiar: () => {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(vistas, { recursive: true, force: true });
    },
  };
}

export const entrar = (agente, usuario, contrasena = CONTRASENA) =>
  agente.post('/iniciar-sesion').type('form').send({ usuario, contrasena });

/** Cuántas veces aparece un patrón. */
export const contar = (texto, patron) => (texto.match(new RegExp(patron, 'g')) ?? []).length;
