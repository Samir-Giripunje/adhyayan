import { createServer } from 'node:http';
import { createReadStream, statSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize, sep } from 'node:path';
import { createBridge, defaultProviders, listen, newToken, DEFAULT_PORT, ROOT } from './server.mjs';
import { createBuilds } from './build.mjs';
import { createChanges } from './change.mjs';
import { createLessons, othersOf } from './lessons.mjs';

export const AVOID = new Set([8000, 8031, 8080, 8090, 8766]);
export const APP_PORT = 8741;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.py': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
const HIDDEN = /(^|[/\\])(\.[^/\\]*|node_modules|desk[/\\]tutor)([/\\]|$)/;

export function staticServer({ root = ROOT, bridgeInfo }) {
  const server = createServer((req, res) => {
    const port = server.address()?.port;
    const url = new URL(req.url, 'http://app');
    if (url.pathname === '/tutor-bridge.json') {
      const sameOrigin = [`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host) && (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin');
      if (!sameOrigin || !bridgeInfo()) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(bridgeInfo()));
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(root, rel));
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || HIDDEN.test(rel)) { res.writeHead(404); return res.end(); }
    let st;
    try { st = statSync(file); } catch { res.writeHead(404); return res.end('not found'); }
    if (!st.isFile()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).pipe(res);
  });
  return server;
}

async function firstFree(server, from, explicit) {
  if (explicit) {
    if (AVOID.has(explicit)) throw new Error(`port ${explicit} is reserved for another server on this machine`);
    return listen(server, explicit);
  }
  for (let p = from; p < from + 40; p++) {
    if (AVOID.has(p)) continue;
    try { return await listen(server, p); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; }
  }
  throw new Error(`no free port in ${from}–${from + 39}`);
}

export async function start({ appPort, bridgePort = DEFAULT_PORT, providers, builds, changes, lessons, log = console.log } = {}) {
  const token = newToken();
  let bridgeUrl = null;
  const app = staticServer({ bridgeInfo: () => bridgeUrl && { url: bridgeUrl, token } });
  const port = await firstFree(app, APP_PORT, appPort);
  const origins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  const b = builds === undefined ? createBuilds({ root: ROOT, log }) : builds;
  const ch = changes === undefined ? createChanges({ root: ROOT, log }) : changes;
  const ls = lessons === undefined ? createLessons({ root: ROOT, log, others: othersOf(b, ch) }) : lessons;
  ls?.resume?.();
  const bridge = createBridge({ providers: providers || await defaultProviders(), token, origins, log, builds: b, changes: ch, lessons: ls });
  const bp = await firstFree(bridge, bridgePort, null);
  bridgeUrl = `http://127.0.0.1:${bp}`;
  const stop = () => new Promise((resolve) => {
    ls?.close?.(); bridge.closeAllConnections?.(); app.closeAllConnections?.(); let n = 2; const done = () => { if (--n === 0) resolve(); }; bridge.close(done); app.close(done); });
  return { url: `http://127.0.0.1:${port}/`, port, bridgeUrl, bridge, app, stop };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : undefined; };
  const s = await start({ appPort: arg('--port') || (process.env.PORT ? +process.env.PORT : undefined), bridgePort: arg('--bridge-port') || (process.env.ADHY_BRIDGE_PORT ? +process.env.ADHY_BRIDGE_PORT : DEFAULT_PORT) });
  const h = await s.bridge.health().catch(() => null);
  const line = (id) => { const p = h?.providers?.[id]; return p?.connected ? `connected (${p.login}, ${p.version})` : `not connected: ${p?.reason || 'unknown'}`; };
  console.log(`\n  Adhyayan   ${s.url}\n  Tutor      bridge on ${s.bridgeUrl} (this launch only; the page picks up its token)\n             Claude: ${line('claude')}\n             Codex:  ${line('codex')}\n\n  Ctrl+C stops both.\n`);
  const quit = async () => { await s.stop(); process.exit(0); };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}
