// Estado en memoria del modo simulado, con persistencia atómica en archivo
// (archivo temporal + renombrar) y escrituras serializadas.
//
// Las entidades guardadas están congeladas y nunca se modifican en su lugar: cada cambio
// reemplaza el elemento del arreglo. Por eso una copia superficial de los arreglos basta como
// punto de restauración de la unidad de trabajo.
import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';

export const COLECCIONES = Object.freeze([
  'sucursales',
  'usuarios',
  'clientes',
  'productos',
  'existencias',
  'ventas',
  'anticipos',
  'apartados',
  'traspasos',
  'movimientos',
  'operaciones',
]);

export function estadoVacio() {
  return {
    version: 1,
    ...Object.fromEntries(COLECCIONES.map((c) => [c, []])),
    folios: { V: 0, AP: 0, T: 0 },
    secuencias: { sucursales: 0, usuarios: 0, anticipos: 0, movimientos: 0 },
  };
}

function copiaSuperficial(estado) {
  const copia = { ...estado, folios: { ...estado.folios }, secuencias: { ...estado.secuencias } };
  for (const c of COLECCIONES) copia[c] = estado[c].slice();
  return copia;
}

function esperar(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Escritura atómica: escribe en un temporal y lo renombra (reintenta si OneDrive/antivirus bloquea). */
export function escribirAtomico(ruta, contenido) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const temporal = `${ruta}.${process.pid}.tmp`;
  fs.writeFileSync(temporal, contenido, 'utf8');
  for (let intento = 0; ; intento += 1) {
    try {
      fs.renameSync(temporal, ruta);
      return;
    } catch (error) {
      if (intento >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) {
        fs.rmSync(temporal, { force: true });
        throw error;
      }
      esperar(20 * (intento + 1));
    }
  }
}

export class AlmacenSimulado {
  /**
   * @param {{ estado: object, ruta?: string|null }} opciones ruta null = solo memoria (pruebas)
   */
  constructor({ estado, ruta = null }) {
    this.estado = estado;
    this.ruta = ruta;
    this.cola = Promise.resolve();
    this.transaccion = new AsyncLocalStorage();
  }

  /** ¿Estamos dentro de una unidad de trabajo de este almacén? */
  enTransaccion() {
    return this.transaccion.getStore() === this;
  }

  persistir() {
    if (this.ruta) escribirAtomico(this.ruta, JSON.stringify(this.estado, null, 2));
  }

  /**
   * Ejecuta `trabajo` en exclusiva: copia el estado, ejecuta y guarda; si falla, restaura.
   * Dentro de otra unidad reutiliza la externa (no se bloquea a sí misma).
   */
  ejecutarEnExclusiva(trabajo) {
    if (this.enTransaccion()) return trabajo();
    const ejecucion = this.cola.then(async () => {
      const respaldo = copiaSuperficial(this.estado);
      try {
        const resultado = await this.transaccion.run(this, trabajo);
        this.persistir();
        return resultado;
      } catch (error) {
        this.estado = respaldo;
        throw error;
      }
    });
    this.cola = ejecucion.catch(() => {});
    return ejecucion;
  }

  /** Toda escritura pasa por aquí: dentro de una unidad se suma a ella; fuera, es su propia unidad. */
  escribir(operacion) {
    return this.ejecutarEnExclusiva(async () => operacion(this.estado));
  }

  /** Lectura del estado actual. */
  leer(operacion) {
    return operacion(this.estado);
  }
}
