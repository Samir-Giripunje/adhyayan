// The course catalogue on the page: Explore courses (Home and #/explore), Get → progress → Start, the update count
// (the dot on You, the line on Home) and the shared state behind them. The catalogue is read by the app on this
// computer (bridge/packs.mjs, bridge/catalog.mjs): once when the app opens and at most once a day after that, from its
// cache in between and when offline. Settings → Advanced can point it at another address (catalog_url).
import { html, useState, useEffect, Icon } from '../lib.js';
import { useStore, getState } from '../store.js';
import { catalogStatus, getCourse, getList, applyCourse } from '../library-client.js';
import { startedCourses } from '../learner.js';
import { refreshCourses } from './home.js';
import { Emblem, shortTitle, tintOf, gridCols, spanOf } from './explore.js';
import { Button, Card, Chip, EmptyState, Loading, Skeleton, Progress, Tag, useEnter, enterStyle } from './kit.js';
import { cx } from '../lib.js';

export const DEFAULT_CATALOG = 'https://samir-giripunje.github.io/adhyayan-courses/catalog.json';
export const catalogUrl = (settings = getState().settings) => String(settings.catalog_url || '').trim();
export const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const plural = (n, w, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;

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

// ── Pieces ───────────────────────────────────────────────────────────────────────────────────────────────────────

const PHASE = { download: 'Downloading', install: 'Installing', ready: 'Ready' };
function Getting({ job }) {
  return html`<div class="cat-progress" role="status" data-testid="get-progress"><${Progress} value=${job.step / 3} label=${PHASE[job.phase]} /><span class="small muted">${PHASE[job.phase]}…</span></div>`;
}

// One catalogue course: what it holds, then Get → progress → Start; Continue once started.
export function CatalogCard({ entry, index, job, style = null, enter = null }) {
  const { content } = useStore();
  const here = !!content.courses.courses[entry.id];
  const started = here && startedCourses().includes(entry.id);
  const L = entry.lessons;
  const st = [style, enter != null && enterStyle(enter)].filter(Boolean).join(';') || null;
  const action = job && job.phase !== 'error' ? html`<${Getting} job=${job} />`
    : started ? html`<${Button} size="sm" variant="primary" href=${`#/c/${entry.id}`} data-testid="cat-continue">Continue <${Icon} name="arrow" size=${14} /></${Button}>`
    : here ? html`<${Button} size="sm" variant="primary" href=${`#/preview/${entry.id}`} data-testid="cat-start">Start <${Icon} name="arrow" size=${14} /></${Button}>`
    : html`<${Button} size="sm" icon="download" data-testid="cat-get" onClick=${() => getAndInstall(entry.id)}>Get</${Button}>`;
  return html`<${Card} as="article" class=${cx(`explore-card cat-card tint-${tintOf(index)}`, enter != null && 'enter-item')} style=${st} data-testid="cat-card" data-course=${entry.id} data-state=${here ? entry.state || 'current' : 'get'}>
    <div class="ec-top"><${Emblem} title=${entry.title} index=${index} /><span class="ec-kind">${entry.state === 'update' ? html`<${Tag} tone="next">Update available</${Tag}>` : 'Course'}</span></div>
    <h3 class="ec-title">${shortTitle(entry.title)}</h3>
    ${entry.summary && html`<p class="ec-goal">${entry.summary}</p>`}
    ${entry.tags?.length > 0 && html`<div class="cat-tags">${entry.tags.map((t) => html`<${Chip}>${t}</${Chip}>`)}</div>`}
    <p class="ec-meta small" data-testid="cat-meta">${plural(L.total, 'lesson')}${L.written < L.total ? `, ${L.written} written` : ''} · about ${entry.hours} h · ${size(entry.size)}</p>
    ${job?.phase === 'error' && html`<p class="small lr-msg bad" role="alert" data-testid="get-error">Couldn’t get this course: ${job.error}</p>`}
    <div class="cat-actions">${action}</div>
  </${Card}>`;
}

// What to say when there is no catalogue to show.
export function CatalogTrouble({ cat, onRetry }) {
  if (cat === null) return html`<${EmptyState} compact title="Courses come through the Adhyayan app" testid="catalog-no-app">Open the Adhyayan app on this computer to get courses.</${EmptyState}>`;
  const text = cat.reason === 'not_https' ? 'The course catalogue address must start with https://. Change it in Settings → Advanced.'
    : cat.reason === 'bad_catalog' ? 'The course catalogue could not be read. Try again later.'
    : 'Couldn’t reach the course catalogue. Check your internet connection, then try again.';
  return html`<div class="lib-note bad cat-trouble" role="status" data-testid="catalog-offline"><p>${text}</p>
    ${cat.reason !== 'not_https' && html`<${Button} size="sm" icon="loop" data-testid="catalog-retry" onClick=${onRetry}>Try again</${Button}>`}</div>`;
}

const when = (iso) => { try { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); } catch { return ''; } };

