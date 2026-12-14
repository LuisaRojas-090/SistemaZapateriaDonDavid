// Service Worker del panel (agente 13 · especificación §12). Se registra desde el indicador de sincronización con
// alcance /panel/ (el sitio público NO queda bajo el Service Worker): /sw.js?v=<versión de package.json>.
//
// Estrategias
//   · Páginas /panel/punto-de-venta y /panel/apartados → red primero; si falla, la última copia; si no hay copia,
//     la página "Sin conexión". Otras páginas /panel/* → red; si falla, "Sin conexión".
//   · GET /api/v1/punto-de-venta/productos y GET /api/v1/apartados → red primero con copia en caché.
//   · Estáticos propios (/vendor, /css, /js, /img, /fotos) → caché primero y actualización en segundo plano.
//   · Google Fonts → caché primero (sin considerar Vary) y actualización en segundo plano; sin copia, red con un
//     segundo intento antes de fallar (D-42, C-1). Requiere connect-src con los dos orígenes de Google (D-43, C-0).
//   · Nunca guarda POST/PUT/PATCH/DELETE (ni siquiera los intercepta) ni respuestas con error.
// Cachés: dd-v<versión> (estáticos), dd-v<versión>-paginas y dd-v<versión>-datos. Al activar se borran las demás dd-*.

const VERSION = new URL(self.location.href).searchParams.get('v') || '0';
const CACHE_ESTATICOS = `dd-v${VERSION}`;
const CACHE_PAGINAS = `dd-v${VERSION}-paginas`;
const CACHE_DATOS = `dd-v${VERSION}-datos`;
const VIGENTES = new Set([CACHE_ESTATICOS, CACHE_PAGINAS, CACHE_DATOS]);

const PAGINA_SIN_CONEXION = '/panel/sin-conexion';
const PAGINAS_SIN_CONEXION = new Set(['/panel/punto-de-venta', '/panel/apartados']);
const DATOS_SIN_CONEXION = new Set(['/api/v1/punto-de-venta/productos', '/api/v1/apartados']);
const ESTATICOS = ['/vendor/', '/css/', '/js/', '/img/', '/fotos/'];
const FUENTES = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

/** Archivos que se precargan al instalar. Los módulos JS se recorren por sus `import` (dominio incluido). */
const PRECARGA = [
  '/vendor/bootstrap/css/bootstrap.min.css',
  '/vendor/bootstrap/js/bootstrap.bundle.min.js',
  '/vendor/animate/animate.min.css',
  '/css/tema.css',
  '/css/componentes.css',
  '/css/navegacion.css',
  '/img/logo-don-david.png',
  '/img/favicon-32.png',
  '/img/icono-180.png',
  '/js/ui/accesibilidad-inicial.js',
];
const MODULOS_RAIZ = [
  '/js/ui/iniciar.js',
  '/js/ui/formularios.js',
  '/js/ui/modal.js',
  '/js/ui/confirmar.js',
  '/js/ui/toast.js',
  '/js/ui/botones.js',
  '/js/ui/estados.js',
  '/js/ui/formato.js',
  '/js/navegacion/panel.js',
  '/js/punto-de-venta/punto-de-venta.js',
  '/js/punto-de-venta/enviar-venta.js',
  '/js/apartados/panel.js',
  '/js/sincronizacion/indicador.js',
];
const FUENTES_CSS = [
  'https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap',
  'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,400,0..1,0&display=block',
];

const sinBusqueda = (url) => {
  const u = new URL(url, self.location.origin);
  return u.origin + u.pathname;
};
const guardable = (r) => Boolean(r) && r.ok && r.status === 200 && !r.redirected && (r.type === 'basic' || r.type === 'cors');

/** Guarda una URL propia si responde 200 sin redirección (p. ej. sin sesión redirige a iniciar sesión). */
async function guardar(cache, url, clave = url) {
  try {
    const r = await fetch(url, { credentials: 'same-origin', cache: 'no-cache' });
    if (!guardable(r)) return null;
    await cache.put(clave, r.clone());
    return r;
  } catch {
    return null;
  }
}

