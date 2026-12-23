import { createServer } from 'node:http';
import { createReadStream, statSync, realpathSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize, relative, sep } from 'node:path';
import { createBridge, defaultProviders, listen, newToken, DEFAULT_PORT, ROOT } from './server.mjs';
import { createBuilds } from './build.mjs';
import { createChanges } from './change.mjs';
import { createLessons, othersOf } from './lessons.mjs';
import { createMe, defaultOpener } from './me.mjs';
import { adhyHome, layout, contentLine, CONTENT_DIRS } from './paths.mjs';
import { createPacks } from './packs.mjs';
import { createFiles } from './files.mjs';
import { subscriptionEnv } from './env.mjs';
import { createPython } from './python.mjs';
import { createTrust, contentFolder } from './trust.mjs';
import { createConsent } from './consent.mjs';

export const AVOID = new Set([8000, 8031, 8080, 8090, 8766]);
export const APP_PORT = 8741;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.py': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.zip': 'application/zip' };
const HIDDEN = /(^|[/\\])(\.[^/\\]*|node_modules|desk[/\\]tutor)([/\\]|$)/;

// The sha256 of every inline <script> in a page, for a Content-Security-Policy that allows exactly those.
export function inlineScriptHashes(html) {
  return [...String(html).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
}

// The desktop app's Content-Security-Policy: scripts, styles, fonts and fetches only from the app's own origin, plus
// the local bridge for fetches; data: and blob: only where Pyodide, KaTeX and the page's own downloads need them. No
// CDN: the libraries are all in app/vendor. 'unsafe-eval' because Ajv compiles the lesson schemas into functions and
// Pyodide's Emscripten glue evaluates its own generated code; 'wasm-unsafe-eval' for Pyodide's WebAssembly. Inline
// scripts only by hash (the few in index.html). Inline styles are allowed: Preact sets style attributes.
export function contentPolicy({ bridgeUrl, hashes = [] }) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' ${hashes.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${bridgeUrl ? ` ${bridgeUrl}` : ''}`,
    "worker-src 'self' blob:",
    "media-src 'self' data: blob:",
    "object-src 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
}

