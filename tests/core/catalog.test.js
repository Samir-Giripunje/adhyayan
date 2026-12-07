// The course catalogue (bridge/catalog.mjs, tools/publish.mjs, bridge/packs.mjs): the revision rule and the what's-new
// line; `adhy publish` building a deterministic site from a course repository: catalog.json for the app and
// build-state.json for the next build (and refusing to guess when either live file cannot be read); the client
// reading over https only, caching for offline use with its validators, asking again with If-None-Match (304), checking
// when the app opens and at most once a day; Get and Update through the bridge with the sha256 checked; problem lists.
// Everything is served by a local http server; nothing reaches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { nextRevision, lessonChanges, whatsNewLine, lessonIndex, previousIndex, createCatalogReader, courseState, DAY, DEFAULT_CATALOG, UPDATED } from '../../bridge/catalog.mjs';
import { createPacks } from '../../bridge/packs.mjs';
import { readPack, collectCourse, packBytes, sha256 } from '../../bridge/pack.mjs';
import { listen } from '../../bridge/server.mjs';
import { readRegistry } from '../../bridge/install.mjs';
import { validator } from '../../tools/node.mjs';
import { CONTENT, REPO } from '../content.mjs';
import { tmp, scratch, childTmpEnv } from '../tmp.js';

const v = validator();
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, `${JSON.stringify(x, null, 2)}\n`); };
const PD = 'python-decorators';
const EMB = 'embeddings-semantic-search';

// A course repository checkout with the given courses (copied from the fixtures), the problem lists and published.json.
function repo(ids, { lists = ['blind-75'] } = {}) {
  const root = tmp('adhy-courses-');
  const ix = rj(join(CONTENT, 'courses', 'index.json'));
  const index = { courses: ids, sections: {}, practice: [], forecast: [], migrated: [], findings: {}, probe_pools: {} };
  for (const id of ids) {
    cpSync(join(CONTENT, 'courses', id), join(root, 'courses', id), { recursive: true });
    for (const t of Object.keys(rj(join(CONTENT, 'courses', id, 'course.json')).placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
    if (ix.sections?.[id]) index.sections[id] = ix.sections[id];
    for (const k of ['practice', 'forecast', 'migrated']) if ((ix[k] || []).includes(id)) index[k].push(id);
    if (ix.findings?.[id]) index.findings[id] = ix.findings[id];
    if (ix.probe_pools?.[id]) index.probe_pools[id] = ix.probe_pools[id];
  }
  wj(join(root, 'courses', 'index.json'), index);
  cpSync(join(CONTENT, 'sheets'), join(root, 'sheets'), { recursive: true });
  wj(join(root, 'published.json'), { title: 'Test courses', courses: ids.map((id) => ({ id, tags: ['test'] })), lists });
  return root;
}
const publish = (args, env = {}) => new Promise((resolve) => execFile(process.execPath, [join(REPO, 'tools', 'publish.mjs'), ...args], { env: { ...process.env, ...childTmpEnv(), ...env }, cwd: scratch() }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr })));
// Edits one written lesson's title (the content changes; course.json does not).
function improveLesson(root, id) {
  const placed = Object.keys(rj(join(root, 'courses', id, 'course.json')).placements);
  const t = placed.find((x) => rj(join(root, 'atlas', 'topics', x, 'topic.json')).status !== 'stub');
  const p = join(root, 'atlas', 'topics', t, 'topic.json');
  wj(p, { ...rj(p), title: `${rj(p).title} (revised)` });
  return t;
}

// The live site as the next build sees it: catalog.json and build-state.json side by side (or only the catalogue).
function liveCopy(site, { state = true } = {}) {
  const dir = tmp('adhy-live-');
  cpSync(join(site, 'catalog.json'), join(dir, 'catalog.json'));
  if (state) cpSync(join(site, 'build-state.json'), join(dir, 'build-state.json'));
  return join(dir, 'catalog.json');
}
// What the app shows for a course: everything the next build must carry over when the content did not change.
const shown = (c) => ({ id: c.id, version: c.version, published: c.published, whats_new: c.whats_new, changes: c.changes });

async function host(routes) {
  const hits = {};
  const server = createServer((req, res) => {
    hits[req.url] = (hits[req.url] || 0) + 1;
    const r = typeof routes[req.url] === 'function' ? routes[req.url]() : routes[req.url];
    if (!r) { res.writeHead(404); return res.end(); }
    res.writeHead(r.status || 200, { 'content-type': r.type || 'application/octet-stream' });
    res.end(r.body);
  });
  const port = await listen(server, 0);
  return { url: `http://127.0.0.1:${port}`, hits, close: () => new Promise((d) => { server.closeAllConnections(); server.close(d); }) };
}
// Serves a built site folder (catalog.json and the files it lists).
const serveSite = (site, routes = {}) => {
  const walk = (dir, pre = '') => readdirSync(join(site, pre), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(dir, `${pre}${d.name}/`) : [`${pre}${d.name}`]));
  for (const f of walk(site)) routes[`/${f}`] = { type: f.endsWith('.json') ? 'application/json' : 'application/octet-stream', body: readFileSync(join(site, f)) };
  return routes;
};

