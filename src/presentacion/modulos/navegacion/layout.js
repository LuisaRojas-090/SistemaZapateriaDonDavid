// Motor de layouts (agente 05 Navegación). Contrato: docs/contratos/layouts.md.
//
// EJS no tiene layouts. Este middleware envuelve `res.render` en cada petición:
//   1. pinta la vista de la página con cuatro ayudantes en sus locales:
//        usarLayout(nombre, opciones)   'publico' | 'panel' | 'simple' + { titulo, activo, pantalla, … }
//        agregarScript(src)             <script type="module" src> al final del <body> (bloque "scripts")
//        agregarEstilo(href)            <link rel="stylesheet"> en el <head> (bloque "estilos")
//        bloque(nombre, html)           HTML crudo para "estilos" o "scripts" (solo HTML armado por la vista)
//   2. si la vista llamó a usarLayout, pinta `layouts/<nombre>` con { cuerpo, pagina, bloques } y los
//      mismos locales; si no, envía la vista tal cual (las vistas con su propio <html> siguen funcionando).
// Funciona igual con `res.render(vista, datos)` y con `res.render(vista, datos, callback)` (manejador de
// errores de 02).

export const LAYOUTS = Object.freeze(['publico', 'panel', 'simple']);
export const BLOQUES = Object.freeze(['estilos', 'scripts']);

const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Solo rutas propias: empiezan con una sola "/" (CSP `script-src 'self'`). */
function rutaPropia(ruta) {
  const r = String(ruta ?? '');
  if (!r.startsWith('/') || r.startsWith('//') || r.startsWith('/\\')) throw new Error(`Ruta de recurso no permitida: "${r}" (debe ser propia y empezar con "/").`);
  return r;
}

/**
 * Estado de una página mientras se pinta y los ayudantes que lo llenan.
 * @returns {{ estado: { layout: string|null, opciones: object, bloques: Record<string,string[]> }, ayudantes: object }}
 */
export function crearPagina() {
  const estado = { layout: null, opciones: {}, bloques: { estilos: [], scripts: [] } };
  const ayudantes = {
    usarLayout(nombre, opciones = {}) {
      if (!LAYOUTS.includes(nombre)) throw new Error(`Layout desconocido: "${nombre}". Usa ${LAYOUTS.join(', ')}.`);
      estado.layout = nombre;
      estado.opciones = { ...opciones };
      return '';
    },
    bloque(nombre, html) {
      if (!BLOQUES.includes(nombre)) throw new Error(`Bloque desconocido: "${nombre}". Usa ${BLOQUES.join(', ')}.`);
      estado.bloques[nombre].push(String(html ?? ''));
      return '';
    },
    agregarScript(src) {
      estado.bloques.scripts.push(`<script type="module" src="${escapar(rutaPropia(src))}"></script>`);
      return '';
    },
    agregarEstilo(href) {
      estado.bloques.estilos.push(`<link rel="stylesheet" href="${escapar(rutaPropia(href))}">`);
      return '';
    },
  };
  return { estado, ayudantes };
}

/**
 * Middleware: instala el `res.render` con layouts.
 * @type {import('express').RequestHandler}
 */
export function instalarLayouts(req, res, next) {
  if (res.dd_layouts) return next();
  res.dd_layouts = true;
  const renderOriginal = res.render.bind(res);

  res.render = function renderConLayout(vista, datos, callback) {
    let opciones = datos;
    let cb = callback;
    if (typeof opciones === 'function') {
      cb = opciones;
      opciones = {};
    }
    opciones = opciones ?? {};
    const terminar = (error, html) => {
      if (cb) return cb(error, html);
      if (error) return req.next(error);
      return res.send(html);
    };

    const { estado, ayudantes } = crearPagina();
    renderOriginal(vista, { ...opciones, ...ayudantes }, (error, html) => {
      if (error) return terminar(error);
      if (!estado.layout) return terminar(null, html);
      const pagina = { layout: estado.layout, ...estado.opciones };
      const bloques = { estilos: estado.bloques.estilos.join('\n'), scripts: estado.bloques.scripts.join('\n') };
      return renderOriginal(`layouts/${estado.layout}`, { ...opciones, pagina, bloques, cuerpo: html }, terminar);
    });
  };
  next();
}