// `root`: the code folder (index.html, app/, framework/, …). `content`: where courses/, atlas/, sheets/ and desk/ are
// read from, when that is somewhere else (the installed app's library, the course repository checkout, bridge/paths.mjs). `csp`: a function returning
// the Content-Security-Policy for every response (the desktop app), or null (npm start, as before).
export function staticServer({ root = ROOT, content = null, bridgeInfo, csp = null, onContent = null }) {
  const contentRoot = content && normalize(content) !== normalize(root) ? content : null;
  let hashes = null;
  const policy = () => { if (!csp) return {}; hashes ||= inlineScriptHashes(readFileSync(join(root, 'index.html'), 'utf8')); return { 'content-security-policy': csp({ hashes }) }; };
  const server = createServer((req, res) => {
    const port = server.address()?.port;
    const url = new URL(req.url, 'http://app');
    if (url.pathname === '/tutor-bridge.json') {
      const sameOrigin = [`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host) && (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin');
      if (!sameOrigin || !bridgeInfo()) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(bridgeInfo()));
    }
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
    if (rel.endsWith('/')) rel += 'index.html';
    const base = contentRoot && CONTENT_DIRS.includes(rel.split('/').filter(Boolean)[0]) ? contentRoot : root;
    const file = normalize(join(base, rel));
    if (!file.startsWith(base.endsWith(sep) ? base : base + sep) || HIDDEN.test(rel)) { res.writeHead(404); return res.end(); }
    let st;
    try { st = statSync(file); } catch {
      // The optional list of sections kept on this computer (app/course-loader.js): most folders have none, and an
      // empty answer keeps that from showing as a failed request.
      if (rel === '/courses/index.local.json') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache', ...policy() }); return res.end('{}'); }
      res.writeHead(404); return res.end('not found');
    }
    if (!st.isFile()) { res.writeHead(404); return res.end('not found'); }
    // A course's pictures (atlas/assets/, from course files: bridge/pack.mjs) are shown with <img>; opened on their own
    // they run nothing and load nothing (an SVG is a document), whatever a course file held.
    const asset = rel.startsWith('/atlas/assets/') ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox", 'x-content-type-options': 'nosniff' } : null;
    // A course's own files are read whole, so that what is checked (bridge/trust.mjs) is what is sent.
    const inside = relative(base, file).split(sep).join('/');
    let data = null;
    if (onContent && contentFolder(inside)) {
      try { data = readFileSync(file); } catch { res.writeHead(404); return res.end('not found'); }
      onContent(inside, data);
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': data ? data.length : st.size, 'cache-control': 'no-cache', ...policy(), ...asset });
    if (req.method === 'HEAD') return res.end();
    if (data) return res.end(data);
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

// The desktop app's ports: the one it used last time when it is still free (so the page keeps the same origin, and its
// localStorage), else a free one the system picks, never one in `avoid`.
export async function anyFree(server, { prefer = null, avoid = AVOID, tries = 30 } = {}) {
  if (prefer && !avoid.has(prefer)) {
    try { return await listen(server, prefer); } catch (e) { if (!['EADDRINUSE', 'EACCES'].includes(e.code)) throw e; }
  }
  for (let i = 0; i < tries; i++) {
    const p = await listen(server, 0);
    if (!avoid.has(p)) return p;
    await new Promise((r) => server.close(r));
  }
  throw new Error('no free port');
}

// `home` is the learner's folder (~/Adhyayan, or ADHY_HOME); `me: null` turns saving progress to disk off.
// Desktop options (electron/main.mjs): `packaged` (course content in <home>/library; the app ships no courses, they
// come from the course catalogue),
// `ports: { app, bridge, avoid }` (any free port, the app's last one first), `node` (how to run tools/adhy.mjs: the
// Electron binary with ELECTRON_RUN_AS_NODE), `opener` (Open folder), `csp` (send the Content-Security-Policy),
// `providers` (already made, after the login shell's PATH is in place), `version` (the app's version).
export async function start({ appPort, bridgePort = DEFAULT_PORT, providers, builds, changes, lessons, me, packs, files, home, content = null, log = console.log, packaged = false, ports = null, node = null, opener = defaultOpener, csp = false, version = '0', exposure = {}, ask = null, allowLocalHttp = process.env.ADHY_ALLOW_LOCAL_HTTP === '1', python, pythonKeyInPage = true } = {}) {
  const token = newToken();
  let bridgeUrl = null;
  const where = layout(home || adhyHome(), { packaged, content });
  log(`[content] courses in ${contentLine({ root: where.content, why: where.source })}`);
  // Python on this computer; `python: null` turns it off. Its key goes to the page over HTTP (npm start) or only to
  // the desktop app's own window (electron/main.mjs passes pythonKeyInPage: false).
  const py = python === undefined ? createPython({ home: where.home, code: where.code, root: where.content, packaged, log }) : python;
  // What has been shown that is not official, and whether programs may run after that. Only the desktop app can ask
  // (`ask`). `exposure`: remembered from earlier starts.
  const trust = createTrust({ root: where.content, home: where.home, trustContent: !packaged && process.env.ADHY_TRUST_CONTENT === '1', log, ...exposure });
  const consent = createConsent({ trust, ask, log });
  const app = staticServer({ onContent: trust.content, root: where.code, content: where.content, bridgeInfo: () => bridgeUrl && { url: bridgeUrl, token, ...(py && pythonKeyInPage ? { python: py.key } : {}) }, csp: csp ? ({ hashes }) => contentPolicy({ bridgeUrl, hashes }) : null });
  const port = ports ? await anyFree(app, { prefer: ports.app, avoid: ports.avoid }) : await firstFree(app, APP_PORT, appPort);
  const origins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  // tools/adhy.mjs runs from the code folder and reads and writes the content folder (ADHY_ROOT). For npm start both are
  // the repo and nothing is passed, exactly as before.
  const moved = packaged || node || where.content !== where.code;
  const spawnWith = moved ? { cli: [node?.execPath || process.execPath, join(where.code, 'tools', 'adhy.mjs')], env: { ...subscriptionEnv(), ...(node?.env || {}), ADHY_ROOT: where.content } } : {};
  const b = builds === undefined ? createBuilds({ root: where.content, log, ...spawnWith }) : builds;
  const ch = changes === undefined ? createChanges({ root: where.content, log, ...spawnWith }) : changes;
  const ls = lessons === undefined ? createLessons({ root: where.content, log, others: othersOf(b, ch), ...spawnWith }) : lessons;
  const mine = me === undefined ? createMe({ home: where.home, log, opener }) : me;
  // The Library (bridge/packs.mjs): the courses in the content folder, the course catalogue (Get and Update), a course
  // file from Settings → Advanced. The catalogue cache lives in <home>/cache.
  const shelf = packs === undefined ? createPacks({ root: where.content, code: where.code, home: where.home, log, allowLocalHttp, packaged, onForeign: trust.note }) : packs;
  // The learner's own files (bridge/files.mjs), beside their progress; `me: null` turns both off.
  const own = files === undefined ? (me === null ? null : createFiles({ home: where.home, log, opener })) : files;
  ls?.resume?.();
  const bridge = createBridge({ providers: providers || await defaultProviders({ cwd: where.tutor }), token, origins, log, builds: b, changes: ch, lessons: ls, me: mine, packs: shelf, files: own, python: py, consent });
  const bp = ports ? await anyFree(bridge, { prefer: ports.bridge, avoid: ports.avoid }) : await firstFree(bridge, bridgePort, null);
  bridgeUrl = `http://127.0.0.1:${bp}`;
  let stopping = null;
  // Stops everything this launch started: lesson writing, course builds and changes (their tools/adhy.mjs processes and
  // whatever those started), the timers that would resume them, and both servers. `graceMs`: how long running workers
  // get to finish before they are stopped (npm start keeps the minute it always gave; the desktop app passes less).
  const stop = ({ graceMs } = {}) => (stopping ||= (async () => {
    py?.close();
    bridge.closeAllConnections?.(); app.closeAllConnections?.();
    const closed = Promise.all([new Promise((r) => bridge.close(r)), new Promise((r) => app.close(r))]);
    await Promise.all([ls?.close?.(graceMs == null ? {} : { graceMs }), b?.close?.(graceMs == null ? {} : { graceMs }), ch?.close?.(graceMs == null ? {} : { graceMs })]);
    bridge.closeAllConnections?.(); app.closeAllConnections?.();
    await closed;
  })());
  return { url: `http://127.0.0.1:${port}/`, port, bridgeUrl, bridgePort: bp, bridge, app, stop, me: mine, files: own, packs: shelf, python: py, trust, consent, home: where.home, where, origins };
}

// One line when app/vendor is incomplete (sizes only, so it costs nothing at launch); null when it is complete.
export async function vendorNotice() {
  try {
    const { checkVendor } = await import('../tools/vendor.mjs');
    const r = checkVendor({ hash: false });
    if (r.complete) return null;
    const n = r.missing.length + r.bad.length;
    const py = [...r.missing, ...r.bad].some((f) => f.path.startsWith('pyodide'));
    return `${n} offline librar${n === 1 ? 'y is' : 'ies are'} missing from app/vendor${py ? ' (Python exercises need them)' : ''}: they load from the internet until you run  npm run vendor`;
  } catch (e) { return `could not check app/vendor: ${e.message}`; }
}

// npm start opens the app in the browser, unless --no-open is passed or CI is set.
export const shouldOpen = (argv = process.argv, env = process.env) => !argv.includes('--no-open') && !env.CI;


if (!process.versions.electron && process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : undefined; };
  const appPort = arg('--port') || (process.env.PORT ? +process.env.PORT : undefined);
  const contentAt = process.argv.indexOf('--content');
  let s;
  try {
    s = await start({ appPort, content: contentAt > 0 ? process.argv[contentAt + 1] : null, bridgePort: arg('--bridge-port') || (process.env.ADHY_BRIDGE_PORT ? +process.env.ADHY_BRIDGE_PORT : DEFAULT_PORT) });
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    console.error(`\n  Port ${appPort} is already in use. Adhyayan may already be running: open http://127.0.0.1:${appPort}/\n  (or start it on another port: npm start -- --port <number>).\n`);
    process.exit(1);
  }
  const h = await s.bridge.health().catch(() => null);
  const line = (id) => { const p = h?.providers?.[id]; return p?.connected ? `connected (${p.login}, ${p.version})` : `not connected: ${p?.reason || 'unknown'}`; };
  const vendor = await vendorNotice();
  console.log(`\n  Adhyayan   ${s.url}\n  Progress   saved in ${s.me ? s.me.paths.me : '(off)'} (and in the browser)\n  Courses    ${contentLine({ root: s.where.content, why: s.where.source })}\n  Tutor      bridge on ${s.bridgeUrl} (this launch only; the page picks up its token)\n             Claude: ${line('claude')}\n             Codex:  ${line('codex')}\n${vendor ? `\n  Note       ${vendor}\n` : ''}\n  Ctrl+C stops both.\n`);
  if (shouldOpen()) defaultOpener(s.url);
  const quit = async () => { await s.stop(); process.exit(0); };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}
