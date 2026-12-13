// npm run datos:reiniciar — vuelve a cargar docs/datos-semilla.json en datos/simulado.json.
// Borra ventas, apartados, traspasos, movimientos, clientes y todo lo capturado en el modo simulado.
// Es un script de arranque: lee .env por su cuenta para no depender de otras capas.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearInfraestructura } from './index.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const rutaDatos = path.resolve(raiz, process.env.RUTA_DATOS || 'datos/simulado.json');

if (process.env.NODE_ENV === 'production') {
  console.error('No se reinician datos con NODE_ENV=production.');
  process.exit(1);
}
fs.rmSync(rutaDatos, { force: true });
try {
  await crearInfraestructura({
    rutaDatos,
    rutaSemilla: path.join(raiz, 'docs', 'datos-semilla.json'),
    rutaFotos: path.resolve(raiz, process.env.RUTA_FOTOS || 'almacen/fotos'),
    contrasenaSemilla: process.env.CONTRASENA_SEMILLA,
  });
  console.log(`Datos simulados reiniciados desde la semilla: ${path.relative(raiz, rutaDatos)}`);
  console.log('Cuentas semilla: admin, encargado y vendedor, con la contraseña de CONTRASENA_SEMILLA (temporal).');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