test('revision rule: first publish = course.json version; same content keeps the revision; changed content goes up even when course.json did not; never down', () => {
  const built = (sha, cv = 1, idx = {}) => ({ course_version: cv, content_sha256: sha.repeat(64), lesson_index: idx });
  const first = nextRevision(null, built('a'), { today: '2026-11-22' });
  assert.deepEqual(first, { version: 1, published: '2026-11-22', whats_new: 'New course', changes: { first: true, added: 0, improved: 0, removed: 0 } });
  const prev = { ...built('a'), version: 1, published: '2026-11-22', whats_new: 'New course', changes: first.changes };
  assert.deepEqual(nextRevision(prev, built('a'), { today: '2026-12-01' }), { version: 1, published: '2026-11-22', whats_new: 'New course', changes: first.changes }, 'same content: nothing moves, not even the date');
  assert.equal(nextRevision(prev, built('b'), { today: '2026-12-01' }).version, 2, 'content changed, course.json still version 1: the revision still goes up');
  assert.equal(nextRevision({ ...prev, version: 7 }, built('b', 3), { today: 'x' }).version, 8, 'never down: the live revision wins over a lower course.json version');
  assert.equal(nextRevision({ ...prev, version: 2 }, built('b', 5), { today: 'x' }).version, 5, 'a course.json jump is honoured');
  assert.equal(nextRevision(null, built('c', 1), { today: 'x', retired: 4 }).version, 5, 'a course brought back continues after its last revision');
  // Every step of a long history only goes up.
  let p = null;
  let last = 0;
  for (let i = 0; i < 20; i++) {
    const r = nextRevision(p, built(String.fromCharCode(97 + (i % 3 === 0 ? 0 : i % 26)), 1 + Math.floor(i / 7)), { today: 'd' });
    assert.ok(r.version >= last);
    last = r.version;
    p = { ...built(String.fromCharCode(97 + (i % 3 === 0 ? 0 : i % 26)), 1 + Math.floor(i / 7)), ...r };
  }
});

test('what’s new: lessons added (written since), improved (written and changed), removed (gone or unwritten); stubs do not count', () => {
  const before = { a: { sha: '1', written: true }, b: { sha: '2', written: true }, c: { sha: '3', written: false }, d: { sha: '4', written: true }, e: { sha: '5', written: false } };
  const after = { a: { sha: '1', written: true }, b: { sha: '9', written: true }, c: { sha: '8', written: true }, f: { sha: '7', written: true }, e: { sha: '6', written: false } };
  assert.deepEqual(lessonChanges(before, after), { added: 2, improved: 1, removed: 1 });
  assert.equal(whatsNewLine({ first: false, added: 2, improved: 1, removed: 1 }), '2 new lessons, 1 improved, 1 removed');
  assert.equal(whatsNewLine({ first: false, added: 1, improved: 0, removed: 0 }), '1 new lesson');
  assert.equal(whatsNewLine({ first: false, added: 0, improved: 3, removed: 0 }), '3 improved');
  assert.equal(whatsNewLine({ first: false, added: 0, improved: 0, removed: 0 }), 'Small fixes');
  assert.equal(whatsNewLine({ first: true, added: 0, improved: 0, removed: 0 }), 'New course');
  const pack = readPack(packBytes(collectCourse(repo([PD]), PD)), { validate: v });
  const idx = lessonIndex(pack);
  assert.equal(Object.keys(idx).length, 25);
  assert.equal(Object.values(idx).filter((x) => x.written).length, pack.manifest.lessons.written);
  assert.ok(Object.values(idx).every((x) => /^[a-f0-9]{16}$/.test(x.sha)));
});

test('adhy publish: validates, builds a deterministic site and a schema-valid catalog.json; a later build against the live catalogue bumps only what changed', async () => {
  const root = repo([PD, EMB]);
  const out = join(tmp('adhy-site-'), 'site');
  const one = await publish(['--root', root, '--out', out, '--generated', '2026-11-22T08:00:00Z']);
  assert.equal(one.code, 0, one.stderr + one.stdout);
  assert.match(one.stdout, /✓ python-decorators r1/);
  const cat1 = rj(join(out, 'catalog.json'));
  assert.deepEqual(v('catalog', cat1), []);
  assert.equal(cat1.generated, '2026-11-22T08:00:00.000Z');
  assert.deepEqual(cat1.courses.map((c) => [c.id, c.version, c.whats_new, c.tags]), [[PD, 1, 'New course', ['test']], [EMB, 1, 'New course', ['test']]]);
  for (const c of cat1.courses) {
    const buf = readFileSync(join(out, c.url));
    assert.equal(sha256(buf), c.sha256);
    assert.equal(buf.length, c.size);
    assert.match(c.url, new RegExp(`^courses/${c.id}-1-${c.sha256.slice(0, 8)}\\.adhy$`));
    assert.ok(c.hours >= 1 && c.lessons.total >= c.lessons.written);
    assert.equal(readPack(buf, { validate: v }).manifest.content_sha256, c.content_sha256);
  }
  assert.deepEqual(cat1.lists.map((l) => [l.id, l.problems > 0, sha256(readFileSync(join(out, l.url))) === l.sha256]), [['blind-75', true, true]]);
  assert.ok(existsSync(join(out, 'index.html')) && existsSync(join(out, '.nojekyll')));
  // Same commit, same site, byte for byte.
  const again = join(tmp('adhy-site-'), 'site');
  await publish(['--root', root, '--out', again, '--generated', '2026-11-22T08:00:00Z']);
  for (const f of ['catalog.json', 'build-state.json', cat1.courses[0].url, cat1.courses[1].url]) assert.ok(readFileSync(join(out, f)).equals(readFileSync(join(again, f))), f);
  // A lesson improved without bumping course.json: its course goes to revision 2, the other stays at 1 with its date.
  improveLesson(root, PD);
  const live = liveCopy(out);
  const out2 = join(tmp('adhy-site-'), 'site');
  const two = await publish(['--root', root, '--out', out2, '--previous', live, '--generated', '2026-12-01T08:00:00Z']);
  assert.equal(two.code, 0, two.stderr + two.stdout);
  const cat2 = rj(join(out2, 'catalog.json'));
  const pd2 = cat2.courses.find((c) => c.id === PD);
  assert.deepEqual([pd2.version, pd2.course_version, pd2.whats_new, pd2.published], [2, 1, '1 improved', '2026-12-01']);
  assert.deepEqual(cat2.courses.find((c) => c.id === EMB), cat1.courses.find((c) => c.id === EMB), 'unchanged course: the same entry');
  // Dropping a course keeps its last revision in `retired`.
  wj(join(root, 'published.json'), { title: 'Test courses', courses: [EMB], lists: [] });
  const live2 = liveCopy(out2);
  const three = await publish(['--root', root, '--check', '--json', '--previous', live2, '--generated', '2026-12-02T08:00:00Z']);
  assert.equal(three.code, 0, three.stdout);
  assert.deepEqual(JSON.parse(three.stdout).catalog.retired, [{ id: PD, version: 2 }]);
});

