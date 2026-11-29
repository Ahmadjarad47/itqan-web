import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run the real Angular app against the real back end.
 *  - By default `global-setup.ts` starts a fresh, isolated back end (docker compose project `erp101-e2e`, API on :18080) and the
 *    dev server runs on :4300 proxying to it; the dev stack on :8080 is never touched.
 *  - E2E_BASE_URL=https://… tests an existing deployment instead (no stack, no dev server).
 *  - Browsers: Chromium runs everything; Firefox and WebKit run the cross-browser set (sign-in, every route, live updates, files).
 */
const external = process.env['E2E_BASE_URL'];
/** E2E_WEB: an already served build (the cross-browser script's Caddy); the back end still comes from the global setup. */
const served = process.env['E2E_WEB'];
const api = process.env['E2E_API'] ?? 'http://localhost:18080';
const webPort = 4300;
const crossBrowser = /(auth|routes|live|files|reports|first-run)\.spec\.ts/;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [['list']],
  use: {
    baseURL: external ?? served ?? `http://localhost:${webPort}`,
    ignoreHTTPSErrors: true, // Caddy's own local CA
    locale: 'ar',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testMatch: crossBrowser },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: crossBrowser },
  ],
  webServer: external || served
    ? undefined
    : {
        command: `npx ng serve --port ${webPort}`,
        url: `http://localhost:${webPort}`,
        env: { API_TARGET: api },
        reuseExistingServer: false,
        timeout: 180_000,
      },
});
