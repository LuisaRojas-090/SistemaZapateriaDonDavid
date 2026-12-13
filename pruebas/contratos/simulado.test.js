// Pruebas de contrato contra los repositorios simulados (en memoria, semilla con bcrypt de costo 4).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcrypt';
import { after } from 'node:test';
import { ejecutarContrato } from './ejecutar-contrato.js';
import { crearInfraestructura } from '../../src/infraestructura/simulado/index.js';
import { estadoDesdeSemilla } from '../../src/infraestructura/simulado/semilla.js';

const semilla = JSON.parse(fs.readFileSync(new URL('../../docs/datos-semilla.json', import.meta.url), 'utf8'));
const estadoSemilla = estadoDesdeSemilla(semilla, { hashContrasena: bcrypt.hashSync('contrato', 4) });
const rutaFotos = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-fotos-'));
after(() => fs.rmSync(rutaFotos, { recursive: true, force: true }));

ejecutarContrato('simulado', () => crearInfraestructura({ estadoInicial: estadoSemilla, rutaDatos: null, rutaFotos }));
