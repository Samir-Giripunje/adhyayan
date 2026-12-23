import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, mkdirSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { PROVIDERS, isolationViolation, assembleBridge, bridgeProblems, patchSchema, disagrees, validEffort, EFFORTS } from '../app/core/tutor.js';
import { TUTOR_SYSTEM, PATCH_SYSTEM, JUDGE_SYSTEM, doubtPrompt, followupPrompt, patchPrompt, judgePrompt } from './prompt.mjs';
import { judgeSchema, checkVerdicts } from '../app/core/tryit.js';
import { TutorError } from './env.mjs';
import { MeError } from './me.mjs';
import { PackError, PACK_LIMITS } from './pack.mjs';
import { filesRoute } from './files-route.mjs';
import { PythonError } from './python-home.mjs';

export const DEFAULT_PORT = 8765;
export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const TUTOR_HOME = fileURLToPath(new URL('../desk/tutor/', import.meta.url));
const MAX_BODY = 256 * 1024;
const MAX_CHANGE_BODY = 64 * 1024 * 1024;
const MAX_ME_BODY = 32 * 1024 * 1024;
// What each Library refusal answers with (bridge/pack.mjs PackError codes); anything else in a course file is 422.
const PACK_STATUS = { expired: 404, not_installed: 404, no_course: 404, not_in_catalog: 404, older: 409, topic_conflict: 409, working_copy: 409, too_large: 413, network: 502, offline: 502, bad_catalog: 502, bad_checksum: 502, not_https: 400, bad_url: 400, bad_course: 400, bad_list: 400, bad_index: 502 };
const THREAD = /^(claude|codex):([A-Za-z0-9-]{8,100})$/;
const MAX_ACTIVE = 3;

export function bridgeValidator() {
  const schema = JSON.parse(readFileSync(new URL('../topic-schema.json', import.meta.url), 'utf8'));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  ajv.addSchema(schema);
  return ajv.getSchema(`${schema.$id}#/$defs/block_bridge`);
}

export function newToken() {
  return randomBytes(24).toString('base64url');
}

// `cwd`: an empty folder the tutor runs in (desk/tutor in the content folder, bridge/paths.mjs).
export async function defaultProviders({ cwd = TUTOR_HOME } = {}) {
  mkdirSync(cwd, { recursive: true });
  const [{ claudeProvider }, { codexProvider }] = await Promise.all([import('./claude.mjs'), import('./codex.mjs')]);
  return { claude: claudeProvider({ cwd }), codex: codexProvider({ cwd }) };
}

