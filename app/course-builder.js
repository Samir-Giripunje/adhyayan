// The making of a new course from a goal in the learner's own words: what he asked for, the build under way and how it
// goes, and reading the courses again when something changed on disk.
import { useState, useEffect } from './lib.js';
import { getState, getContent, replaceCourses } from './store.js';
import { buildStatus, startBuild, getBridge } from './tutor-client.js';
import { providerOf, effortFor, PROVIDER_IDS } from './core/tutor.js';
import { matchCatalogue, parseChips, courseIdFor } from './core/intake.js';
import { loadCourses, forgetCourseIndex } from './course-loader.js';
import { pollMs } from './core/poll.js';

export const DRAFT = 'adhy.intake.v1';
export const readDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)) || null; } catch { return null; } };
const writeDraft = (d) => { try { sessionStorage.setItem(DRAFT, JSON.stringify(d)); } catch { /* private mode */ } };

const MINE = 'adhy.mine.v1';
export const myBuilds = () => { try { return JSON.parse(localStorage.getItem(MINE)) || []; } catch { return []; } };
const remember = (id) => { try { localStorage.setItem(MINE, JSON.stringify([...new Set([...myBuilds(), id])])); } catch { /* private mode */ } };
export const forget = (id) => { try { localStorage.setItem(MINE, JSON.stringify(myBuilds().filter((x) => x !== id))); } catch { /* private mode */ } };

export const LIVE = new Set(['running', 'cancelling']);
export const SHOWN = new Set(['running', 'cancelling', 'failed', 'interrupted', 'quota']);
let buildNow;
let pollGen = 0;
let pollTimer = null;
const buildSubs = new Set();
export const setBuild = (b) => { buildNow = b; for (const f of buildSubs) f(b); };

export async function pollBuild() {
  const gen = ++pollGen;
  clearTimeout(pollTimer);
  const b = await buildStatus();
  if (gen !== pollGen) return;
  setBuild(b);
  if (buildSubs.size) pollTimer = setTimeout(pollBuild, pollMs(!!b && (LIVE.has(b.state) || b.stocking === 'running')));
}

export function useBuild() {
  const [b, set] = useState(buildNow);
  useEffect(() => {
    buildSubs.add(set);
    pollBuild();
    return () => { buildSubs.delete(set); if (!buildSubs.size) { pollGen++; clearTimeout(pollTimer); } };
  }, []);
  return b;
}

// Something changed on disk: read the courses again. Asked for while they are being read, they are read once more, since
// the reading that is under way may have passed the changed file already.
let refreshing = null;
let once = false;
export function refreshCourses() {
  once = true;
  refreshing ||= (async () => {
    try { while (once) { once = false; forgetCourseIndex(); replaceCourses(await loadCourses()); } } finally { refreshing = null; once = false; }
  })();
  return refreshing;
}

export function useCourseRefresh(b) {
  const known = b?.id && !!getContent().courses.courses[b.id];
  useEffect(() => { if (b?.id && b.state === 'ready' && !known) refreshCourses(); }, [b?.id, b?.state, known]);
  useEffect(() => { if (b?.id && b.state === 'ready' && ['done', 'paused', 'stopped'].includes(b.stocking)) refreshCourses(); }, [b?.id, b?.stocking]);
  useEffect(() => {
    if (!(b?.state === 'ready' && b.stocking === 'running')) return undefined;
    const t = setInterval(refreshCourses, 60e3);
    return () => clearInterval(t);
  }, [b?.state, b?.stocking]);
}

export async function makeCourse(text) {
  const id = courseIdFor(text);
  writeDraft({ goal: text, chips: parseChips(text).chips, match: null, fresh: true });
  if (!(await buildStatus())) return { offline: true, id };
  try {
    const settings = getState().settings;
    const efforts = Object.fromEntries(PROVIDER_IDS.map((p) => [p, effortFor(getBridge().health, p, null, settings)]));
    const b = await startBuild({ goal: text, id, provider: providerOf(settings), efforts });
    remember(id);
    writeDraft({ ...readDraft(), fresh: false });
    setBuild(b);
    pollBuild();
    return { ok: true, id };
  } catch (e) {
    if (e.code === 'exists') { remember(id); return { exists: true, id }; }
    if (e.code === 'busy') { if (e.build) setBuild(e.build); return { busy: true, id }; }
    return { error: e.message, id };
  }
}

export async function startGoal(goal, catalogue) {
  const text = goal.trim();
  if (!text) return null;
  const match = matchCatalogue(text, catalogue);
  if (match) {
    writeDraft({ goal: text, chips: parseChips(text).chips, match: match.id, fresh: false });
    location.hash = `#/preview/${match.id}`;
    return null;
  }
  const r = await makeCourse(text);
  if (r.ok) location.hash = '#/';
  else if (r.exists) { if (!getContent().courses.courses[r.id]) await refreshCourses(); location.hash = `#/preview/${r.id}`; }
  else if (r.offline) location.hash = `#/build/${r.id}`;
  return r;
}