test('adhy publish: a missing lesson fails the build; the live catalogue is "first publish" only on 404, any other failure stops the build; --out must be ours', async () => {
  const root = repo([PD]);
  const routes = { '/catalog.json': { status: 500, body: 'oops' } };
  const h = await host(routes);
  try {
    const broken = await publish(['--root', root, '--check', '--previous', `${h.url}/catalog.json`], { ADHY_ALLOW_LOCAL_HTTP: '1' });
    assert.equal(broken.code, 1);
    assert.match(broken.stderr, /could not be read.*refusing to build/);
    const first = await publish(['--root', root, '--check', '--previous', `${h.url}/missing.json`], { ADHY_ALLOW_LOCAL_HTTP: '1' });
    assert.equal(first.code, 0, first.stderr);
    assert.match(first.stdout, /none yet \(first publish\)/);
  } finally { await h.close(); }
  const busy = tmp('adhy-busy-');
  writeFileSync(join(busy, 'precious.txt'), 'keep me');
  const refused = await publish(['--root', root, '--out', busy]);
  assert.equal(refused.code, 1);
  assert.ok(existsSync(join(busy, 'precious.txt')), 'a folder this command did not write is never replaced');
  const t = Object.keys(rj(join(root, 'courses', PD, 'course.json')).placements)[0];
  cpSync(join(root, 'atlas', 'topics', t), join(tmp('adhy-moved-'), t), { recursive: true });
  const { rmSync } = await import('node:fs');
  rmSync(join(root, 'atlas', 'topics', t), { recursive: true });
  const bad = await publish(['--root', root, '--check']);
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /python-decorators/);
});

test('adhy publish: third-party question sets (a public source, full question text, no permission to share) never reach the catalogue; with redistribute: true they do', async () => {
  const root = repo([PD]);
  const papers = rj(join(CONTENT, 'courses', 'aws-certified-cloud-practitioner-clf2', 'sections', 'aws-certified-cloud-practitioner-clf2-papers.json'));
  assert.ok(papers.sets.every((s) => s.source.kind === 'public' && !s.source.redistribute) && papers.questions.every((q) => q.stem_md.length > 20));
  const section = { ...papers, id: `${PD}-papers`, course: PD };
  assert.deepEqual(v('section', section), []);
  wj(join(root, 'courses', PD, 'sections', `${PD}-papers.json`), section);
  const ix = rj(join(root, 'courses', 'index.json'));
  ix.sections[PD] = [...(ix.sections[PD] || []), `${PD}-papers`];
  wj(join(root, 'courses', 'index.json'), ix);
  const out = join(tmp('adhy-site-'), 'site');
  const r = await publish(['--root', root, '--out', out, '--generated', '2026-11-22T08:00:00Z']);
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /✓ python-decorators r1 .* left out 2 third-party question set\(s\): not ours to share/);
  const cat = rj(join(out, 'catalog.json'));
  const pack = readPack(readFileSync(join(out, cat.courses[0].url)), { validate: v });
  assert.ok(![...pack.files.keys()].some((f) => f.includes(`${PD}-papers`)) && !pack.manifest.index.sections.includes(`${PD}-papers`), 'the bank is not in the course file');
  const text = [...pack.json.values()].map((j) => JSON.stringify(j)).join('\n');
  for (const q of papers.questions) assert.ok(!text.includes(JSON.stringify(q.stem_md).slice(1, -1)), q.id);
  assert.equal(pack.manifest.left_out['third-party question sets'], 2);
  // With the publisher's permission recorded on the source, the set is published with its link.
  wj(join(root, 'courses', PD, 'sections', `${PD}-papers.json`), { ...section, sets: section.sets.map((s, i) => (i === 0 ? { ...s, source: { ...s.source, redistribute: true } } : s)) });
  const ok = await publish(['--root', root, '--check', '--json', '--generated', '2026-11-22T08:00:00Z']);
  assert.equal(ok.code, 0, ok.stdout);
  const shared = collectCourse(root, PD);
  const bank = JSON.parse(shared.entries.find((e) => e.path.endsWith(`${PD}-papers.json`)).data.toString('utf8'));
  assert.deepEqual(bank.sets.map((s) => s.id), [papers.sets[0].id]);
  assert.equal(shared.manifest.left_out['third-party question sets'], 1);
});

