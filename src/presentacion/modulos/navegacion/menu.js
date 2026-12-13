// Datos de navegación (agente 05): enlaces públicos, pantalla activa del panel y textos del chip.
// Funciones puras: las usan los parciales (res.locals.nav) y las pruebas unitarias.
import { PANTALLAS, rutaSiguienteSegura } from '../../../dominio/permisos.js';

/** Barra pública (orden de la §13.4). `corto` = texto de la barra inferior en celular. */
export const ENLACES_PUBLICOS = Object.freeze([
  Object.freeze({ clave: 'inicio', titulo: 'Inicio', corto: 'Inicio', ruta: '/', icono: 'home' }),
  Object.freeze({ clave: 'catalogo', titulo: 'Catálogo', corto: 'Catálogo', ruta: '/catalogo', icono: 'storefront' }),
  Object.freeze({ clave: 'apartados', titulo: 'Mis apartados', corto: 'Apartados', ruta: '/mis-apartados', icono: 'bookmark' }),
]);

/** Ruta sin parámetros ni barra final. */
export function rutaLimpia(url) {
  const ruta = String(url ?? '/').split(/[?#]/)[0] || '/';
  return ruta.length > 1 ? ruta.replace(/\/+$/, '') || '/' : ruta;
}

/** Enlace público activo según la ruta: inicio · catalogo (incluye /producto) · apartados (incluye /apartar). */
export function enlacePublicoActivo(url) {
  const ruta = rutaLimpia(url);
  if (ruta === '/') return 'inicio';
  if (ruta === '/catalogo' || ruta.startsWith('/producto/')) return 'catalogo';
  if (ruta === '/mis-apartados' || ruta.startsWith('/apartar/')) return 'apartados';
  return null;
}

/** Pantalla del panel activa: la clave declarada por la página o la que coincide con la ruta. */
export function pantallaActiva(url, declarada = null) {
  if (declarada) return PANTALLAS.find((p) => p.clave === declarada || p.ruta === declarada) ?? null;
  const ruta = rutaLimpia(url);
  return PANTALLAS.find((p) => ruta === p.ruta || ruta.startsWith(`${p.ruta}/`)) ?? null;
}

/** URL de "Entrar" que regresa a la página actual (escenario 3). En la portada no lleva `siguiente`. */
export function urlEntrar(urlActual) {
  const siguiente = rutaSiguienteSegura(String(urlActual ?? ''));
  if (!siguiente || rutaLimpia(siguiente) === '/' || /^\/(iniciar-sesion|crear-cuenta)(\/|\?|$)/.test(siguiente)) return '/iniciar-sesion';
  return `/iniciar-sesion?siguiente=${encodeURIComponent(siguiente)}`;
}

/** Primer nombre para el chip compacto (1280–1535 px). */
export function nombreCorto(nombre) {
  return String(nombre ?? '').trim().split(/\s+/)[0] ?? '';
}

/** Chip "Nombre · Rol". */
export function textoChip(sesion) {
  if (!sesion?.usuario) return '';
  return `${sesion.usuario.nombre} · ${sesion.nombreRol}`;
}

/** Datos de navegación para los parciales (`res.locals.nav`). */
export function datosNavegacion(req, { indicadorSincronizacion = false } = {}) {
  const url = req.originalUrl ?? req.url ?? '/';
  return {
    url,
    ruta: rutaLimpia(url),
    enlacesPublicos: ENLACES_PUBLICOS,
    enlacePublicoActivo: enlacePublicoActivo(url),
    urlEntrar: urlEntrar(req.method === 'GET' ? url : '/'),
    indicadorSincronizacion,
  };
}
