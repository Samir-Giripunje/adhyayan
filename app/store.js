import { fold, levelFor } from './core/rules.js';
import { migrateProgress, STORAGE } from './core/migrate.js';
import { foldEvidence, RULES, evidenceState, CLOSED_TYPES } from './core/evidence.js';
import { planModel, reviewAllowance } from './core/model.js';
import { courseProfile } from './core/tryit-plan.js';
import { sFor } from './core/planner.js';
import { applyAcceptedDiffs, withDepth } from './core/diffs.js';
import { dayKey, dayIndex } from './core/cal.js';
import { migrateEfforts } from './core/tutor.js';
import { DAY_MS, uid, useState, useEffect } from './lib.js';

const KEY = STORAGE.to_key;
const FORMAT = STORAGE.to_format;
const newDevice = () => uid('dev');
export const RULES_VERSION = RULES;

const defaults = () => ({
  format: FORMAT,
  device: newDevice(),
  seq: 0,
  created: Date.now(),
  events: [],
  cards: {},
  notes: {},
  drafts: {},
  settings: { theme: 'system', plain: false, clock_offset_days: 0, worker: 'on', weekly_target: 4, tutor: 'claude-code', tutor_efforts: migrateEfforts(), reduced_motion: false, course: null, budgets: {} },
});

function hydrate(s) {
  const d = defaults();
  return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}), tutor_efforts: migrateEfforts(s.settings?.tutor_efforts) } };
}

