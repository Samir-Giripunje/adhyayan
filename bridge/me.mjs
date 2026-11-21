// The learner's progress on disk, under <home>/me (layout in bridge/paths.mjs). The bridge serves it to the page
// (GET/POST /me/progress…), behind the same token, Origin and Host checks as the tutor.
//
// Format:
//   events/<device>.jsonl  one event per line, append-only, one file per browser. A write first cuts the file back to
//                          the length progress.json committed (a torn append from a crash disappears), appends, fsyncs.
//   progress.json          { format: "adhy.me/1", rev, srev, epoch, logs: { <device>: { events, bytes } }, settings,
//                          notes, drafts, cards, created, updated }, written atomically (temp file, fsync, rename)
//                          after the append: it is the commit point. rev counts every write; srev counts writes of the
//                          fields, and a field write that names an old srev is refused as stale (409, with the
//                          current snapshot); events are never refused, they merge by id. epoch changes when the whole
//                          store is replaced (Restore from a file, Start over).
//   backups/               progress-YYYY-MM-DD.json: before the first write of a day, a copy of the store (the format
//                          "Restore from a file" reads), last 14 kept; browser-copy-<time>.json: the browser's own
//                          copy, byte for byte, kept when it was first uploaded; before-<restore|start-over>-<time>.json:
//                          the store before it was replaced, last 5 kept.
// A lock file (me/.lock) serialises writers, so two servers on the same folder cannot interleave a write.
import { mkdirSync, readFileSync, writeFileSync, renameSync, openSync, closeSync, fsyncSync, writeSync, ftruncateSync, fstatSync, statSync, readdirSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { layout } from './paths.mjs';
import { ME_FORMAT, FIELDS, mergeEvents, hasProgress, pickFields, toProgress } from '../app/core/progress-sync.js';

export const DEVICE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const EVENT_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/;
export const DAILY_KEEP = 14;
const BEFORE_KEEP = 5;
const ORIGINAL_KEYS = { 'adhy.progress.v1': '', 'strata.progress.v1': '-strata' };
const REASONS = new Set(['restore', 'start-over']);

export class MeError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const newEpoch = () => `ep-${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;
const pad = (n) => String(n).padStart(2, '0');
const localDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const stamp = (t) => { const d = new Date(t); return `${localDay(t)}T${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`; };

function writeAtomic(file, data) {
  const tmp = `${file}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
  const fd = openSync(tmp, 'w');
  try { writeSync(fd, data); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, file);
}

export function defaultOpener(path) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open';
  const child = spawn(cmd, [path], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

function checkDevice(device) {
  if (typeof device !== 'string' || !DEVICE.test(device)) throw new MeError(400, 'bad_device', 'device must be letters, digits, - or _ (at most 64)');
  return device;
}

function checkEvents(events) {
  if (events == null) return [];
  if (!Array.isArray(events)) throw new MeError(400, 'bad_events', 'events must be a list');
  for (const e of events) if (!e || typeof e !== 'object' || Array.isArray(e) || typeof e.id !== 'string' || !EVENT_ID.test(e.id)) throw new MeError(400, 'bad_events', 'every event needs a plain string id');
  return events;
}

function checkFields(state) {
  if (state == null) return null;
  if (typeof state !== 'object' || Array.isArray(state)) throw new MeError(400, 'bad_state', 'state must be an object');
  for (const f of FIELDS) if (state[f] != null && (typeof state[f] !== 'object' || Array.isArray(state[f]))) throw new MeError(400, 'bad_state', `${f} must be an object`);
  return state;
}

export function createMe({ home, now = Date.now, opener = defaultOpener, log = () => {}, lockWaitMs = 5000 } = {}) {
  if (!home) throw new Error('createMe needs a home folder');
  const P = layout(home);
  let cache = null;

  const ensureDirs = () => { mkdirSync(P.events, { recursive: true }); mkdirSync(P.backups, { recursive: true }); };

  function withLock(fn) {
    ensureDirs();
    const deadline = Date.now() + lockWaitMs;
    for (;;) {
      try { closeSync(openSync(P.lock, 'wx')); break; } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        try { if (Date.now() - statSync(P.lock).mtimeMs > 10000) { unlinkSync(P.lock); continue; } } catch { continue; }
        if (Date.now() > deadline) throw new MeError(503, 'busy', 'another program is saving progress in this folder');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15);
      }
    }
    try { return fn(); } finally { try { unlinkSync(P.lock); } catch { /* already gone */ } }
  }

  function readMeta() {
    let text;
    try { text = readFileSync(P.progress, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    let meta;
    try { meta = JSON.parse(text); } catch { throw new MeError(500, 'damaged', `${P.progress} is not readable JSON; restore it from ${P.backups}`); }
    if (meta?.format !== ME_FORMAT) throw new MeError(500, 'damaged', `${P.progress} is not an ${ME_FORMAT} file`);
    return meta;
  }

  function readLog(device, entry) {
    if (!DEVICE.test(device)) return [];
    let buf;
    try { buf = readFileSync(join(P.events, `${device}.jsonl`)); } catch (e) { log(`[me] events/${device}.jsonl: ${e.code || e.message}`); return []; }
    if (buf.length < entry.bytes) log(`[me] events/${device}.jsonl is shorter than progress.json says (${buf.length} < ${entry.bytes})`);
    const out = [];
    for (const line of buf.subarray(0, entry.bytes).toString('utf8').split('\n')) {
      if (!line.trim()) continue;
      try { out.push(JSON.parse(line)); } catch { log(`[me] events/${device}.jsonl: skipped a line that is not JSON`); }
    }
    return out;
  }

  function load() {
    const meta = readMeta();
    if (!meta) return { meta: null, events: [], ids: new Set() };
    const key = `${meta.epoch}:${meta.rev}`;
    if (cache?.key !== key) {
      const events = mergeEvents(...Object.entries(meta.logs || {}).map(([dev, entry]) => readLog(dev, entry)));
      cache = { key, events, ids: new Set(events.map((e) => e.id)) };
    }
    return { meta, events: cache.events, ids: cache.ids };
  }

  const isEmpty = (cur) => !cur.meta || !hasProgress({ events: cur.events, ...pickFields(cur.meta) });

  function snapshotOf(cur) {
    const m = cur.meta || {};
    return { format: ME_FORMAT, empty: isEmpty(cur), rev: m.rev || 0, srev: m.srev || 0, epoch: m.epoch || null, created: m.created || 0, updated: m.updated || 0, ...pickFields(m), events: cur.events };
  }

  function prune(prefix, keep) {
    const names = readdirSync(P.backups).filter((n) => n.startsWith(prefix) && n.endsWith('.json')).sort();
    for (const n of names.slice(0, Math.max(0, names.length - keep))) { try { unlinkSync(join(P.backups, n)); } catch { /* gone */ } }
  }

  // Before the first write of a day: a copy of the store as it stood.
  function dailyBackup(cur) {
    if (isEmpty(cur)) return;
    const file = join(P.backups, `progress-${localDay(now())}.json`);
    if (existsSync(file)) return;
    writeAtomic(file, JSON.stringify(toProgress(snapshotOf(cur), { exported: new Date(now()).toISOString() })));
    prune('progress-', DAILY_KEEP);
  }

  function append(meta, device, events) {
    if (!events.length) return;
    const file = join(P.events, `${device}.jsonl`);
    const entry = meta.logs[device] || { events: 0, bytes: 0 };
    const fd = openSync(file, existsSync(file) ? 'r+' : 'w');
    try {
      const size = fstatSync(fd).size;
      if (size < entry.bytes) { log(`[me] events/${device}.jsonl lost data (${size} < ${entry.bytes} bytes); continuing from what is there`); entry.bytes = size; }
      ftruncateSync(fd, entry.bytes);
      const data = Buffer.from(events.map((e) => `${JSON.stringify(e)}\n`).join(''), 'utf8');
      writeSync(fd, data, 0, data.length, entry.bytes);
      fsyncSync(fd);
      meta.logs[device] = { events: entry.events + events.length, bytes: entry.bytes + data.length };
    } finally { closeSync(fd); }
  }

  function commit(meta) {
    meta.rev = (meta.rev || 0) + 1;
    meta.written = new Date(now()).toISOString();
    writeAtomic(P.progress, `${JSON.stringify(meta, null, 2)}\n`);
  }

  const fresh = (epoch = newEpoch()) => ({ format: ME_FORMAT, rev: 0, srev: 0, epoch, created: now(), updated: 0, logs: {}, settings: {}, notes: {}, drafts: {}, cards: {} });

  function setFields(meta, state) {
    for (const f of FIELDS) if (state[f] && typeof state[f] === 'object') meta[f] = state[f];
    meta.srev = (meta.srev || 0) + 1;
    meta.updated = typeof state.updated === 'number' ? state.updated : now();
    if (typeof state.created === 'number' && state.created > 0 && (!meta.created || state.created < meta.created)) meta.created = state.created;
  }

  const result = (meta, extra = {}) => ({ rev: meta.rev, srev: meta.srev, epoch: meta.epoch, ...extra });

  // A write from a tab: new events (merged by id, never refused) and, optionally, the fields, written against `base`
  // (the srev the tab last saw). `epoch` is the epoch the tab knows; after a replace its writes are refused (409).
  function write({ device, base, epoch, events, state } = {}) {
    checkDevice(device);
    checkEvents(events);
    checkFields(state);
    return withLock(() => {
      const cur = load();
      if (epoch && cur.meta && epoch !== cur.meta.epoch) return { status: 409, body: { code: 'replaced', error: 'your progress was replaced since this page last saved', snapshot: snapshotOf(cur) } };
      dailyBackup(cur);
      const meta = cur.meta ? structuredClone(cur.meta) : fresh();
      const seen = new Set(cur.ids);
      const added = (events || []).filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
      append(meta, device, added);
      const stale = !!state && cur.meta && base !== cur.meta.srev;
      if (state && !stale) setFields(meta, state);
      if (added.length || (state && !stale) || !cur.meta) commit(meta);
      if (stale) return { status: 409, body: { code: 'stale', error: 'another page saved first', ...result(meta, { added: added.length }), snapshot: snapshotOf(load()) } };
      const behind = base != null && !state && base !== meta.srev;
      return { status: 200, body: result(meta, { added: added.length, ...(behind ? { fields: { ...pickFields(meta), updated: meta.updated } } : {}) }) };
    });
  }

  // Writes a whole progress (adhy.progress/1) into an empty store.
  function fill(meta, device, progress) {
    append(meta, device, checkEvents(progress.events));
    setFields(meta, { ...pickFields(progress), updated: progress.updated, created: progress.created });
    commit(meta);
  }

  // The first upload of the browser's progress. `original` is the browser's own copy, byte for byte, by storage key.
  function migrate({ device, progress, original } = {}) {
    checkDevice(device);
    if (!progress || typeof progress !== 'object' || !Array.isArray(progress.events)) throw new MeError(400, 'bad_progress', 'progress must be an adhy.progress/1 object');
    checkFields(progress);
    checkEvents(progress.events);
    return withLock(() => {
      const cur = load();
      if (!isEmpty(cur)) return { status: 409, body: { code: 'not_empty', error: 'progress is already saved on this computer', snapshot: snapshotOf(cur) } };
      const at = stamp(now());
      const kept = [];
      for (const [key, suffix] of Object.entries(ORIGINAL_KEYS)) {
        const raw = original?.[key];
        if (typeof raw !== 'string' || !raw) continue;
        const name = `browser-copy-${at}${suffix}.json`;
        writeAtomic(join(P.backups, name), raw);
        kept.push(name);
      }
      const meta = cur.meta ? { ...structuredClone(cur.meta), logs: {} } : fresh();
      fill(meta, device, progress);
      log(`[me] saved the browser's progress (${progress.events.length} events) to ${P.me}; its original copy is in backups/${kept[0] || '(none sent)'}`);
      return { status: 200, body: result(meta, { added: progress.events.length, backups: kept }) };
    });
  }

  // Restore from a file / Start over: the whole store is replaced, after a copy of it goes to backups/.
  function replace({ device, progress, reason } = {}) {
    checkDevice(device);
    if (!REASONS.has(reason)) throw new MeError(400, 'bad_reason', `reason must be ${[...REASONS].join(' or ')}`);
    if (!progress || typeof progress !== 'object' || !Array.isArray(progress.events)) throw new MeError(400, 'bad_progress', 'progress must be an adhy.progress/1 object');
    checkFields(progress);
    checkEvents(progress.events);
    return withLock(() => {
      const cur = load();
      let backup = null;
      if (!isEmpty(cur)) {
        backup = `before-${reason}-${stamp(now())}.json`;
        writeAtomic(join(P.backups, backup), JSON.stringify(toProgress(snapshotOf(cur), { exported: new Date(now()).toISOString() })));
        prune(`before-${reason}-`, BEFORE_KEEP);
      }
      // First an empty store under a new epoch (consistent if we stop here: the page re-uploads its copy), then the logs
      // go, then the new progress is written.
      const meta = fresh();
      meta.rev = cur.meta?.rev || 0;
      commit(meta);
      for (const n of readdirSync(P.events)) if (n.endsWith('.jsonl')) unlinkSync(join(P.events, n));
      fill(meta, device, progress);
      return { status: 200, body: result(meta, { backup }) };
    });
  }

  function info() {
    let backups = [];
    try { backups = readdirSync(P.backups).filter((n) => n.endsWith('.json')).sort().reverse().map((n) => ({ name: n, bytes: statSync(join(P.backups, n)).size })); } catch { /* none yet */ }
    return { home: P.home, me: P.me, progress: P.progress, events: P.events, backups: P.backups, files: backups, keep: DAILY_KEEP, platform: process.platform };
  }

  const PLACES = { me: () => P.me, backups: () => P.backups };
  function open({ what } = {}) {
    if (!Object.prototype.hasOwnProperty.call(PLACES, what)) throw new MeError(400, 'bad_place', 'what must be me or backups');
    ensureDirs();
    const path = PLACES[what]();
    opener(path);
    return { status: 200, body: { opened: path } };
  }

  return { paths: P, snapshot: () => snapshotOf(load()), write, migrate, replace, info, open };
}