// A grid of catalogue cards with its loading, offline and stale states. `filter` picks the entries to show.
export function CatalogGrid({ filter = () => true, empty = null, testid = 'catalog-grid' }) {
  const { cat, jobs: running } = useCatalog();
  const enter = useEnter();
  if (cat === undefined) return html`<${Loading} label="Loading the course catalogue" testid="catalog-loading"><div class="explore-grid cols-3"><${Skeleton} h="200px" /><${Skeleton} h="200px" /><${Skeleton} h="200px" /></div></${Loading}>`;
  if (!cat?.ok) return html`<${CatalogTrouble} cat=${cat} onRetry=${() => loadCatalog({ force: true })} />`;
  const list = cat.courses.filter(filter);
  if (!list.length) return empty;
  const cols = gridCols(list.length);
  return html`${cat.stale && html`<p class="small muted cat-stale" role="status" data-testid="catalog-stale">You’re offline: this is the course list from ${when(cat.checked)}.</p>`}
    <div class=${cx(`explore-grid cols-${cols}`, enter && 'enter-on')} data-testid=${testid}>${list.map((e, i) => html`<${CatalogCard} key=${e.id} entry=${e} index=${cat.courses.indexOf(e)} job=${running[e.id]} style=${spanOf(i, list.length, cols)} enter=${i} />`)}</div>`;
}

// Home's "Explore courses": the catalogue, with Get on what is not here yet.
export function CatalogSection({ hideStarted = false }) {
  const { cat } = useCatalog();
  const { content } = useStore();
  const started = startedCourses();
  if (cat === null && Object.keys(content.courses.courses).length) return null;
  const n = cat?.ok ? cat.courses.filter((c) => !content.courses.courses[c.id]).length : 0;
  return html`<section class="explore cat-section" data-testid="explore-courses" aria-labelledby="cat-h">
    <div class="section-h"><h2 class="h-sm" id="cat-h">Explore courses</h2>${cat?.ok && html`<span class="small muted">${n ? `${plural(n, 'course')} to get` : 'You have them all'} · <a href="#/explore">See all</a></span>`}</div>
    <${CatalogGrid} filter=${(c) => !(hideStarted && started.includes(c.id))} empty=${html`<p class="small muted" data-testid="catalog-all-here">You have every course in the catalogue. <a href="#/explore">See them all</a></p>`} />
  </section>`;
}

// The line on Home when updates are waiting.
export function UpdatesLine() {
  const { cat } = useCatalog();
  const n = cat?.ok ? cat.updates : 0;
  if (!n) return null;
  return html`<p class="updates-line" data-testid="home-updates"><${Icon} name="loop" size=${15} /> <a href="#/library">${plural(n, 'course update')}</a> waiting. Your progress is kept.</p>`;
}

// The small dot on the You button when updates are waiting.
export function UpdateDot() {
  const { cat } = useCatalog();
  const n = cat?.ok ? cat.updates : 0;
  return n ? html`<span class="you-dot" data-testid="updates-dot" aria-label=${`${plural(n, 'course update')} waiting`} role="img"></span>` : null;
}
export const updatesCount = (cat) => (cat?.ok ? cat.updates : 0);

// #/explore: the whole catalogue, and the problem lists it offers.
export function ExplorePage() {
  const { cat, jobs: running } = useCatalog();
  const lists = cat?.ok ? cat.lists || [] : [];
  return html`<div class="page v2-page library-page explore-page" data-testid="explore-page">
    <header class="v2-head lib-head"><div><h1 class="display">Explore courses</h1><p class="lede">Pick what you want to learn. Get a course and it is ready to start, on this computer.</p></div></header>
    <${CatalogGrid} empty=${html`<${EmptyState} compact title="No courses in the catalogue yet" testid="catalog-empty">Check again later.</${EmptyState}>`} />
    ${lists.length > 0 && html`<section class="lib-section" data-testid="catalog-lists"><h2 class="h-sm">Problem lists</h2><${ListRows} lists=${lists} running=${running} /></section>`}
  </div>`;
}

// Problem lists from the catalogue: Get, Update, or on this computer.
export function ListRows({ lists, running }) {
  return html`<div class="lib-list">${lists.map((l) => {
    const job = running[`list:${l.id}`];
    return html`<article class="lib-row" data-testid="list-row" data-list=${l.id} data-state=${l.state}>
      <div class="lr-main"><h3>${l.title}</h3><p class="small muted lr-meta">${plural(l.problems, 'problem')} · links to each problem, with our hints · ${size(l.size)}</p>
        ${job?.phase === 'error' && html`<p class="small lr-msg bad" role="alert">${job.error}</p>`}</div>
      <div class="btn-row lr-actions">${job && job.phase !== 'error' ? html`<span class="small muted" role="status">Downloading…</span>`
        : l.state === 'get' ? html`<${Button} size="sm" icon="download" data-testid="list-get" onClick=${() => getListNow(l.id)}>Get</${Button}>`
        : l.state === 'update' ? html`<${Button} size="sm" data-testid="list-update" onClick=${() => getListNow(l.id)}>Update</${Button}>`
        : html`<span class="small muted"><${Icon} name="check" size=${13} /> On this computer</span>`}</div>
    </article>`; })}</div>`;
}
