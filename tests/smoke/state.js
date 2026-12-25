import { makeWalker } from '../../app/core/walk.js';
import { loadCourse } from '../core/course-fixtures.js';
import { DAY_START_H, atDay, dateOf, dayIndex } from '../../app/core/cal.js';
import { DAY_MS } from '../../app/core/util.js';
import { planDay } from '../../app/core/planner.js';
import { unitReady } from '../../app/core/obligations.js';
import { isolateDesk, WAIT_MS } from './harness.js';

export const EMB = 'embeddings-semantic-search';

// The walker stamps a day's work at 09:00. A test run before that hour would date what it does on the page earlier than
// the history it stands on (a course just started would not be the newest). So the work of the day the page stands on
// is fitted, in its order, between that day's start and now, whatever the hour.
function beforeNow(events, day) {
  const start = atDay(day, DAY_START_H), now = Date.now() + (day - dayIndex(Date.now())) * DAY_MS;
  const todays = (e) => e.day === dateOf(day) && e.ts > start;
  const last = events.reduce((a, e) => (todays(e) ? Math.max(a, e.ts) : a), 0);
  if (last < now) return events;
  const fit = (ts) => Math.floor(start + (ts - start) * ((now - start) / (last - start + 1)));
  return events.map((e) => (todays(e) ? { ...e, ts: fit(e.ts), ...(e.t != null ? { t: fit(e.t) } : {}) } : e));
}

export function walkedProgress({ until, learner, offset = 0, maxDays = 60, course = EMB }) {
  const c = loadCourse(course);
  const r = dayIndex(Date.now());
  const w = makeWalker({ model: c.model, items: c.items, sealed: c.sealed, learner, dev: 'smoke' });
  let d = r;
  for (; d < r + maxDays; d++) { w.studyDay(d); if (until(w.E, d, c.model)) break; }
  const target = typeof offset === 'function' ? offset(d, c.model, w.E) : d + offset;
  const progress = {
    format: 'adhy.progress/1', device: 'smoke', seq: w.log.length, created: Date.now(), events: beforeNow(w.log, target), cards: {}, notes: {}, drafts: {},
    settings: { theme: 'system', plain: false, clock_offset_days: target - r, worker: 'on', weekly_target: 4, tutor: 'claude-code', reduced_motion: false, course, budgets: {} },
  };
  return { progress, E: w.E, model: c.model, day: target, c };
}

// "Skip for now" on these hands-on tasks, as the learner would: for tests about other steps of the path.
export function withSkipped(progress, course, ids) {
  const last = progress.events.at(-1) || { v: 1, dev: 'smoke', seq: 0, ts: Date.now(), t: Date.now(), day: new Date().toISOString().slice(0, 10) };
  const skips = ids.map((activity, i) => ({ v: 1, id: `smoke-skip-${i}`, dev: last.dev, seq: last.seq + 1 + i, ts: last.ts + 1 + i, t: (last.t ?? last.ts) + 1 + i, day: last.day, ...(last.rules ? { rules: last.rules } : {}), type: 'activity.skip', course, activity, kind: 'try-it', on: true }));
  return { ...progress, seq: progress.seq + ids.length, events: [...progress.events, ...skips] };
}

export async function openWith(app, theme, hash, progress, { viewport = { width: 1280, height: 900 }, setup } = {}) {
  const context = await app.browser.newContext({ colorScheme: theme, viewport });
  await isolateDesk(context);
  if (setup) await setup(context);
  await context.addInitScript((p) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('adhy.progress.v1', p); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(progress));
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || /save failed|load failed/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${app.base}/index.html${hash}`);
  await page.locator('.topbar .brand').waitFor({ state: 'attached' });
  return { page, errors, close: () => context.close() };
}

// The day after the first unit of the embeddings course is practised: its test is due.
export function testDay() {
  const c = loadCourse(EMB);
  const today = dayIndex(Date.now());
  let target = null;
  const w = makeWalker({ model: c.model, items: c.items, sealed: c.sealed, dev: 'smoke', learner: { execute: (plan, day) => plan.items.filter((it) => day !== target || it.kind === 'set').map((it) => ({ it, min: it.min })) } });
  let d = today;
  for (; d < today + 60 && unitReady(c.model, w.E, 'emb-u1-meaning') == null; d++) w.studyDay(d);
  target = d + 1; // the day after the last lesson is practised
  w.studyDay(target, { D_day: 120 });
  const plan = planDay({ model: c.model, E: w.E, day: target, D_day: 120, admission: c.admission || null });
  const progress = { format: 'adhy.progress/1', device: 'smoke', seq: w.log.length, created: Date.now(), events: beforeNow(w.log, target), cards: {}, notes: {}, drafts: {}, settings: { theme: 'system', plain: false, clock_offset_days: target - today, worker: 'on', weekly_target: 4, tutor: 'claude-code', reduced_motion: false, course: EMB, budgets: {} } };
  return { progress, plan };
}
