// The learner's files on disk (bridge/me.mjs) and their endpoints on the bridge (/me…): atomic writes, merge by id,
// stale writes, daily backups, the first upload with the browser's original copy, replace, and the security model
// (token, Origin and Host on every endpoint; nothing in a request names a file). Every test uses a temp ADHY_HOME.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, existsSync, appendFileSync, utimesSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { createMe, DAILY_KEEP } from '../../bridge/me.mjs';
import { adhyHome, layout } from '../../bridge/paths.mjs';
import { createBridge, listen } from '../../bridge/server.mjs';

const ev = (id, ts, dev = 'dev-a', seq = 0, extra = {}) => ({ v: 1, id, dev, seq, ts, day: '2026-11-21', type: 'quiz', ...extra });
const tmpHome = () => mkdtempSync(join(tmpdir(), 'adhy-me-'));
const progress = (events, over = {}) => ({ format: 'adhy.progress/1', device: 'dev-a', seq: events.length, created: 1000, events, cards: {}, notes: {}, drafts: {}, settings: { theme: 'dark' }, ...over });
const DAY = 86400e3;

test('paths: ADHY_HOME wins; under node --test the real ~/Adhyayan is refused; content still lives in the repo', () => {
  assert.equal(adhyHome({ ADHY_HOME: '/tmp/x' }), '/tmp/x');
  assert.equal(adhyHome({}), join(homedir(), 'Adhyayan'));
  assert.throws(() => adhyHome({ NODE_TEST_CONTEXT: 'child-v8' }), /tests must set ADHY_HOME/);
  assert.ok(process.env.NODE_TEST_CONTEXT, 'this runs under node --test');
  const L = layout('/tmp/h');
  assert.equal(L.me, '/tmp/h/me');
  assert.equal(L.progress, '/tmp/h/me/progress.json');
  assert.equal(L.events, '/tmp/h/me/events');
  assert.equal(L.backups, '/tmp/h/me/backups');
  assert.ok(existsSync(join(L.courses, 'index.json')), 'courses/ is still read from the repo');
});

test('store: events append to events/<device>.jsonl, progress.json commits revisions; a fresh store reads back what was written', () => {
  const home = tmpHome();
  const me = createMe({ home });
  assert.equal(me.snapshot().empty, true);
  assert.equal(existsSync(join(home, 'me')), false, 'nothing is created until something is saved');
  const r1 = me.write({ device: 'dev-a', base: 0, events: [ev('a', 1), ev('b', 2)] });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.added, 2);
  const r2 = me.write({ device: 'dev-a', base: 0, events: [ev('b', 2), ev('c', 3)], state: { settings: { theme: 'light' }, notes: { n: { text: 'hi', t: 4 } }, updated: 77 } });
  assert.equal(r2.body.added, 1, 'b was already saved: merged by id');
  assert.equal(r2.body.srev, 1);
  const lines = readFileSync(join(home, 'me', 'events', 'dev-a.jsonl'), 'utf8').trim().split('\n');
  assert.deepEqual(lines.map((l) => JSON.parse(l).id), ['a', 'b', 'c']);
  const meta = JSON.parse(readFileSync(join(home, 'me', 'progress.json'), 'utf8'));
  assert.equal(meta.format, 'adhy.me/1');
  assert.equal(meta.rev, 2);
  assert.deepEqual(meta.logs['dev-a'].events, 3);
  assert.equal(meta.updated, 77);
  const again = createMe({ home }).snapshot();
  assert.deepEqual(again.events.map((e) => e.id), ['a', 'b', 'c']);
  assert.deepEqual(again.settings, { theme: 'light' });
  assert.equal(again.notes.n.text, 'hi');
  assert.equal(again.empty, false);
  assert.ok(!readdirSync(join(home, 'me')).some((n) => n.endsWith('.tmp')), 'no temp file is left behind');
});

