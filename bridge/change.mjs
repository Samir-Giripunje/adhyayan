import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, basename } from 'node:path';
import { classify } from '../tools/runner.mjs';
import { validEffort } from '../app/core/tutor.js';
import { subscriptionEnv } from './env.mjs';

const LIVE = new Set(['thinking', 'applying', 'writing']);
const TOKENS = /tokens: in (\d+) \+ cache read (\d+) \+ cache write (\d+), out (\d+)/;
const JOB_TOKENS = /^\s+(\S+): returned · in (\d+) \+ cache (\d+)\/(\d+) · out (\d+)/;
const CHANGE = /^change: (\d+)/;
const WRITING = /^writing: (.*)$/;
const SECTIONS = /^sections: (.*)$/;
const URL_RE = /https?:\/\/[^\s<>"')]+/g;
const MAX_FILES = 8;
const MAX_BYTES = 20 * 1024 * 1024;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const add = (a, b) => Object.fromEntries(['input', 'cache_read', 'cache_write', 'output'].map((k) => [k, (a?.[k] || 0) + (b?.[k] || 0)]));
const safeName = (s) => basename(String(s || 'file')).replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80) || 'file';

export const linksIn = (text) => [...new Set((String(text).match(URL_RE) || []).map((u) => u.replace(/[.,;:!?]+$/, '')))];

