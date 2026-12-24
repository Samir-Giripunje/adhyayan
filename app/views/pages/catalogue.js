// The courses there are to get: on the street of the catalogue (Explore), under Home, and in the Library. Get brings a
// course to this computer, then the same key says Start. What is known of the catalogue: app/catalogue.js.
import { html, useRef, useState } from '../../lib.js';
import { useStore } from '../../store.js';
import { useCatalog, loadCatalog, getAndInstall, getListNow, size } from '../../catalogue.js';
import { startedCourses } from '../../learner.js';
import { usePages, World, Guide } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';
import { shortTitle } from '../course-facts.js';
import { Plots, Plot, Named, useStory } from './plots.js';
import { EmptyState, Loading, Progress, Skeleton } from '../kit.js';

export const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

// What the app has to say about something that happened: good, bad, or only so.
export const Notice = ({ is = 'so', children, ...rest }) => html`<div class="pg-notice" data-is=${is} role="status" ...${rest}>${children}</div>`;

const PHASE = { download: 'Downloading', install: 'Installing', ready: 'Ready' };
const Getting = ({ job }) => html`<div class="pg-getting" role="status" data-testid="get-progress"><${Progress} value=${job.step / 3} label=${PHASE[job.phase]} /><span>${PHASE[job.phase]}…</span></div>`;

function CataloguePlot({ entry, i, job, lit }) {
  const { content } = useStore();
  const story = useStory(entry.id);
  const here = !!content.courses.courses[entry.id], begun = here && startedCourses().includes(entry.id);
  const kind = begun ? 'open' : here ? 'here' : 'away';
  const key = `lk-key ${lit ? 'lit' : ''}`;
  const L = entry.lessons.written;
  return html`<${Plot} id=${entry.id} title=${shortTitle(entry.title)} kind=${kind} lessons=${L} hours=${entry.hours} size=${size(entry.size)} story=${story} i=${i}
    data-testid="cat-card" data-state=${here ? entry.state || 'current' : 'get'}>
    <${Named} id=${entry.id} title=${shortTitle(entry.title)} />
    ${entry.summary && html`<p class="pg-plot-goal" data-content>${entry.summary}</p>`}
    <p class="pg-plot-facts" data-testid="cat-meta" data-extra>${plural(L, 'lesson')} · about ${entry.hours} h of lessons · ${size(entry.size)}</p>
    ${job?.phase === 'error' && html`<p class="pg-plot-bad" role="alert" data-testid="get-error">Couldn’t get this course: ${job.error}</p>`}
    <div class="pg-go">${job && job.phase !== 'error' ? html`<${Getting} job=${job} />`
      : begun ? html`<a class=${key} href=${`#/c/${entry.id}`} data-testid="cat-continue">Continue <${Ic} n="right" /></a>`
      : here ? html`<a class=${key} href=${`#/preview/${entry.id}`} data-testid="cat-start">Start <${Ic} n="right" /></a>`
      : html`<button type="button" class=${key} data-testid="cat-get" onClick=${() => getAndInstall(entry.id)}><${Ic} n="get" />Get</button>`}
      ${lit && html`<i class="lk-perch" data-perch></i>`}
      ${entry.state === 'update' && html`<a class="lk-word" href="#/library">Update available</a>`}</div>
  </${Plot}>`;
}

// What to say when there is no catalogue to show.
export function CatalogTrouble({ cat, onRetry }) {
  if (cat === null) return html`<${Panel} class="pg-empty"><${EmptyState} compact title="Courses come through the Adhyayan app" testid="catalog-no-app">Open the Adhyayan app on this computer to get courses.</${EmptyState}></${Panel}>`;
  const text = cat.reason === 'not_https' ? 'The course catalogue address must start with https://. Change it in Settings → Advanced.'
    : cat.reason === 'bad_catalog' ? 'The course catalogue could not be read. Try again later.'
    : 'Couldn’t reach the course catalogue. Check your internet connection, then try again.';
  return html`<${Notice} is="bad" data-testid="catalog-offline"><p>${text}</p>
    ${cat.reason !== 'not_https' && html`<button type="button" class="lk-key" data-testid="catalog-retry" onClick=${onRetry}>Try again</button>`}</${Notice}>`;
}

const when = (iso) => { try { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); } catch { return ''; } };

