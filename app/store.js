import { fold, levelFor, RULES_VERSION, dayKey } from './core/rules.js';
import { DAY_MS, uid, useState, useEffect } from './lib.js';

const KEY = 'strata.progress.v1';
const FORMAT = 'strata.progress/1';

const defaults = () => ({
  format: FORMAT,
  created: Date.now(),
  events: [],
  notes: {},
  drafts: {},
  settings: { theme: 'system', plain: false, weeklyTarget: 4, clockOffsetDays: 0, tutor: 'claude-code', reducedMotion: false },
});

let state = load();
let content = null;
let derived = null;
const subs = new Set();
const celebrationSubs = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const s = JSON.parse(raw);
    if (s.format !== FORMAT) return defaults();
    const d = defaults();
    return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
  } catch {
    return defaults();
  }
}

let saveTimer = null;
let dirty = false;
function persist() {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 120);
}
export function flush() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); dirty = false; } catch (e) { console.warn('save failed', e); }
}
function forceSave() { dirty = true; flush(); }
window.addEventListener('beforeunload', flush);
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || dirty) return;
  state = load();
  recompute();
  notify();
});

export const now = () => Date.now() + (state.settings.clockOffsetDays || 0) * DAY_MS;
export const today = () => dayKey(now());

export function setContent(c) { content = c; recompute(); }
export const getContent = () => content;
export const getState = () => state;
export const getDerived = () => derived;

function recompute() {
  if (!content) return;
  derived = fold(state.events, content);
}

function notify() { for (const f of subs) f(); }

export function subscribe(f) { subs.add(f); return () => subs.delete(f); }
export function onCelebrate(f) { celebrationSubs.add(f); return () => celebrationSubs.delete(f); }

export function useStore() {
  const [, setTick] = useState(0);
  useEffect(() => subscribe(() => setTick((x) => x + 1)), []);
  return { state, derived, content, now: now() };
}

export function emit(type, payload = {}) {
  const ev = { id: uid('ev'), t: now(), type, rules: RULES_VERSION, ...payload };
  const before = derived;
  state.events.push(ev);
  recompute();
  persist();
  celebrate(before, derived, ev);
  notify();
  return ev;
}

function celebrate(before, after, ev) {
  if (!before || !after) return;
  const fresh = after.ledger.slice(before.ledger.length);
  const lv0 = levelFor(before.xp).level, lv1 = levelFor(after.xp).level;
  const ms = after.milestones.filter((m) => !before.milestones.some((b) => b.id === m.id));
  const evidence = ['practicedAt', 'provenAt', 'retainedAt'].flatMap((k) =>
    Object.keys(after[k]).filter((tid) => !before[k][tid]).map((tid) => ({ kind: k.replace('At', ''), topic: tid })));
  const layerCleared = ev.type === 'checkpoint' && ev.passed && !before.checkpoints[`${ev.topic}:${ev.layer}`]?.passed;
  if (!fresh.length && lv0 === lv1 && !ms.length && !evidence.length && !layerCleared) return;
  const payload = { receipts: fresh, levelUp: lv1 > lv0 ? lv1 : null, milestones: ms, evidence, layerCleared: layerCleared ? ev.layer : null, ev };
  for (const f of celebrationSubs) f(payload);
}

export function setSetting(k, v) {
  state.settings[k] = v;
  persist();
  if (k === 'clockOffsetDays') recompute();
  notify();
}

export function setNote(key, text, meta) {
  if (!text.trim()) delete state.notes[key];
  else state.notes[key] = { text, t: now(), ...meta };
  persist();
  notify();
}

export function setDraft(key, value) {
  if (value === undefined) delete state.drafts[key];
  else state.drafts[key] = value;
  persist();
}
export const getDraft = (key) => state.drafts[key];

export function exportProgress() {
  flush();
  return JSON.stringify({ ...state, exported: new Date().toISOString(), rules: RULES_VERSION }, null, 2);
}

export function importProgress(text) {
  const s = JSON.parse(text);
  if (s.format !== FORMAT || !Array.isArray(s.events)) throw new Error(`Not a ${FORMAT} file`);
  const d = defaults();
  state = { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
  delete state.exported;
  forceSave();
  recompute();
  notify();
  return state.events.length;
}

export function resetProgress() {
  const keep = state.settings;
  state = defaults();
  state.settings = { ...keep, clockOffsetDays: 0 };
  forceSave();
  recompute();
  notify();
}

export function lastEvent(pred) {
  for (let i = state.events.length - 1; i >= 0; i--) if (pred(state.events[i])) return state.events[i];
  return null;
}
