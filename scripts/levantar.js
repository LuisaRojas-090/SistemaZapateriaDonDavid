// npm run levantar [-- --desarrollo]   (backend/11, docs/despliegue.md §2)
// Construye la imagen, levanta base + app, espera la salud y siembra la base si está vacía.
//   --desarrollo   perfil "desarrollo": app-dev con nodemon y código montado (puerto PUERTO_DESARROLLO)
//                  y la base publicada en 127.0.0.1:PG_PUERTO.
import { cargarEnv, compose, composeTexto, esperarSalud, fallar, pg } from './_comun.js';

const inicio = Date.now();
const desarrollo = process.argv.includes('--desarrollo');
cargarEnv();

// ── Variables obligatorias (compose también las exige; aquí el mensaje es más claro) ──────────
const { usuario, contrasena, base } = pg();
const errores = [];
if ((process.env.SECRETO_SESION || '').length < 32) errores.push('SECRETO_SESION falta o tiene menos de 32 caracteres (npm run secreto).');
if (!contrasena) errores.push('POSTGRES_PASSWORD falta (npm run secreto).');
else if (!/^[A-Za-z0-9_-]+$/.test(contrasena)) errores.push('POSTGRES_PASSWORD solo puede tener letras, números, "-" y "_" (va dentro de DATABASE_URL).');
if (errores.length) fallar(`Revisa .env:\n  - ${errores.join('\n  - ')}`);

const servicioApp = desarrollo ? 'app-dev' : 'app';
const puerto = desarrollo ? process.env.PUERTO_DESARROLLO || '3001' : process.env.PUERTO || '3000';
const url = `http://localhost:${puerto}`;
const perfil = desarrollo ? ['--profile', 'desarrollo'] : [];
const servicios = desarrollo ? ['db', 'db-puerto', 'app-dev'] : ['db', 'app'];

console.log(`▶ Construyendo y levantando ${servicios.join(', ')}…`);
if (compose([...perfil, 'up', '-d', '--build', ...servicios]) !== 0) {
  fallar('docker compose up falló. Mira el detalle arriba o ejecuta: npm run logs');
}

console.log(`▶ Esperando la salud en ${url}/api/v1/salud…`);
let salud;
try {
  salud = await esperarSalud(url);
} catch (e) {
  compose([...perfil, 'logs', '--tail=40', servicioApp]);
  fallar(e.message);
}

// ── Semilla solo si la base está vacía ───────────────────────────────────────────────────────
const hay = composeTexto(['exec', '-T', 'db', 'psql', '-U', usuario, '-d', base, '-tAc', 'SELECT EXISTS (SELECT 1 FROM sucursales)']);
if (hay === 'f') {
  if (!process.env.CONTRASENA_SEMILLA) {
    fallar('La base está vacía y falta CONTRASENA_SEMILLA en .env (contraseña temporal de las cuentas semilla). Agrégala y vuelve a ejecutar npm run levantar.');
  }
  console.log('▶ Base vacía: cargando la semilla…');
  // "-e CONTRASENA_SEMILLA" sin valor: Docker la toma del entorno de este proceso (no queda en la línea de comandos).
  if (compose([...perfil, 'exec', '-T', '-e', 'CONTRASENA_SEMILLA', servicioApp, 'node', 'db/sembrar.js']) !== 0) {
    fallar('No se pudo sembrar la base.');
  }
} else if (hay === 't') {
  console.log('▶ La base ya tiene datos: no se siembra.');
} else {
  console.warn('⚠ No se pudo revisar si la base está vacía (¿faltan las migraciones?). Revisa: npm run logs');
}

const segundos = ((Date.now() - inicio) / 1000).toFixed(0);
console.log(`
✔ Zapatería Don David lista en ${segundos} s  (versión ${salud.version}, datos: ${salud.modo ?? 'postgres'}, base: ${salud.baseDatos})
    Aplicación      ${url}
    Salud           ${url}/api/v1/salud
    API (OpenAPI)   ${url}/api/v1/openapi.yaml  ·  ${url}/api/v1/docs
${desarrollo ? `    PostgreSQL      localhost:${process.env.PG_PUERTO || 5432} (perfil desarrollo)\n` : ''}    Detener         npm run detener      Registros  npm run logs      Respaldo  npm run db:respaldar
`);
