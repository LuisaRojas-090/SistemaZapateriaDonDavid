// Documentación de la API (agente backend/09):
//   GET /api/v1/openapi.yaml → docs/contratos/openapi.yaml tal cual (dueño del archivo: frontend/02)
//   GET /api/v1/docs         → página HTML propia que lista los endpoints a partir del YAML
// Sin dependencias nuevas: se lee solo la sección `paths` del YAML, que el generador escribe siempre
// con la misma forma (ruta entre comillas a 2 espacios, método a 4, `summary`/`tags` a 6).
// La página no tiene scripts y su estilo va en un <style> (permitido por la CSP vigente).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ_POR_OMISION = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const METODOS = ['get', 'post', 'put', 'patch', 'delete'];

const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Valor escalar de YAML: "texto con \"escapes\"" (como lo escribe el generador), 'texto' o texto. */
function escalar(valor) {
  const v = valor.trim();
  if (v.startsWith('"')) {
    try {
      return JSON.parse(v);
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

/**
 * Extrae título, versión y operaciones del OpenAPI.
 * @param {string} yaml
 * @returns {{ titulo: string, version: string, servidor: string, operaciones: { metodo, ruta, resumen, etiqueta, quien }[] }}
 */
export function leerOpenApi(yaml) {
  const lineas = String(yaml).split(/\r?\n/);
  const datos = { titulo: 'API', version: '', servidor: '', operaciones: [] };
  let seccion = null;
  let ruta = null;
  let operacion = null;
  let enEtiquetas = false;
  for (const linea of lineas) {
    if (/^\S/.test(linea)) {
      seccion = linea.replace(/:.*$/, '');
      ruta = null;
      operacion = null;
      continue;
    }
    if (seccion === 'info') {
      const m = /^ {2}(title|version):\s*(.+)$/.exec(linea);
      if (m) datos[m[1] === 'title' ? 'titulo' : 'version'] = escalar(m[2]);
    } else if (seccion === 'servers') {
      const m = /^ {2}- url:\s*(.+)$/.exec(linea);
      if (m && !datos.servidor) datos.servidor = escalar(m[1]);
    } else if (seccion === 'paths') {
      let m;
      if ((m = /^ {2}("?)(\/[^"]*)\1:\s*$/.exec(linea))) {
        ruta = m[2];
        operacion = null;
      } else if (ruta && (m = /^ {4}([a-z]+):\s*$/.exec(linea))) {
        operacion = METODOS.includes(m[1]) ? { metodo: m[1].toUpperCase(), ruta, resumen: '', etiqueta: 'Otros', quien: '' } : null;
        if (operacion) datos.operaciones.push(operacion);
        enEtiquetas = false;
      } else if (operacion && (m = /^ {6}(summary|description|tags):\s*(.*)$/.exec(linea))) {
        enEtiquetas = m[1] === 'tags';
        if (m[1] === 'summary') operacion.resumen = escalar(m[2]);
        if (m[1] === 'description') {
          const quien = /\*\*Quién:\*\*\s*([^\n]+)/.exec(escalar(m[2]));
          if (quien) operacion.quien = quien[1].replace(/\.$/, '');
        }
      } else if (operacion && enEtiquetas && (m = /^ {8}- (.+)$/.exec(linea))) {
        if (operacion.etiqueta === 'Otros') operacion.etiqueta = escalar(m[1]);
      } else if (/^ {6}\S/.test(linea)) {
        enEtiquetas = false;
      }
    }
  }
  return datos;
}

/** Página HTML con los endpoints agrupados por etiqueta. */
export function paginaDocumentacion({ titulo, version, servidor, operaciones }) {
  const grupos = new Map();
  for (const op of operaciones) {
    if (!grupos.has(op.etiqueta)) grupos.set(op.etiqueta, []);
    grupos.get(op.etiqueta).push(op);
  }
  const secciones = [...grupos]
    .map(
      ([etiqueta, ops]) => `<section class="mb-4"><h2 class="h5">${escapar(etiqueta)}</h2>
<table class="table table-sm align-middle"><thead><tr><th scope="col">Método</th><th scope="col">Ruta</th><th scope="col">Qué hace</th><th scope="col">Quién</th></tr></thead><tbody>
${ops
  .map(
    (op) =>
      `<tr><td><span class="metodo metodo-${op.metodo.toLowerCase()}">${op.metodo}</span></td><td><code>${escapar(servidor + op.ruta)}</code></td><td>${escapar(op.resumen)}</td><td class="text-secondary">${escapar(op.quien)}</td></tr>`,
  )
  .join('\n')}
</tbody></table></section>`,
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapar(titulo)} · Documentación</title>
<link rel="stylesheet" href="/vendor/bootstrap/css/bootstrap.min.css">
<style>
body{background:#F5F1E8;color:#0F2A3A}
.metodo{display:inline-block;min-width:4.5rem;padding:.1rem .4rem;border-radius:.25rem;font:600 .8rem/1.4 ui-monospace,monospace;text-align:center;color:#fff;background:#4b5563}
.metodo-get{background:#1d4ed8}.metodo-post{background:#15803d}.metodo-put,.metodo-patch{background:#a16207}.metodo-delete{background:#b91c1c}
</style></head>
<body><main class="container py-4" style="max-width:72rem">
<h1 class="h3 fw-bold">${escapar(titulo)}</h1>
<p>Versión del contrato ${escapar(version)} · ${operaciones.length} operaciones · Base <code>${escapar(servidor)}</code>.
El contrato completo está en <a href="${escapar(servidor)}/openapi.yaml">openapi.yaml</a>. Errores: <code>{ error: { tipo, mensaje, campos } }</code>.</p>
${secciones}
</main></body></html>`;
}

export const orden = 0;

export default function rutasApiDocumentacion(router, { entorno }) {
  const archivo = path.join(entorno?.raiz ?? RAIZ_POR_OMISION, 'docs', 'contratos', 'openapi.yaml');
  // Se lee una vez al arrancar: el contrato cambia con un despliegue, no en caliente.
  const yaml = fs.existsSync(archivo) ? fs.readFileSync(archivo, 'utf8') : null;
  const html = yaml ? paginaDocumentacion(leerOpenApi(yaml)) : null;

  router.get('/openapi.yaml', (req, res, next) => {
    if (!yaml) return next();
    return res.type('application/yaml; charset=utf-8').set('Cache-Control', 'no-cache').send(yaml);
  });
  router.get('/docs', (req, res, next) => {
    if (!html) return next();
    return res.type('html').set('Cache-Control', 'no-cache').send(html);
  });
}