test('store: a torn append (a crash after the append, before progress.json) is cut off on the next write; nothing past the commit is read', () => {
  const home = tmpHome();
  const me = createMe({ home });
  me.write({ device: 'dev-a', base: 0, events: [ev('a', 1)] });
  appendFileSync(join(home, 'me', 'events', 'dev-a.jsonl'), '{"id":"half","ts":');
  assert.deepEqual(me.snapshot().events.map((e) => e.id), ['a'], 'the uncommitted tail is ignored');
  me.write({ device: 'dev-a', base: 0, events: [ev('b', 2)] });
  const text = readFileSync(join(home, 'me', 'events', 'dev-a.jsonl'), 'utf8');
  assert.doesNotMatch(text, /half/);
  assert.deepEqual(createMe({ home }).snapshot().events.map((e) => e.id), ['a', 'b']);
});

test('store: two devices write their own logs; the snapshot merges them by time, each in its own order', () => {
  const home = tmpHome();
  const me = createMe({ home });
  me.write({ device: 'dev-a', base: 0, events: [ev('a1', 1), ev('a2', 5)] });
  me.write({ device: 'dev-b', base: 0, events: [ev('b1', 3, 'dev-b')] });
  assert.deepEqual(readdirSync(join(home, 'me', 'events')).sort(), ['dev-a.jsonl', 'dev-b.jsonl']);
  assert.deepEqual(me.snapshot().events.map((e) => e.id), ['a1', 'b1', 'a2']);
});

test('stale writes: fields written against an old revision are refused with the current copy; events in the same write are still kept', () => {
  const me = createMe({ home: tmpHome() });
  const t1 = me.write({ device: 'dev-a', base: 0, events: [ev('a', 1)], state: { settings: { theme: 'dark' } } });
  assert.equal(t1.body.srev, 1);
  const t2 = me.write({ device: 'dev-b', base: 1, events: [], state: { settings: { theme: 'light' } } });
  assert.equal(t2.status, 200);
  const stale = me.write({ device: 'dev-a', base: 1, events: [ev('b', 2)], state: { settings: { theme: 'sepia' } } });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'stale');
  assert.deepEqual(stale.body.snapshot.settings, { theme: 'light' }, 'the newer write stands');
  assert.deepEqual(stale.body.snapshot.events.map((e) => e.id), ['a', 'b'], 'the event was not lost');
  // An events-only write from a tab that is behind tells it the current fields.
  const behind = me.write({ device: 'dev-a', base: 1, events: [ev('c', 3)] });
  assert.equal(behind.status, 200);
  assert.deepEqual(behind.body.fields.settings, { theme: 'light' });
  const current = me.write({ device: 'dev-a', base: 2, events: [ev('d', 4)] });
  assert.equal(current.body.fields, undefined, 'nothing to tell a tab that is up to date');
});

test('daily backups: before the first write of a day, a copy of the store; the last 14 days are kept; each is a file Restore reads', () => {
  const home = tmpHome();
  let t = new Date(2026, 10, 1, 12).getTime();
  const me = createMe({ home, now: () => t });
  me.write({ device: 'dev-a', base: 0, events: [ev('first', 1)] });
  assert.deepEqual(readdirSync(join(home, 'me', 'backups')), [], 'nothing to back up before the first write');
  me.write({ device: 'dev-a', base: 0, events: [ev('second', 2)] });
  me.write({ device: 'dev-a', base: 0, events: [ev('third', 3)] });
  const day1 = JSON.parse(readFileSync(join(home, 'me', 'backups', 'progress-2026-11-01.json'), 'utf8'));
  assert.equal(day1.format, 'adhy.progress/1');
  assert.deepEqual(day1.events.map((e) => e.id), ['first'], 'the copy is taken once a day, before that day\'s first change');
  for (let d = 1; d <= 20; d++) { t += DAY; me.write({ device: 'dev-a', base: 0, events: [ev(`d${d}`, 10 + d)] }); }
  const files = readdirSync(join(home, 'me', 'backups')).filter((n) => n.startsWith('progress-')).sort();
  assert.equal(files.length, DAILY_KEEP);
  assert.equal(files.at(-1), 'progress-2026-11-21.json');
  assert.equal(files[0], 'progress-2026-11-08.json');
});

