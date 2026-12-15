// npm run verificar:despliegue [-- e01 e12 …]   (backend/11, docs/despliegue.md §8)
// Corre la suite e2e del frontend contra el entorno levantado con "npm run levantar" (no arranca
// servidores propios). Por omisión, los escenarios 1, 10, 12 y 19, en escritorio y celular.
// Antes de cada archivo vuelve a sembrar la base con la contraseña de la suite: BORRA LOS DATOS.
// Por eso solo se permite con NODE_ENV=development en .env (sembrar --forzar se niega en producción).
// Variables: E2E_CANAL=msedge si el equipo no tiene Google Chrome.
import { spawnSync } from 'node:child_process';
import { RAIZ, cargarEnv, esperarSalud, fallar } from './_comun.js';

cargarEnv();
if ((process.env.NODE_ENV || 'development') === 'production') {
  fallar('La verificación vacía la base antes de cada archivo: no se ejecuta con NODE_ENV=production.');
}
const url = process.env.E2E_URL_BASE || `http://localhost:${process.env.PUERTO || 3000}`;
try {
  await esperarSalud(url, 10_000);
} catch (e) {
  fallar(`${e.message}\nLevanta primero el entorno: npm run levantar`);
}

const pedidos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const escenarios = (pedidos.length ? pedidos : ['e01', 'e10', 'e12', 'e19']).map((e) => `pruebas/e2e/${e}-`);
const extra = process.argv.slice(2).filter((a) => a.startsWith('--'));

console.log(`▶ Suite e2e contra ${url}: ${escenarios.map((e) => e.slice(12, -1)).join(', ')}`);
const r = spawnSync('npx', ['playwright', 'test', ...escenarios, '--workers=1', ...extra], {
  cwd: RAIZ,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    E2E_URL_BASE: url,
    // Siembra de nuevo (TRUNCATE + semilla) con la contraseña que espera la suite (pruebas/e2e/soporte/servidor.js).
    E2E_REINICIAR_CMD: 'docker compose exec -T -e CONTRASENA_SEMILLA=semilla-e2e-01 app node db/sembrar.js --forzar',
  },
});
process.exit(r.status ?? 1);