// The browser's own copy as the page found it, before anything here rewrites it: the first save to disk keeps it,
// byte for byte, in the backups folder (app/disk.js).
export const ORIGINAL = {};
try { for (const k of [KEY, STORAGE.from_key]) { const raw = localStorage.getItem(k); if (raw) ORIGINAL[k] = raw; } } catch { /* storage blocked */ }

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return s.format === FORMAT ? hydrate(s) : defaults();
    }
    const legacy = localStorage.getItem(STORAGE.from_key);
    if (legacy) {
      const migrated = hydrate(migrateProgress(JSON.parse(legacy), { device: newDevice(), now: Date.now() }));
      localStorage.setItem(KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch (e) {
    console.warn('progress load failed', e);
  }
  return defaults();
}

let state = load();
let content = null;
let derived = null;
const subs = new Set();
const celebrationSubs = new Set();

let saveTimer = null;
let dirty = false;
// Listeners for every change (app/disk.js saves to disk): called with the field and key that changed, or none for events.
const saveSubs = new Set();
export function onSave(f) { saveSubs.add(f); return () => saveSubs.delete(f); }
function persist(field, key) {
  dirty = true;
  if (field) state.updated = Date.now();
  if (!saveTimer) saveTimer = setTimeout(flush, 120);
  for (const f of saveSubs) f(field, key);
}
export function flush() {
  clearTimeout(saveTimer);
  saveTimer = null;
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

// Takes a whole state from disk (app/disk.js): saved to the browser at once, everything recomputed.
export function adoptState(next) {
  state = hydrate(next);
  forceSave();
  recompute();
  notify();
}
// Restore from a file and Start over replace everything; app/disk.js replaces the files on disk too.
const replaceSubs = new Set();
export function onReplace(f) { replaceSubs.add(f); return () => replaceSubs.delete(f); }

export const now = () => Date.now() + (state.settings.clock_offset_days || 0) * DAY_MS;
export const today = () => dayKey(now());
export const todayIndex = () => dayIndex(now());

export function setContent(c) { content = c; recompute(); }
export function replaceCourses(courses) { content = { ...content, courses }; recompute(); notify(); }
export const getContent = () => content;
export const getState = () => state;
export const getDerived = () => derived;

export function courseIds() { return content?.courses?.ids || []; }
export function activeCourse() {
  const ids = courseIds();
  const pick = state.settings.course && ids.includes(state.settings.course) ? state.settings.course : ids.find((id) => Object.keys(content.courses.courses[id].course.placements).some((t) => content.courses.atlas.topics[t]?.status !== 'stub')) || ids[0];
  return pick;
}

export function adoption(events, courseId) {
  return [...events].reverse().find((e) => e.type === 'adopt' && e.course === courseId) || null;
}

export function diffStatuses(events) {
  const out = {};
  for (const e of events) if (e.type === 'plan.diff') out[e.diff] = e.status;
  return out;
}

export function effectiveCourse(c, events) {
  const a = adoption(events, c.course.id);
  return applyAcceptedDiffs(withDepth(c.course, a?.depth), c.diffs || [], diffStatuses(events));
}

export function isAdopted(courseId) {
  const c = content?.courses?.courses[courseId];
  return !!c && (!!c.migration || !!adoption(state.events, courseId));
}

function buildModels() {
  const out = {};
  for (const id of courseIds()) {
    const c = content.courses.courses[id];
    const course = effectiveCourse(c, state.events);
    const b = { ...course.budget, ...(state.settings.budgets?.[id] || {}) };
    const R = b.review_min ?? reviewAllowance(b.daily_min);
    const cap = sFor(content.courses.admission, b.daily_min, R);
    const practice = c.practice?.profile || courseProfile({ archetype: course.archetype, target: course.goal.target }).profile;
    out[id] = planModel({ course, units: c.units, topics: content.courses.atlas.topics, budget: { ...(state.settings.budgets?.[id] || {}), test_share: Math.min(b.test_share ?? cap, cap) }, practice, items: content.courses.atlas.items, writtenOnly: true });
  }
  return out;
}

function legacyPaid(legacy) {
  const paid = new Set(legacy.ledger.map((l) => l.key));
  for (const c of Object.values(content.courses?.courses || {})) for (const k of c.migration?.keys || []) if (paid.has(k.legacy)) paid.add(k.new);
  return paid;
}

function recompute() {
  if (!content) return;
  const legacy = fold(state.events, content);
  const models = buildModels();
  const info = Object.assign({}, ...Object.values(models).map((m) => m.info));
  const E = foldEvidence(state.events, info, { paid: legacyPaid(legacy) });
  const ledger = [...legacy.ledger, ...E.ledger].sort((a, b) => a.t - b.t);
  const milestones = [...legacy.milestones.filter((m) => !m.id.startsWith('practiced:')), ...E.milestones].sort((a, b) => a.t - b.t);
  derived = { ...legacy, legacyXp: legacy.xp, E, models, info, xp: legacy.xp + E.xp, ledger, milestones };
}

function notify() { for (const f of subs) f(); }

export function subscribe(f) { subs.add(f); return () => subs.delete(f); }
export function onCelebrate(f) { celebrationSubs.add(f); return () => celebrationSubs.delete(f); }

export function useStore() {
  const [, setTick] = useState(0);
  useEffect(() => subscribe(() => setTick((x) => x + 1)), []);
  return { state, derived, content, now: now() };
}

export function makeEvent(type, payload = {}) {
  const t = now();
  state.seq = (state.seq || 0) + 1;
  const ev = { v: 1, id: uid('ev'), dev: state.device, seq: state.seq, ts: t, day: dayKey(t), type, ...payload };
  if (!CLOSED_TYPES.has(type)) { ev.t = t; ev.rules = RULES; }
  return ev;
}

let readOnly = false;
export function setReadOnly(on) { readOnly = !!on; }

export function emit(type, payload = {}) {
  if (readOnly) return null;
  const ev = makeEvent(type, payload);
  const before = derived;
  state.events.push(ev);
  recompute();
  persist();
  celebrate(before, derived, ev);
  notify();
  return ev;
}

export function emitMany(list) {
  if (readOnly) return [];
  const before = derived;
  const out = list.map(([type, payload]) => { const ev = makeEvent(type, payload); state.events.push(ev); return ev; });
  recompute();
  persist();
  celebrate(before, derived, out[out.length - 1]);
  notify();
  return out;
}

const RANK = { new: 0, learning: 1, claimed: 1, practiced: 2, partial: 3, kept: 3, proven: 4, retained: 5 };
function celebrate(before, after, ev) {
  if (!before || !after) return;
  const fresh = after.ledger.slice(before.ledger.length);
  const lv0 = levelFor(before.xp).level, lv1 = levelFor(after.xp).level;
  const ms = after.milestones.filter((m) => !before.milestones.some((b) => b.id === m.id));
  const evidence = [];
  for (const id of Object.keys(after.E.topics)) {
    const a = evidenceState(after.E, id, after.info[id]), b = evidenceState(before.E, id, before.info[id]);
    if (RANK[a] > RANK[b] && ['practiced', 'partial', 'proven', 'retained', 'kept'].includes(a)) evidence.push({ kind: a, topic: id });
  }
  if (!fresh.length && lv0 === lv1 && !ms.length && !evidence.length) return;
  const payload = { receipts: fresh, levelUp: lv1 > lv0 ? lv1 : null, milestones: ms, evidence, ev };
  for (const f of celebrationSubs) f(payload);
}

export function setSetting(k, v) {
  state.settings[k] = v;
  persist('settings', k);
  if (k === 'clock_offset_days' || k === 'budgets' || k === 'course') recompute();
  notify();
}

export function setNote(key, text, meta) {
  if (!text.trim()) delete state.notes[key];
  else state.notes[key] = { text, t: now(), ...meta };
  persist('notes', key);
  notify();
}

export function setDraft(key, value) {
  if (value === undefined) delete state.drafts[key];
  else state.drafts[key] = value;
  persist('drafts', key);
}
export const getDraft = (key) => state.drafts[key];

export function exportProgress() {
  flush();
  return JSON.stringify({ ...state, exported: new Date().toISOString(), rules: RULES }, null, 2);
}

export function importProgress(text) {
  let s = JSON.parse(text);
  if (s.format === STORAGE.from_format) s = migrateProgress(s, { device: state.device, now: Date.now() });
  if (s.format !== FORMAT || !Array.isArray(s.events)) throw new Error(`Not a ${FORMAT} or ${STORAGE.from_format} file`);
  state = hydrate(s);
  delete state.exported;
  forceSave();
  recompute();
  notify();
  for (const f of replaceSubs) f(state, 'restore');
  return state.events.length;
}

export function resetProgress() {
  const keep = state.settings;
  state = defaults();
  state.settings = { ...keep, clock_offset_days: 0 };
  forceSave();
  recompute();
  notify();
  for (const f of replaceSubs) f(state, 'start-over');
}

export function lastEvent(pred) {
  for (let i = state.events.length - 1; i >= 0; i--) if (pred(state.events[i])) return state.events[i];
  return null;
}