test('first upload (migration): the browser copy goes in whole, its original is kept byte for byte, and it happens once', () => {
  const home = tmpHome();
  const me = createMe({ home, now: () => new Date(2026, 10, 21, 9, 5, 7).getTime() });
  const p = progress([ev('a', 1), ev('b', 2, 'dev-old')], { notes: { n: { text: 'note', t: 3 } }, updated: 42 });
  const raw = `${JSON.stringify(p)}  `;
  const r = me.migrate({ device: 'dev-a', progress: p, original: { 'adhy.progress.v1': raw, 'strata.progress.v1': '{"format":"strata.progress/1"}', '../../escape': 'x' } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.backups, ['browser-copy-2026-11-21T09-05-07.json', 'browser-copy-2026-11-21T09-05-07-strata.json']);
  assert.equal(readFileSync(join(home, 'me', 'backups', r.body.backups[0]), 'utf8'), raw, 'byte for byte');
  assert.ok(!existsSync(join(home, 'escape')) && readdirSync(join(home, 'me', 'backups')).length === 2, 'an unknown key never becomes a file');
  const snap = me.snapshot();
  assert.deepEqual(snap.events.map((e) => e.id), ['a', 'b']);
  assert.equal(snap.notes.n.text, 'note');
  assert.deepEqual(snap.settings, { theme: 'dark' });
  const twice = me.migrate({ device: 'dev-a', progress: progress([ev('z', 9)]), original: { 'adhy.progress.v1': '{}' } });
  assert.equal(twice.status, 409);
  assert.equal(twice.body.code, 'not_empty');
  assert.deepEqual(twice.body.snapshot.events.map((e) => e.id), ['a', 'b'], 'the second tab gets the saved copy to merge with');
});

test('replace (Restore from a file, Start over): a copy goes to backups first, a new epoch, old tabs are told', () => {
  const home = tmpHome();
  const me = createMe({ home });
  const first = me.write({ device: 'dev-a', base: 0, events: [ev('a', 1)] });
  me.write({ device: 'dev-b', base: 0, events: [ev('b', 2, 'dev-b')] });
  const r = me.replace({ device: 'dev-c', progress: progress([ev('n', 5, 'dev-c')]), reason: 'restore' });
  assert.equal(r.status, 200);
  assert.notEqual(r.body.epoch, first.body.epoch);
  assert.match(r.body.backup, /^before-restore-.*\.json$/);
  assert.deepEqual(JSON.parse(readFileSync(join(home, 'me', 'backups', r.body.backup), 'utf8')).events.map((e) => e.id), ['a', 'b']);
  assert.deepEqual(readdirSync(join(home, 'me', 'events')), ['dev-c.jsonl']);
  assert.deepEqual(me.snapshot().events.map((e) => e.id), ['n']);
  const old = me.write({ device: 'dev-a', base: 0, epoch: first.body.epoch, events: [ev('late', 9)] });
  assert.equal(old.status, 409);
  assert.equal(old.body.code, 'replaced');
  assert.deepEqual(me.snapshot().events.map((e) => e.id), ['n'], 'a page from before the replace cannot write into the new store');
  assert.throws(() => me.replace({ device: 'dev-c', progress: progress([]), reason: '../../x' }), /reason must be/);
});

test('bad input is refused before anything is written: device names, event ids, field shapes', () => {
  const home = tmpHome();
  const me = createMe({ home });
  for (const device of ['../evil', 'a/b', '..', '', 'x'.repeat(65), 'dev a', null, '.hidden']) assert.throws(() => me.write({ device, events: [] }), (e) => e.status === 400 && e.code === 'bad_device', String(device));
  assert.throws(() => me.write({ device: 'dev-a', events: [{ id: '../x' }] }), (e) => e.code === 'bad_events');
  assert.throws(() => me.write({ device: 'dev-a', events: [{ nope: 1 }] }), (e) => e.code === 'bad_events');
  assert.throws(() => me.write({ device: 'dev-a', events: 'x' }), (e) => e.code === 'bad_events');
  assert.throws(() => me.write({ device: 'dev-a', events: [], state: { settings: [] } }), (e) => e.code === 'bad_state');
  assert.throws(() => me.open({ what: '../../etc' }), (e) => e.code === 'bad_place');
  assert.throws(() => me.open({ what: 'constructor' }), (e) => e.code === 'bad_place');
  assert.equal(existsSync(join(home, 'me')), false);
});

test('a damaged progress.json is reported, never overwritten', () => {
  const home = tmpHome();
  const me = createMe({ home });
  me.write({ device: 'dev-a', base: 0, events: [ev('a', 1)] });
  writeFileSync(join(home, 'me', 'progress.json'), '{ not json');
  assert.throws(() => me.snapshot(), (e) => e.code === 'damaged' && /backups/.test(e.message));
  assert.throws(() => me.write({ device: 'dev-a', base: 0, events: [ev('b', 2)] }), (e) => e.code === 'damaged');
  assert.equal(readFileSync(join(home, 'me', 'progress.json'), 'utf8'), '{ not json');
});

test('the write lock: released after each write; an abandoned lock (over 10 s old) is taken over; a live one makes a writer wait, then give up', () => {
  const home = tmpHome();
  const me = createMe({ home, lockWaitMs: 60 });
  me.write({ device: 'dev-a', base: 0, events: [ev('a', 1)] });
  const lock = join(home, 'me', '.lock');
  assert.equal(existsSync(lock), false, 'released');
  writeFileSync(lock, '');
  assert.throws(() => me.write({ device: 'dev-a', base: 0, events: [ev('b', 2)] }), (e) => e.status === 503 && e.code === 'busy');
  const old = new Date(Date.now() - 60e3);
  utimesSync(lock, old, old);
  assert.equal(me.write({ device: 'dev-a', base: 0, events: [ev('b', 2)] }).status, 200);
  assert.equal(existsSync(lock), false);
  assert.deepEqual(me.snapshot().events.map((e) => e.id), ['a', 'b']);
});

// ── The endpoints ────────────────────────────────────────────────────────────────────────────────────────────────

const ORIGIN = 'http://127.0.0.1:5999';
const TOKEN = 'me-test-token-0123456789';
let server, port, home, opened;
before(async () => {
  home = tmpHome();
  opened = [];
  const me = createMe({ home, opener: (p) => opened.push(p) });
  server = createBridge({ providers: {}, token: TOKEN, origins: [ORIGIN], healthTtl: 0, me });
  port = await listen(server, 0);
});
after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));

