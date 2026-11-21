// Progress saved on this computer, through the local server `npm start` runs (bridge/me.mjs, files in ~/Adhyayan/me).
// The browser's localStorage stays the fast copy and the fallback: with no local server (any static host) nothing here
// runs and the app works on localStorage alone, as before.
//
// On load the page asks for the files' copy and reconciles it with the browser's (app/core/progress-sync.js):
// the first time, the browser's progress is uploaded once and its original kept in backups/; a browser with nothing
// takes the files' copy; data on both sides is merged by event id. After that every change is sent within a moment:
// new events (never refused, merged by id) and, when settings, notes or drafts changed, those fields with the revision
// this tab last saw. A stale write (another tab or browser saved first) comes back with the current copy; the page
// lays its own changed keys on top and sends again.
import { getState, adoptState, onSave, onReplace, ORIGINAL, flush } from './store.js';
import { reconcile, mergeEvents, overlayTouched, pickFields, FIELDS } from './core/progress-sync.js';
import { useState, useEffect } from './lib.js';

const MARK = 'adhy.disk.v1';
const PUSH_MS = 400;
const RETRY_MS = 5000;
const KEEPALIVE_MAX = 60000;

let link = null;
let info = null;
let status = 'off';
let note = null;
let epoch = null;
let srev = 0;
let ready = false;
let synced = new Set();
let touched = noTouch();
let timer = null;
let inflight = false;
let again = false;
let savedAt = 0;
let pendingReplace = null;
const subs = new Set();

function noTouch() { return Object.fromEntries([...FIELDS.map((f) => [f, new Set()]), ['all', false]]); }
const touchedList = (t) => Object.fromEntries(FIELDS.map((f) => [f, [...t[f]]]));
const anyTouched = (t) => t.all || FIELDS.some((f) => t[f].size);
function joinTouched(a, b) {
  const out = noTouch();
  out.all = a.all || b.all;
  for (const f of FIELDS) out[f] = new Set([...a[f], ...b[f]]);
  return out;
}
const notify = () => { for (const f of subs) f(); };

function readMark() { try { return JSON.parse(localStorage.getItem(MARK)) || null; } catch { return null; } }
function writeMark() {
  const s = getState();
  let seq = 0;
  for (const e of s.events) if (e.dev === s.device && synced.has(e.id) && e.seq > seq) seq = e.seq;
  try { localStorage.setItem(MARK, JSON.stringify({ epoch, srev, device: s.device, seq, touched: touchedList(touched), all: touched.all, ...(pendingReplace ? { replace: pendingReplace } : {}) })); } catch { /* storage blocked */ }
}

