// Límite de intentos de inicio de sesión (M-AUT-02, D-05): 5 intentos FALLIDOS por IP + usuario
// en 15 minutos. Etapa A: almacén en memoria de express-rate-limit. En la etapa B lo reemplaza
// backend/04 con un almacén en PostgreSQL (docs/plan.md §5.1).
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { ErrorDemasiadasPeticiones } from '../dominio/errores.js';
import { SESION } from '../dominio/reglas-negocio/sesion.js';

/** Clave del límite: IP (IPv6 agrupada por subred) + usuario normalizado. */
export function claveIntento(req) {
  const usuario = String(req.body?.usuario ?? '').trim().toLowerCase().slice(0, 60);
  return `${ipKeyGenerator(req.ip ?? '')}|${usuario}`;
}

/**
 * @param {{ ventanaMs?: number, intentos?: number, store?: object }} [opciones]
 * @returns {import('express').RequestHandler}
 */
export function crearLimitadorInicioSesion({ ventanaMs = SESION.ventanaIntentosMs, intentos = SESION.intentosMaximos, store } = {}) {
  return rateLimit({
    windowMs: ventanaMs,
    limit: intentos,
    // Solo cuentan los fallidos: un inicio correcto devuelve el intento. La página P6 repinta el
    // formulario con 200 (sin "Failed to load resource" en la consola, escenario 23) y marca
    // `res.locals.intentoFallido`, así que el éxito no se decide solo por el código HTTP.
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => res.statusCode < 400 && !res.locals.intentoFallido,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: claveIntento,
    ...(store ? { store } : {}),
    handler: (req, res, next) => next(new ErrorDemasiadasPeticiones('M-AUT-02')),
  });
}

// Un limitador por contenedor: la API (POST /api/v1/sesion) y la página (POST /iniciar-sesion)
// comparten el mismo conteo. Cada aplicación de prueba crea su contenedor y empieza en cero.
const porContenedor = new WeakMap();

/** @param {object} contenedor */
export function limitadorInicioSesion(contenedor) {
  if (!porContenedor.has(contenedor)) porContenedor.set(contenedor, crearLimitadorInicioSesion());
  return porContenedor.get(contenedor);
}
