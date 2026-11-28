import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * Brings up a fresh, isolated back end for the browser tests (its own containers, volumes and ports, see
 * `docker-compose.e2e.yml` in the back end repository), so the tests never touch the dev database and always start from the demo data.
 *
 * - BACKEND_DIR   where the back end repository is (default: ../../erp101-backend)
 * - E2E_REUSE=1   keep a stack that is already running (faster while writing tests)
 * - E2E_BASE_URL  test an existing deployment: no stack is started
 */
const backend = process.env['BACKEND_DIR'] ?? path.resolve(__dirname, '../../../erp101-backend');
const files = ['-p', 'erp101-e2e', '-f', 'docker-compose.yml', '-f', 'docker-compose.e2e.yml'];
export const E2E_API = process.env['E2E_API'] ?? 'http://localhost:18080';

function compose(...args: string[]): void {
  execFileSync('docker', ['compose', ...files, ...args], { cwd: backend, stdio: 'inherit' });
}

async function healthy(): Promise<boolean> {
  try {
    return (await fetch(`${E2E_API}/health`)).ok;
  } catch {
    return false;
  }
}

export default async function globalSetup(): Promise<void> {
  if (process.env['E2E_BASE_URL']) return;
  if (process.env['E2E_REUSE'] === '1' && (await healthy())) return;

  compose('down', '-v', '--remove-orphans');
  compose('up', '-d', '--build');

  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    if (await healthy()) {
      // The demo data is seeded after the API is up: wait until the administrator can sign in.
      const login = await fetch(`${E2E_API}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@factory.example', password: 'Admin12345' }),
      }).catch(() => null);
      if (login?.ok) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('The end-to-end back end did not become ready (docker compose -p erp101-e2e logs api).');
}