function call(method, path, { body, origin = ORIGIN, token = TOKEN, host, raw } = {}) {
  return new Promise((resolve, reject) => {
    const h = { ...(origin ? { origin } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body || raw ? { 'content-type': 'application/json' } : {}), ...(host ? { host } : {}) };
    const req = request({ host: '127.0.0.1', port, method, path, headers: h }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, text, json: () => JSON.parse(text) }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    if (raw) req.write(raw);
    req.end();
  });
}

const ENDPOINTS = [['GET', '/me'], ['GET', '/me/progress'], ['POST', '/me/progress', { device: 'dev-a', events: [] }], ['POST', '/me/progress/migrate', { device: 'dev-a', progress: progress([]) }], ['POST', '/me/progress/replace', { device: 'dev-a', progress: progress([]), reason: 'restore' }], ['POST', '/me/open', { what: 'me' }]];

test('every /me endpoint needs the token, the app origin and a loopback host', async () => {
  for (const [method, path, body] of ENDPOINTS) {
    assert.equal((await call(method, path, { body, token: null })).status, 401, `${method} ${path} without the token`);
    assert.equal((await call(method, path, { body, token: 'wrong-token-0123456789xx' })).status, 401, `${method} ${path} with a wrong token`);
    assert.equal((await call(method, path, { body, origin: null })).status, 403, `${method} ${path} without an origin`);
    assert.equal((await call(method, path, { body, origin: 'http://evil.example' })).status, 403, `${method} ${path} from another site`);
    assert.equal((await call(method, path, { body, host: `evil.example:${port}` })).status, 403, `${method} ${path} through DNS rebinding`);
  }
  assert.deepEqual(opened, [], 'nothing was opened');
  assert.equal(existsSync(join(home, 'me', 'progress.json')), false, 'nothing was written');
});

