import { APIRequestContext, expect, Page, request } from '@playwright/test';

export const ADMIN = { email: 'admin@factory.example', password: 'Admin12345' };
export const DEMO_PASSWORD = 'Demo12345';
/** The API of the isolated end-to-end stack (see global-setup.ts). */
export const API_ORIGIN = process.env['E2E_API'] ?? 'http://localhost:18080';
export const API = `${API_ORIGIN}/api/v1`;

/** Signs in through the login form and waits for the app shell. */
export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'دخول' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export const signInAsAdmin = (page: Page) => signIn(page, ADMIN.email, ADMIN.password);

/** A signed-in API client (bearer token) for arranging data without the UI. */
export async function adminApi(): Promise<{ api: APIRequestContext; token: string }> {
  const anonymous = await request.newContext({ ignoreHTTPSErrors: true });
  const login = await anonymous.post(`${API}/auth/login`, { data: ADMIN });
  const { accessToken } = await login.json();
  const api = await request.newContext({ ignoreHTTPSErrors: true, extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` } });
  return { api, token: accessToken };
}
