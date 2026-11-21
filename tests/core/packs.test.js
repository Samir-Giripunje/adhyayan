// Course files (.adhy): the zip writer and reader (bridge/zip.mjs), the format (bridge/pack.mjs), installing and
// updating (bridge/install.mjs), the remote course list (bridge/remote.mjs), the bridge's /library endpoints
// (bridge/packs.mjs) and `adhy pack` (tools/pack.mjs). Every test works in temp content folders copied from the repo;
// the repo's own courses are only read. A course file is untrusted input: each refusal case is built here byte by byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, request } from 'node:http';
import { deflateRawSync } from 'node:zlib';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { writeZip, readZip, crc32, ZipError } from '../../bridge/zip.mjs';
import { collectCourse, packBytes, readPack, PackError, contentHash, sha256, packName } from '../../bridge/pack.mjs';
import { planImport, applyImport, removeCourse, listInstalled, blockMap, ensureRoot, readRegistry } from '../../bridge/install.mjs';
import { fetchIndex, downloadPack, checkUrl } from '../../bridge/remote.mjs';
import { createPacks } from '../../bridge/packs.mjs';
import { createBridge, listen } from '../../bridge/server.mjs';
import { syncLibrary } from '../../bridge/library.mjs';
import { layout } from '../../bridge/paths.mjs';
import { reanchorBlock } from '../../app/core/migrate.js';
import { validator } from '../../tools/node.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const v = validator();
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, `${JSON.stringify(x, null, 2)}\n`); };
const tmp = (p) => mkdtempSync(join(tmpdir(), p));
const PD = 'python-decorators';
const EMB = 'embeddings-semantic-search';

