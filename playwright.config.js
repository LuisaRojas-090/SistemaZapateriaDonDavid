// Playwright (agente 14 QA). Comando único: `npm run test:e2e`.
// Dos proyectos: escritorio (1280 × 800) y celular (375 × 812, táctil). Usa el Chrome del sistema (channel 'chrome').
// Cada archivo de pruebas levanta su propio servidor con la semilla (pruebas/e2e/soporte/servidor.js), así que no
// hace falta `npm run datos:reiniciar` ni toca datos/simulado.json.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'pruebas/e2e',
  testIgnore: ['**/integracion/**', '**/_*.mjs'],
  outputDir: 'pruebas/e2e/.resultados',
  timeout: 90_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  // E2E_MODO_DATOS=postgres (frontend/15): una sola base de pruebas que se reinicia por archivo → 1 trabajador.
  workers: process.env.E2E_MODO_DATOS === 'postgres' ? 1 : process.env.CI ? 2 : 4,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'pruebas/e2e/.resultados/resultados.json' }]],
  use: {
    channel: process.env.E2E_CANAL || 'chrome', // E2E_CANAL=msedge si no hay Google Chrome
    headless: true,
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  projects: [
    { name: 'escritorio', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'celular', use: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
});
