// The Library on the bridge: export, import (a file, a download, a file the desktop app was asked to open), update
// preview, install, remove, and the remote course list. bridge/server.mjs routes /library… here behind the same token,
// Origin and Host checks as every other endpoint; no request names a path on disk.
//
// An import is two steps: the bytes are read and checked in full (bridge/pack.mjs readPack) and kept in memory under a
// random id with a preview of what installing would do (bridge/install.mjs planImport); nothing is written until the
// page confirms (apply). Staged imports expire after 30 minutes.
//
// Export runs `tools/adhy.mjs pack export` in a child process with ADHY_ROOT set to the content folder, the same way
// course builds run, so the course is validated by the same command line a person would use.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readPack, collectCourse, packBytes, packName, PackError, PACK_LIMITS, ID, readIndexFile } from './pack.mjs';
import { planImport, applyImport, removeCourse, listInstalled, ensureRoot, readRegistry, sweepStaging, installedIds } from './install.mjs';
import { fetchIndex, downloadPack } from './remote.mjs';

const TTL = 30 * 60e3;
const STAGED = /^imp-[a-f0-9]{16}$/;

export function createPacks({ root, code, cli = null, env = {}, log = () => {}, allowLocalHttp = false, validate = null, packaged = false, now = () => new Date() } = {}) {
  const staged = new Map();
  let v = validate;
  const getValidate = async () => (v ||= (await import('../tools/node.mjs')).validator());
  const command = cli || [process.execPath, join(code, 'tools', 'adhy.mjs')];
  // The app's own courses (the code folder's index). In development the content folder is usually the code folder
  // itself: those courses are the working copy's files, and Remove is not offered for them.
  const builtIns = new Set((() => { try { return JSON.parse(readFileSync(join(code, 'courses', 'index.json'), 'utf8')).courses || []; } catch { return []; } })());
  const sameAsCode = root === code || join(root, '.') === join(code, '.');
  ensureRoot(root, code);
  const swept = sweepStaging(root);
  if (swept) log(`[library] removed ${swept} unfinished import folder(s)`);

  const expire = () => { const t = Date.now(); for (const [id, s] of staged) if (t - s.at > TTL) staged.delete(id); };
  async function stage(buf, source) {
    expire();
    const pack = readPack(buf, { validate: await getValidate() });
    const id = `imp-${randomBytes(8).toString('hex')}`;
    staged.set(id, { pack, source, at: Date.now() });
    const preview = planImport(root, pack);
    log(`[library] read ${pack.manifest.course} v${pack.manifest.version} (${source}): ${preview.action}`);
    return { id, preview };
  }
  const get = (id) => {
    expire();
    if (!STAGED.test(String(id || '')) || !staged.has(id)) throw new PackError('expired', 'that course file is no longer waiting to be installed; open it again');
    return staged.get(id);
  };

  // Built-in course files the app ships (packs/*.adhy in the installed app), else made from the code folder.
  function builtInBytes(course) {
    const dir = join(code, 'packs');
    try {
      const f = readdirSync(dir).filter((n) => n.startsWith(`${course}-v`) && n.endsWith('.adhy')).sort().pop();
      if (f) return readFileSync(join(dir, f));
    } catch { /* none shipped */ }
    return packBytes(collectCourse(code, course));
  }

  return {
    root,
    async stageBytes(buf, source = 'file') { return stage(buf, source); },
    async stageFile(path) {
      const st = statSync(path);
      if (!st.isFile()) throw new PackError('not_a_file', 'that is not a file');
      if (st.size > PACK_LIMITS.maxPack) throw new PackError('too_large', 'the file is too large');
      return stage(readFileSync(path), 'file');
    },
    async stageUrl(url, sha) {
      const buf = await downloadPack(url, sha, { allowLocalHttp });
      const r = await stage(buf, 'download');
      staged.get(r.id).source = new URL(url).host;
      return r;
    },
    async stageBuiltIn(course) {
      if (!builtIns.has(course)) throw new PackError('not_built_in', `“${course}” is not one of the app’s own courses`);
      return stage(builtInBytes(course), 'built-in');
    },
    preview(id) { const s = get(id); return { id, preview: planImport(root, s.pack) }; },
    cancel(id) { staged.delete(id); return { ok: true }; },
    apply(id, { force = false } = {}) {
      const s = get(id);
      const r = applyImport(root, s.pack, { force, code, source: s.source, now });
      staged.delete(id);
      log(`[library] ${r.changed ? (r.action === 'install' ? 'installed' : r.action === 'update' ? `updated ${r.from} → ${r.version}` : `replaced with v${r.version}`) : 'already installed:'} ${r.course}${r.reanchored ? ` · ${r.reanchored} patch anchor(s) moved` : ''}${r.kept.length ? ` · kept ${r.kept.length} lesson(s) written here` : ''}`);
      return r;
    },
    remove(course) {
      if (!ID.test(String(course || ''))) throw new PackError('bad_course', 'which course?');
      if (sameAsCode && builtIns.has(course)) throw new PackError('working_copy', 'this course is part of the app’s own folder here; it can be removed in the installed app');
      const r = removeCourse(root, course, { now, builtIn: builtIns.has(course) });
      log(`[library] removed ${course} (${r.topics} topic folder(s))`);
      return r;
    },
    list() {
      const reg = readRegistry(root);
      const installed = new Set(installedIds(root));
      const removed = [...builtIns].filter((id) => !installed.has(id) && (reg.removed[id] || !sameAsCode)).map((id) => {
        let title = id;
        try { title = JSON.parse(readFileSync(join(code, 'courses', id, 'course.json'), 'utf8')).title; } catch { /* keep the id */ }
        return { id, title };
      });
      return { packaged, workingCopy: sameAsCode, courses: listInstalled(root, { builtIns }), removed };
    },
    async remote(url) {
      const index = await fetchIndex(url, { validate: await getValidate(), allowLocalHttp });
      const mine = Object.fromEntries(listInstalled(root).map((c) => [c.id, c.version]));
      return { ...index, packs: index.packs.map((p) => ({ ...p, installed: mine[p.id] ?? null, status: mine[p.id] == null ? 'new' : p.version > mine[p.id] ? 'update' : p.version === mine[p.id] ? 'installed' : 'older' })) };
    },
    // Runs `adhy pack export` over the content folder; resolves { buf, name } or rejects with the command's reasons.
    export(course, { timeoutMs = 120e3 } = {}) {
      if (!ID.test(String(course || '')) || !readIndexFile(root).courses?.includes(course)) return Promise.reject(new PackError('not_installed', `“${course}” is not installed`));
      const dir = mkdtempSync(join(tmpdir(), 'adhy-export-'));
      const out = join(dir, 'course.adhy');
      return new Promise((resolve, reject) => {
        const child = spawn(command[0], [...command.slice(1), 'pack', 'export', '--course', course, '--out', out, '--json'], { env: { ...process.env, ...env, ADHY_ROOT: root }, stdio: ['ignore', 'pipe', 'pipe'] });
        let stdout = '', stderr = '';
        child.stdout.on('data', (c) => { stdout += c; });
        child.stderr.on('data', (c) => { stderr += c; });
        const t = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
        child.on('error', (e) => { clearTimeout(t); rmSync(dir, { recursive: true, force: true }); reject(e); });
        child.on('close', (code) => {
          clearTimeout(t);
          let res = null;
          try { res = JSON.parse(stdout.trim().split('\n').pop()); } catch { /* not JSON */ }
          try {
            if (code === 0 && existsSync(out)) { const buf = readFileSync(out); resolve({ buf, name: res?.name || `${course}.adhy`, manifest: res?.manifest || null }); }
            else reject(new PackError(res?.code || 'export_failed', res?.error || `export failed: ${(stderr || stdout).trim().split('\n').slice(-3).join(' ')}`, res?.details || []));
          } finally { rmSync(dir, { recursive: true, force: true }); }
        });
      });
    },
    nameFor: packName,
  };
}
