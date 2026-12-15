// Registro de peticiones (agente backend/09): una línea JSON por petición en la salida estándar.
//
//   {"fecha":"…","nivel":"info","idPeticion":"…","metodo":"POST","ruta":"/api/v1/ventas","estado":201,
//    "duracionMs":12.3,"usuario":7,"rol":"vendedor","ip":"…"}
//
// Nunca registra cuerpos, cookies, encabezados de autorización ni la cadena de consulta (`?q=…` puede
// llevar nombres o teléfonos). Los errores 500 se registran aparte con la pila (solo en el log; el
// cliente recibe el mensaje genérico de errores.js). Cada respuesta lleva `X-Request-Id`.
import { randomUUID } from 'node:crypto';

const ID_VALIDO = /^[A-Za-z0-9._-]{8,64}$/;

const escribirConsola = (linea) => process.stdout.write(`${linea}\n`);

/** Identificador de la petición: el que manda el proxy si es seguro de registrar, o uno nuevo. */
export function idDePeticion(req) {
  const recibido = req.get?.('x-request-id');
  return recibido && ID_VALIDO.test(recibido) ? recibido : randomUUID();
}

/** Ruta sin la cadena de consulta ni el fragmento. */
export function rutaSinConsulta(url) {
  return String(url ?? '').split(/[?#]/)[0] || '/';
}

function usuarioDe(req) {
  const usuario = req.contexto?.usuario ?? req.session?.usuario ?? null;
  return usuario ? { usuario: usuario.id ?? null, rol: usuario.rol ?? null } : { usuario: null, rol: null };
}

/**
 * @param {{ escribir?: (linea: string) => void, silencioso?: boolean, ahora?: () => bigint }} [opciones]
 * @returns {import('express').RequestHandler}
 */
export function crearRegistroPeticiones({ escribir = escribirConsola, silencioso = false, ahora = process.hrtime.bigint } = {}) {
  return function registroPeticiones(req, res, next) {
    const inicio = ahora();
    const id = idDePeticion(req);
    req.idPeticion = id;
    res.locals.idPeticion = id;
    res.set('X-Request-Id', id);
    if (silencioso) return next();

    let escrito = false;
    const registrar = () => {
      if (escrito) return;
      escrito = true;
      const linea = {
        fecha: new Date().toISOString(),
        nivel: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'aviso' : 'info',
        idPeticion: id,
        metodo: req.method,
        ruta: rutaSinConsulta(req.originalUrl),
        estado: res.writableFinished ? res.statusCode : 499, // 499: el cliente cerró antes de la respuesta
        duracionMs: Math.round(Number(ahora() - inicio) / 1e4) / 100,
        ...usuarioDe(req),
        ip: req.ip ?? null,
      };
      escribir(JSON.stringify(linea));
    };
    res.on('finish', registrar);
    res.on('close', registrar);
    return next();
  };
}

/**
 * Para `manejadorErrores({ registrar })`: el error 500 con su pila, en una línea JSON, con el
 * mismo idPeticion que la línea de la petición. Sin cuerpo ni encabezados.
 * @param {{ escribir?: (linea: string) => void }} [opciones]
 */
export function crearRegistroErrores({ escribir = (linea) => process.stderr.write(`${linea}\n`) } = {}) {
  return function registrarError(error, req) {
    escribir(
      JSON.stringify({
        fecha: new Date().toISOString(),
        nivel: 'error',
        idPeticion: req?.idPeticion ?? null,
        metodo: req?.method ?? null,
        ruta: rutaSinConsulta(req?.originalUrl),
        ...usuarioDe(req ?? {}),
        error: { nombre: error?.name ?? 'Error', mensaje: String(error?.message ?? error), codigo: error?.code ?? null, pila: error?.stack ?? null },
      }),
    );
  };
}
