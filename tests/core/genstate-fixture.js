// Shared by genstate*.test.js: a real bridge and lessons runner over a temp root, the worker on the fake CLI.
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createLessons } from '../../bridge/lessons.mjs';
import { fakeEnv, readRoot, CODE, COURSE } from './desk-fixture.js';

export const ORIGIN = 'http://127.0.0.1:9999';
export const TOKEN = 'generate-test-token-0123456789';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function setup(root, extra = {}) {
  const lines = [];
  const env = fakeEnv(root, extra);
  const lessons = createLessons({ root, cli: [process.execPath, join(CODE, 'tools', 'adhy.mjs')], env, log: (m) => lines.push(m), pollMs: 50, graceMs: 0, ...extra.opts });
  const providers = { claude: { detect: async () => ({ connected: true, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const server = createBridge({ providers, token: TOKEN, origins: [ORIGIN], lessons });
  return { lessons, server, lines };
}

export async function client(server) {
  const port = await listen(server, 0);
  return (method, path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { origin: ORIGIN, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (r) => ({ status: r.status, body: await r.json() }));
}

export async function watch(call, until, ms = 60e3) {
  const seen = [];
  const t0 = Date.now();
  for (;;) {
    const s = (await call('GET', `/lessons?course=${COURSE}`)).body;
    seen.push(s);
    if (until(s)) return seen;
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${JSON.stringify(s).slice(0, 600)}`);
    await sleep(40);
  }
}

export const jobsOf = (root) => (existsSync(join(root, 'desk', 'jobs')) ? readdirSync(join(root, 'desk', 'jobs')).map((id) => ({ spec: readRoot(root, 'desk', 'jobs', id, 'spec.json'), state: readRoot(root, 'desk', 'jobs', id, 'state.json') })) : []).sort((a, b) => a.spec.created.localeCompare(b.spec.created));
export const status = (root, t) => readRoot(root, 'atlas', 'topics', t, 'topic.json').status;
export const close = async ({ lessons, server }) => { await lessons.close(); await new Promise((r) => { server.closeAllConnections(); server.close(r); }); };