test('catalogue client: https only; checks when the app opens and at most once a day; the last good catalogue is used offline', async () => {
  const root = repo([PD]);
  const site = join(tmp('adhy-site-'), 'site');
  assert.equal((await publish(['--root', root, '--out', site, '--generated', '2026-11-22T08:00:00Z'])).code, 0);
  const routes = serveSite(site);
  const h = await host(routes);
  const home = tmp('adhy-home-');
  let t = Date.parse('2026-11-22T09:00:00Z');
  const now = () => t;
  const url = `${h.url}/catalog.json`;
  try {
    const strict = createCatalogReader({ home, getValidate: async () => v, now });
    await assert.rejects(strict.read(url), (e) => e.code === 'not_https', 'plain http is refused');
    await assert.rejects(strict.read('ftp://example.com/catalog.json'), (e) => e.code === 'not_https');
    assert.equal(strict.urlOf(''), process.env.ADHY_CATALOG || DEFAULT_CATALOG);
    assert.match(DEFAULT_CATALOG, /^https:\/\/samir-giripunje\.github\.io\/adhyayan-courses\/catalog\.json$/);
    const r = createCatalogReader({ home, getValidate: async () => v, allowLocalHttp: true, now });
    const a = await r.read(url);
    assert.equal(a.from, 'network');
    assert.equal(a.courses[0].url, `${h.url}/${rj(join(site, 'catalog.json')).courses[0].url}`, 'urls are made absolute against the catalogue');
    assert.equal(a.courses[0].lesson_index, undefined, 'the build-only index is not kept');
    assert.ok(existsSync(join(home, 'cache', 'catalog.json')));
    assert.equal((await r.read(url)).from, 'cache', 'asked again the same day: answered from the cache');
    t += DAY / 2;
    assert.equal((await r.read(url)).from, 'cache');
    assert.equal(h.hits['/catalog.json'], 1, 'one network read so far');
    t += DAY;
    assert.equal((await r.read(url)).from, 'network', 'a day later: read again');
    assert.equal((await r.read(url, { force: true })).from, 'network', 'Check for updates always reads');
    assert.equal(h.hits['/catalog.json'], 3);
    // The app opens again: it reads at once, whatever the cache says.
    const relaunch = createCatalogReader({ home, getValidate: async () => v, allowLocalHttp: true, now });
    assert.equal((await relaunch.read(url)).from, 'network');
    // Offline: the cache answers, marked stale; a reader with no cache says offline.
    routes['/catalog.json'] = { status: 503, body: 'down' };
    const offline = createCatalogReader({ home, getValidate: async () => v, allowLocalHttp: true, now });
    const stale = await offline.read(url);
    assert.equal(stale.from, 'cache');
    assert.equal(stale.stale, true);
    assert.equal(stale.courses[0].id, PD);
    const empty = createCatalogReader({ home: tmp('adhy-home-'), getValidate: async () => v, allowLocalHttp: true, now });
    await assert.rejects(empty.read(url), (e) => e.code === 'offline');
    // A catalogue for another address is never used as this one's cache.
    await assert.rejects(createCatalogReader({ home, getValidate: async () => v, allowLocalHttp: true, now }).read(`${h.url}/other.json`), (e) => e.code === 'offline');
    routes['/catalog.json'] = { type: 'application/json', body: '{"format":"adhy.catalog/1"}' };
    await assert.rejects(createCatalogReader({ home: tmp('adhy-home-'), getValidate: async () => v, allowLocalHttp: true, now }).read(url), (e) => e.code === 'bad_catalog');
  } finally { await h.close(); }
  assert.deepEqual([courseState({ version: 2, content_sha256: 'b' }, undefined), courseState({ version: 2, content_sha256: 'b' }, { version: 1, revision: 1, content_sha256: 'a' }), courseState({ version: 2, content_sha256: 'b' }, { version: 1, revision: 2, content_sha256: 'a' }), courseState({ version: 2, content_sha256: 'b' }, { version: 1, revision: 1, content_sha256: 'b' }), courseState({ version: 2, content_sha256: 'b' }, { version: 1, revision: 1 }, { workingCopy: true })], ['get', 'update', 'current', 'current', 'here']);
});

test('Get and Update through the bridge: sha256 checked before anything is opened; an update whose course.json kept its version still installs, progress untouched; problem lists', async () => {
  const src = repo([PD]);
  const site = join(tmp('adhy-site-'), 'site');
  assert.equal((await publish(['--root', src, '--out', site, '--generated', '2026-11-22T08:00:00Z'])).code, 0);
  const routes = serveSite(site);
  const h = await host(routes);
  const home = tmp('adhy-home-');
  const lib = join(home, 'library');
  mkdirSync(join(home, 'me'), { recursive: true });
  writeFileSync(join(home, 'me', 'progress.json'), '{"keep":"me"}');
  const packs = createPacks({ root: lib, code: REPO, home, allowLocalHttp: true });
  const url = `${h.url}/catalog.json`;
  try {
    const st = await packs.catalog(url);
    assert.equal(st.ok, true);
    assert.deepEqual(st.courses.map((c) => [c.id, c.state]), [[PD, 'get']]);
    assert.equal(st.updates, 0);
    // A file that does not match the catalogue's sha256 is refused, and nothing is installed.
    const real = routes[`/${rj(join(site, 'catalog.json')).courses[0].url}`];
    routes[`/${rj(join(site, 'catalog.json')).courses[0].url}`] = { body: Buffer.concat([real.body, Buffer.from('x')]) };
    await assert.rejects(packs.get(PD, url), (e) => e.code === 'bad_checksum');
    assert.deepEqual(packs.list().courses, []);
    routes[`/${rj(join(site, 'catalog.json')).courses[0].url}`] = real;
    // Get: staged, then installed with the catalogue revision recorded.
    const got = await packs.get(PD, url);
    assert.equal(got.preview.action, 'install');
    const done = packs.apply(got.id);
    assert.equal(done.action, 'install');
    assert.deepEqual([readRegistry(lib).courses[PD].revision, readRegistry(lib).courses[PD].source], [1, 'catalogue']);
    assert.deepEqual((await packs.catalog(url)).courses.map((c) => c.state), ['current']);
    // The author improves a lesson without bumping course.json; CI publishes revision 2.
    const lesson = improveLesson(src, PD);
    const live = liveCopy(site);
    const site2 = join(tmp('adhy-site-'), 'site');
    assert.equal((await publish(['--root', src, '--out', site2, '--previous', live, '--generated', '2026-12-01T08:00:00Z'])).code, 0);
    serveSite(site2, routes);
    const before = await packs.catalog(url);
    assert.deepEqual([before.from, before.courses[0].state], ['cache', 'current'], 'the same day: the cached catalogue answers, so the update shows after the next check');
    const st2 = await packs.catalog(url, { force: true });
    assert.deepEqual([st2.courses[0].state, st2.courses[0].version, st2.courses[0].whats_new, st2.updates], ['update', 2, '1 improved', 1]);
    const up = await packs.get(PD, url);
    assert.deepEqual([up.preview.action, up.preview.version, up.preview.from, up.preview.whats_new], ['update', 2, 1, '1 improved']);
    assert.deepEqual(up.preview.lessons.changed.map((x) => x.id), [lesson]);
    const applied = packs.apply(up.id);
    assert.deepEqual([applied.changed, applied.action, applied.version], [true, 'update', 2]);
    assert.match(rj(join(lib, 'atlas', 'topics', lesson, 'topic.json')).title, /\(revised\)$/);
    assert.equal(readRegistry(lib).courses[PD].revision, 2);
    assert.deepEqual((await packs.catalog(url)).courses.map((c) => c.state), ['current']);
    assert.equal(readFileSync(join(home, 'me', 'progress.json'), 'utf8'), '{"keep":"me"}', 'progress is never touched');
    // Problem lists: Get saves the list and lists it; a wrong checksum saves nothing.
    assert.deepEqual((await packs.catalog(url)).lists.map((l) => [l.id, l.state]), [['blind-75', 'get']]);
    const listUrl = `/${rj(join(site2, 'catalog.json')).lists[0].url}`;
    const goodList = routes[listUrl];
    routes[listUrl] = { body: Buffer.from('{"id":"blind-75"}') };
    await assert.rejects(packs.getList('blind-75', url), (e) => e.code === 'bad_checksum');
    assert.equal(existsSync(join(lib, 'sheets', 'blind-75.json')), false);
    routes[listUrl] = goodList;
    assert.equal((await packs.getList('blind-75', url)).problems > 0, true);
    assert.deepEqual(rj(join(lib, 'sheets', 'index.json')).sheets, ['blind-75']);
    assert.deepEqual((await packs.catalog(url)).lists.map((l) => l.state), ['current']);
    await assert.rejects(packs.get('not-there', url), (e) => e.code === 'not_in_catalog');
    // Offline with nothing cached: the bridge answers with a reason, not an error.
    const fresh = createPacks({ root: join(tmp('adhy-home-'), 'library'), code: REPO, home: tmp('adhy-home-'), allowLocalHttp: true });
    const off = await fresh.catalog(`${h.url}/nothing.json`);
    assert.deepEqual([off.ok, off.reason, off.courses.length], [false, 'offline', 0]);
    assert.deepEqual([(await fresh.catalog('http://example.com/catalog.json')).reason], ['not_https']);
  } finally { await h.close(); }
});

