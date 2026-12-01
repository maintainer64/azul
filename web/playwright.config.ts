import { defineConfig } from '@playwright/test';

const external = process.env.AZUL_E2E_URL;
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 60_000,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: external ?? 'http://127.0.0.1:18085',
    browserName: 'chromium',
    launchOptions: { executablePath: process.env.AZUL_CHROMIUM },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: external ? undefined : {
    command: 'sh ../scripts/e2e-server.sh',
    url: 'http://127.0.0.1:18085/healthz',
    timeout: 120_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 4_000 },
  },
});