export function createChanges({ root, cli = [process.execPath, join(root, 'tools', 'adhy.mjs')], env = subscriptionEnv(), now = Date.now, log = () => {} } = {}) {
  const file = join(root, 'desk', 'change.json');
  let cur = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const procs = new Map();
  if (cur && LIVE.has(cur.state) && !(cur.pids || []).some((p) => p && alive(p))) {
    cur = { ...cur, state: cur.state === 'thinking' ? 'failed' : cur.state === 'applying' ? 'failed' : 'done', message: cur.state === 'writing' ? null : 'This stopped when Adhyayan was closed. Try again.', pids: [], writing: cur.state === 'writing' ? 'stopped' : cur.writing };
  }
  const save = () => {
    cur.updated = now();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify(cur, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  };
  const set = (patch) => { cur = { ...cur, ...patch }; save(); };
  const livePids = () => [...procs.values()].map((c) => c.pid);
  const courseExists = (id) => { const p = join(root, 'courses', 'index.json'); return existsSync(p) && JSON.parse(readFileSync(p, 'utf8')).courses.includes(id); };
  const readRecord = () => JSON.parse(readFileSync(join(root, 'courses', cur.course, 'changes', `${cur.change}.json`), 'utf8'));

  function run(args, onLine, role) {
    return new Promise((resolve) => {
      const c = spawn(cli[0], [...cli.slice(1), ...args], { cwd: root, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      procs.set(role, c);
      set({ pids: livePids() });
      let tail = '';
      const feed = (buf) => {
        tail += buf;
        const lines = tail.split('\n');
        tail = lines.pop();
        for (const l of lines) { cur.log = [...(cur.log || []).slice(-39), l.slice(0, 300)]; onLine(l); }
      };
      c.stdout.on('data', (d) => feed(String(d)));
      c.stderr.on('data', (d) => feed(String(d)));
      const gone = () => { if (procs.get(role) === c) procs.delete(role); set({ pids: livePids() }); };
      c.on('close', (code, signal) => { if (tail) onLine(tail); gone(); resolve({ code, signal }); });
      c.on('error', (e) => { gone(); resolve({ code: -1, signal: null, error: e.message }); });
    });
  }

  function failure(text, fallback) {
    const k = classify(text);
    if (k.kind === 'quota') return { state: 'failed', resetsAt: k.until, message: 'Your AI usage limit is reached. Try again when it resets.' };
    if (k.kind === 'auth') return { state: 'failed', message: 'Your AI subscription is not logged in. Log in, then try again.' };
    return { state: 'failed', message: fallback, error: String(text).slice(0, 300) };
  }

  const tokenLine = (key) => (l) => {
    const t = TOKENS.exec(l);
    if (t) set({ tokens: { ...cur.tokens, [key]: add(cur.tokens?.[key], { input: +t[1], cache_read: +t[2], cache_write: +t[3], output: +t[4] }) } });
    const j = JOB_TOKENS.exec(l);
    if (j) set({ tokens: { ...cur.tokens, [key]: add(cur.tokens?.[key], { input: +j[2], cache_read: +j[3], cache_write: +j[4], output: +j[5] }) } });
  };

  function storeFiles(course, files) {
    const dir = join(root, 'desk', 'uploads', course, String(now()));
    mkdirSync(dir, { recursive: true });
    return files.map((f, i) => {
      const buf = Buffer.from(String(f.data || ''), 'base64');
      const name = `${i + 1}-${safeName(f.name)}`;
      writeFileSync(join(dir, name), buf);
      return { name: String(f.name || name).slice(0, 120), type: String(f.type || ''), bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), path: join(dir, name) };
    });
  }

  async function think(provider, model, effort) {
    const req = join(root, 'desk', 'uploads', cur.course, `request-${cur.started}.json`);
    mkdirSync(dirname(req), { recursive: true });
    writeFileSync(req, JSON.stringify({ text: cur.text, files: cur.files, links: cur.links }));
    let n = null;
    const onLine = tokenLine('plan');
    const r = await run(['change', 'propose', '--course', cur.course, '--request', req, '--vendor', provider, ...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : [])], (l) => { const m = CHANGE.exec(l); if (m) n = +m[1]; onLine(l); }, 'plan');
    if (cur.state === 'cancelling') { set({ state: 'cancelled', finished: now() }); return; }
    if (r.code !== 0 || !n) { set({ ...failure(cur.log?.slice(-4).join(' '), 'Couldn’t work out that change. Try saying it another way.'), finished: now() }); return; }
    set({ change: n });
    const rec = readRecord();
    set({ state: rec.status === 'empty' ? 'empty' : 'ready', reply: rec.reply, preview: rec.preview, cannot: rec.cannot, finished: now() });
  }

  async function write(scope, sections) {
    set({ state: 'writing', writing: 'running', scope, sections });
    let ok = true;
    for (const id of sections) {
      const r = await run(['section', 'write', '--course', cur.course, '--section', id, '--vendor', cur.provider, ...(cur.model ? ['--model', cur.model] : []), ...(cur.effort ? ['--effort', cur.effort] : [])], tokenLine('writing'), 'section');
      ok &&= r.code === 0;
    }
    if (scope.length) {
      const q = await run(['stock', '--course', cur.course, '--adopted', '--scope', scope.join(',')], () => {}, 'stock');
      if (q.code !== 0) { set({ state: 'done', writing: 'stopped', finished: now() }); return; }
      const w = await run(['worker', '--course', cur.course, '--scope', scope.join(','), '--port', '0', '--exit-on-quota', ...Object.entries(cur.efforts || {}).flatMap(([p, e]) => (e ? [`--${p}-effort`, e] : []))], tokenLine('writing'), 'worker');
      ok &&= w.code === 0;
    }
    set({ state: 'done', writing: ok ? 'done' : 'stopped', finished: now() });
  }

  return {
    status(course) {
      if (!cur || (course && cur.course !== course)) return null;
      const { log: _log, pids: _pids, ...out } = cur;
      return out;
    },
    start({ course, text = '', files = [], provider = 'claude', model = null, effort = null, efforts = {} }) {
      if (cur && LIVE.has(cur.state)) return { error: 409, body: { code: 'busy', error: 'Another change is being made. One change at a time.', change: this.status() } };
      if (!course || !courseExists(course)) return { error: 404, body: { code: 'not_found', error: 'unknown course' } };
      const words = String(text).trim();
      if (!words && !files.length) return { error: 400, body: { code: 'bad_request', error: 'Say what to change, or attach a file.' } };
      if (files.length > MAX_FILES) return { error: 400, body: { code: 'bad_request', error: `Attach at most ${MAX_FILES} files.` } };
      if (effort && !validEffort(provider, effort)) return { error: 400, body: { code: 'bad_effort', error: `unknown effort ${effort}` } };
      const chosen = Object.fromEntries(Object.entries(efforts || {}).filter(([p, e]) => validEffort(p, e)));
      const stored = storeFiles(course, files);
      if (stored.some((f) => f.bytes > MAX_BYTES)) return { error: 400, body: { code: 'too_large', error: 'A file is over 20 MB.' } };
      cur = { course, state: 'thinking', text: words.slice(0, 4000), files: stored, links: linksIn(words), provider, model, effort, efforts: { ...chosen, [provider]: effort || chosen[provider] }, started: now(), tokens: {}, log: [] };
      save();
      log(`[change] ${course}: thinking on ${provider}${model ? ` ${model}` : ''} (effort ${effort || 'default'}) · ${stored.length} file(s), ${cur.links.length} link(s)`);
      think(provider, model, effort).catch((e) => set({ state: 'failed', message: 'Couldn’t work out that change.', error: String(e.message || e).slice(0, 300) }));
      return { body: this.status() };
    },
    apply({ course }) {
      if (!cur || cur.course !== course || cur.state !== 'ready') return { error: 409, body: { code: 'not_ready', error: 'There is no change waiting to be applied.' } };
      set({ state: 'applying', applyStarted: now() });
      (async () => {
        let scope = [], sections = [];
        const r = await run(['change', 'apply', '--course', course, '--id', String(cur.change)], (l) => { const m = WRITING.exec(l); if (m) scope = m[1].split(',').filter(Boolean); const s = SECTIONS.exec(l); if (s) sections = s[1].split(',').filter(Boolean); }, 'apply');
        if (r.code !== 0) { set({ ...failure(cur.log?.slice(-3).join(' '), cur.log?.slice(-1)[0]?.replace(/^Error: /, '') || 'Couldn’t apply the change.'), finished: now() }); return; }
        set({ applied: now() });
        log(`[change] ${course}: change ${cur.change} applied${scope.length + sections.length ? `, writing ${scope.length + sections.length} new item(s)` : ''}`);
        if (scope.length || sections.length) await write(scope, sections);
        else set({ state: 'done', finished: now() });
      })().catch((e) => set({ state: 'failed', message: 'Couldn’t apply the change.', error: String(e.message || e).slice(0, 300) }));
      return { body: this.status() };
    },
    cancel({ course }) {
      if (!cur || cur.course !== course) return { body: null };
      if (cur.state === 'thinking') {
        set({ state: 'cancelling' });
        for (const c of procs.values()) try { process.kill(-c.pid, 'SIGTERM'); } catch { /* gone */ }
        return { body: this.status() };
      }
      if (cur.state === 'ready' || cur.state === 'empty') {
        const n = cur.change;
        set({ state: 'cancelled', finished: now() });
        run(['change', 'cancel', '--course', course, '--id', String(n)], () => {}, 'cancel');
        return { body: this.status() };
      }
      if (cur.state === 'writing') return { body: this.status() };
      if (!LIVE.has(cur.state)) { set({ state: 'dismissed' }); return { body: this.status() }; }
      return { body: this.status() };
    },
    async close() { for (const c of procs.values()) try { process.kill(-c.pid, 'SIGTERM'); } catch { /* gone */ } },
  };
}
