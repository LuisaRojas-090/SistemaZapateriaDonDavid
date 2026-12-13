// Errores de negocio. El manejador de errores de la presentación los convierte al
// formato y código HTTP de la §11: { error: { tipo, mensaje, campos } }.
import { mensaje } from './mensajes.js';

export const TIPOS_ERROR = Object.freeze({
  validacion: 400,
  no_autenticado: 401,
  sesion_expirada: 401,
  sin_permiso: 403,
  no_encontrado: 404,
  conflicto: 409,
  demasiadas_peticiones: 429,
  interno: 500,
});

export class ErrorNegocio extends Error {
  /**
   * @param {string} tipo clave de TIPOS_ERROR
   * @param {string} texto mensaje para el usuario (ya resuelto)
   * @param {{ campos?: Record<string,string>, codigo?: string, datos?: object }} [extra]
   */
  constructor(tipo, texto, { campos = {}, codigo = null, datos = {} } = {}) {
    super(texto);
    this.name = new.target.name;
    this.tipo = tipo;
    this.mensaje = texto;
    this.campos = campos;
    this.codigo = codigo;
    this.datos = datos;
  }

  get estadoHttp() {
    return TIPOS_ERROR[this.tipo] ?? 500;
  }

  aJSON() {
    return { error: { tipo: this.tipo, mensaje: this.mensaje, campos: { ...this.campos } } };
  }
}

/**
 * Acepta un código de la §10 (`'M-AP-03'`) o un texto libre como primer argumento.
 * @returns {{ texto: string, codigo: string|null }}
 */
function resolver(codigoOTexto, datos, porOmision) {
  const codigo = codigoOTexto ?? porOmision;
  if (/^M-[A-Z]+-\d+$/.test(codigo)) return { texto: mensaje(codigo, datos), codigo };
  return { texto: codigo, codigo: null };
}

export class ErrorValidacion extends ErrorNegocio {
  /**
   * @param {Record<string,string>} campos campo → mensaje
   * @param {string} [codigoOTexto] mensaje general (por omisión el primero de los campos)
   */
  constructor(campos = {}, codigoOTexto, datos = {}) {
    const primero = Object.values(campos)[0];
    const { texto, codigo } = resolver(codigoOTexto ?? primero ?? 'M-GEN-01', datos);
    super('validacion', texto, { campos, codigo, datos });
  }
}

export class ErrorNoAutenticado extends ErrorNegocio {
  constructor(codigoOTexto, datos = {}) {
    const { texto, codigo } = resolver(codigoOTexto, datos, 'M-AUT-12');
    super('no_autenticado', texto, { codigo, datos });
  }
}

export class ErrorSesionExpirada extends ErrorNegocio {
  constructor(codigoOTexto, datos = {}) {
    const { texto, codigo } = resolver(codigoOTexto, datos, 'M-AUT-09');
    super('sesion_expirada', texto, { codigo, datos });
  }
}

export class ErrorSinPermiso extends ErrorNegocio {
  /** `datos.pantalla` y `datos.rol` permiten a la vista 403 decir qué se negó. */
  constructor(codigoOTexto, datos = {}) {
    const { texto, codigo } = resolver(codigoOTexto, datos, 'M-PERM-01');
    super('sin_permiso', texto, { codigo, datos });
  }
}

export class ErrorNoEncontrado extends ErrorNegocio {
  constructor(codigoOTexto, datos = {}) {
    const { texto, codigo } = resolver(codigoOTexto, datos, 'M-GEN-09');
    super('no_encontrado', texto, { codigo, datos });
  }
}

export class ErrorConflicto extends ErrorNegocio {
  /** Duplicado, existencia insuficiente o estado inválido. */
  constructor(codigoOTexto, datos = {}, campos = {}) {
    const { texto, codigo } = resolver(codigoOTexto, datos, 'M-GEN-06');
    super('conflicto', texto, { campos, codigo, datos });
  }
}

export class ErrorDemasiadasPeticiones extends ErrorNegocio {
  constructor(codigoOTexto, datos = {}) {
    const { texto, codigo } = resolver(codigoOTexto, datos, 'M-AUT-02');
    super('demasiadas_peticiones', texto, { codigo, datos });
  }
}

export function esErrorNegocio(error) {
  return error instanceof ErrorNegocio;
}
