// `adhy pack …`: course files (.adhy) from the command line. The content folder is ADHY_ROOT, `--root <dir>`,
// `--library` (the installed app's library) or ADHY_CONTENT, else this repo (tools/node.mjs ROOT).
//
//   pack export --course <id> [--out file] [--json]     validate, then write <id>-v<version>.adhy (or --out)
//   pack import <file|url> [--sha256 hex] [--force] [--dry-run] [--json]
//                                                       check, preview, install or update (same version: nothing;
//                                                       older: refused unless --force)
//   pack index <dir> [--base-url url] [--out file] [--title t]
//                                                       index.json for a folder of .adhy files, to publish with them
//   pack list                                           installed courses
//   pack remove --course <id>                           remove a course (progress stays in me/)
//   pack builtins [--out dir]                           the app's own courses as .adhy files (npm run dist)
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ROOT, CODE_ROOT, validator } from './node.mjs';
import { courseReport } from './validate.mjs';
import { collectCourse, packBytes, packName, readPack, packSummary, PackError, INDEX_FORMAT, PACK_EXT } from '../bridge/pack.mjs';
import { planImport, applyImport, removeCourse, listInstalled } from '../bridge/install.mjs';
import { downloadPack, checkUrl } from '../bridge/remote.mjs';

const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const names = (l) => l.map((x) => x.title).join(', ');
const builtIns = () => { try { return new Set(JSON.parse(readFileSync(join(CODE_ROOT, 'courses', 'index.json'), 'utf8')).courses); } catch { return new Set(); } };

// Validates the course (adhy validate's checks and every topic it places), then packs it.
export function exportCourse(courseId, { root = ROOT, created = null } = {}) {
  const r = courseReport(courseId);
  const reasons = [
    ...r.schemaErrors.map((s) => `${s.path} fails its schema: ${s.errors[0]}`),
    ...r.blockers.map((b) => `lint ${b.id}: ${b.detail}`),
    ...r.g1Failures,
  ];
  const c = collectCourse(root, courseId, { created });
  reasons.push(...c.problems);
  if (reasons.length) throw new PackError('invalid', `“${courseId}” does not pass validation; fix it before sharing`, reasons.slice(0, 30));
  // The finished file must read back cleanly, exactly as an importer will read it.
  const buf = packBytes(c);
  readPack(buf, { validate: validator() });
  return { buf, manifest: c.manifest, name: packName(c.manifest) };
}

function printPlan(p) {
  const verb = { install: 'install', update: `update ${p.from} → ${p.version}`, same: `version ${p.version} is already installed`, older: `older than the installed version ${p.from}` }[p.action];
  console.log(`${p.title} (${p.course}) v${p.version}: ${verb}`);
  console.log(`  ${p.topics} lessons (${p.written} written) · ${p.files} files · ${kb(p.size)}`);
  if (p.action !== 'install') {
    const { added, changed, removed } = p.lessons;
    console.log(`  lessons: ${added.length} added, ${changed.length} changed, ${removed.length} removed`);
    if (added.length) console.log(`    added: ${names(added)}`);
    if (changed.length) console.log(`    changed: ${names(changed)}`);
    if (removed.length) console.log(`    removed (your progress on them is kept, they stop showing): ${names(removed)}`);
    if (p.kept.length) console.log(`    kept as written here: ${names(p.kept)}`);
  }
  for (const c of p.conflicts) console.log(`  ✗ lesson ${c.topic} is also used by ${c.courses.join(', ')} with different content`);
}

async function importCmd(src, flag, has) {
  const json = has('json');
  let buf;
  if (/^https?:\/\//i.test(src)) {
    checkUrl(src, { allowLocalHttp: process.env.ADHY_ALLOW_LOCAL_HTTP === '1' });
    buf = await downloadPack(src, flag('sha256') || null, { allowLocalHttp: process.env.ADHY_ALLOW_LOCAL_HTTP === '1', requireSha: false });
  } else buf = readFileSync(resolve(src));
  const pack = readPack(buf, { validate: validator() });
  const plan = planImport(ROOT, pack);
  if (has('dry-run')) { if (json) console.log(JSON.stringify(plan)); else printPlan(plan); return; }
  const r = applyImport(ROOT, pack, { force: has('force'), code: CODE_ROOT, source: /^https?:/i.test(src) ? new URL(src).host : 'file' });
  if (json) { console.log(JSON.stringify(r)); return; }
  printPlan(r);
  console.log(r.changed ? `done: ${r.action === 'install' ? 'installed' : r.action === 'update' ? 'updated' : 'replaced'} in ${ROOT}${r.reanchored ? ` · ${r.reanchored} lesson patch anchor(s) moved to the nearest block` : ''}` : 'nothing to do');
}