// The courses of the catalogue, with what is said while it loads, offline, and when the list is an old one. lit: the
// first of them that he has not begun has the lit key.
export function Catalogue({ filter = () => true, empty = null, testid = 'catalog-grid', lit }) {
  const { cat, jobs } = useCatalog();
  const started = startedCourses();
  if (cat === undefined) return html`<${Loading} label="Loading the course catalogue" testid="catalog-loading"><div class="pg-plots"><${Skeleton} h="320px" /><${Skeleton} h="320px" /><${Skeleton} h="320px" /></div></${Loading}>`;
  if (!cat?.ok) return html`<${CatalogTrouble} cat=${cat} onRetry=${() => loadCatalog({ force: true })} />`;
  const list = cat.courses.filter(filter);
  if (!list.length) return empty;
  const first = lit && (list.find((c) => !started.includes(c.id)) || list[0]).id;
  return html`${cat.stale && html`<p class="pg-part-note" role="status" data-testid="catalog-stale">You’re offline: this is the course list from ${when(cat.checked)}.</p>`}
    <${Plots} testid=${testid}>${list.map((e, i) => html`<${CataloguePlot} key=${e.id} entry=${e} i=${i} job=${jobs[e.id]} lit=${e.id === first} />`)}</${Plots}>`;
}

// Under Home: what there is besides his own courses. hideHere: the page shows the courses on this computer already, so
// only the others are listed (one he gets now stays where he pressed the key).
export function CatalogSection({ hideStarted = false, hideHere = false }) {
  const { cat } = useCatalog();
  const { content } = useStore();
  const started = startedCourses();
  const [had] = useState(() => new Set(Object.keys(content.courses.courses)));
  if (cat === null && Object.keys(content.courses.courses).length) return null;
  const mine = (c) => !(hideStarted && started.includes(c.id)) && !(hideHere && had.has(c.id));
  const n = cat?.ok ? cat.courses.filter((c) => !content.courses.courses[c.id]).length : 0;
  return html`<section class="pg-part" data-testid="explore-courses" aria-labelledby="cat-h">
    <header class="pg-part-head"><h2 id="cat-h">Explore courses</h2>${cat?.ok && cat.courses.some(mine) && html`<p>${n ? `${plural(n, 'course')} to get` : 'You have them all'} · <a href="#/explore">See all</a></p>`}</header>
    <${Catalogue} filter=${mine} empty=${html`<p class="pg-part-note" data-testid="catalog-all-here">You have every course in the catalogue. <a href="#/explore">See them all</a></p>`} />
  </section>`;
}

// The line on Home when updates are waiting.
export function UpdatesLine() {
  const { cat } = useCatalog();
  const n = cat?.ok ? cat.updates : 0;
  if (!n) return null;
  return html`<${Notice} is="new" data-testid="home-updates"><p><a href="#/library">${plural(n, 'course update')}</a> waiting. Your progress is kept.</p></${Notice}>`;
}

// #/explore: the whole catalogue, and the problem lists it offers.
export function ExplorePage() {
  const { voice } = usePages();
  const { cat, jobs } = useCatalog();
  const th = useLight();
  const root = useRef();
  const lists = cat?.ok ? cat.lists || [] : [];
  return html`<div class="pg-page pg-explore" data-long data-testid="explore-page" ref=${root}>
    <${World} of="ground" th=${th} />
    <header class="pg-top"><h1>Explore courses</h1><p class="pg-lead">${voice.explore}</p></header>
    <${Catalogue} lit empty=${html`<${Panel} class="pg-empty"><${EmptyState} compact title="No courses in the catalogue yet" testid="catalog-empty">Check again later.</${EmptyState}></${Panel}>`} />
    ${lists.length > 0 && html`<section class="pg-part" data-testid="catalog-lists"><header class="pg-part-head"><h2>Problem lists</h2><p>Coding problems from elsewhere, with our hints</p></header><${ListRows} lists=${lists} running=${jobs} /></section>`}
    <${Guide} root=${root} deps=${[cat, th, Object.keys(jobs).length]} />
  </div>`;
}

// Problem lists from the catalogue: Get, Update, or on this computer.
export function ListRows({ lists, running }) {
  return html`<${Panel} as="div" class="pg-shelf"><ul class="pg-rows">${lists.map((l) => {
    const job = running[`list:${l.id}`];
    return html`<li class="pg-owns" data-testid="list-row" data-list=${l.id} data-state=${l.state}>
      <div class="pg-owns-say"><h3 data-content>${l.title}</h3><p class="pg-owns-facts">${plural(l.problems, 'problem')} · links to each problem, with our hints · ${size(l.size)}</p>
        ${job?.phase === 'error' && html`<p class="pg-plot-bad" role="alert">${job.error}</p>`}</div>
      <div class="pg-owns-keys">${job && job.phase !== 'error' ? html`<span class="pg-owns-state" role="status">Downloading…</span>`
        : l.state === 'get' ? html`<button type="button" class="lk-key" data-testid="list-get" onClick=${() => getListNow(l.id)}><${Ic} n="get" />Get</button>`
        : l.state === 'update' ? html`<button type="button" class="lk-key" data-testid="list-update" onClick=${() => getListNow(l.id)}>Update</button>`
        : html`<span class="pg-owns-state"><${Ic} n="tick" />On this computer</span>`}</div>
    </li>`; })}</ul></${Panel}>`;
}
