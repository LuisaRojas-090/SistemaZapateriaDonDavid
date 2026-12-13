// Infraestructura simulada en memoria con la semilla (bcrypt costo 4) para pruebas.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcrypt';
import { crearInfraestructura } from '../../../src/infraestructura/simulado/index.js';
import { estadoDesdeSemilla } from '../../../src/infraestructura/simulado/semilla.js';

const semilla = JSON.parse(fs.readFileSync(new URL('../../../docs/datos-semilla.json', import.meta.url), 'utf8'));
export const estadoSemilla = estadoDesdeSemilla(semilla, { hashContrasena: bcrypt.hashSync('semilla', 4) });

export function crearInfraDePrueba() {
  return crearInfraestructura({ estadoInicial: estadoSemilla, rutaDatos: null, rutaFotos: path.join(os.tmpdir(), 'dd-fotos-prueba') });
}
