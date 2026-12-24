// The course catalogue as this app knows it: what there is to get, the courses that have an update, and the downloads
// under way. It is read by the app on this computer (bridge/packs.mjs, bridge/catalog.mjs): once when the app opens and at
// most once a day after that, from its cache in between and when offline. Settings → Advanced can point it at another
// address (catalog_url).
import { useState, useEffect } from './lib.js';
import { getState } from './store.js';
import { catalogStatus, getCourse, getList, applyCourse } from './library-client.js';
import { refreshCourses } from './course-builder.js';

export const DEFAULT_CATALOG = 'https://samir-giripunje.github.io/adhyayan-courses/catalog.json';
export const catalogUrl = (settings = getState().settings) => String(settings.catalog_url || '').trim();
export const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// ── Shared state: the last answer (undefined: not asked yet; null: no app on this computer), the jobs in flight.
let current;
let loading = null;
const jobs = {};
const subs = new Set();
const notify = () => { for (const f of subs) f({ cat: current, jobs: { ...jobs } }); };

export function loadCatalog({ force = false } = {}) {
  if (loading && !force) return loading;
  const p = catalogStatus(catalogUrl(), { force }).then(
    (s) => { current = s; return s; },
    (e) => { current = { ok: false, reason: 'failed', error: e.message, courses: [], lists: [], updates: 0 }; return current; },
  ).finally(() => { if (loading === p) loading = null; notify(); });
  loading = p;
  return p;
}
export const catalogNow = () => current;

export function useCatalog() {
  const [s, set] = useState({ cat: current, jobs: { ...jobs } });
  useEffect(() => {
    subs.add(set);
    if (current === undefined) loadCatalog();
    return () => { subs.delete(set); };
  }, []);
  return s;
}

const setJob = (id, j) => { if (j) jobs[id] = j; else delete jobs[id]; notify(); };

// Get: download and check (the app on this computer), install, refresh. Progress is shown as three steps.
export async function getAndInstall(id) {
  setJob(id, { phase: 'download', step: 1 });
  try {
    const r = await getCourse(id, catalogUrl());
    if (r.preview.conflicts?.length) throw new Error(`It shares lessons with ${[...new Set(r.preview.conflicts.flatMap((c) => c.courses))].join(', ')}, with different content. Remove that course first.`);
    setJob(id, { phase: 'install', step: 2 });
    await applyCourse(r.id);
    setJob(id, { phase: 'ready', step: 3 });
    await refreshCourses();
    await loadCatalog();
    setJob(id, null);
    return true;
  } catch (e) {
    setJob(id, { phase: 'error', error: e.message });
    return false;
  }
}

export async function getListNow(id) {
  setJob(`list:${id}`, { phase: 'download', step: 1 });
  try { await getList(id, catalogUrl()); await refreshCourses(); await loadCatalog(); setJob(`list:${id}`, null); return true; } catch (e) { setJob(`list:${id}`, { phase: 'error', error: e.message }); return false; }
}
export const updatesCount = (cat) => (cat?.ok ? cat.updates : 0);
