import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run the real Angular app against the real backend.
 * Start the backend first:  docker compose up -d --build   (in erp101-backend; API on :8080 with the demo seed).
 * The dev server (with its /api proxy) is started here.
 */
/** Set E2E_BASE_URL to test an already running deployment (for example the production topology behind Caddy) instead of ng serve. */
const external = process.env['E2E_BASE_URL'];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [['list']],
  use: {
    baseURL: external ?? 'http://localhost:4200',
    locale: 'ar',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: external
    ? undefined
    : {
        command: 'npx ng serve --port 4200',
        url: 'http://localhost:4200',
        reuseExistingServer: true,
        timeout: 180_000,
      },
});