/** Recorre el grafo de módulos ES (`import … from '…'`, `import '…'`, `export … from '…'`) y lo guarda. */
async function precargarModulos(cache, raices) {
  const vistos = new Set();
  const pendientes = [...raices];
  const patron = /(?:\bimport|\bexport)\s*(?:[\w*{}\s,$]*?\bfrom\s*)?['"]([^'"]+\.js)['"]|\bimport\(\s*['"]([^'"]+\.js)['"]\s*\)/g;
  while (pendientes.length) {
    const ruta = pendientes.shift();
    if (vistos.has(ruta)) continue;
    vistos.add(ruta);
    const r = await guardar(cache, ruta);
    if (!r) continue;
    const texto = await r.text();
    for (const m of texto.matchAll(patron)) {
      const destino = new URL(m[1] || m[2], self.location.origin + ruta);
      if (destino.origin === self.location.origin && !vistos.has(destino.pathname)) pendientes.push(destino.pathname);
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_ESTATICOS);
      await Promise.all(PRECARGA.map((url) => guardar(cache, url)));
      await precargarModulos(cache, MODULOS_RAIZ);
      await Promise.all(
        FUENTES_CSS.map(async (url) => {
          try {
            const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
            if (guardable(r)) await cache.put(url, r);
          } catch { /* sin red hacia Google: se guardarán al usarse */ }
        }),
      );
      await guardar(await caches.open(CACHE_PAGINAS), PAGINA_SIN_CONEXION);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const nombres = await caches.keys();
      await Promise.all(nombres.filter((n) => n.startsWith('dd-') && !VIGENTES.has(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

/** Página "Sin conexión" guardada (o una mínima si no se pudo guardar). */
async function paginaSinConexion() {
  const guardada = await caches.match(PAGINA_SIN_CONEXION, { cacheName: CACHE_PAGINAS });
  if (guardada) return guardada;
  return new Response(
    '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>Sin conexión · Zapatería Don David</title><h1>Sin conexión</h1>' +
      '<p>Esta pantalla necesita haberse abierto al menos una vez con internet.</p><p><a href="">Reintentar</a></p></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

/** Punto de venta y Apartados: red primero; si falla, la última copia; si no hay, "Sin conexión". */
async function paginaRedPrimero(request) {
  const cache = await caches.open(CACHE_PAGINAS);
  try {
    const r = await fetch(request);
    if (guardable(r)) await cache.put(sinBusqueda(request.url), r.clone());
    return r;
  } catch {
    return (await cache.match(sinBusqueda(request.url))) || paginaSinConexion();
  }
}

/** Otra página del panel: solo red; si falla, "Sin conexión". */
async function paginaSoloRed(request) {
  try {
    return await fetch(request);
  } catch {
    return paginaSinConexion();
  }
}

/** Datos de Punto de venta y Apartados: red primero con copia en caché (por URL completa). */
async function datosRedPrimero(request) {
  const cache = await caches.open(CACHE_DATOS);
  try {
    const r = await fetch(request);
    if (guardable(r)) await cache.put(request, r.clone());
    return r;
  } catch {
    return (await cache.match(request)) || Response.error();
  }
}

/** Estáticos propios: caché primero y actualización en segundo plano. */
async function cachePrimero(event) {
  const { request } = event;
  const cache = await caches.open(CACHE_ESTATICOS);
  const guardada = await cache.match(request);
  const red = fetch(request)
    .then(async (r) => {
      if (guardable(r)) await cache.put(request, r.clone());
      return r;
    })
    .catch(() => null);
  if (guardada) {
    event.waitUntil(red);
    return guardada;
  }
  return (await red) || Response.error();
}

/**
 * Una respuesta de fuentes sirve para la petición si no es opaca o si la petición es `no-cors` (hojas <link> sin
 * crossorigin). Las fuentes woff2 se piden en modo `cors`: entregarles una respuesta opaca las rompería.
 */
const sirveParaFuente = (r, request) => Boolean(r) && (r.type !== 'opaque' || request.mode === 'no-cors');

/** Guarda la respuesta de Google Fonts: `basic`/`cors` con 200, u opaca solo si la petición era `no-cors`. */
async function guardarFuente(cache, request, r) {
  if (guardable(r) || (r.type === 'opaque' && request.mode === 'no-cors')) await cache.put(request.url, r.clone());
}

/**
 * Google Fonts (D-42, C-1): el SW nunca debe empeorar el caso con red.
 *   1. Copia en caché (por URL, sin Vary: la precarga se hizo en modo `cors` y la hoja se pide `no-cors`).
 *   2. Sin copia: red; si el fetch del worker falla, un segundo intento con la petición sin modificar.
 *   3. Si también falla (sin red y sin copia), entonces sí error.
 */
async function fuentes(event) {
  const { request } = event;
  const cache = await caches.open(CACHE_ESTATICOS);
  const guardada = await cache.match(request.url, { ignoreVary: true, ignoreSearch: false });
  const intentar = () => fetch(request);
  if (sirveParaFuente(guardada, request)) {
    event.waitUntil(
      intentar()
        .then((r) => guardarFuente(cache, request, r))
        .catch(() => {}),
    );
    return guardada;
  }
  let r;
  try {
    r = await intentar();
  } catch {
    try {
      r = await intentar();
    } catch {
      return Response.error();
    }
  }
  event.waitUntil(guardarFuente(cache, request, r).catch(() => {}));
  return r;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return; // POST/PUT/PATCH/DELETE van directo a la red, sin caché
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      if (PAGINAS_SIN_CONEXION.has(url.pathname)) event.respondWith(paginaRedPrimero(request));
      else if (url.pathname.startsWith('/panel/')) event.respondWith(paginaSoloRed(request));
      return;
    }
    if (DATOS_SIN_CONEXION.has(url.pathname)) {
      event.respondWith(datosRedPrimero(request));
      return;
    }
    if (ESTATICOS.some((p) => url.pathname.startsWith(p))) event.respondWith(cachePrimero(event));
    return;
  }
  if (FUENTES.has(url.hostname)) event.respondWith(fuentes(event));
});

/**
 * Mensajes de las páginas (indicador.js):
 *   { tipo: 'guardar-pagina', url }  → guarda la página actual (primera visita, antes de que el SW la controlara)
 *   { tipo: 'limpiar-datos' }        → borra páginas y datos guardados (cambió el usuario en este equipo)
 */
self.addEventListener('message', (event) => {
  const datos = event.data || {};
  if (datos.tipo === 'guardar-pagina' && typeof datos.url === 'string') {
    const url = new URL(datos.url, self.location.origin);
    if (url.origin !== self.location.origin || !PAGINAS_SIN_CONEXION.has(url.pathname)) return;
    event.waitUntil(caches.open(CACHE_PAGINAS).then((cache) => guardar(cache, url.href, sinBusqueda(url.href))));
  } else if (datos.tipo === 'limpiar-datos') {
    event.waitUntil(
      Promise.all([caches.delete(CACHE_DATOS), caches.open(CACHE_PAGINAS).then(async (cache) => {
        for (const clave of await cache.keys()) {
          if (new URL(clave.url).pathname !== PAGINA_SIN_CONEXION) await cache.delete(clave);
        }
      })]),
    );
  }
});