export function createBridge({ providers, token, origins, version = '1', healthTtl = 60e3, now = Date.now, log = () => {}, builds = null, changes = null, lessons = null, me = null, packs = null, files = null, python = null, consent = null }) {
  const allowed = new Set(origins);
  const secret = Buffer.from(token);
  const validate = bridgeValidator();
  const quota = {};
  let cache = null;
  let pending = null;
  let active = 0;

  async function detectAll() {
    const out = {};
    await Promise.all(Object.entries(providers).map(async ([id, p]) => {
      try { out[id] = await p.detect(); } catch (e) { out[id] = { connected: false, reason: String(e.message || e).slice(0, 200), models: [] }; }
    }));
    return out;
  }

  async function health(force = false) {
    if (force || !cache || now() - cache.at > healthTtl) {
      pending ||= detectAll().then((v) => { cache = { at: now(), value: v }; pending = null; return v; }, (e) => { pending = null; throw e; });
      await pending;
    }
    const providersOut = {};
    for (const [id, h] of Object.entries(cache.value)) {
      const until = quota[id] && quota[id] > now() ? quota[id] : null;
      providersOut[id] = { ...h, hint: PROVIDERS[id]?.connect || null, quota: until ? { resetsAt: until } : null };
    }
    return { ok: true, version, providers: providersOut, checked: cache.at };
  }

  const authorized = (h) => {
    const m = /^Bearer\s+(\S+)$/.exec(h || '');
    if (!m) return false;
    const got = Buffer.from(m[1]);
    return got.length === secret.length && timingSafeEqual(got, secret);
  };

  function json(res, status, body, headers = {}) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  }

  function readBody(req, max = MAX_BODY) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => { size += c.length; if (size > max) { reject(new TutorError('too_large', 'request too large')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new TutorError('bad_json', 'the body is not JSON')); } });
      req.on('error', reject);
    });
  }

  // A request body as bytes (a course file), at most `max`.
  function readRaw(req, max) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => { size += c.length; if (size > max) { reject(new PackError('too_large', `the file is larger than ${Math.round(max / 1048576)} MB`)); req.destroy(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }

  // The Library (bridge/packs.mjs): installed courses, the course catalogue (Get, Update, problem lists), a course file
  // from Settings → Advanced with a preview first, remove. Every path on disk is fixed by the service; requests carry
  // course and list ids, staged ids and the catalogue's web address only.
  async function library(req, res, url, cors) {
    const p = url.pathname;
    try {
      if (req.method === 'GET') {
        if (p === '/library') return json(res, 200, packs.list(), cors);
        if (p === '/library/staged') return json(res, 200, packs.preview(url.searchParams.get('id')), cors);
        return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
      }
      if (req.method !== 'POST') return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
      if (p === '/library/import') return json(res, 200, await packs.stageBytes(await readRaw(req, PACK_LIMITS.maxPack), 'file'), cors);
      const b = await readBody(req);
      const str = (x) => (typeof x === 'string' ? x : '');
      if (p === '/library/catalog') return json(res, 200, await packs.catalog(str(b.url), { force: b.force === true }), cors);
      if (p === '/library/get') return json(res, 200, await packs.get(str(b.course), str(b.url)), cors);
      if (p === '/library/list') return json(res, 200, await packs.getList(str(b.list), str(b.url)), cors);
      if (p === '/library/apply') return json(res, 200, packs.apply(str(b.id), { force: b.force === true }), cors);
      if (p === '/library/cancel') return json(res, 200, packs.cancel(str(b.id)), cors);
      if (p === '/library/remove') return json(res, 200, packs.remove(str(b.course)), cors);
      return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
    } catch (e) {
      if (!(e instanceof PackError)) throw e;
      if (!res.headersSent) return json(res, PACK_STATUS[e.code] || 422, { code: e.code, error: e.message, details: e.details || [] }, cors);
      return res.end();
    }
  }

  // Python on this computer (bridge/python-run.mjs). On top of the bridge's token, Origin and Host checks every call
  // carries a second key: the desktop app hands it only to its own window (never over HTTP), so no other website,
  // program or account that can reach 127.0.0.1 can start a program. A course must be one from the app's own
  // catalogue (python.official): everything else runs in the browser's Python. After the app has shown anything that is
  // not official, starting or feeding a program also waits for the learner's yes (bridge/consent.mjs).
  const closed = { code: 'closed_by_you', error: 'Python on this computer stays closed, as you chose' };
  const mayRun = async () => !consent || consent.allow();
  const pythonAllowed = (req) => {
    const got = Buffer.from(String(req.headers['x-adhy-python'] || ''));
    const want = Buffer.from(python.key);
    return got.length === want.length && timingSafeEqual(got, want);
  };

  async function pythonRoute(req, res, url, cors) {
    if (!python) return json(res, 404, { code: 'no_python', error: 'Python on this computer is not available here' }, cors);
    if (!pythonAllowed(req)) return json(res, 403, { code: 'python_key', error: 'only the app itself may run Python on this computer' }, cors);
    const p = url.pathname.slice('/py/'.length);
    const offered = (course) => python.enabled && typeof course === 'string' && python.official(course);
    if (req.method === 'GET' && p === 'state') {
      const course = url.searchParams.get('course');
      if (!offered(course)) return json(res, 200, { kind: 'none', reason: python.enabled ? 'course' : 'system' }, cors);
      if (consent?.refused() && consent.needed()) return json(res, 200, { kind: 'none', reason: 'closed_by_you' }, cors);
      return json(res, 200, { kind: 'real', ...python.home.state(), ...(python.home.ready() && python.home.state().state === 'idle' ? { state: 'ready' } : {}) }, cors);
    }
    if (req.method !== 'POST') return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
    const b = await readBody(req);
    if (['send', 'stop', 'more', 'close'].includes(p)) {
      const h = python.service.get(String(b.id || ''));
      if (!h) return json(res, 200, { ok: false }, cors);
      // a line typed into a program that is running is code at >>>: the same yes; a no ends it
      if (p === 'send' && !(await mayRun())) { h.stop(); h.close?.(); return json(res, 403, closed, cors); }
      if (p === 'send') h.send(String(b.text ?? '').slice(0, 20000));
      else if (p === 'more') h.more();
      else if (p === 'close') h.close?.();
      else h.stop();
      return json(res, 200, { ok: true }, cors);
    }
    if (!['prepare', 'run', 'check', 'prompt'].includes(p)) return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
    if (!offered(b.course)) return json(res, 403, { code: 'python_course', error: 'this course runs in the browser’s Python' }, cors);
    if (p === 'prepare') {
      python.home.prepare().catch(() => {});
      return json(res, 202, python.home.state(), cors);
    }
    if (!(await mayRun())) return json(res, 403, closed, cors);
    if (res.destroyed) return; // the page left while the question was up: nothing is started
    if (p === 'check') {
      try { return json(res, 200, await python.service.check(b), cors); } catch (e) {
        if (!(e instanceof PythonError)) throw e;
        return json(res, e.code === 'bad_request' ? 400 : 503, { code: e.code, error: e.message }, cors);
      }
    }
    // run and prompt: one stream of events; the page going away ends the program
    res.writeHead(200, { ...cors, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    const send = (event, data) => { if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
    let handle = null, gone = false;
    res.on('close', () => { gone = true; if (!res.writableFinished) handle?.end(); });
    const emit = (events) => { send('events', events); if (events.some((e) => e.type === 'end')) res.end(); };
    try {
      handle = p === 'run' ? await python.service.run(b, emit) : await python.service.prompt(emit);
      if (gone) handle.end();
      else send('id', { id: handle.id });
    } catch (e) {
      log(`[python] ${p} failed: ${e.message}`);
      const message = e instanceof PythonError ? `${e.message}.` : 'Python could not run on this computer.';
      emit([{ type: 'end', how: 'broken', why: null, exit: false, error: { type: 'HarnessError', message }, ran: [], lines: 0, seconds: 0, message }]);
    }
  }

  async function gate(body, providerId, cors) {
    const why = isolationViolation(body) || isolationViolation(body.packet);
    if (why) return [403, { code: 'exam_isolation', error: `Refused: ${why}. Nothing reaches the tutor while a test is open.` }];
    if (!body.packet || typeof body.packet !== 'object') return [400, { code: 'bad_request', error: 'missing context packet' }];
    if (!providers[providerId]) return [400, { code: 'bad_request', error: `unknown provider “${providerId}”` }];
    if (body.effort != null && !validEffort(providerId, body.effort)) return [400, { code: 'bad_effort', error: `${PROVIDERS[providerId].label} takes effort ${EFFORTS[providerId].join(', ')}, not “${body.effort}”` }];
    const h = (await health()).providers[providerId];
    if (!h.connected) return [503, { code: 'not_connected', provider: providerId, error: `${PROVIDERS[providerId].product} is not connected`, hint: h.hint }];
    if (h.quota) return [429, { code: 'quota', provider: providerId, resetsAt: h.quota.resetsAt, error: `${PROVIDERS[providerId].label} usage limit reached` }];
    if (active >= MAX_ACTIVE) return [429, { code: 'busy', error: 'the tutor is already answering several doubts' }];
    return null;
  }

  function errorOf(e, providerId) {
    const err = e instanceof TutorError ? e : new TutorError('failed', String(e?.message || e));
    if (err.code === 'quota') quota[providerId] = err.resetsAt || now() + 30 * 60e3;
    if (err.code === 'auth' && cache) cache.at = 0;
    return { code: err.code, error: err.message, provider: providerId, ...(err.resetsAt ? { resetsAt: err.resetsAt } : {}) };
  }

  async function stream(req, res, cors, providerId, call, meta) {
    res.writeHead(200, { ...cors, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    const send = (event, data) => { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
    const ac = new AbortController();
    res.on('close', () => { if (!res.writableFinished) ac.abort(); });
    send('start', { provider: providerId, ...meta });
    active++;
    try {
      const r = await call(ac.signal, (text) => send('delta', { text }));
      const thread = r.session ? `${providerId}:${r.session}` : null;
      log(`[tutor] ${meta.kind} ${providerId} ${r.model || ''} effort ${meta.effort || 'model default'} ${(r.latency_ms / 1000).toFixed(1)}s in ${r.usage?.input ?? '?'}+${r.usage?.cache_read ?? 0} cached out ${r.usage?.output ?? '?'}`);
      send('done', { text: r.text, thread, provider: providerId, model: r.model, effort: meta.effort || null, usage: r.usage, latency_ms: r.latency_ms, ttft_ms: r.ttft_ms, disagrees: disagrees(r.text) });
    } catch (e) {
      const err = errorOf(e, providerId);
      if (err.code !== 'aborted') log(`[tutor] ${meta.kind} ${providerId} effort ${meta.effort || 'model default'} failed: ${err.code} ${err.error}`);
      send('error', err);
    } finally {
      active--;
      res.end();
    }
  }

  async function route(req, res, cors) {
    const url = new URL(req.url, 'http://bridge');
    if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, await health(url.searchParams.has('refresh')), cors);
    if (url.pathname === '/files' || url.pathname.startsWith('/files/')) return filesRoute({ files, req, res, url, cors, json, readBody });
    if (url.pathname === '/me' || url.pathname.startsWith('/me/')) {
      // The learner's own files (bridge/me.mjs). Every path is fixed here: nothing in a request names a file.
      // Without a store a GET answers null (like /lessons), so the page simply keeps progress in the browser.
      if (!me) return req.method === 'GET' ? json(res, 200, null, cors) : json(res, 404, { code: 'not_found', error: 'saving progress on this computer is not available here' }, cors);
      const send = (r) => json(res, r.status, r.body, cors);
      try {
        if (req.method === 'GET' && url.pathname === '/me') return json(res, 200, me.info(), cors);
        if (req.method === 'GET' && url.pathname === '/me/progress') return json(res, 200, me.snapshot(), cors);
        if (req.method !== 'POST') return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
        if (url.pathname === '/me/progress') return send(me.write(await readBody(req, MAX_ME_BODY)));
        if (url.pathname === '/me/progress/migrate') return send(me.migrate(await readBody(req, MAX_ME_BODY)));
        if (url.pathname === '/me/progress/replace') return send(me.replace(await readBody(req, MAX_ME_BODY)));
        if (url.pathname === '/me/open') return send(me.open(await readBody(req)));
      } catch (e) {
        if (e instanceof MeError) return json(res, e.status, { code: e.code, error: e.message }, cors);
        throw e;
      }
      return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
    }
    if (url.pathname.startsWith('/py/')) return pythonRoute(req, res, url, cors);
    if (url.pathname === '/library' || url.pathname.startsWith('/library/')) {
      if (!packs) return (req.method === 'GET' && url.pathname === '/library') || (req.method === 'POST' && url.pathname === '/library/catalog') ? json(res, 200, null, cors) : json(res, 404, { code: 'not_found', error: 'the course library is not available here' }, cors);
      return library(req, res, url, cors);
    }
    if (url.pathname === '/build' || url.pathname === '/build/cancel') {
      if (!builds) return json(res, 404, { code: 'not_found', error: 'course building is not available here' }, cors);
      if (req.method === 'GET' && url.pathname === '/build') return json(res, 200, builds.status(), cors);
      if (req.method !== 'POST') return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
      if (url.pathname === '/build/cancel') return json(res, 200, builds.cancel(), cors);
      const b = await readBody(req);
      const r = builds.start({ goal: b.goal, id: b.id, provider: ['claude', 'codex'].includes(b.provider) ? b.provider : 'claude', efforts: b.efforts && typeof b.efforts === 'object' ? b.efforts : {} });
      return json(res, r.error || 202, r.body, cors);
    }
    if (url.pathname === '/lessons') {
      if (!lessons) return req.method === 'GET' ? json(res, 200, null, cors) : json(res, 404, { code: 'not_found', error: 'writing lessons is not available here' }, cors);
      if (req.method === 'GET') return json(res, 200, lessons.status(url.searchParams.get('course')), cors);
      if (req.method !== 'POST') return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
      const b = await readBody(req);
      const r = await lessons.start({ course: typeof b.course === 'string' ? b.course : '', topics: Array.isArray(b.topics) ? b.topics.filter((t) => typeof t === 'string').slice(0, 200) : [], unit: typeof b.unit === 'string' ? b.unit : null, section: typeof b.section === 'string' ? b.section : null, retry: b.retry === true, provider: ['claude', 'codex'].includes(b.provider) ? b.provider : 'claude', model: typeof b.model === 'string' && b.model ? b.model : null, efforts: b.efforts && typeof b.efforts === 'object' ? b.efforts : {} });
      return json(res, r.error || 202, r.body, cors);
    }
    if (url.pathname === '/change' || url.pathname === '/change/apply' || url.pathname === '/change/cancel') {
      if (!changes) return req.method === 'GET' ? json(res, 200, null, cors) : json(res, 404, { code: 'not_found', error: 'changing a course is not available here' }, cors);
      if (req.method === 'GET' && url.pathname === '/change') return json(res, 200, changes.status(url.searchParams.get('course')), cors);
      if (req.method !== 'POST') return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
      const b = await readBody(req, url.pathname === '/change' ? MAX_CHANGE_BODY : MAX_BODY);
      const course = typeof b.course === 'string' ? b.course : '';
      if (url.pathname === '/change/apply') { const r = changes.apply({ course }); return json(res, r.error || 202, r.body, cors); }
      if (url.pathname === '/change/cancel') return json(res, 200, changes.cancel({ course }).body, cors);
      const provider = ['claude', 'codex'].includes(b.provider) ? b.provider : 'claude';
      const files = Array.isArray(b.files) ? b.files.filter((f) => f && typeof f.data === 'string').map((f) => ({ name: String(f.name || 'file'), type: String(f.type || ''), data: f.data })) : [];
      const r = changes.start({ course, text: String(b.text || ''), files, provider, model: typeof b.model === 'string' && b.model ? b.model : null, effort: typeof b.effort === 'string' ? b.effort : null, efforts: b.efforts && typeof b.efforts === 'object' ? b.efforts : {} });
      return json(res, r.error || 202, r.body, cors);
    }
    if (req.method !== 'POST') return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
    const body = await readBody(req);
    const follow = /^\/doubt\/([^/]+)\/followup$/.exec(url.pathname);
    if (url.pathname === '/doubt' || follow) {
      let providerId = body.provider;
      let session = null;
      if (follow) {
        const m = THREAD.exec(decodeURIComponent(follow[1]));
        if (!m) return json(res, 400, { code: 'bad_thread', error: 'unknown thread id' }, cors);
        if (body.provider && body.provider !== m[1]) return json(res, 409, { code: 'provider_mismatch', error: `this thread belongs to ${PROVIDERS[m[1]].label}; start a new doubt to ask ${PROVIDERS[body.provider]?.label || body.provider}` }, cors);
        [, providerId, session] = m;
      }
      const question = String(body.question || '').trim();
      if (!question && !(body.packet?.selection) ) return json(res, 400, { code: 'bad_request', error: 'empty doubt' }, cors);
      const blocked = await gate(body, providerId, cors);
      if (blocked) return json(res, blocked[0], blocked[1], cors);
      const p = providers[providerId];
      const prompt = follow ? followupPrompt(question, body.packet) : doubtPrompt(body.packet, question, Array.isArray(body.history) ? body.history.slice(-6) : []);
      return stream(req, res, cors, providerId, (signal, onDelta) => p.run({ system: TUTOR_SYSTEM, prompt, model: body.model || null, effort: body.effort || null, resume: session, signal, onDelta }), { kind: follow ? 'followup' : 'doubt', model: body.model || null, effort: body.effort || null });
    }
    if (url.pathname === '/judge') {
      // Checks a hands-on task's written or design answer against its rubric, through the learner's chosen provider,
      // model and effort. Every verdict's quote is verified verbatim in the answer (else it becomes "uncertain").
      // Refused, like a doubt, while a test or check is open. task.followup: also one follow-up question (screen lessons).
      const providerId = body.provider;
      const blocked = await gate(body, providerId, cors);
      if (blocked) return json(res, blocked[0], blocked[1], cors);
      const task = body.task;
      const response = typeof body.response === 'string' ? body.response : '';
      const rubric = Array.isArray(task?.rubric) ? task.rubric.filter((c) => c && typeof c.id === 'string' && typeof c.text === 'string').slice(0, 6) : [];
      if (!['written', 'design'].includes(task?.format) || rubric.length < 3 || !response.trim()) return json(res, 400, { code: 'bad_request', error: 'a check needs a written or design task, its rubric (3–6 points) and an answer' }, cors);
      if (response.length > 20000) return json(res, 400, { code: 'too_large', error: 'the answer is too long to check' }, cors);
      const p = providers[providerId];
      const ac = new AbortController();
      res.on('close', () => { if (!res.writableFinished) ac.abort(); });
      active++;
      try {
        const followup = task.followup === true;
        const r = await p.run({ system: JUDGE_SYSTEM, prompt: judgePrompt(body.packet, { ...task, rubric, followup }, response), model: body.model || null, effort: body.effort || null, schema: judgeSchema(rubric.map((c) => c.id), { followup }), signal: ac.signal });
        const checked = checkVerdicts(rubric, response, followup ? r.structured : { ...r.structured, followup: undefined });
        log(`[tutor] judge ${providerId} ${r.model || ''} effort ${body.effort || 'model default'} ${(r.latency_ms / 1000).toFixed(1)}s ${checked.verdicts.map((v) => v.verdict[0]).join('')}${checked.downgraded ? ` (${checked.downgraded} downgraded)` : ''}`);
        return json(res, 200, { ...checked, provider: providerId, model: r.model || body.model || null, effort: body.effort || null, usage: r.usage, latency_ms: r.latency_ms }, cors);
      } catch (e) {
        const err = errorOf(e, providerId);
        return json(res, err.code === 'quota' ? 429 : 502, err, cors);
      } finally {
        active--;
      }
    }
    if (url.pathname === '/bridge-patch') {
      const providerId = body.provider;
      const blocked = await gate(body, providerId, cors);
      if (blocked) return json(res, blocked[0], blocked[1], cors);
      if (!body.doubt?.id || !body.anchor || !Number.isInteger(body.n) || body.n < 1) return json(res, 400, { code: 'bad_request', error: 'a patch needs the doubt, its anchor and a bridge number' }, cors);
      const kcIds = (body.packet.kcs || []).map((k) => k.id).filter((k) => /^kc-[a-z0-9-]+$/.test(k));
      if (!kcIds.length) return json(res, 422, { code: 'invalid', problems: ['this spot has no knowledge components to check against'] }, cors);
      const p = providers[providerId];
      const ac = new AbortController();
      res.on('close', () => { if (!res.writableFinished) ac.abort(); });
      active++;
      try {
        const r = await p.run({ system: PATCH_SYSTEM, prompt: patchPrompt(body.packet, body.doubt), model: body.model || null, effort: body.effort || null, schema: patchSchema(kcIds), signal: ac.signal });
        const meta = { usage: r.usage, latency_ms: r.latency_ms, model: r.model, provider: providerId };
        const problems = bridgeProblems(r.structured, kcIds);
        if (problems.length) { log(`[tutor] patch ${providerId} effort ${body.effort || 'model default'} invalid: ${problems.join('; ')}`); return json(res, 422, { code: 'invalid', problems, ...meta }, cors); }
        const block = assembleBridge({ out: r.structured, anchor: body.anchor, doubt: body.doubt.id, n: body.n, agent: `${PROVIDERS[providerId].label} ${r.model || ''} via local bridge`.replace(/\s+/g, ' '), created: new Date(now()).toISOString() });
        if (!validate(block)) {
          const errs = validate.errors.map((e) => `${e.instancePath || '/'} ${e.message}`);
          log(`[tutor] patch ${providerId} schema-invalid: ${errs.join('; ')}`);
          return json(res, 422, { code: 'invalid', problems: errs, ...meta }, cors);
        }
        log(`[tutor] patch ${providerId} ${r.model || ''} effort ${body.effort || 'model default'} ${(r.latency_ms / 1000).toFixed(1)}s out ${r.usage?.output ?? '?'}`);
        return json(res, 200, { block, ...meta, effort: body.effort || null }, cors);
      } catch (e) {
        const err = errorOf(e, providerId);
        return json(res, err.code === 'quota' ? 429 : 502, err, cors);
      } finally {
        active--;
      }
    }
    return json(res, 404, { code: 'not_found', error: 'not found' }, cors);
  }

  const server = createServer(async (req, res) => {
    const port = server.address()?.port;
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return json(res, 403, { code: 'host', error: 'host not allowed' });
    const origin = req.headers.origin;
    if (!origin || !allowed.has(origin)) return json(res, 403, { code: 'origin', error: 'origin not allowed' });
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'authorization, content-type, x-adhy-python', 'access-control-max-age': '600', vary: 'origin' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (!authorized(req.headers.authorization)) return json(res, 401, { code: 'auth', error: 'missing or wrong bridge token' }, cors);
    try { await route(req, res, cors); } catch (e) {
      if (!res.headersSent) json(res, e instanceof TutorError && ['bad_json', 'too_large'].includes(e.code) ? 400 : 500, { code: e.code || 'error', error: String(e.message || e) }, cors);
      else res.end();
    }
  });
  server.health = health;
  return server;
}

export function listen(server, port, host = '127.0.0.1') {
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => { server.off('error', reject); resolve(server.address().port); }); });
}

if (!process.versions.electron && process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const origin = arg('--origin');
  if (!origin) { console.error('usage: node bridge/server.mjs --origin http://127.0.0.1:<app port> [--port 8765]   (npm start runs both for you)'); process.exit(2); }
  const token = process.env.ADHY_BRIDGE_TOKEN || newToken();
  const { createBuilds } = await import('./build.mjs');
  const { createChanges } = await import('./change.mjs');
  const { createLessons, othersOf } = await import('./lessons.mjs');
  const builds = createBuilds({ root: ROOT, log: console.log });
  const changes = createChanges({ root: ROOT, log: console.log });
  const lessons = createLessons({ root: ROOT, log: console.log, others: othersOf(builds, changes) });
  lessons.resume();
  const { createMe } = await import('./me.mjs');
  const { adhyHome } = await import('./paths.mjs');
  const me = createMe({ home: adhyHome(), log: console.log });
  const { createFiles } = await import('./files.mjs');
  const { defaultOpener } = await import('./me.mjs');
  const files = createFiles({ home: adhyHome(), opener: defaultOpener });
  const server = createBridge({ providers: await defaultProviders(), token, origins: [origin, origin.replace('127.0.0.1', 'localhost')], log: console.log, builds, changes, lessons, me, files });
  const port = await listen(server, +arg('--port', process.env.ADHY_BRIDGE_PORT || DEFAULT_PORT));
  console.log(`tutor bridge on http://127.0.0.1:${port} for ${origin}\ntoken: ${token}`);
}