// ── Build state (build-state.json) and conditional reads ────────────────────────────────────────────────────────

test('build state: catalog.json keeps only what the app uses, build-state.json holds the fingerprints; both deterministic; a rebuild with unchanged content, or only a newer app, changes nothing', async () => {
  const root = repo([PD, EMB]);
  const out = join(tmp('adhy-site-'), 'site');
  const one = await publish(['--root', root, '--out', out, '--generated', '2026-11-22T08:00:00Z']);
  assert.equal(one.code, 0, one.stderr + one.stdout);
  assert.match(one.stdout, /wrote .*: catalog\.json, build-state\.json/);
  const cat = rj(join(out, 'catalog.json'));
  const state = rj(join(out, 'build-state.json'));
  const APP = ['id', 'title', 'summary', 'tags', 'lessons', 'hours', 'size', 'version', 'course_version', 'content_sha256', 'sha256', 'url', 'min_app', 'published', 'whats_new', 'changes'];
  for (const c of cat.courses) assert.deepEqual(Object.keys(c), APP, `${c.id}: exactly what the app uses`);
  assert.ok(!readFileSync(join(out, 'catalog.json'), 'utf8').includes('lesson_index'));
  assert.deepEqual(v('catalog', cat), []);
  assert.deepEqual(v('build-state', state), []);
  assert.deepEqual([state.format, state.generated, Object.keys(state.courses)], ['adhy.build-state/1', cat.generated, [PD, EMB]]);
  for (const c of cat.courses) {
    const s = state.courses[c.id];
    assert.deepEqual(Object.keys(s), ['revision', 'content_sha256', 'lesson_index']);
    assert.deepEqual([s.revision, s.content_sha256], [c.version, c.content_sha256]);
    assert.deepEqual(s.lesson_index, lessonIndex(readPack(readFileSync(join(out, c.url)), { validate: v })));
  }
  // A week later, nothing changed: every entry is the same, url and date included, and so is the state.
  const build = async (previous, generated) => {
    const dir = join(tmp('adhy-site-'), 'site');
    const r = await publish(['--root', root, '--out', dir, '--previous', previous, '--generated', generated]);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    return dir;
  };
  const live = liveCopy(out);
  const two = await build(live, '2026-11-29T08:00:00Z');
  assert.deepEqual(rj(join(two, 'catalog.json')).courses, cat.courses, 'no revision, date, what’s new or file moved');
  assert.deepEqual(rj(join(two, 'build-state.json')).courses, state.courses);
  const twoAgain = await build(live, '2026-11-29T08:00:00Z');
  for (const f of ['catalog.json', 'build-state.json']) assert.ok(readFileSync(join(two, f)).equals(readFileSync(join(twoAgain, f))), `${f}: the same input gives the same bytes`);
  // The live files were built by an older app (other file checksums and names, an older generator): the content is the
  // same, so it is not an update either.
  const older = liveCopy(out);
  const oc = rj(older);
  wj(older, { ...oc, app: '0.0.1', courses: oc.courses.map((c) => ({ ...c, sha256: 'f'.repeat(64), url: `courses/${c.id}-${c.version}-ffffffff.adhy` })) });
  const three = await publish(['--root', root, '--check', '--json', '--previous', older, '--generated', '2026-12-05T08:00:00Z']);
  assert.equal(three.code, 0, three.stdout);
  assert.deepEqual(JSON.parse(three.stdout).catalog.courses.map(shown), cat.courses.map(shown));
});

