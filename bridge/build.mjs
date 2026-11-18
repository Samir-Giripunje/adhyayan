import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { classify } from '../tools/runner.mjs';
import { intentFor, courseIdFor, architectArgs } from '../app/core/intake.js';
import { validEffort } from '../app/core/tutor.js';
import { subscriptionEnv } from './env.mjs';

export const STEPS = ['sources', 'outline', 'lesson'];
const LIVE = new Set(['running', 'cancelling']);
const TOKENS = /tokens: in (\d+) \+ cache read (\d+) \+ cache write (\d+), out (\d+)/;
const JOB_TOKENS = /^\s+(\S+): returned · in (\d+) \+ cache (\d+)\/(\d+) · out (\d+)/;
const PROVIDER = /^architect · author on (\w+)(?: \(picked (\w+): (.+)\))?$/;
const UNAVAILABLE = /^Background generation unavailable for \w+: (.+)$/;
const QUOTA_PAUSE = /quota-out: the worker pauses until (\S+)/;
const OUTLINE = /^outline ready: (\S+)/;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const add = (a, b) => Object.fromEntries(['input', 'cache_read', 'cache_write', 'output'].map((k) => [k, (a?.[k] || 0) + (b?.[k] || 0)]));

export function firstLesson(root, id) {
  const course = JSON.parse(readFileSync(join(root, 'courses', id, 'course.json'), 'utf8'));
  const unit = course.stages[0].units[0];
  const route = new Set(course.committed_route.topics);
  const inUnit = Object.entries(course.placements).filter(([, p]) => p.unit === unit).sort((a, b) => a[1].order - b[1].order).map(([t]) => t);
  return { unit, topic: inUnit.find((t) => route.has(t)) || inUnit[0] };
}

