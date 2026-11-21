// Shared by build*.test.js: the course builder behind a real bridge, with the fake CLI (tests/fixtures/fake-adhy.mjs).
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createBuilds } from '../../bridge/build.mjs';

export const FAKE = fileURLToPath(new URL('../fixtures/fake-adhy.mjs', import.meta.url));
export const ORIGIN = 'http://127.0.0.1:9999';
export const TOKEN = 'build-test-token-0123456789';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

export function setup(mode = 'ok', root = mkdtempSync(join(tmpdir(), 'adhy-build-')), opts = {}) {
  mkdirSync(join(root, 'courses'), { recursive: true });
  if (!existsSync(join(root, 'courses', 'index.json'))) writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: ['system-design'] }));
  const lines = [];
  const builds = createBuilds({ root, cli: [process.execPath, FAKE], env: { ...process.env, ADHY_ROOT: root, FAKE_BUILD: mode }, pollMs: 30, log: (m) => lines.push(m), ...opts });
  const providers = { claude: { detect: async () => ({ connected: true, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const server = createBridge({ providers, token: TOKEN, origins: [ORIGIN], builds });
  return { root, builds, lines, server };
}

export async function client(server) {
  const port = await listen(server, 0);
  return (method, path, { body, token = TOKEN, origin = ORIGIN } = {}) => fetch(`http://127.0.0.1:${port}${path}`, {
    method, headers: { origin, ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
}

export async function until(call, pred, ms = 10000) {
  const t0 = Date.now();
  for (;;) {
    const r = await call('GET', '/build');
    if (pred(r.body)) return r.body;
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${JSON.stringify(r.body).slice(0, 400)}`);
    await sleep(25);
  }
}

export const args = (root) => readFileSync(join(root, 'desk', 'fake-adhy-args.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
export const argsOf = (root) => readFileSync(join(root, 'desk', 'fake-adhy-args.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