test('build state: a real change is counted from build-state.json; the transition reads lesson_index from an old catalogue; with no fingerprints, or a state out of step with the catalogue, it says only "Updated"', async () => {
  const root = repo([PD]);
  const out = join(tmp('adhy-site-'), 'site');
  assert.equal((await publish(['--root', root, '--out', out, '--generated', '2026-11-22T08:00:00Z'])).code, 0);
  const cat = rj(join(out, 'catalog.json'));
  const state = rj(join(out, 'build-state.json'));
  improveLesson(root, PD);
  const check = async (previous) => {
    const r = await publish(['--root', root, '--check', '--json', '--previous', previous, '--generated', '2026-12-01T08:00:00Z']);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const j = JSON.parse(r.stdout);
    assert.deepEqual(v('build-state', j.state), []);
    return j.catalog.courses[0];
  };
  const improved = { first: false, added: 0, improved: 1, removed: 0 };
  const none = { first: false, added: 0, improved: 0, removed: 0 };
  // From the live build state.
  const a = await check(liveCopy(out));
  assert.deepEqual([a.version, a.published, a.whats_new, a.changes, a.lesson_index], [2, '2026-12-01', '1 improved', improved, undefined]);
  // The transition: the live catalogue still has lesson_index and there is no build-state.json yet.
  const old = liveCopy(out, { state: false });
  wj(old, { ...cat, courses: cat.courses.map((c) => ({ ...c, lesson_index: state.courses[c.id].lesson_index })) });
  assert.deepEqual(v('catalog', rj(old)), [], 'an old catalogue still validates');
  const b = await check(old);
  assert.deepEqual([b.version, b.whats_new, b.changes, b.lesson_index], [2, '1 improved', improved, undefined]);
  // Neither file has fingerprints: the revision still follows the content, and the line claims no counts.
  const c = await check(liveCopy(out, { state: false }));
  assert.deepEqual([c.version, c.published, c.whats_new, c.changes], [2, '2026-12-01', UPDATED, none]);
  // A state that describes another revision or other content (an older cached copy) is not used.
  for (const skew of [{ revision: 7 }, { content_sha256: 'e'.repeat(64) }]) {
    const live = liveCopy(out);
    const st = join(live, '..', 'build-state.json');
    wj(st, { ...state, courses: { [PD]: { ...state.courses[PD], ...skew } } });
    assert.deepEqual((await check(live)).whats_new, UPDATED, JSON.stringify(skew));
  }
  // previousIndex directly: the state entry when it matches, else the entry's own, else null.
  const e = cat.courses[0];
  assert.deepEqual(previousIndex(e, state), state.courses[PD].lesson_index);
  assert.equal(previousIndex(e, null), null);
  assert.deepEqual(previousIndex({ ...e, lesson_index: { x: { sha: '0'.repeat(16), written: true } } }, null), { x: { sha: '0'.repeat(16), written: true } });
  assert.equal(previousIndex({ ...e, id: 'constructor' }, state), null);
  assert.equal(previousIndex(null, state), null);
  assert.deepEqual(nextRevision({ ...e, lesson_index: null }, { course_version: 1, content_sha256: 'b'.repeat(64), lesson_index: {} }, { today: 'd' }), { version: 2, published: 'd', whats_new: UPDATED, changes: none });
});

test('adhy publish: the live build state is read next to --previous (or from --previous-state); a 404 falls back, any other failure stops the build', async () => {
  const root = repo([PD]);
  const out = join(tmp('adhy-site-'), 'site');
  assert.equal((await publish(['--root', root, '--out', out, '--generated', '2026-11-22T08:00:00Z'])).code, 0);
  improveLesson(root, PD);
  const goodState = { type: 'application/json', body: readFileSync(join(out, 'build-state.json')) };
  const routes = { '/catalog.json': { type: 'application/json', body: readFileSync(join(out, 'catalog.json')) }, '/build-state.json': goodState };
  const h = await host(routes);
  const env = { ADHY_ALLOW_LOCAL_HTTP: '1' };
  const args = ['--root', root, '--check', '--previous', `${h.url}/catalog.json`, '--generated', '2026-12-01T08:00:00Z'];
  const run = async (extra = []) => { const r = await publish([...args, '--json', ...extra], env); return { ...r, j: JSON.parse(r.stdout) }; };
  try {
    const ok = await run();
    assert.equal(ok.code, 0, ok.stdout);
    assert.deepEqual([ok.j.catalog.courses[0].version, ok.j.catalog.courses[0].whats_new], [2, '1 improved']);
    assert.equal(h.hits['/build-state.json'], 1, 'read next to the catalogue');
    const text = await publish(args, env);
    assert.match(text.stdout, /live catalogue: 1 course\(s\).* live build state: 1 course\(s\)/);
    assert.match(text.stdout, /✓ python-decorators r2 .* 1 improved/);
    for (const status of [500, 503, 403]) {
      routes['/build-state.json'] = { status, body: 'nope' };
      const r = await run();
      assert.equal(r.code, 1, `${status}`);
      assert.equal(r.j.code, 'previous_unreadable');
      assert.match(r.j.error, /live build state at .* could not be read .*refusing to build/);
    }
    routes['/build-state.json'] = { type: 'application/json', body: '{"format":"adhy.build-state/1"' };
    assert.match((await run()).j.error, /live build state .* is not JSON; refusing to build/);
    routes['/build-state.json'] = { type: 'application/json', body: '{"format":"adhy.build-state/9","generated":"2026-11-22T08:00:00.000Z","courses":{}}' };
    assert.match((await run()).j.error, /live build state .* fails its schema; refusing to build/);
    const unreachable = await run(['--previous-state', 'http://127.0.0.1:9/build-state.json']);
    assert.deepEqual([unreachable.code, unreachable.j.code], [1, 'previous_unreadable']);
    // Not there (404): the build goes on with the catalogue's own fingerprints, and this one has none.
    delete routes['/build-state.json'];
    const fallback = await run();
    assert.equal(fallback.code, 0, fallback.stdout);
    assert.deepEqual([fallback.j.catalog.courses[0].version, fallback.j.catalog.courses[0].whats_new], [2, UPDATED]);
    assert.match((await publish(args, env)).stdout, /live build state: none yet/);
    // --previous-state names it somewhere else.
    routes['/elsewhere/state.json'] = goodState;
    assert.equal((await run(['--previous-state', `${h.url}/elsewhere/state.json`])).j.catalog.courses[0].whats_new, '1 improved');
    // The catalogue's rule still holds with a good state next to it.
    routes['/build-state.json'] = goodState;
    routes['/catalog.json'] = { status: 500, body: 'oops' };
    assert.match((await run()).j.error, /live catalogue at .* could not be read .*refusing to build/);
  } finally { await h.close(); }
});

