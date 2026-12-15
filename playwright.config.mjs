import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.mjs', /* tests/unit roda no Node (npm run test:unit) */
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
    locale: 'pt-BR',
    /* o service worker do app (sw.js) busca arquivos por fora das rotas falsas da página; só o pwa.spec.mjs o liga */
    serviceWorkers: 'block',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] }
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } } },
    /* tablet: é onde o app é usado de verdade */
    { name: 'tablet', use: { ...devices['Desktop Chrome'], viewport: { width: 1180, height: 820 }, hasTouch: true } }
  ],
  webServer: { command: 'node tests/server.mjs', port: PORT, reuseExistingServer: !process.env.CI, env: { PORT: String(PORT) } }
});