// A content folder holding copies of the given repo courses (course folder, its topics, its index entries).
function rootWith(ids) {
  const root = tmp('adhy-pack-root-');
  cpSync(join(REPO, 'framework'), join(root, 'framework'), { recursive: true });
  const ix = rj(join(REPO, 'courses', 'index.json'));
  const index = { courses: ids, sections: {}, practice: [], forecast: [], migrated: [], findings: {}, probe_pools: {} };
  for (const id of ids) {
    cpSync(join(REPO, 'courses', id), join(root, 'courses', id), { recursive: true });
    for (const t of Object.keys(rj(join(REPO, 'courses', id, 'course.json')).placements)) cpSync(join(REPO, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
    if (ix.sections?.[id]) index.sections[id] = ix.sections[id];
    for (const k of ['practice', 'forecast', 'migrated']) if ((ix[k] || []).includes(id)) index[k].push(id);
    if (ix.findings?.[id]) index.findings[id] = ix.findings[id];
    if (ix.probe_pools?.[id]) index.probe_pools[id] = ix.probe_pools[id];
  }
  wj(join(root, 'courses', 'index.json'), index);
  return root;
}
const emptyRoot = () => { const r = tmp('adhy-pack-empty-'); ensureRoot(r, REPO); return r; };
const make = (root, id) => packBytes(collectCourse(root, id));
const read = (buf, opts = {}) => readPack(buf, { validate: v, ...opts });
// Rebuilds a course file after `edit` changed its entries (and fixes the list, unless `keepList`).
function remake(root, id, edit, { keepList = false } = {}) {
  const c = collectCourse(root, id);
  edit(c);
  if (!keepList) {
    c.entries.sort((a, b) => (a.path < b.path ? -1 : 1));
    c.manifest.files = c.entries.map((f) => ({ path: f.path, size: f.data.length, sha256: sha256(f.data) }));
    c.manifest.size = c.manifest.files.reduce((a, f) => a + f.size, 0);
    c.manifest.content_sha256 = contentHash(c.manifest.files);
  }
  return packBytes(c);
}
const refused = (fn, code) => assert.throws(fn, (e) => { assert.ok(e instanceof PackError || e instanceof ZipError, `${e}`); assert.equal(e.code, code, e.message); return true; });

// A zip built by hand, so names, modes and sizes can be anything (the real writer refuses unsafe names).
function rawZip(entries) {
  const locals = [], central = [];
  let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name);
    const body = e.method === 8 ? deflateRawSync(e.data) : e.data;
    const usize = e.usize ?? e.data.length;
    const crc = e.crc ?? crc32(e.data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(e.method || 0, 8); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(usize, 22); lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE((3 << 8) | 20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(e.method || 0, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(usize, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(((e.mode ?? 0o100644) << 16) >>> 0, 38); ch.writeUInt32LE(off, 42);
    central.push(ch, name);
    off += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('zip: deterministic archives that read back with CRC and sizes checked; unsafe names cannot be written', () => {
  const files = [{ name: 'a/b.json', data: Buffer.from(JSON.stringify({ x: 'y'.repeat(2000) })) }, { name: 'c.json', data: Buffer.from('{}') }];
  const a = writeZip(files), b = writeZip(files);
  assert.ok(a.equals(b), 'same files, same bytes');
  assert.deepEqual(readZip(a).map((e) => [e.name, e.data.toString()]), files.map((f) => [f.name, f.data.toString()]));
  assert.ok(a.length < 300, 'deflated');
  for (const bad of ['../x.json', '/abs.json', 'a\\b.json', 'a//b.json', './a.json', 'C:/x.json']) assert.throws(() => writeZip([{ name: bad, data: Buffer.from('1') }]), ZipError, bad);
});

test('course file round trip: the same course gives the same bytes, and an installed copy exports to the identical file', () => {
  const A = rootWith([PD]);
  const one = make(A, PD);
  assert.ok(one.equals(make(A, PD)), 'deterministic');
  const pack = read(one);
  assert.equal(pack.manifest.course, PD);
  assert.equal(pack.manifest.version, 1);
  assert.equal(pack.manifest.lessons.total, 25);
  assert.deepEqual(pack.manifest.topics, Object.keys(rj(join(A, 'courses', PD, 'course.json')).placements).sort());
  assert.match(pack.manifest.created, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(packName(pack.manifest), `${PD}-v1.adhy`);
  const B = emptyRoot();
  const r = applyImport(B, pack, { code: REPO });
  assert.equal(r.action, 'install');
  for (const f of pack.manifest.files) assert.equal(sha256(readFileSync(join(B, f.path))), f.sha256, f.path);
  const index = rj(join(B, 'courses', 'index.json'));
  assert.deepEqual(index.courses, [PD]);
  assert.deepEqual(index.sections[PD], rj(join(REPO, 'courses', 'index.json')).sections[PD]);
  assert.deepEqual(index.practice, [PD]);
  const again = read(make(B, PD));
  assert.deepEqual(again.manifest.files, pack.manifest.files, 'export → import → export: the same files');
  assert.equal(again.manifest.content_sha256, pack.manifest.content_sha256);
  assert.deepEqual(pack.manifest.left_out, { 'build records': 2 }, 'the first export left out two findings files; the copy never had them');
  assert.ok(make(B, PD).equals(make(B, PD)), 'and the copy is deterministic too');
  assert.ok(existsSync(join(B, 'framework', 'profiles.json')) && existsSync(join(B, 'sheets', 'index.json')), 'a fresh content folder gets the shared framework and problem lists');
  assert.equal(readdirSync(B).filter((n) => n.startsWith('.adhy-')).length, 0, 'no staging folders left');
});

test('export leaves out change requests, uploads, build records and question sets from the learner’s own files; public sets keep their links', () => {
  const root = rootWith([PD]);
  const cdir = join(root, 'courses', PD);
  wj(join(cdir, 'changes', '1.json'), { schema: 'adhy.change/1', request: { text: 'my notes', files: [{ name: 'my-paper.pdf' }] } });
  mkdirSync(join(cdir, 'uploads'), { recursive: true });
  writeFileSync(join(cdir, 'uploads', 'my-paper.pdf'), 'private');
  wj(join(cdir, 'runs', 'tutor-e2e.json'), { answers: ['private tutor text'] });
  // A question bank with one public set and one set from the learner's own file.
  const papers = rj(join(REPO, 'courses', 'aws-certified-cloud-practitioner-clf2', 'sections', 'aws-certified-cloud-practitioner-clf2-papers.json'));
  const pub = papers.sets[0];
  const own = { ...pub, id: 'my-own-paper', title: 'My own paper', source: { title: 'my-paper.pdf', file: 'my-paper.pdf', kind: 'own-file', fetched: '2026-11-20' }, questions: pub.questions.map((q) => q.replace(pub.id, 'my-own-paper')) };
  const section = { ...papers, id: 'python-decorators-papers', course: PD, sets: [pub, own], questions: [...papers.questions.filter((q) => q.set === pub.id), ...papers.questions.filter((q) => q.set === pub.id).map((q) => ({ ...q, id: q.id.replace(pub.id, 'my-own-paper'), set: 'my-own-paper' }))] };
  assert.deepEqual(v('section', section), []);
  wj(join(cdir, 'sections', 'python-decorators-papers.json'), section);
  const ix = rj(join(root, 'courses', 'index.json'));
  ix.sections[PD].push('python-decorators-papers');
  wj(join(root, 'courses', 'index.json'), ix);
  const pack = read(make(root, PD));
  const paths = pack.manifest.files.map((f) => f.path);
  assert.ok(paths.every((p) => p.startsWith(`courses/${PD}/`) || pack.manifest.topics.some((t) => p.startsWith(`atlas/topics/${t}/`))), 'only the course folder and its topics');
  assert.ok(!paths.some((p) => /\/(changes|uploads)\//.test(p) || /runs\/(?!architect-1)/.test(p) || /(^|\/)me\//.test(p)), paths.filter((p) => /changes|uploads|runs/.test(p)).join(', '));
  assert.ok(paths.includes(`courses/${PD}/runs/architect-1.json`), 'the build record the app reads stays');
  assert.ok(!paths.some((p) => p.includes('/findings/')), 'findings files not listed in the index are build records');
  const shared = pack.json.get(`courses/${PD}/sections/python-decorators-papers.json`);
  assert.deepEqual(shared.sets.map((s) => s.id), [pub.id]);
  assert.equal(shared.sets[0].source.url, pub.source.url, 'the public set keeps its link and attribution');
  assert.ok(shared.questions.every((q) => q.set === pub.id));
  assert.deepEqual(pack.manifest.left_out, { 'build records': 3, 'change requests': 1, 'question sets from your own files': 1, uploads: 1 });
  assert.ok(pack.manifest.index.sections.includes('python-decorators-papers'));
  const text = make(root, PD).toString('latin1');
  assert.ok(!text.includes('My own paper') && !text.includes('private tutor text'), 'nothing private in the bytes (names are stored uncompressed)');
});

const cli = (args, env) => new Promise((resolve) => execFile(process.execPath, [join(REPO, 'tools', 'adhy.mjs'), ...args], { env: { ...process.env, ...env }, cwd: tmpdir() }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr })));

test('adhy pack: export validates first (a missing lesson is refused), writes the file; pack index lists it; pack import installs it', async () => {
  const root = rootWith([PD]);
  const out = tmp('adhy-pack-out-');
  const ok = await cli(['pack', 'export', '--course', PD, '--out', join(out, 'pd.adhy'), '--json'], { ADHY_ROOT: root });
  assert.equal(ok.code, 0, ok.stderr || ok.stdout);
  const res = JSON.parse(ok.stdout.trim());
  assert.equal(res.name, `${PD}-v1.adhy`);
  assert.ok(readFileSync(join(out, 'pd.adhy')).equals(make(root, PD)), 'the command line makes the same bytes');
  const broken = rootWith([PD]);
  rmSync(join(broken, 'atlas', 'topics', 'pd-closures'), { recursive: true });
  const bad = await cli(['pack', 'export', '--course', PD, '--out', join(out, 'bad.adhy'), '--json'], { ADHY_ROOT: broken });
  assert.equal(bad.code, 1);
  const why = JSON.parse(bad.stdout.trim().split('\n').pop());
  assert.equal(why.code, 'invalid');
  assert.ok(why.details.some((d) => /pd-closures/.test(d)), why.details.join('\n'));
  assert.equal(existsSync(join(out, 'bad.adhy')), false);
  const ix = await cli(['pack', 'index', out, '--base-url', 'https://example.com/courses/', '--title', 'Mine']);
  assert.equal(ix.code, 0, ix.stderr);
  const index = rj(join(out, 'index.json'));
  assert.deepEqual(v('pack-index', index), []);
  assert.equal(index.packs[0].url, 'https://example.com/courses/pd.adhy');
  assert.equal(index.packs[0].sha256, sha256(readFileSync(join(out, 'pd.adhy'))));
  const dest = emptyRoot();
  const imp = await cli(['pack', 'import', join(out, 'pd.adhy'), '--root', dest]);
  assert.equal(imp.code, 0, imp.stderr);
  assert.match(imp.stdout, /done: installed/);
  assert.deepEqual(rj(join(dest, 'courses', 'index.json')).courses, [PD]);
});

test('refused: a file that does not match its checksum (and nothing is written)', () => {
  const root = rootWith([PD]);
  const tampered = remake(root, PD, (c) => { const f = c.entries.find((e) => e.path.endsWith('/course.json')); f.data = Buffer.from(f.data.toString().replace('"Python', '"Snake')); }, { keepList: true });
  refused(() => read(tampered), 'bad_checksum');
  const c = collectCourse(root, PD);
  c.manifest.size += 1;
  refused(() => read(packBytes(c)), 'bad_checksum');
  const d = collectCourse(root, PD);
  d.manifest.content_sha256 = 'a'.repeat(64);
  refused(() => read(packBytes(d)), 'bad_checksum');
});

test('refused: zip slip, absolute paths, backslashes, symlinks and other non-regular files, duplicates', () => {
  const one = (e) => rawZip([{ name: 'pack.json', data: Buffer.from('{}') }, e]);
  for (const name of ['../../evil.json', '/etc/evil.json', 'courses/x/../../evil.json', 'courses\\x\\evil.json', 'C:/evil.json', 'courses//x.json']) refused(() => read(one({ name, data: Buffer.from('{}') })), 'bad_name');
  refused(() => read(one({ name: 'courses/x/link.json', data: Buffer.from('/etc/passwd'), mode: 0o120777 })), 'symlink');
  refused(() => read(one({ name: 'courses/x/fifo.json', data: Buffer.from(''), mode: 0o010644 })), 'not_a_file');
  refused(() => read(rawZip([{ name: 'pack.json', data: Buffer.from('{}') }, { name: 'PACK.json', data: Buffer.from('{}') }])), 'duplicate');
  refused(() => read(Buffer.from('not a zip at all, just text')), 'not_zip');
});

test('refused: zip bombs (a huge ratio, a size that lies, too many files, too much in total)', () => {
  const zeros = Buffer.alloc(20 * 1024 * 1024);
  refused(() => read(rawZip([{ name: 'pack.json', data: zeros, method: 8 }])), 'bomb');
  // Declares 100 bytes, inflates to 1 MB: the inflate stops at the declared size.
  const big = Buffer.alloc(1024 * 1024, 7);
  refused(() => read(rawZip([{ name: 'pack.json', data: big, method: 8, usize: 100 }])), 'bomb');
  refused(() => read(rawZip(Array.from({ length: 12 }, (_, i) => ({ name: `f${i}.json`, data: Buffer.from('{}') }))), { limits: { maxFiles: 10 } }), 'too_many_files');
  refused(() => read(rawZip([{ name: 'a.json', data: Buffer.alloc(3000, 1) }, { name: 'b.json', data: Buffer.alloc(3000, 1) }]), { limits: { maxTotal: 5000 } }), 'too_large');
  refused(() => read(Buffer.alloc(2000, 1), { limits: { maxPack: 1000 } }), 'too_large');
});

test('refused: a file that fails its schema, an unlisted file, a path a course may not hold, questions from someone’s own file, a newer app', () => {
  const root = rootWith([PD]);
  const schemaBad = remake(root, PD, (c) => { const f = c.entries.find((e) => e.path === 'atlas/topics/pd-closures/topic.json'); const t = JSON.parse(f.data); t.size = 'enormous'; f.data = Buffer.from(JSON.stringify(t)); });
  assert.throws(() => read(schemaBad), (e) => e.code === 'schema' && e.details.some((d) => d.startsWith('atlas/topics/pd-closures/topic.json')));
  const notJson = remake(root, PD, (c) => { c.entries.find((e) => e.path.endsWith('/sources.json')).data = Buffer.from('{ nope'); });
  refused(() => read(notJson), 'bad_json');
  const c = collectCourse(root, PD);
  const extra = writeZip([{ name: 'pack.json', data: Buffer.from(`${JSON.stringify(c.manifest)}\n`) }, ...c.entries.map((f) => ({ name: f.path, data: f.data })), { name: 'zz-extra.json', data: Buffer.from('{}') }]);
  refused(() => read(extra), 'unlisted_file');
  const privatePath = remake(root, PD, (cc) => { cc.entries.push({ path: `courses/${PD}/changes/1.json`, data: Buffer.from('{}') }); });
  refused(() => read(privatePath), 'not_allowed');
  const exe = remake(root, PD, (cc) => { cc.entries.push({ path: `courses/${PD}/run.sh.json`, data: Buffer.from('{}') }); });
  refused(() => read(exe), 'not_allowed');
  const papers = rj(join(REPO, 'courses', 'aws-certified-cloud-practitioner-clf2', 'sections', 'aws-certified-cloud-practitioner-clf2-papers.json'));
  const ownSection = { ...papers, id: 'pd-own', course: PD, sets: [{ ...papers.sets[0], source: { title: 'x.pdf', kind: 'own-file', fetched: '2026-11-20' } }], questions: papers.questions.filter((q) => q.set === papers.sets[0].id) };
  const own = remake(root, PD, (cc) => { cc.entries.push({ path: `courses/${PD}/sections/pd-own.json`, data: Buffer.from(JSON.stringify(ownSection)) }); });
  refused(() => read(own), 'private_file');
  const future = remake(root, PD, (cc) => { cc.manifest.needs.app = '99.0.0'; });
  refused(() => read(future), 'needs_newer_app');
  const wrongId = remake(root, PD, (cc) => { cc.manifest.course = 'someone-else'; });
  refused(() => read(wrongId), 'not_allowed');
  const missing = remake(root, PD, (cc) => { cc.entries = cc.entries.filter((e) => !e.path.startsWith('atlas/topics/pd-closures/')); });
  refused(() => read(missing), 'missing_topic');
  assert.throws(() => read(rawZip([{ name: 'courses/x/course.json', data: Buffer.from('{}') }])), (e) => e.code === 'no_manifest');
});

// A newer version of a course: `edit(root)` changes the copy, then the version goes up.
function bumped(root, id, version, edit = () => {}) {
  edit(root);
  const p = join(root, 'courses', id, 'course.json');
  const c = rj(p);
  c.version = version;
  c.committed_route.version = version;
  wj(p, c);
  return make(root, id);
}

test('versions: an older one is refused unless forced; the same one changes nothing', () => {
  const dest = emptyRoot();
  const src = rootWith([PD]);
  const v1 = make(src, PD);
  const v2 = bumped(src, PD, 2);
  assert.equal(applyImport(dest, read(v2), { code: REPO }).action, 'install');
  const same = applyImport(dest, read(v2), { code: REPO });
  assert.deepEqual([same.action, same.changed], ['same', false]);
  assert.equal(planImport(dest, read(v1)).action, 'older');
  refused(() => applyImport(dest, read(v1), { code: REPO }), 'older');
  assert.equal(rj(join(dest, 'courses', PD, 'course.json')).version, 2, 'nothing changed');
  const forced = applyImport(dest, read(v1), { code: REPO, force: true });
  assert.deepEqual([forced.action, forced.changed], ['older', true]);
  assert.equal(rj(join(dest, 'courses', PD, 'course.json')).version, 1);
});

test('a lesson id another installed course also uses, with different content, is refused; identical content is shared', () => {
  const dest = emptyRoot();
  const src = rootWith([PD]);
  applyImport(dest, read(make(src, PD)), { code: REPO });
  // Another course placing pd-closures (a copy of python-decorators under a new id).
  const other = rootWith([PD]);
  cpSync(join(other, 'courses', PD), join(other, 'courses', 'decorators-copy'), { recursive: true });
  const cj = rj(join(other, 'courses', 'decorators-copy', 'course.json'));
  wj(join(other, 'courses', 'decorators-copy', 'course.json'), { ...cj, id: 'decorators-copy' });
  for (const f of readdirSync(join(other, 'courses', 'decorators-copy', 'sections'))) { const s = rj(join(other, 'courses', 'decorators-copy', 'sections', f)); wj(join(other, 'courses', 'decorators-copy', 'sections', f), { ...s, course: 'decorators-copy' }); }
  const ix = rj(join(other, 'courses', 'index.json'));
  wj(join(other, 'courses', 'index.json'), { ...ix, courses: [PD, 'decorators-copy'] });
  assert.equal(planImport(dest, read(make(other, 'decorators-copy'))).conflicts.length, 0, 'identical lessons: shared, no conflict');
  const t = rj(join(other, 'atlas', 'topics', 'pd-closures', 'topic.json'));
  wj(join(other, 'atlas', 'topics', 'pd-closures', 'topic.json'), { ...t, title: `${t.title} (their version)` });
  const pack = read(make(other, 'decorators-copy'));
  const plan = planImport(dest, pack);
  assert.deepEqual(plan.conflicts.map((c) => [c.topic, c.courses]), [['pd-closures', [PD]]]);
  assert.throws(() => applyImport(dest, pack, { code: REPO }), (e) => e.code === 'topic_conflict' && /also uses/.test(e.message) && e.message.includes(PD));
  assert.deepEqual(rj(join(dest, 'courses', 'index.json')).courses, [PD], 'nothing installed');
  assert.ok(!rj(join(dest, 'atlas', 'topics', 'pd-closures', 'topic.json')).title.includes('their version'), 'the other course’s lesson is untouched');
});

test('update: progress stays, lesson patches move to the nearest block, the preview lists added, changed and removed lessons; remove keeps progress', () => {
  const home = tmp('adhy-pack-home-');
  const where = layout(home, { packaged: true });
  const lib = where.content;
  ensureRoot(lib, REPO);
  const src = rootWith([EMB]);
  applyImport(lib, read(make(src, EMB)), { code: REPO, source: 'file' });
  // The learner's progress, with a lesson patch on block 03 of the cosine lesson and one on block 12 (in a beat that
  // the update removes). It lives in me/, which no import touches.
  mkdirSync(join(where.me, 'events'), { recursive: true });
  const events = [{ id: 'e1', type: 'bridge_insert', topic: 'emb-cosine', anchor: { topic: 'emb-cosine', block: 'blk-emb-cosine-03' } }, { id: 'e2', type: 'bridge_insert', topic: 'emb-cosine', anchor: { topic: 'emb-cosine', block: 'blk-emb-cosine-12' } }];
  writeFileSync(join(where.me, 'events', 'dev-a.jsonl'), events.map((e) => JSON.stringify(e)).join('\n') + '\n');
  wj(where.progress, { format: 'adhy.me/1', rev: 3 });
  const before = Object.fromEntries(['events/dev-a.jsonl', 'progress.json'].map((f) => [f, readFileSync(join(where.me, f), 'utf8')]));
  // Version 2: block 03 is gone from the first beat, the second beat is gone, a lesson is added and one dropped.
  const v2 = bumped(src, EMB, 2, (r) => {
    const tp = join(r, 'atlas', 'topics', 'emb-cosine', 'topic.json');
    const t = rj(tp);
    t.parts[0].beats[0].blocks = t.parts[0].beats[0].blocks.filter((b) => b.id !== 'blk-emb-cosine-03');
    t.parts[0].beats.splice(1, 1);
    wj(tp, t);
    cpSync(join(r, 'atlas', 'topics', 'emb-pooling'), join(r, 'atlas', 'topics', 'emb-extra'), { recursive: true });
    const x = rj(join(r, 'atlas', 'topics', 'emb-extra', 'topic.json'));
    wj(join(r, 'atlas', 'topics', 'emb-extra', 'topic.json'), { ...x, id: 'emb-extra', title: 'An extra lesson' });
    const cp = join(r, 'courses', EMB, 'course.json');
    const c = rj(cp);
    c.placements['emb-extra'] = { ...c.placements['emb-pooling'], order: 99 };
    delete c.placements['emb-hybrid'];
    wj(cp, c);
  });
  const pack = read(v2);
  const plan = planImport(lib, pack);
  assert.equal(plan.action, 'update');
  assert.deepEqual([plan.from, plan.version], [1, 2]);
  assert.deepEqual(plan.lessons.added.map((x) => x.id), ['emb-extra']);
  assert.deepEqual(plan.lessons.changed.map((x) => x.id), ['emb-cosine']);
  assert.deepEqual(plan.lessons.removed.map((x) => x.id), ['emb-hybrid']);
  const r = applyImport(lib, pack, { code: REPO });
  assert.equal(r.changed, true);
  assert.ok(r.reanchored >= 10);
  const moved = rj(join(lib, 'courses', EMB, 'reanchor.json'));
  assert.equal(moved.blocks['emb-cosine']['blk-emb-cosine-03'], 'blk-emb-cosine-04', 'same beat, same position');
  assert.equal(moved.blocks['emb-cosine']['blk-emb-cosine-12'], 'blk-emb-cosine-08', 'its beat is gone: the nearest earlier block');
  assert.deepEqual(moved.updates, [{ from: 1, to: 2 }]);
  assert.ok(rj(join(lib, 'courses', 'index.json')).reanchor.includes(EMB));
  const newBlocks = new Set(rj(join(lib, 'atlas', 'topics', 'emb-cosine', 'topic.json')).parts.flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => x.id))));
  for (const e of events) {
    const a = reanchorBlock(e.anchor, moved);
    assert.ok(newBlocks.has(a.block), `${e.anchor.block} → ${a.block} exists in the new lesson`);
    assert.equal(a.moved_from, e.anchor.block);
  }
  assert.deepEqual(reanchorBlock({ topic: 'emb-cosine', block: 'blk-emb-cosine-01' }, moved), { topic: 'emb-cosine', block: 'blk-emb-cosine-01' }, 'a surviving block stays');
  for (const [f, text] of Object.entries(before)) assert.equal(readFileSync(join(where.me, f), 'utf8'), text, `me/${f} untouched`);
  assert.ok(existsSync(join(lib, 'atlas', 'topics', 'emb-hybrid', 'topic.json')), 'a dropped lesson stops showing, its files stay');
  // Remove, then add again: progress was never touched, the course is back with the same ids.
  const removed = removeCourse(lib, EMB, { builtIn: true });
  assert.ok(removed.topics > 10);
  assert.equal(existsSync(join(lib, 'courses', EMB)), false);
  assert.ok(!rj(join(lib, 'courses', 'index.json')).courses.includes(EMB));
  assert.ok(readRegistry(lib).removed[EMB], 'remembered as removed, so an app update does not bring it back');
  for (const [f, text] of Object.entries(before)) assert.equal(readFileSync(join(where.me, f), 'utf8'), text, `me/${f} untouched by remove`);
  applyImport(lib, pack, { code: REPO });
  assert.deepEqual(listInstalled(lib).map((c) => [c.id, c.version]), [[EMB, 2]]);
  assert.equal(readRegistry(lib).removed[EMB], undefined);
});

test('update keeps a lesson written here when the new version only has it unwritten, and the course’s change requests', () => {
  const dest = emptyRoot();
  const src = rootWith([PD]);
  applyImport(dest, read(make(src, PD)), { code: REPO });
  const stubId = Object.keys(rj(join(dest, 'courses', PD, 'course.json')).placements).find((t) => rj(join(dest, 'atlas', 'topics', t, 'topic.json')).status === 'stub');
  const tp = join(dest, 'atlas', 'topics', stubId, 'topic.json');
  const written = rj(join(REPO, 'atlas', 'topics', 'pd-closures', 'topic.json'));
  wj(tp, { ...written, id: stubId, title: 'Written on this computer' });
  wj(join(dest, 'courses', PD, 'changes', '1.json'), { schema: 'adhy.change/1', mine: true });
  const v2 = bumped(src, PD, 2, (r) => { const p = join(r, 'atlas', 'topics', stubId, 'topic.json'); wj(p, { ...rj(p), title: 'Renamed upstream' }); });
  const plan = planImport(dest, read(v2));
  assert.deepEqual(plan.kept.map((k) => k.id), [stubId]);
  applyImport(dest, read(v2), { code: REPO });
  assert.equal(rj(tp).title, 'Written on this computer');
  assert.deepEqual(rj(join(dest, 'courses', PD, 'changes', '1.json')), { schema: 'adhy.change/1', mine: true }, 'the learner’s change request stays with the course');
  assert.equal(rj(join(dest, 'courses', PD, 'course.json')).version, 2);
});

test('blockMap: vanished blocks go to the same beat and position, else the nearest earlier survivor, else the first block', () => {
  const t = (beats) => ({ parts: [{ id: 'p', beats: beats.map(([id, blocks]) => ({ id, blocks: blocks.map((b) => ({ id: b })) })) }] });
  const before = t([['a', ['b1', 'b2', 'b3']], ['b', ['b4', 'b5']], ['c', ['b6']]]);
  const after = t([['a', ['b1', 'b3']], ['c', ['b6', 'b7']]]);
  assert.deepEqual(blockMap(before, after), { b2: 'b3', b4: 'b3', b5: 'b3' });
  assert.deepEqual(blockMap(t([['x', ['q']]]), t([['y', ['z']]])), { q: 'z' });
  assert.deepEqual(blockMap(before, t([])), {});
});

// A local http server for the remote tests: index.json, course files, redirects.
async function host(routes) {
  const server = createServer((req, res) => {
    const r = routes[req.url];
    if (!r) { res.writeHead(404); return res.end(); }
    if (r.redirect) { res.writeHead(302, { location: r.redirect }); return res.end(); }
    res.writeHead(200, { 'content-type': r.type || 'application/octet-stream' });
    res.end(r.body);
  });
  const port = await listen(server, 0);
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((d) => { server.closeAllConnections(); server.close(d); }) };
}

test('remote: the course list over local http only when allowed, urls resolved against it; https enforced on every redirect; a download must match its sha256', async () => {
  const root = rootWith([PD]);
  const buf = make(root, PD);
  const sha = sha256(buf);
  const routes = {};
  const h = await host(routes);
  try {
    routes['/index.json'] = { type: 'application/json', body: JSON.stringify({ format: 'adhy.pack-index/1', packs: [{ id: PD, title: 'PD', version: 1, size: buf.length, url: 'files/pd.adhy', sha256: sha }, { id: 'bad', title: 'x', version: 1, size: 1, url: 'ftp://x/y.adhy', sha256: sha }] }) };
    routes['/files/pd.adhy'] = { body: buf };
    routes['/go-away'] = { redirect: 'http://example.com/pd.adhy' };
    routes['/bad.json'] = { type: 'application/json', body: '{"packs":[{"id":"../x"}]}' };
    await assert.rejects(fetchIndex(`${h.url}/index.json`, { validate: v }), (e) => e.code === 'not_https');
    const index = await fetchIndex(`${h.url}/index.json`, { validate: v, allowLocalHttp: true });
    assert.deepEqual(index.packs.map((p) => p.url), [`${h.url}/files/pd.adhy`], 'relative url resolved; a non-https one dropped');
    assert.ok((await downloadPack(index.packs[0].url, sha, { allowLocalHttp: true })).equals(buf));
    await assert.rejects(downloadPack(index.packs[0].url, 'b'.repeat(64), { allowLocalHttp: true }), (e) => e.code === 'bad_checksum');
    await assert.rejects(downloadPack(index.packs[0].url, null, { allowLocalHttp: true }), (e) => e.code === 'bad_index', 'the Library always needs a checksum');
    await assert.rejects(downloadPack(`${h.url}/go-away`, sha, { allowLocalHttp: true }), (e) => e.code === 'not_https', 'a redirect to plain http elsewhere is refused');
    await assert.rejects(fetchIndex(`${h.url}/bad.json`, { validate: v, allowLocalHttp: true }), (e) => e.code === 'bad_index');
    await assert.rejects(downloadPack(`${h.url}/files/pd.adhy`, sha, { allowLocalHttp: true, max: 100 }), (e) => e.code === 'too_large');
    assert.throws(() => checkUrl('http://example.com/x'), (e) => e.code === 'not_https');
    assert.throws(() => checkUrl('https://user:pw@example.com/x'), (e) => e.code === 'bad_url');
    assert.throws(() => checkUrl('http://10.0.0.1/x', { allowLocalHttp: true }), (e) => e.code === 'not_https', 'local http means loopback only');
    assert.equal(checkUrl('https://raw.githubusercontent.com/u/r/main/index.json').host, 'raw.githubusercontent.com');
  } finally { await h.close(); }
});

const ORIGIN = 'http://127.0.0.1:7777';
const TOKEN = 'packs-test-token-0123456789abcdef';
function call(port, method, path, { body, raw, origin = ORIGIN, token = TOKEN, host } = {}) {
  return new Promise((resolve, reject) => {
    const data = raw || (body ? Buffer.from(JSON.stringify(body)) : null);
    const headers = { ...(origin ? { origin } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(data ? { 'content-type': raw ? 'application/octet-stream' : 'application/json', 'content-length': data.length } : {}), ...(host ? { host } : {}) };
    const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => { const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => { const b = Buffer.concat(chunks); let j = null; try { j = JSON.parse(b.toString()); } catch { /* bytes */ } resolve({ status: res.statusCode, headers: res.headers, json: j, bytes: b }); }); });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('bridge /library: token, Origin and Host checked on every endpoint; import → preview → install → list → export → remove → add back; a remote download with the wrong sha256 is refused', async () => {
  const root = emptyRoot();
  const src = rootWith([PD]);
  const buf = make(src, PD);
  const packs = createPacks({ root, code: REPO, allowLocalHttp: true });
  const bridge = createBridge({ providers: {}, token: TOKEN, origins: [ORIGIN], packs });
  const port = await listen(bridge, 0);
  const routes = {};
  const h = await host(routes);
  try {
    const endpoints = [['GET', '/library'], ['GET', '/library/export?course=x'], ['GET', '/library/staged?id=x'], ['POST', '/library/import'], ['POST', '/library/fetch'], ['POST', '/library/apply'], ['POST', '/library/cancel'], ['POST', '/library/remove'], ['POST', '/library/remote'], ['POST', '/library/builtin']];
    for (const [m, p] of endpoints) {
      assert.equal((await call(port, m, p, { body: {}, token: null })).status, 401, `${m} ${p} without the token`);
      assert.equal((await call(port, m, p, { body: {}, origin: null })).status, 403, `${m} ${p} without an origin`);
      assert.equal((await call(port, m, p, { body: {}, origin: 'http://evil.example' })).status, 403, `${m} ${p} from another site`);
      assert.equal((await call(port, m, p, { body: {}, host: `evil.example:${port}` })).status, 403, `${m} ${p} through DNS rebinding`);
    }
    const staged = await call(port, 'POST', '/library/import', { raw: buf });
    assert.equal(staged.status, 200, JSON.stringify(staged.json));
    assert.match(staged.json.id, /^imp-[a-f0-9]{16}$/);
    assert.equal(staged.json.preview.action, 'install');
    assert.equal((await call(port, 'GET', `/library/staged?id=${staged.json.id}`)).json.preview.course, PD);
    assert.equal((await call(port, 'GET', '/library')).json.courses.length, 0, 'nothing written before apply');
    const bad = await call(port, 'POST', '/library/import', { raw: Buffer.from('PK nope') });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.code, 'not_zip');
    const applied = await call(port, 'POST', '/library/apply', { body: { id: staged.json.id } });
    assert.equal(applied.status, 200, JSON.stringify(applied.json));
    assert.equal((await call(port, 'POST', '/library/apply', { body: { id: staged.json.id } })).status, 404, 'a staged import is used once');
    assert.equal((await call(port, 'POST', '/library/apply', { body: { id: '../../etc' } })).status, 404);
    const list = (await call(port, 'GET', '/library')).json;
    assert.deepEqual(list.courses.map((c) => [c.id, c.version, c.lessons.total, c.builtIn]), [[PD, 1, 25, true]]);
    const ex = await call(port, 'GET', `/library/export?course=${PD}`);
    assert.equal(ex.status, 200, ex.bytes.toString().slice(0, 300));
    assert.equal(ex.headers['content-type'], 'application/x-adhyayan-course');
    assert.match(ex.headers['content-disposition'], /filename="python-decorators-v1\.adhy"/);
    assert.equal(read(ex.bytes).manifest.content_sha256, read(buf).manifest.content_sha256, 'the exported course is the course that was imported');
    assert.equal((await call(port, 'GET', '/library/export?course=nope')).status, 404);
    // Remote: the right sha installs nothing yet (preview), the wrong one is refused.
    routes['/index.json'] = { type: 'application/json', body: JSON.stringify({ packs: [{ id: PD, title: 'PD', version: 1, size: buf.length, url: 'pd.adhy', sha256: sha256(buf) }] }) };
    routes['/pd.adhy'] = { body: buf };
    const remote = await call(port, 'POST', '/library/remote', { body: { url: `${h.url}/index.json` } });
    assert.equal(remote.status, 200, JSON.stringify(remote.json));
    assert.deepEqual(remote.json.packs.map((p) => [p.id, p.status]), [[PD, 'installed']]);
    const wrong = await call(port, 'POST', '/library/fetch', { body: { url: `${h.url}/pd.adhy`, sha256: 'c'.repeat(64) } });
    assert.equal(wrong.status, 422);
    assert.equal(wrong.json.code, 'bad_checksum');
    const right = await call(port, 'POST', '/library/fetch', { body: { url: `${h.url}/pd.adhy`, sha256: sha256(buf) } });
    assert.equal(right.json.preview.action, 'same');
    assert.equal((await call(port, 'POST', '/library/remote', { body: { url: 'http://example.com/index.json' } })).json.code, 'not_https');
    const removed = await call(port, 'POST', '/library/remove', { body: { course: PD } });
    assert.equal(removed.status, 200);
    assert.deepEqual((await call(port, 'GET', '/library')).json.courses, []);
    const back = await call(port, 'POST', '/library/builtin', { body: { course: PD } });
    assert.equal(back.json.preview.action, 'install');
    assert.equal((await call(port, 'POST', '/library/apply', { body: { id: back.json.id } })).status, 200);
    assert.equal((await call(port, 'POST', '/library/builtin', { body: { course: 'not-a-course' } })).status, 404);
    // The working copy's own courses are not removed from the repo.
    const dev = createPacks({ root: REPO, code: REPO });
    assert.throws(() => dev.remove(PD), (e) => e.code === 'working_copy');
  } finally {
    await h.close();
    bridge.closeAllConnections();
    await new Promise((d) => bridge.close(d));
  }
});

test('built-in sync (installed app): a course the learner removed is not brought back by an app update', () => {
  const code = tmp('adhy-pack-code-');
  const w = (rel, x) => wj(join(code, rel), x);
  w('courses/index.json', { courses: ['a', 'b'], sections: { a: ['s'], b: ['t'] }, practice: ['a', 'b'] });
  w('courses/a/course.json', { id: 'a', placements: { ta: {}, shared: {} } });
  w('courses/b/course.json', { id: 'b', placements: { tb: {}, shared: {} } });
  for (const t of ['ta', 'tb', 'shared']) w(`atlas/topics/${t}/topic.json`, { id: t });
  w('framework/profiles.json', {});
  const to = join(tmp('adhy-pack-home-'), 'library');
  syncLibrary({ code, to, version: '1' });
  wj(join(to, '.courses.json'), { format: 'adhy.installed/1', courses: {}, removed: { b: '2026-11-21T00:00:00Z' } });
  rmSync(join(to, 'courses', 'b'), { recursive: true });
  rmSync(join(to, 'atlas', 'topics', 'tb'), { recursive: true });
  wj(join(to, 'courses', 'index.json'), { courses: ['a'], sections: { a: ['s'] }, practice: ['a'] });
  w('courses/b/course.json', { id: 'b', placements: { tb: {}, shared: {} }, v: 2 });
  w('atlas/topics/shared/topic.json', { id: 'shared', v: 2 });
  syncLibrary({ code, to, version: '2' });
  assert.equal(existsSync(join(to, 'courses', 'b')), false, 'the removed course stays removed');
  assert.equal(existsSync(join(to, 'atlas', 'topics', 'tb')), false, 'and its own topics');
  assert.deepEqual(rj(join(to, 'atlas', 'topics', 'shared', 'topic.json')), { id: 'shared', v: 2 }, 'a topic another course uses is still updated');
  assert.deepEqual(rj(join(to, 'courses', 'index.json')), { courses: ['a'], sections: { a: ['s'] }, practice: ['a'] });
});

test('the content folder: ADHY_CONTENT (or a --content folder) moves course content in development; packaged stays in <home>/library', () => {
  assert.equal(layout('/tmp/h', { env: { ADHY_CONTENT: '/tmp/c' } }).content, '/tmp/c');
  assert.equal(layout('/tmp/h', { content: '/tmp/d', env: { ADHY_CONTENT: '/tmp/c' } }).content, '/tmp/d');
  assert.equal(layout('/tmp/h', { packaged: true, env: { ADHY_CONTENT: '/tmp/c' } }).content, '/tmp/h/library');
  assert.equal(layout('/tmp/h', { env: {} }).content, REPO);
  assert.equal(createHash('sha256').update('').digest('hex'), sha256(''));
});