test('the endpoints: info, save, read back, stale, open folder', async () => {
  const info = (await call('GET', '/me')).json();
  assert.equal(info.me, join(home, 'me'));
  assert.equal(info.backups, join(home, 'me', 'backups'));
  assert.equal(info.keep, 14);
  assert.equal((await call('GET', '/me/progress')).json().empty, true);
  const m = await call('POST', '/me/progress/migrate', { body: { device: 'dev-a', progress: progress([ev('a', 1)]), original: { 'adhy.progress.v1': '{"x":1}' } } });
  assert.equal(m.status, 200);
  const w = await call('POST', '/me/progress', { body: { device: 'dev-a', base: m.json().srev, epoch: m.json().epoch, events: [ev('b', 2)], state: { settings: { theme: 'light' } } } });
  assert.equal(w.status, 200);
  const snap = (await call('GET', '/me/progress')).json();
  assert.deepEqual(snap.events.map((e) => e.id), ['a', 'b']);
  assert.deepEqual(snap.settings, { theme: 'light' });
  const stale = await call('POST', '/me/progress', { body: { device: 'dev-a', base: 0, events: [], state: { settings: {} } } });
  assert.equal(stale.status, 409);
  assert.equal(stale.json().code, 'stale');
  const o = await call('POST', '/me/open', { body: { what: 'backups' } });
  assert.equal(o.status, 200);
  assert.deepEqual(opened, [join(home, 'me', 'backups')]);
});

test('path traversal: no request can name a file or folder', async () => {
  const before = readdirSync(join(home, 'me', 'events')).sort();
  for (const device of ['../../../tmp/evil', '..%2f..%2fevil', 'a/b', '..']) {
    const r = await call('POST', '/me/progress', { body: { device, events: [ev(`t-${Math.random().toString(36).slice(2)}`, 1)] } });
    assert.equal(r.status, 400, device);
    assert.equal(r.json().code, 'bad_device');
  }
  assert.equal((await call('POST', '/me/open', { body: { what: '/etc' } })).status, 400);
  assert.equal((await call('POST', '/me/open', { body: { what: '../..' } })).status, 400);
  assert.equal((await call('POST', '/me/progress/replace', { body: { device: 'dev-a', progress: progress([]), reason: '../../x' } })).status, 400);
  for (const path of ['/me/progress/..%2f..%2fprogress.json', '/me/..%2f..%2fetc%2fpasswd', '/me/progress.json', '/me/events/dev-a.jsonl', '/me/backups']) assert.equal((await call('GET', path)).status, 404, path);
  assert.equal((await call('POST', '/me/progress', { raw: '{ not json' })).status, 400);
  assert.deepEqual(readdirSync(join(home, 'me', 'events')).sort(), before, 'no new log file appeared');
  assert.deepEqual(opened.length, 1, 'nothing else was opened');
});

test('a bridge without a store answers null to GET /me… and 404 to a write, behind the same checks', async () => {
  const bare = createBridge({ providers: {}, token: TOKEN, origins: [ORIGIN] });
  const p = await listen(bare, 0);
  const send = (method, headers) => new Promise((resolve, reject) => { const req = request({ host: '127.0.0.1', port: p, method, path: '/me/progress', headers }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve({ status: res.statusCode, text: t })); }); req.on('error', reject); req.end(); });
  try {
    assert.deepEqual(await send('GET', { origin: ORIGIN, authorization: `Bearer ${TOKEN}` }), { status: 200, text: 'null' });
    assert.equal((await send('POST', { origin: ORIGIN, authorization: `Bearer ${TOKEN}` })).status, 404);
    assert.equal((await send('GET', { origin: ORIGIN })).status, 401);
  } finally { bare.closeAllConnections(); await new Promise((r) => bare.close(r)); }
});
