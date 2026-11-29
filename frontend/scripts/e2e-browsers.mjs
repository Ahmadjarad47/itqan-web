// Cross-browser run (Firefox + WebKit) against the production topology: the built app served by Caddy over HTTPS, forwarding
// /api and /hubs to the end-to-end back end. WebKit does not keep `Secure` cookies over plain http and Vite's dev proxy is flaky for
// WebSockets in Firefox, so the dev server is the wrong target for them.
//   npm run e2e:browsers      (needs Docker; the e2e back end is started by Playwright's global setup)
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist', 'erp101', 'browser');
const name = 'erp101-e2e-web';
const port = Number(process.env.E2E_WEB_PORT ?? 9444);

const run = (cmd, args, options = {}) => execFileSync(cmd, args, { stdio: 'inherit', cwd: root, shell: process.platform === 'win32' && cmd === 'npx', ...options });

run('npx', ['ng', 'build']);

const dir = mkdtempSync(path.join(tmpdir(), 'erp101-caddy-'));
const caddyfile = path.join(dir, 'Caddyfile');
writeFileSync(
  caddyfile,
  `{
	default_sni localhost
}
https://localhost:${port} {
	tls internal
	encode zstd gzip
	@api path /api/* /hubs/* /health
	handle @api {
		reverse_proxy host.docker.internal:18080
	}
	handle {
		root * /srv/web
		try_files {path} /index.html
		file_server
	}
}
`,
);

spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
run('docker', ['run', '-d', '--name', name, '-p', `${port}:${port}`, '--add-host=host.docker.internal:host-gateway', '-v', `${dist}:/srv/web:ro`, '-v', `${caddyfile}:/etc/caddy/Caddyfile:ro`, 'caddy:2.8'], { env: { ...process.env, MSYS_NO_PATHCONV: '1' } });

let status = 0;
try {
  // Playwright's global setup starts the isolated back end (E2E_BASE_URL would skip it, so it is read from E2E_WEB instead).
  const result = spawnSync('npx', ['playwright', 'test', '--project=firefox', '--project=webkit', ...process.argv.slice(2)], {
    stdio: 'inherit',
    cwd: root,
    shell: process.platform === 'win32',
    env: { ...process.env, E2E_WEB: `https://localhost:${port}` },
  });
  status = result.status ?? 1;
} finally {
  spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
}
process.exit(status);
