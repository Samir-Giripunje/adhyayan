import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { validEffort } from '../app/core/tutor.js';
import { GENERATE_KINDS } from '../app/core/stockplan.js';
import { lessonStates, sectionState, workerLive, RUN_LIVE } from '../app/core/genstate.js';
import { subscriptionEnv } from './env.mjs';
import { KINDS, WRITABLE } from '../app/kinds/index.js';
import { anchorOf } from '../app/core/sections.js';

const JOB_TOKENS = /^\s+(\S+): returned · in (\d+) \+ cache (\d+)\/(\d+) · out (\d+)/;
const TOKENS = /tokens: in (\d+) \+ cache read (\d+) \+ cache write (\d+), out (\d+)/;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const add = (a, b) => Object.fromEntries(['input', 'cache_read', 'cache_write', 'output'].map((k) => [k, (a?.[k] || 0) + (b?.[k] || 0)]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const omit = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !keys.includes(k)));
export const AUTHOR_NOTE = 'Using Claude: Codex can’t write lessons yet.';

export function createLessons({ root, cli = [process.execPath, join(root, 'tools', 'adhy.mjs')], env = subscriptionEnv(), now = Date.now, log = () => {}, others = () => ({ busy: false, held: [] }), pollMs = 2000, graceMs = 60e3 } = {}) {
  const file = join(root, 'desk', 'lessons.json');
  const readJ = (...p) => { try { return JSON.parse(readFileSync(join(root, ...p), 'utf8')); } catch { return null; } };
  let cur = readJ('desk', 'lessons.json');
  const procs = new Map();
  let pumping = false, closed = false, resumeTimer = null;

  const save = () => {
    cur.updated = now();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify(cur, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  };
  const set = (patch) => { cur = { ...cur, ...patch }; save(); };
  const courseExists = (id) => (readJ('courses', 'index.json')?.courses || []).includes(id);

  function courseView(course) {
    const c = readJ('courses', course, 'course.json');
    if (!c) return null;
    const route = new Set(c.committed_route?.topics || []);
    const units = c.stages.flatMap((s) => s.units);
    const topics = Object.entries(c.placements).sort((a, b) => units.indexOf(a[1].unit) - units.indexOf(b[1].unit) || a[1].order - b[1].order)
      .map(([id, p]) => ({ id, unit: p.unit, route: route.has(id), status: readJ('atlas', 'topics', id, 'topic.json')?.status || 'stub', practice: (readJ('atlas', 'topics', id, 'items.json') || []).some((x) => x.use === 'set') }));
    const sections = (readJ('courses', 'index.json')?.sections?.[course] || []).map((id) => readJ('courses', course, 'sections', `${id}.json`)).filter(Boolean);
    return { course: c, topics, sections };
  }

  function heldFor(course, view) {
    const topics = new Set(), sections = new Set();
    for (const h of others().held || []) {
      if (h.course !== course) continue;
      for (const t of view.topics) if ((h.units || []).includes(t.unit) || (h.topics || []).includes(t.id)) topics.add(t.id);
      for (const s of view.sections) if (h.sections === 'all' ? s.status === 'writing' : (h.sections || []).includes(s.id)) sections.add(s.id);
    }
    return { topics, sections };
  }

  const queueRows = () => readJ('desk', 'queue.json')?.jobs || [];

  function openWork(course) {
    const view = courseView(course);
    if (!view || !cur) return false;
    const ids = new Set(cur.topics || []);
    const units = new Set(view.topics.filter((t) => ids.has(t.id)).map((t) => t.unit));
    return queueRows().some((j) => j.course === course && j.state === 'queued' && GENERATE_KINDS.has(j.kind) && (ids.has(j.topic) || (j.kind === 'outline' && units.has(j.unit))));
  }

  function run(args, onLine, role) {
    return new Promise((resolve) => {
      const c = spawn(cli[0], [...cli.slice(1), ...args], { cwd: root, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      procs.set(role, c);
      let tail = '';
      const out = [];
      const feed = (buf) => {
        tail += buf;
        const lines = tail.split('\n');
        tail = lines.pop();
        for (const l of lines) { out.push(l); onLine(l); }
      };
      c.stdout.on('data', (d) => feed(String(d)));
      c.stderr.on('data', (d) => feed(String(d)));
      c.on('close', (code) => { if (tail) { out.push(tail); onLine(tail); } if (procs.get(role) === c) procs.delete(role); resolve({ code, out }); });
      c.on('error', (e) => { if (procs.get(role) === c) procs.delete(role); resolve({ code: -1, out: [e.message] }); });
    });
  }

  const tokenLine = (key) => (l) => {
    const j = JOB_TOKENS.exec(l);
    if (j) set({ tokens: { ...cur.tokens, [key]: add(cur.tokens?.[key], { input: +j[2], cache_read: +j[3], cache_write: +j[4], output: +j[5] }) } });
    const t = TOKENS.exec(l);
    if (t) set({ tokens: { ...cur.tokens, [key]: add(cur.tokens?.[key], { input: +t[1], cache_read: +t[2], cache_write: +t[3], output: +t[4] }) } });
    if (/^▶ |^\s+✓ |^\s+✗ |quota-out|^worker · (stopping|done|paused)/.test(l)) log(`[lessons] ${cur.course}: ${l.trim()}`);
  };
  const effortArgs = () => Object.entries(cur.efforts || {}).flatMap(([p, e]) => (e ? [`--${p}-effort`, e] : []));

  function settle(code) {
    const view = courseView(cur.course);
    const rows = queueRows();
    const units = new Map(view.topics.map((t) => [t.id, t.unit]));
    const open = (id) => rows.some((j) => j.course === cur.course && ['queued', 'leased', 'submitted', 'validating'].includes(j.state) && (j.topic === id || (j.kind === 'outline' && j.unit === units.get(id))));
    const blocked = (id) => rows.some((j) => j.course === cur.course && j.state === 'blocked' && (j.topic === id || (j.kind === 'outline' && j.unit === units.get(id))));
    const failed = { ...cur.failed };
    for (const t of view.topics.filter((x) => (cur.topics || []).includes(x.id))) {
      const unfinished = t.status === 'stub' || (cur.sectionTopics && Object.values(cur.sectionTopics).flat().includes(t.id) && !t.practice);
      if (unfinished && !blocked(t.id) && (code !== 0 || !open(t.id))) failed[t.id] = true;
    }
    set({ failed });
  }

  async function writeSections() {
    for (const id of [...(cur.sections || [])]) {
      if (closed) return;
      set({ writingSection: id });
      const r = await run(['section', 'write', '--course', cur.course, '--section', id, '--vendor', 'claude', ...(cur.model ? ['--model', cur.model] : []), ...(cur.efforts?.claude ? ['--effort', cur.efforts.claude] : [])], tokenLine('sections'), 'section');
      if (closed) return;
      set({ writingSection: null, sections: (cur.sections || []).filter((x) => x !== id), ...(r.code !== 0 ? { sectionFailed: { ...cur.sectionFailed, [id]: true } } : {}) });
      log(`[lessons] ${cur.course}: section ${id} ${r.code === 0 ? 'written' : 'failed'}`);
    }
  }

  async function pump() {
    if (pumping || closed) return;
    pumping = true;
    try {
      while (cur && ['waiting', 'running'].includes(cur.state) && !closed) {
        if (others().busy) { if (cur.state !== 'waiting') set({ state: 'waiting' }); await sleep(pollMs); continue; }
        set({ state: 'running' });
        if (openWork(cur.course)) {
          log(`[lessons] ${cur.course}: writing ${(cur.topics || []).join(', ')}`);
          const w = await run(['worker', '--course', cur.course, '--requested', '--port', '0', '--exit-on-quota', ...effortArgs(), ...(cur.model ? ['--claude-model', cur.model] : [])], tokenLine('writing'), 'worker');
          if (closed) return;
          const wk = readJ('desk', 'worker.json') || {};
          if (w.code === 4 || wk.state === 'paused') {
            set({ state: 'paused', resetsAt: Number.isFinite(wk.until) ? wk.until : now() + 30 * 60e3 });
            log(`[lessons] ${cur.course}: usage limit reached; continues after ${new Date(cur.resetsAt).toISOString()}`);
            scheduleResume();
            return;
          }
          if (w.code !== 0) set({ message: wk.message || wk.reason || w.out.slice(-1)[0] || `exit ${w.code}` });
          settle(w.code);
          if (w.code === 0 && openWork(cur.course)) continue;
        }
        await writeSections();
        if (closed) return;
        if (openWork(cur.course)) continue;
        set({ state: 'done', finished: now() });
        log(`[lessons] ${cur.course}: done`);
      }
    } finally { pumping = false; }
  }

  function scheduleResume() {
    clearTimeout(resumeTimer);
    if (cur?.state !== 'paused' || !cur.resetsAt) return;
    resumeTimer = setTimeout(() => { if (cur?.state !== 'paused') return; set({ state: 'waiting', resetsAt: null }); log(`[lessons] ${cur.course}: usage limit reset, continuing`); pump(); }, Math.max(0, cur.resetsAt - now()) + graceMs);
    resumeTimer.unref?.();
  }

  function status(course) {
    const view = course && courseView(course);
    if (!view) return null;
    const held = heldFor(course, view);
    const ctx = { course, jobs: queueRows(), live: workerLive(readJ('desk', 'worker.json'), now(), alive), run: cur, held: held.topics };
    const topics = lessonStates(view.topics, ctx);
    const sections = Object.fromEntries(view.sections.map((s) => [s.id, sectionState(s, { course, run: cur, held: held.sections, topicStates: topics })]));
    const mine = cur?.course === course;
    return { course, run: mine ? { state: cur.state, resetsAt: cur.resetsAt || null, note: cur.note || null, message: cur.message || null } : null, busy: !!cur && RUN_LIVE.has(cur.state) && !mine, topics, sections };
  }

  function request(view, { topics = [], unit = null, section = null }) {
    const known = new Map(view.topics.map((t) => [t.id, t]));
    const ids = new Set(topics.filter((t) => known.get(t)?.status === 'stub'));
    if (unit) for (const t of view.topics) if (t.unit === unit && t.route && t.status === 'stub') ids.add(t.id);
    const sections = [], sectionTopics = {};
    if (section) {
      const s = view.sections.find((x) => x.id === section);
      if (s && WRITABLE.has(s.kind) && s.status === 'writing') sections.push(s.id);
      if (KINDS[s?.kind]?.needsPractice) {
        const need = view.topics.filter((t) => t.route && t.status !== 'stub' && !t.practice).map((t) => t.id);
        if (need.length) { sectionTopics[s.id] = need; need.forEach((t) => ids.add(t)); }
      }
    }
    // A lesson's planned try-it is written in the same flow, right after the lesson (adhy tryit plan placed it).
    for (const s of view.sections) {
      const a = anchorOf(s.after);
      if (s.kind === 'try-it' && s.status === 'writing' && a.at === 'topic' && ids.has(a.id) && !sections.includes(s.id)) sections.push(s.id);
    }
    return { ids: [...ids], sections, sectionTopics };
  }

  return {
    status,
    async start({ course, topics = [], unit = null, section = null, retry = false, provider = 'claude', model = null, efforts = {} }) {
      if (!course || !courseExists(course)) return { error: 404, body: { code: 'not_found', error: 'unknown course' } };
      const bad = Object.entries(efforts || {}).find(([p, e]) => e != null && !validEffort(p, e));
      if (bad) return { error: 400, body: { code: 'bad_effort', error: `Unknown effort “${bad[1]}” for ${bad[0]}.` } };
      if (cur && RUN_LIVE.has(cur.state) && cur.course !== course) return { error: 409, body: { code: 'busy', error: 'Lessons for another course are being written. One course at a time.' } };
      const view = courseView(course);
      const r = request(view, { topics: Array.isArray(topics) ? topics.map(String) : [], unit, section });
      if (!r.ids.length && !r.sections.length) return { error: 409, body: { code: 'nothing', error: 'Nothing here needs writing.', status: status(course) } };
      if (r.ids.length) {
        const g = await run(['generate', '--course', course, '--topics', r.ids.join(','), ...(retry ? ['--retry'] : [])], () => {}, 'generate');
        if (g.code !== 0) return { error: 500, body: { code: 'failed', error: 'Couldn’t ask for these lessons.', detail: g.out.slice(-3).join(' ').slice(0, 300) } };
      }
      const note = provider === 'codex' ? AUTHOR_NOTE : null;
      const chosen = Object.fromEntries(Object.entries(efforts || {}).filter(([, e]) => e));
      const same = cur && RUN_LIVE.has(cur.state) && cur.course === course;
      cur = same
        ? { ...cur, topics: [...new Set([...cur.topics, ...r.ids])], sections: [...new Set([...(cur.sections || []), ...r.sections])], sectionTopics: { ...cur.sectionTopics, ...r.sectionTopics }, failed: omit(cur.failed, r.ids), sectionFailed: omit(cur.sectionFailed, [section]) }
        : { course, state: 'waiting', topics: r.ids, sections: r.sections, sectionTopics: r.sectionTopics, failed: {}, sectionFailed: {}, writingSection: null, provider, note, model: provider === 'claude' ? model : null, efforts: chosen, started: now(), tokens: {}, message: null };
      save();
      log(`[lessons] ${course}: ${retry ? 'try again' : 'generate'} ${[...r.ids, ...r.sections].join(', ')} (claude${cur.model ? ` ${cur.model}` : ''}; effort ${Object.entries(cur.efforts).map(([p, e]) => `${p} ${e}`).join(', ') || 'CLI default (high)'}${note ? `; ${note}` : ''})`);
      clearTimeout(resumeTimer);
      if (cur.state === 'paused') scheduleResume(); else pump();
      return { body: status(course) };
    },
    async close() {
      closed = true;
      clearTimeout(resumeTimer);
      const waits = [...procs.values()].map((c) => new Promise((r) => { if (c.exitCode != null) r(); else c.once('close', r); }));
      for (const c of procs.values()) try { process.kill(-c.pid, 'SIGTERM'); } catch { /* gone */ }
      let timer;
      await Promise.race([Promise.all(waits), new Promise((r) => { timer = setTimeout(r, 60e3); })]);
      clearTimeout(timer);
    },
    resume() {
      if (!cur) return;
      if (cur.state === 'paused') scheduleResume();
      else if (['waiting', 'running'].includes(cur.state)) { set({ state: 'waiting' }); pump(); }
    },
  };
}

export const othersOf = (builds, changes) => () => {
  const b = builds?.status?.() || {};
  const c = changes?.status?.() || null;
  const held = [];
  if (b.id && b.stocking === 'running') held.push({ course: b.id, units: b.unit ? [b.unit] : [], sections: 'all' });
  if (c?.state === 'writing') held.push({ course: c.course, topics: c.scope || [], sections: c.sections || [] });
  const buildBusy = ['running', 'cancelling'].includes(b.state) || b.stocking === 'running' || !!b.finishing;
  return { busy: buildBusy || ['applying', 'writing'].includes(c?.state), held };
};
