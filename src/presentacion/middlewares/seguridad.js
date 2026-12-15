// Seguridad de la aplicación (agente backend/09). Se monta en src/app.js (propuesta en
// docs/reportes/backend-09-integracion.md §3; el dueño de app.js la aplica o autoriza, SC-06).
//
// crearSeguridad(entorno) devuelve los middlewares, en el orden en que se montan:
//   cabeceras            helmet con la CSP vigente (README §9 + D-43, DB-11) y Referrer-Policy same-origin
//   cors                 solo ORIGENES_PERMITIDOS (más el propio sitio), con credenciales; en /api/v1
//   limiteApi            300 peticiones por minuto por IP en /api/v1 → 429 con el formato de la §11
//   origen               CSRF: POST/PUT/PATCH/DELETE con Origin (o Referer) ajeno → 403
//   cuerpoDemasiadoGrande  manejador de error: cuerpo > 1 MB (DB-12) → 413 con el formato de la §11
import helmet from 'helmet';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { ErrorDemasiadasPeticiones, ErrorNegocio, ErrorSinPermiso } from '../../dominio/errores.js';

export const PETICIONES_POR_MINUTO = 300;
export const TEXTO_ORIGEN_AJENO = 'La petición viene de otro sitio y se rechazó por seguridad.';
export const TEXTO_DEMASIADAS = 'Demasiadas peticiones. Espera un minuto e inténtalo de nuevo.';
export const TEXTO_CUERPO_GRANDE = 'La petición es demasiado grande (máximo 1 MB).';
const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Directivas de la CSP: solo recursos propios + Google Fonts (Montserrat y Material Symbols).
 * Es la CSP vigente de src/app.js sin cambios (DB-11: no se quita `'unsafe-inline'` de estilos
 * —atributos `style` de EJS— ni Google Fonts de connect-src —Service Worker, D-43—).
 * No hay scripts en línea en las vistas, así que no se necesita `nonce`: script-src queda en 'self'.
 */