function indexCmd(dir, flag) {
  if (!dir) throw new Error('usage: adhy pack index <dir> [--base-url https://…/] [--out index.json] [--title "…"]');
  const base = flag('base-url');
  if (base) checkUrl(base);
  const v = validator();
  const files = readdirSync(dir).filter((f) => f.endsWith(PACK_EXT)).sort();
  const packs = files.map((f) => {
    const s = packSummary(readFileSync(join(dir, f)), { validate: v });
    return { id: s.id, title: s.title, version: s.version, size: s.size, url: base ? new URL(f, base.endsWith('/') ? base : `${base}/`).href : f, sha256: s.sha256, ...(s.summary ? { summary: s.summary } : {}), lessons: s.lessons, tags: [] };
  });
  const index = { format: INDEX_FORMAT, ...(flag('title') ? { title: flag('title') } : {}), packs };
  const errors = v('pack-index', index);
  if (errors.length) throw new Error(`index fails its schema:\n${errors.join('\n')}`);
  const out = flag('out', join(dir, 'index.json'));
  writeFileSync(out, `${JSON.stringify(index, null, 2)}\n`);
  console.log(`adhy pack index · ${packs.length} course file(s) → ${out}`);
  for (const p of packs) console.log(`  ${p.id} v${p.version} · ${kb(p.size)} · ${p.url}`);
}

export async function packCmd(rest, flag, has) {
  const [sub, arg] = rest;
  const json = has('json');
  try {
    if (sub === 'export') {
      const id = flag('course');
      if (!id) throw new Error('usage: adhy pack export --course <id> [--out file]');
      const r = exportCourse(id, { created: flag('created') });
      const out = resolve(flag('out', r.name));
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, r.buf);
      if (json) console.log(JSON.stringify({ ok: true, out, name: r.name, size: r.buf.length, manifest: { course: r.manifest.course, title: r.manifest.title, version: r.manifest.version, lessons: r.manifest.lessons, left_out: r.manifest.left_out } }));
      else {
        console.log(`adhy pack export · ${r.manifest.title} v${r.manifest.version} → ${out}`);
        console.log(`  ${r.manifest.files.length} files, ${r.manifest.topics.length} lessons (${r.manifest.lessons.written} written), ${kb(r.buf.length)}`);
        const left = Object.entries(r.manifest.left_out);
        if (left.length) console.log(`  left out: ${left.map(([k, n]) => `${n} ${k}`).join(', ')}`);
      }
    } else if (sub === 'import') {
      if (!arg) throw new Error('usage: adhy pack import <file|url> [--sha256 hex] [--force] [--dry-run]');
      await importCmd(arg, flag, has);
    } else if (sub === 'index') {
      indexCmd(arg, flag);
    } else if (sub === 'list') {
      const list = listInstalled(ROOT, { builtIns: builtIns() });
      if (json) console.log(JSON.stringify(list));
      else for (const c of list) console.log(`${c.id.padEnd(44)} v${c.version}  ${String(c.lessons.written).padStart(3)}/${c.lessons.total} written  ${kb(c.size).padStart(8)}  ${c.source}`);
    } else if (sub === 'remove') {
      const id = flag('course');
      if (!id) throw new Error('usage: adhy pack remove --course <id>');
      if (ROOT === CODE_ROOT && builtIns().has(id)) throw new PackError('working_copy', 'refusing to remove one of the repo’s own courses; pass --root <dir> or --library');
      const r = removeCourse(ROOT, id, { builtIn: builtIns().has(id) });
      console.log(json ? JSON.stringify(r) : `removed ${id} (${r.topics} topic folder(s)); progress stays in me/`);
    } else if (sub === 'builtins') {
      const out = resolve(flag('out', join(CODE_ROOT, 'packs')));
      mkdirSync(out, { recursive: true });
      for (const f of readdirSync(out)) if (f.endsWith(PACK_EXT)) unlinkSync(join(out, f));
      const made = [];
      for (const id of builtIns()) {
        const buf = packBytes(collectCourse(CODE_ROOT, id));
        const { manifest } = readPack(buf, { validate: validator() });
        writeFileSync(join(out, packName(manifest)), buf);
        made.push(`${packName(manifest)} (${kb(buf.length)})`);
      }
      console.log(`adhy pack builtins → ${out}: ${made.join(', ')}`);
    } else {
      throw new Error('usage: adhy pack export|import|index|list|remove|builtins');
    }
  } catch (e) {
    if (!(e instanceof PackError)) throw e;
    if (json) console.log(JSON.stringify({ ok: false, code: e.code, error: e.message, details: e.details }));
    else { console.error(`✗ ${e.message}`); for (const d of e.details || []) console.error(`    ${d}`); }
    process.exitCode = 1;
  }
}