export function createBuilds({ root, cli = [process.execPath, join(root, 'tools', 'adhy.mjs')], env = subscriptionEnv(), now = Date.now, log = () => {}, pollMs = 2000, graceMs = 60e3, bound = null } = {}) {
  const file = join(root, 'desk', 'build.json');
  let cur = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const procs = new Map();
  let timer = null;
  let resumeTimer = null;
  if (cur && (LIVE.has(cur.state) || cur.stocking === 'running' || cur.finishing) && !(cur.pids || [cur.pid]).some((p) => p && alive(p))) {
    cur = { ...cur, ...(LIVE.has(cur.state) ? { state: 'interrupted', message: 'The build stopped when Adhyayan was closed.' } : {}), stocking: cur.stocking === 'running' ? 'stopped' : cur.stocking, finishing: false, pid: null, pids: [] };
  }
  const save = () => {
    cur.updated = now();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify(cur, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  };
  const set = (patch) => { cur = { ...cur, ...patch, steps: { ...cur.steps, ...(patch.steps || {}) } }; save(); };
  const busy = () => !!cur && (LIVE.has(cur.state) || cur.stocking === 'running' || !!cur.finishing);
  const courseExists = (id) => { const p = join(root, 'courses', 'index.json'); return existsSync(p) && JSON.parse(readFileSync(p, 'utf8')).courses.includes(id); };

  const livePids = () => [...procs.values()].map((c) => c.pid);
  function run(args, onLine, role) {
    return new Promise((resolve) => {
      const c = spawn(cli[0], [...cli.slice(1), ...args], { cwd: root, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      procs.set(role, c);
      set({ pid: c.pid, pids: livePids() });
      let tail = '';
      const feed = (buf) => {
        tail += buf;
        const lines = tail.split('\n');
        tail = lines.pop();
        for (const l of lines) { cur.log = [...(cur.log || []).slice(-39), l.slice(0, 300)]; onLine(l); }
      };
      c.stdout.on('data', (d) => feed(String(d)));
      c.stderr.on('data', (d) => feed(String(d)));
      const gone = () => { if (procs.get(role) === c) procs.delete(role); set({ pid: livePids().at(-1) ?? null, pids: livePids() }); };
      c.on('close', (code, signal) => { if (tail) onLine(tail); gone(); resolve({ code, signal }); });
      c.on('error', (e) => { gone(); resolve({ code: -1, signal: null, error: e.message }); });
    });
  }

  function failure(text, fallback) {
    const k = classify(text);
    if (k.kind === 'quota') return { state: 'quota', resetsAt: k.until, message: 'Your AI usage limit is reached.' };
    if (k.kind === 'auth') return { state: 'failed', message: 'Your AI subscription is not logged in. Log in, then try again.' };
    return { state: 'failed', message: fallback, error: String(text).slice(0, 300) };
  }

  const effortArgs = () => Object.entries(cur.efforts || {}).flatMap(([p, e]) => (e ? [`--${p}-effort`, e] : []));

  async function architect(provider) {
    const args = [...architectArgs(intentFor(cur.goal), { id: cur.id }), '--vendor', provider, ...effortArgs(), ...(cur.fresh ? ['--fresh'] : [])];
    let why = '', lintGap = false, criticGap = false, early = null;
    const r = await run(args, (l) => {
      if (/^GAP \(lints\)/.test(l)) lintGap = true;
      if (/^GAP \(critic\)/.test(l)) criticGap = true;
      if (OUTLINE.test(l) && !early && cur.state === 'running' && courseExists(cur.id)) {
        log(`[build] ${cur.id}: outline ready; the first lesson starts while the architect finishes its last critic round`);
        set({ step: 'lesson', steps: { sources: 'done', outline: 'done', lesson: 'running' }, outlineAt: now(), finishing: true });
        early = stock().catch((e) => set({ stocking: 'stopped', error: String(e.message || e).slice(0, 300) }));
      }
      const p = PROVIDER.exec(l);
      if (p) { set({ provider: { picked: p[2] || p[1], used: p[1], note: p[3] || null } }); log(`[build] ${cur.id}: architect on ${p[1]}${p[3] ? ` (picked ${p[2]}: ${p[3]})` : ''}`); }
      if (/^\s*1 scout/.test(l)) set({ step: 'sources', steps: { sources: 'running' } });
      if (/^\s*2 course pass/.test(l)) set({ step: 'outline', steps: { sources: 'done', outline: 'running' } });
      const t = TOKENS.exec(l);
      if (t) set({ tokens: { ...cur.tokens, architect: { input: +t[1], cache_read: +t[2], cache_write: +t[3], output: +t[4] } } });
      const u = UNAVAILABLE.exec(l);
      if (u) why = u[1];
      if (/usage limit|rate.?limit|quota/i.test(l)) why ||= l;
    }, 'architect');
    if (early) {
      set({ finishing: false });
      if (r.code !== 0 && !criticGap && cur.state !== 'cancelling' && cur.stocking !== 'stopping') log(`[build] ${cur.id}: the architect's last critic round ended with exit ${r.code}; the outline and lessons are unaffected`);
      await early;
      return 'early';
    }
    if (cur.state === 'cancelling') return false;
    if (criticGap && courseExists(cur.id)) log(`[build] ${cur.id}: the outline kept critic findings; they become proposed edits on the preview`);
    if ((r.code !== 0 && !(criticGap && !lintGap)) || !courseExists(cur.id)) { set(failure(why || cur.log?.slice(-3).join(' ') || `exit ${r.code}`, lintGap ? "Adhyayan couldn't plan a complete course from the sources it found. Try again, or describe the goal a little differently." : 'Building the course failed. Try again, or start it from a terminal.')); return false; }
    set({ step: 'lesson', steps: { sources: 'done', outline: 'done', lesson: 'running' }, outlineAt: now() });
    return true;
  }

  async function stock() {
    const { unit, topic } = firstLesson(root, cur.id);
    const scope = bound === 'first-lesson' ? topic : `${unit},kcfix`;
    set({ unit, firstTopic: topic, stocking: 'running' });
    const q = await run(['stock', '--course', cur.id, '--adopted', '--scope', scope], () => {}, 'stock');
    if (cur.state === 'cancelling') return;
    if (q.code !== 0) { set({ ...(cur.state === 'running' ? failure(cur.log?.slice(-3).join(' '), 'Writing the first lesson failed to start.') : {}), stocking: 'stopped' }); return; }
    const lessonReady = () => { try { return JSON.parse(readFileSync(join(root, 'atlas', 'topics', topic, 'topic.json'), 'utf8')).status !== 'stub'; } catch { return false; } };
    timer = setInterval(() => { if (cur.state === 'running' && lessonReady()) ready(); }, pollMs);
    let pausedUntil = null;
    const w = await run(['worker', '--course', cur.id, '--scope', scope, '--port', '0', '--exit-on-quota', ...(bound === 'first-lesson' ? ['--concurrency', '1'] : cur.finishing ? ['--concurrency', '3'] : []), ...effortArgs()], (l) => {
      const t = JOB_TOKENS.exec(l);
      if (t) set({ tokens: { ...cur.tokens, stocking: add(cur.tokens?.stocking, { input: +t[2], cache_read: +t[3], cache_write: +t[4], output: +t[5] }) } });
      const q2 = QUOTA_PAUSE.exec(l);
      if (q2) pausedUntil = Date.parse(q2[1]);
      if (cur.state === 'running' && lessonReady()) ready();
    }, 'worker');
    clearInterval(timer);
    if (cur.state === 'running' && lessonReady()) ready();
    if (cur.state === 'cancelling' || cur.stocking === 'stopping') { set({ ...(cur.state === 'cancelling' ? { state: 'cancelled' } : {}), stocking: 'stopped', finished: now() }); return; }
    if (pausedUntil) { set({ stocking: 'paused', resetsAt: pausedUntil, ...(cur.state === 'running' ? { state: 'quota', message: 'Your AI usage limit is reached.' } : {}) }); scheduleResume(); return; }
    if (cur.state === 'running') { set({ ...failure(cur.log?.slice(-3).join(' '), 'The first lesson could not be written.'), stocking: 'stopped' }); return; }
    if (w.code === 0 && !bound) await run(['section', 'write', '--course', cur.id, ...(cur.efforts?.claude ? ['--effort', cur.efforts.claude] : [])], (l) => { const t = /tokens: in (\d+) \+ cache read (\d+) \+ cache write (\d+), out (\d+)/.exec(l); if (t) set({ tokens: { ...cur.tokens, sections: add(cur.tokens?.sections, { input: +t[1], cache_read: +t[2], cache_write: +t[3], output: +t[4] }) } }); }, 'sections');
    set({ stocking: w.code === 0 ? 'done' : 'stopped', finished: now() });
  }

  function scheduleResume() {
    clearTimeout(resumeTimer);
    if (!cur?.resetsAt || !(cur.state === 'quota' || (cur.state === 'ready' && cur.stocking === 'paused'))) return;
    resumeTimer = setTimeout(resume, Math.max(0, cur.resetsAt - now()) + graceMs);
    resumeTimer.unref?.();
  }

  function resume() {
    if (busy()) { if (cur.finishing) { resumeTimer = setTimeout(resume, graceMs); resumeTimer.unref?.(); } return; }
    if (cur.state === 'quota') { log(`[build] ${cur.id}: usage limit reset, continuing`); api.start({ goal: cur.goal, id: cur.id, provider: cur.provider?.picked || 'claude', efforts: cur.efforts }); return; }
    if (cur.state === 'ready' && cur.stocking === 'paused') {
      log(`[build] ${cur.id}: usage limit reset, writing the rest of the unit`);
      set({ resetsAt: null, log: [] });
      stock().catch((e) => set({ stocking: 'stopped', error: String(e.message || e).slice(0, 300) }));
    }
  }

  function ready() {
    set({ state: 'ready', steps: { lesson: 'done' }, step: null, readyAt: now() });
    log(`[build] ${cur.id}: first lesson ready (${Math.round((now() - cur.started) / 1000)} s)`);
    if (bound !== 'first-lesson' || !procs.has('worker')) return;
    set({ stocking: 'stopping' });
    const w = procs.get('worker');
    const again = setInterval(() => stop(), 200);
    const stop = () => { if (procs.get('worker') !== w) return clearInterval(again); try { process.kill(-w.pid, 'SIGTERM'); } catch { clearInterval(again); } };
    stop();
    log(`[build] ${cur.id}: bounded to the first lesson, so writing stops here`);
  }
  const kill = () => {
    for (const [role, c] of procs) { try { process.kill(role === 'architect' ? -c.pid : c.pid, 'SIGTERM'); } catch { /* already gone */ } }
  };

  const api = {
    status: () => cur || { state: 'idle' },
    start({ goal, id, provider = 'claude', efforts = {} }) {
      const text = String(goal || '').trim();
      const bad = Object.entries(efforts || {}).find(([p, e]) => e != null && !validEffort(p, e));
      if (bad) return { error: 400, body: { code: 'bad_effort', error: `Unknown effort “${bad[1]}” for ${bad[0]}.` } };
      if (text.length < 2 || text.length > 160) return { error: 400, body: { code: 'bad_goal', error: 'Type what you want to learn (2–160 characters).' } };
      const cid = id && /^[a-z0-9][a-z0-9-]{1,60}$/.test(id) ? id : courseIdFor(text);
      if (busy()) return { error: 409, body: { code: 'busy', error: 'Another course is being built. Wait for it, or stop it first.', build: cur } };
      const resume = courseExists(cid) && cur?.id === cid && cur.state !== 'ready' && cur.steps?.lesson !== 'done';
      if (courseExists(cid) && !resume) return { error: 409, body: { code: 'exists', id: cid, error: 'That course already exists.' } };
      clearTimeout(resumeTimer);
      const same = cur?.id === cid;
      const retry = same && cur.state === 'failed';
      const attempt = same ? (cur.attempt || 1) + (retry ? 1 : 0) : 1;
      const picked = Object.fromEntries(Object.entries(efforts || {}).filter(([, e]) => e));
      const chosen = Object.keys(picked).length ? picked : (same && cur.efforts) || {};
      cur = resume
        ? { ...cur, state: 'running', resetsAt: null, step: 'lesson', steps: { sources: 'done', outline: 'done', lesson: 'running' }, stocking: null, message: null, error: null, attempt, fresh: retry, efforts: chosen, resumed: [...(cur.resumed || []), now()], log: [] }
        : { id: cid, goal: text, state: 'running', step: 'sources', steps: { sources: 'running', outline: 'waiting', lesson: 'waiting' }, provider: { picked: provider, used: null, note: null }, stocking: null, tokens: {}, attempt, fresh: retry, efforts: chosen, started: now(), log: [] };
      save();
      log(`[build] ${cid}: ${resume ? 'resumed at the first lesson' : 'started'} for "${text}" (picked ${provider}; attempt ${attempt}${retry ? ', fresh: saved outputs from the failed attempt are not reused' : ''}; effort ${Object.entries(chosen).map(([p, e]) => `${p} ${e}`).join(', ') || 'CLI default (high)'})`);
      (async () => {
        const planned = resume || await architect(provider);
        if (planned === true) await stock();
        if (cur.state === 'cancelling') set({ state: 'cancelled', stocking: cur.stocking ? 'stopped' : null, finished: now() });
        scheduleResume();
      })().catch((e) => set({ state: 'failed', message: 'Building the course failed.', error: String(e.message || e).slice(0, 300) }));
      return { body: cur };
    },
    cancel() {
      if (cur && ['quota', 'failed', 'interrupted'].includes(cur.state) && !busy()) {
        clearTimeout(resumeTimer);
        set({ state: 'cancelled', stocking: cur.stocking ? 'stopped' : null, finished: now() });
        log(`[build] ${cur.id}: dropped`);
        return cur;
      }
      if (!busy()) return cur || { state: 'idle' };
      const before = cur.state;
      set({ state: before === 'running' ? 'cancelling' : before, ...(before !== 'running' ? { stocking: 'stopping' } : {}) });
      kill();
      log(`[build] ${cur.id}: cancel requested`);
      return cur;
    },
    async close() { clearInterval(timer); clearTimeout(resumeTimer); for (const c of procs.values()) try { process.kill(-c.pid, 'SIGTERM'); } catch { /* gone */ } },
  };
  scheduleResume();
  return api;
}