async function api(method, path, body, extra = {}) {
  const r = await fetch(`${link.url}${path}`, { method, headers: { authorization: `Bearer ${link.token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), ...extra });
  const json = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body: json };
}

export const getDisk = () => ({ status, info, note, savedAt, on: !!link && ready });
export function useDisk() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((x) => x + 1); subs.add(f); return () => subs.delete(f); }, []);
  return getDisk();
}
export function dismissNote() { note = null; notify(); }

function fieldsDiffer(a, b) { return FIELDS.some((f) => JSON.stringify(a[f] || {}) !== JSON.stringify(b[f] || {})); }

// Takes a merged state if it differs from what the page has.
function take(next) {
  const cur = getState();
  if (next.events.length === cur.events.length && !fieldsDiffer(next, cur) && next.events.every((e, i) => e.id === cur.events[i].id)) return;
  adoptState(next);
}

// Another tab or browser saved first: its copy, plus this tab's events and changed keys.
function absorb(snap) {
  const cur = getState();
  const fields = touched.all ? pickFields(cur) : overlayTouched(snap, cur, touchedList(touched));
  take({ ...cur, ...fields, events: mergeEvents(cur.events, snap.events) });
  for (const e of snap.events) synced.add(e.id);
  srev = snap.srev;
}

async function settle(snap, depth = 0) {
  flush();
  const local = getState();
  const mark = readMark();
  if (mark?.replace && depth === 0) {
    // A restore or fresh start that never reached the files: this browser's copy replaces them now.
    epoch = snap.epoch;
    srev = snap.srev;
    ready = true;
    status = 'saved';
    notify();
    return replaceOnDisk(mark.replace);
  }
  // Keys changed and not yet saved: from the last visit (the mark) and from the moments before the server answered.
  if (mark?.touched) for (const f of FIELDS) for (const k of mark.touched[f] || []) touched[f].add(k);
  if (mark?.all) touched.all = true;
  const list = touched.all ? Object.fromEntries(FIELDS.map((f) => [f, Object.keys(local[f] || {})])) : touchedList(touched);
  const r = reconcile({ local, remote: snap, mark: mark && { ...mark, touched: list } });
  if (r.action === 'migrate') {
    const progress = getState();
    const sent = progress.events.map((e) => e.id); // the live state keeps growing while the request is out
    const res = await api('POST', '/me/progress/migrate', { device: progress.device, progress, original: ORIGINAL });
    if (res.status === 409 && res.body.snapshot && depth === 0) return settle(res.body.snapshot, 1);
    if (!res.ok) throw new Error(res.body.error || `HTTP ${res.status}`);
    epoch = res.body.epoch;
    srev = res.body.srev;
    synced = new Set(sent);
    touched = noTouch();
    note = 'saved';
  } else {
    if (r.action !== 'none') take(r.state);
    epoch = snap.epoch;
    srev = snap.srev;
    synced = new Set(snap.events.map((e) => e.id));
    if (r.action === 'merge' && !mark && r.push) touched.all = true;
    note = r.note;
  }
  ready = true;
  status = 'saved';
  savedAt = Date.now();
  writeMark();
  notify();
  if (r.push || anyTouched(touched) || getState().events.some((e) => !synced.has(e.id))) schedule(0);
}

function schedule(ms = PUSH_MS) {
  if (!link || !ready) return;
  clearTimeout(timer);
  timer = setTimeout(push, ms);
}

function body(s, events, fields) {
  return { device: s.device, base: srev, epoch, events, ...(fields ? { state: { ...pickFields(s), updated: s.updated, created: s.created } } : {}) };
}

async function push() {
  timer = null;
  if (!link || !ready) return;
  if (inflight) { again = true; return; }
  if (pendingReplace) return replaceOnDisk(pendingReplace);
  const s = getState();
  const events = s.events.filter((e) => !synced.has(e.id));
  const fields = anyTouched(touched);
  if (!events.length && !fields) return;
  const sent = touched;
  touched = noTouch();
  inflight = true;
  status = 'saving';
  notify();
  let retry = 0;
  try {
    const r = await api('POST', '/me/progress', body(s, events, fields));
    if (r.ok) {
      for (const e of events) synced.add(e.id);
      srev = r.body.srev;
      epoch = r.body.epoch;
      if (r.body.fields) { const cur = getState(); take({ ...cur, ...overlayTouched(r.body.fields, cur, touchedList(touched)) }); }
      status = 'saved';
      savedAt = Date.now();
    } else if (r.status === 409 && r.body.code === 'stale') {
      for (const e of events) synced.add(e.id);
      touched = joinTouched(sent, touched);
      absorb(r.body.snapshot);
      again = true;
    } else if (r.status === 409 && r.body.code === 'replaced') {
      // The files were replaced elsewhere (a restore or a fresh start): their copy, plus what this tab wrote since.
      const snap = r.body.snapshot;
      const cur = getState();
      touched = joinTouched(sent, touched);
      take({ ...cur, ...overlayTouched(snap, cur, touchedList(touched)), events: mergeEvents(snap.events, events) });
      synced = new Set(snap.events.map((e) => e.id));
      epoch = snap.epoch;
      srev = snap.srev;
      again = true;
    } else {
      touched = joinTouched(sent, touched);
      status = 'error';
      console.warn('saving progress to this computer failed', r.body.error || r.status);
      retry = RETRY_MS;
    }
  } catch (e) {
    touched = joinTouched(sent, touched);
    status = 'offline';
    retry = RETRY_MS;
  } finally {
    inflight = false;
    writeMark();
    notify();
    if (again) { again = false; schedule(0); } else if (retry) schedule(retry);
  }
}

// Restore from a file / Start over: the files are replaced too (the server keeps a copy in backups/ first). Waits for a
// save in flight; if the replace fails it is tried again before any other save (also after a reload: the mark keeps
// it), so old events never merge back in.
async function replaceOnDisk(reason) {
  pendingReplace = reason;
  if (!link || !ready) return;
  clearTimeout(timer);
  while (inflight) await new Promise((r) => setTimeout(r, 50));
  inflight = true;
  const s = getState();
  const sent = s.events.map((e) => e.id);
  const before = touched;
  touched = noTouch();
  let retry = 0;
  try {
    const r = await api('POST', '/me/progress/replace', { device: s.device, progress: s, reason });
    if (!r.ok) throw new Error(r.body.error || `HTTP ${r.status}`);
    epoch = r.body.epoch;
    srev = r.body.srev;
    synced = new Set(sent);
    pendingReplace = null;
    status = 'saved';
    savedAt = Date.now();
  } catch (e) {
    console.warn('replacing progress on this computer failed', e);
    touched = joinTouched(before, touched);
    status = 'error';
    retry = RETRY_MS;
  } finally {
    inflight = false;
    writeMark();
    notify();
    schedule(retry || 0);
  }
}

// On leaving the page: what is not sent yet goes in one last small request.
function sendBeforeLeaving() {
  if (!link || !ready || inflight || pendingReplace) return;
  const s = getState();
  const events = s.events.filter((e) => !synced.has(e.id));
  const fields = anyTouched(touched);
  if (!events.length && !fields) return;
  let text = JSON.stringify(body(s, events, fields));
  if (text.length > KEEPALIVE_MAX) text = JSON.stringify(body(s, events, false));
  if (text.length > KEEPALIVE_MAX) return;
  try { fetch(`${link.url}/me/progress`, { method: 'POST', keepalive: true, headers: { authorization: `Bearer ${link.token}`, 'content-type': 'application/json' }, body: text }).catch(() => {}); } catch { /* leaving anyway */ }
}

// In the desktop app the main process opens it (shell.openPath, electron/preload.cjs); in a browser the local server does.
export function openFolder(what = 'me') {
  if (window.adhyDesktop?.openFolder) return window.adhyDesktop.openFolder(what).then(Boolean, () => false);
  if (!link) return Promise.resolve(false);
  return api('POST', '/me/open', { what }).then((r) => r.ok, () => false);
}

// Finds the local server (the same per-launch address and token the tutor uses) and reconciles. Never throws: without
// a local server the page simply keeps working on localStorage.
export async function connectDisk() {
  try {
    const r = await fetch('tutor-bridge.json', { cache: 'no-store' });
    const b = r.ok ? await r.json() : null;
    if (!b?.url || !b?.token) return getDisk();
    link = b;
    status = 'connecting';
    const snap = await api('GET', '/me/progress');
    if (!snap.ok || !snap.body || !Array.isArray(snap.body.events)) { link = null; status = 'off'; return getDisk(); }
    api('GET', '/me').then((x) => { if (x.ok) { info = x.body; notify(); } }, () => {});
    await settle(snap.body);
  } catch (e) {
    if (link) { status = 'offline'; console.warn('could not reach the local server to save progress', e); }
    link = ready ? link : null;
  }
  notify();
  return getDisk();
}

onSave((field, key) => {
  if (field) {
    const fresh = !touched[field]?.has(key);
    touched[field]?.add(key);
    if (fresh && ready) writeMark();
  }
  schedule();
});
onReplace((s, reason) => { replaceOnDisk(reason); });
window.addEventListener('pagehide', sendBeforeLeaving);