export function directivasCsp(produccion) {
  return {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
    fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
    imgSrc: ["'self'", 'data:', 'blob:'],
    // Google Fonts en connect-src (D-43, C-0): el Service Worker del panel descarga las hojas y fuentes con fetch()
    // para guardarlas en su caché; sin esto, las páginas controladas por el SW se quedan sin Montserrat ni íconos.
    connectSrc: ["'self'", 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
    workerSrc: ["'self'"],
    manifestSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    upgradeInsecureRequests: produccion ? [] : null,
  };
}

/** 413 con el formato de la §11: el tipo sigue siendo `validacion`, solo cambia el código HTTP. */
export class ErrorCuerpoDemasiadoGrande extends ErrorNegocio {
  constructor(texto = TEXTO_CUERPO_GRANDE) {
    super('validacion', texto);
  }

  get estadoHttp() {
    return 413;
  }
}

/** "https://a.b:3000/x" → "a.b:3000" (en minúsculas); null si no es una URL http(s). */
export function hostDe(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.host.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Lista de ORIGENES_PERMITIDOS ("https://a.mx, https://b.mx") → hosts válidos. */
export function leerOrigenes(lista) {
  const valores = Array.isArray(lista) ? lista : String(lista ?? '').split(',');
  return valores.map((o) => String(o).trim()).filter(Boolean);
}

/** Hosts con los que se sirve la petición: Host y, detrás de un proxy de confianza, X-Forwarded-Host. */
function hostsDelSitio(req) {
  const hosts = [String(req.get('host') ?? '').toLowerCase()];
  const confiaProxy = req.app?.get?.('trust proxy fn')?.(req.socket?.remoteAddress, 0);
  const reenviado = req.get('x-forwarded-host');
  if (confiaProxy && reenviado) hosts.push(reenviado.split(',')[0].trim().toLowerCase());
  return hosts.filter(Boolean);
}

/**
 * @param {{ produccion?: boolean, origenesPermitidos?: string[]|string, limiteApiPorMinuto?: number }} entorno
 */
export function crearSeguridad(entorno = {}) {
  const produccion = Boolean(entorno.produccion);
  const origenes = leerOrigenes(entorno.origenesPermitidos);
  const hostsPermitidos = new Set(origenes.map(hostDe).filter(Boolean));
  const origenesExactos = new Set(origenes.map((o) => o.replace(/\/+$/, '').toLowerCase()));

  /** ¿El origen (URL o "esquema://host") es el del sitio o uno de ORIGENES_PERMITIDOS? */
  const permitido = (req, url) => {
    const host = hostDe(url);
    if (!host) return false;
    return hostsDelSitio(req).includes(host) || hostsPermitidos.has(host);
  };

  const cabeceras = helmet({
    contentSecurityPolicy: { useDefaults: false, directives: directivasCsp(produccion) },
    strictTransportSecurity: produccion,
    crossOriginEmbedderPolicy: false,
    // `same-origin` y no `no-referrer` (valor por omisión de helmet): con `no-referrer` el navegador manda
    // `Origin: null` en los POST del propio sitio y la protección por origen no podría distinguirlos.
    referrerPolicy: { policy: 'same-origin' },
  });

  /** CORS sin dependencia nueva: refleja solo orígenes de la lista, con credenciales. */
  function cors(req, res, next) {
    const origen = req.get('origin');
    if (!origen) return next();
    const exacto = origenesExactos.has(origen.toLowerCase());
    res.vary('Origin');
    if (exacto) {
      res.set('Access-Control-Allow-Origin', origen);
      res.set('Access-Control-Allow-Credentials', 'true');
    }
    if (req.method === 'OPTIONS' && req.get('access-control-request-method')) {
      if (!exacto && !permitido(req, origen)) return next(new ErrorSinPermiso(TEXTO_ORIGEN_AJENO));
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
      res.set('Access-Control-Allow-Headers', 'Content-Type, Accept, X-Request-Id');
      res.set('Access-Control-Max-Age', '600');
      return res.status(204).end();
    }
    return next();
  }

  const limiteApi = rateLimit({
    windowMs: 60 * 1000,
    limit: Number(entorno.limiteApiPorMinuto) > 0 ? Number(entorno.limiteApiPorMinuto) : PETICIONES_POR_MINUTO,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
    // El balanceador consulta la salud seguido; no debe gastar el cupo de los usuarios de su IP.
    skip: (req) => req.path === '/salud',
    handler: (req, res, next) => next(new ErrorDemasiadasPeticiones(TEXTO_DEMASIADAS)),
  });

  /**
   * CSRF por origen (además de SameSite=Lax). Para métodos que cambian datos:
   *  1. `Sec-Fetch-Site: same-origin` lo pone el navegador (JS no puede falsificarlo) → pasa.
   *  2. Con `Origin` (distinto de "null"): debe ser el sitio o uno de ORIGENES_PERMITIDOS.
   *  3. Sin `Origin`, con `Referer`: igual, con el origen del Referer.
   *  4. `Origin: null` sin Referer (iframe aislado, redirección opaca) → 403.
   *  5. Sin ninguno: no es un navegador (curl, integraciones); un ataque CSRF necesita un navegador → pasa.
   */
  function origen(req, res, next) {
    if (METODOS_SEGUROS.has(req.method)) return next();
    if (req.get('sec-fetch-site') === 'same-origin') return next();
    const cabeceraOrigen = req.get('origin');
    const referer = req.get('referer');
    let fuente = null;
    if (cabeceraOrigen && cabeceraOrigen !== 'null') fuente = cabeceraOrigen;
    else if (referer) fuente = referer;
    else if (cabeceraOrigen === 'null') return next(new ErrorSinPermiso(TEXTO_ORIGEN_AJENO));
    if (fuente === null || permitido(req, fuente)) return next();
    return next(new ErrorSinPermiso(TEXTO_ORIGEN_AJENO));
  }

  /** Manejador de error: el analizador de cuerpo (1 MB) avisa con `entity.too.large` → 413. */
  function cuerpoDemasiadoGrande(error, req, res, next) {
    if (error?.type === 'entity.too.large') return next(new ErrorCuerpoDemasiadoGrande());
    return next(error);
  }

  return { cabeceras, cors, limiteApi, origen, cuerpoDemasiadoGrande };
}