// A catalogue server that answers conditional requests the way GitHub Pages does (ETag, Last-Modified, 304).
async function conditionalHost() {
  const st = { body: null, etag: null, lastModified: null, status: null, seen: [] };
  const server = createServer((req, res) => {
    st.seen.push({ url: req.url, inm: req.headers['if-none-match'] || null, ims: req.headers['if-modified-since'] || null });
    if (req.url === '/old') { res.writeHead(301, { location: '/catalog.json' }); return res.end(); }
    if (req.url === '/always-304') { res.writeHead(304); return res.end(); }
    if (req.url !== '/catalog.json') { res.writeHead(404); return res.end(); }
    if (st.status) { res.writeHead(st.status); return res.end('down'); }
    const vh = { ...(st.etag ? { etag: st.etag } : {}), ...(st.lastModified ? { 'last-modified': st.lastModified } : {}) };
    if (st.etag && req.headers['if-none-match'] === st.etag) { res.writeHead(304, vh); return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json', ...vh });
    res.end(st.body);
  });
  const port = await listen(server, 0);
  return { st, base: `http://127.0.0.1:${port}`, close: () => new Promise((d) => { server.closeAllConnections(); server.close(d); }) };
}

test('catalogue client: ETag and Last-Modified are kept with the cached copy and sent back; a 304 reuses the copy as freshly checked; no readable cache, no validators', async () => {
  const root = repo([PD]);
  const site = join(tmp('adhy-site-'), 'site');
  assert.equal((await publish(['--root', root, '--out', site, '--generated', '2026-11-22T08:00:00Z'])).code, 0);
  const h = await conditionalHost();
  Object.assign(h.st, { body: readFileSync(join(site, 'catalog.json')), etag: '"6b02954d-a539"', lastModified: 'Sun, 22 Nov 2026 07:10:05 GMT' });
  const url = `${h.base}/catalog.json`;
  const home = tmp('adhy-home-');
  const cacheFile = join(home, 'cache', 'catalog.json');
  let t = Date.parse('2026-11-22T09:00:00Z');
  const logs = [];
  const reader = () => createCatalogReader({ home, getValidate: async () => v, allowLocalHttp: true, now: () => t, log: (l) => logs.push(l) });
  const last = () => h.st.seen.at(-1);
  try {
    const r = reader();
    const a = await r.read(url);
    assert.deepEqual([a.from, a.notModified], ['network', undefined]);
    assert.deepEqual(last(), { url: '/catalog.json', inm: null, ims: null }, 'nothing cached: nothing to send back');
    assert.deepEqual([rj(cacheFile).url, rj(cacheFile).etag, rj(cacheFile).last_modified], [url, '"6b02954d-a539"', 'Sun, 22 Nov 2026 07:10:05 GMT']);
    // Check for updates: asked with the validators, answered 304, the cached copy reused and marked checked now.
    t += 3600e3;
    const b = await r.read(url, { force: true });
    assert.deepEqual(last(), { url: '/catalog.json', inm: '"6b02954d-a539"', ims: 'Sun, 22 Nov 2026 07:10:05 GMT' });
    assert.deepEqual([b.from, b.notModified, b.checked, b.stale], ['network', true, new Date(t).toISOString(), undefined]);
    assert.deepEqual(b.courses, a.courses);
    assert.deepEqual([rj(cacheFile).checked, rj(cacheFile).etag], [new Date(t).toISOString(), '"6b02954d-a539"']);
    assert.match(logs.at(-1), /304 not modified, kept the cached copy \(1 course\(s\)\)/);
    // Freshly checked: an ordinary ask the same day stays off the network.
    const n = h.st.seen.length;
    assert.equal((await r.read(url)).from, 'cache');
    assert.equal(h.st.seen.length, n);
    // The next launch reads at once, conditionally; so does the next day.
    assert.equal((await reader().read(url)).notModified, true);
    t += DAY + 1;
    assert.equal((await r.read(url)).notModified, true);
    // Through the bridge as well: the answer says it was a 304.
    const packs = createPacks({ root: join(home, 'library'), code: REPO, home, allowLocalHttp: true, catalog: reader() });
    const st = await packs.catalog(url, { force: true });
    assert.deepEqual([st.ok, st.from, st.notModified, st.courses.map((c) => [c.id, c.state])], [true, 'network', true, [[PD, 'get']]]);
    // A redirect: every hop is still checked, and the validators of that address's own copy go along.
    const via = `${h.base}/old`;
    assert.equal((await r.read(via)).notModified, undefined, 'the cache holds another address: a full read');
    assert.deepEqual(h.st.seen.slice(-2).map((s) => s.inm), [null, null]);
    assert.equal((await r.read(via, { force: true })).notModified, true);
    assert.deepEqual(h.st.seen.slice(-2), [{ url: '/old', inm: '"6b02954d-a539"', ims: 'Sun, 22 Nov 2026 07:10:05 GMT' }, { url: '/catalog.json', inm: '"6b02954d-a539"', ims: 'Sun, 22 Nov 2026 07:10:05 GMT' }]);
    assert.equal((await r.read(url, { force: true })).notModified, undefined);
    assert.equal(last().inm, null, 'the cached copy is for the other address: no validators');
    // The catalogue changes: a new ETag, a full read, and the new validators are kept.
    Object.assign(h.st, { body: Buffer.from(JSON.stringify({ ...rj(join(site, 'catalog.json')), title: 'Changed courses' })), etag: '"6b0299ff-a540"' });
    const c = await r.read(url, { force: true });
    assert.deepEqual([c.title, c.notModified, rj(cacheFile).etag], ['Changed courses', undefined, '"6b0299ff-a540"']);
    // An unreadable cache (or a missing one) never sends validators.
    writeFileSync(cacheFile, '{"url": "not json');
    assert.equal((await r.read(url, { force: true })).from, 'network');
    assert.deepEqual([last().inm, last().ims], [null, null]);
    const { rmSync } = await import('node:fs');
    rmSync(cacheFile);
    await reader().read(url);
    assert.deepEqual([last().inm, last().ims], [null, null]);
    // A 304 that was not asked for is a failure, never an empty catalogue.
    await assert.rejects(createCatalogReader({ home: tmp('adhy-home-'), getValidate: async () => v, allowLocalHttp: true }).read(`${h.base}/always-304`), (e) => e.code === 'offline');
    // Plain http is still refused without the test switch, validators or not.
    await assert.rejects(createCatalogReader({ home, getValidate: async () => v }).read(url, { force: true }), (e) => e.code === 'not_https');
  } finally { await h.close(); }
});

test('catalogue client: an old cached copy (lesson_index inside, no validators) is still read offline; an old catalogue with lesson_index is still accepted', async () => {
  const root = repo([PD]);
  const site = join(tmp('adhy-site-'), 'site');
  assert.equal((await publish(['--root', root, '--out', site, '--generated', '2026-11-22T08:00:00Z'])).code, 0);
  const cat = rj(join(site, 'catalog.json'));
  const index = rj(join(site, 'build-state.json')).courses[PD].lesson_index;
  const oldCat = { ...cat, courses: cat.courses.map((c) => ({ ...c, lesson_index: index })) };
  const h = await conditionalHost();
  const url = `${h.base}/catalog.json`;
  const home = tmp('adhy-home-');
  // The cache as an older build of the app may have left it: no ETag, the index still inside each course.
  wj(join(home, 'cache', 'catalog.json'), { url, checked: '2026-11-21T09:00:00.000Z', catalog: { format: oldCat.format, title: oldCat.title, generated: oldCat.generated, app: oldCat.app, courses: oldCat.courses.map((c) => ({ ...c, url: `${h.base}/${c.url}` })), lists: [] } });
  const r = createCatalogReader({ home, getValidate: async () => v, allowLocalHttp: true });
  try {
    h.st.status = 503;
    const stale = await r.read(url);
    assert.deepEqual([stale.from, stale.stale, stale.courses[0].id, stale.courses[0].lesson_index], ['cache', true, PD, undefined]);
    assert.equal(last(h).inm, null, 'an old cache has no validators to send');
    assert.equal(r.cachedFor(url).courses[0].lesson_index, undefined);
    // Back online, serving a catalogue that still carries lesson_index: read, validated, the index dropped.
    Object.assign(h.st, { status: null, body: JSON.stringify(oldCat), etag: '"old"' });
    const fresh = await r.read(url, { force: true });
    assert.deepEqual([fresh.from, fresh.courses[0].lesson_index, fresh.courses[0].version], ['network', undefined, 1]);
    assert.ok(!readFileSync(join(home, 'cache', 'catalog.json'), 'utf8').includes('lesson_index'));
    assert.equal((await r.read(url, { force: true })).notModified, true);
  } finally { await h.close(); }
});
const last = (h) => h.st.seen.at(-1);

// A slow connection: Node's default of 250 ms per address made every download fail with ETIMEDOUT (bridge/remote.mjs).
test('downloads give each address of a host a fair wait to connect, not Node’s 250 ms', async () => {
  const net = await import('node:net');
  const { CONNECT_ATTEMPT_MS } = await import('../../bridge/remote.mjs');
  assert.ok(CONNECT_ATTEMPT_MS >= 2000);
  assert.ok(net.getDefaultAutoSelectFamilyAttemptTimeout() >= CONNECT_ATTEMPT_MS);
});

// A publish replaces a course's file. An app that read the list before the publish still names the old one.
test('Get with a list read before a publish: the missing file makes the app read the list again and get the new one; the publish also keeps the previous file', async () => {
  const src = repo([PD]);
  const site = join(tmp('adhy-site-'), 'site');
  assert.equal((await publish(['--root', src, '--out', site, '--generated', '2026-11-22T08:00:00Z'])).code, 0);
  const oldFile = rj(join(site, 'catalog.json')).courses[0].url;
  const routes = serveSite(site);
  const h = await host(routes);
  const url = `${h.url}/catalog.json`;
  const mk = () => { const home = tmp('adhy-home-'); return createPacks({ root: join(home, 'library'), code: REPO, home, allowLocalHttp: true }); };
  try {
    const packs = mk();
    assert.deepEqual((await packs.catalog(url)).courses.map((c) => [c.version, c.state]), [[1, 'get']]);
    // The next publish, built against the live site itself (as CI does): revision 2, and revision 1's file is kept.
    improveLesson(src, PD);
    const site2 = join(tmp('adhy-site-'), 'site');
    const built = await publish(['--root', src, '--out', site2, '--previous', join(site, 'catalog.json'), '--generated', '2026-12-01T08:00:00Z']);
    assert.equal(built.code, 0);
    const newFile = rj(join(site2, 'catalog.json')).courses[0].url;
    assert.notEqual(newFile, oldFile);
    assert.equal(existsSync(join(site2, oldFile)), true, 'the previous revision’s file is still published');
    assert.deepEqual(readFileSync(join(site2, oldFile)), readFileSync(join(site, oldFile)));
    // A site without the old file (what a publish did before): the app's own list is a day fresh and names it.
    for (const k of Object.keys(routes)) delete routes[k];
    serveSite(site2, routes);
    delete routes[`/${oldFile}`];
    assert.equal((await packs.catalog(url)).from, 'cache');
    const got = await packs.get(PD, url);
    assert.deepEqual([got.entry.version, got.preview.action, got.preview.version], [2, 'install', 2]);
    assert.equal((await packs.catalog(url)).courses[0].version, 2, 'and the list on this computer is now the new one');
    // With the old file kept, an app holding the old list simply gets revision 1 and sees the update at its next check.
    const other = mk();
    for (const k of Object.keys(routes)) delete routes[k];
    serveSite(site, routes);
    await other.catalog(url);
    for (const k of Object.keys(routes)) delete routes[k];
    serveSite(site2, routes);
    assert.equal((await other.get(PD, url)).entry.version, 1);
    // A file that is missing while the list has not changed stays an error.
    const third = mk();
    await third.catalog(url);
    delete routes[`/${newFile}`];
    await assert.rejects(third.get(PD, url), (e) => e.code === 'network' && e.status === 404);
  } finally { await h.close(); }
});
