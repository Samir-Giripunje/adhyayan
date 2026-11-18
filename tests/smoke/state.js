import { makeWalker } from '../../app/core/walk.js';
import { loadCourse } from '../core/course-fixtures.js';
import { dayIndex } from '../../app/core/cal.js';
import { isolateDesk } from './harness.js';

export const EMB = 'embeddings-semantic-search';

export function walkedProgress({ until, learner, offset = 0, maxDays = 60, course = EMB }) {
  const c = loadCourse(course);
  const r = dayIndex(Date.now());
  const w = makeWalker({ model: c.model, items: c.items, sealed: c.sealed, learner, dev: 'smoke' });
  let d = r;
  for (; d < r + maxDays; d++) { w.studyDay(d); if (until(w.E, d, c.model)) break; }
  const target = typeof offset === 'function' ? offset(d, c.model, w.E) : d + offset;
  const progress = {
    format: 'adhy.progress/1', device: 'smoke', seq: w.log.length, created: Date.now(), events: w.log, cards: {}, notes: {}, drafts: {},
    settings: { theme: 'system', plain: false, clock_offset_days: target - r, worker: 'on', weekly_target: 4, tutor: 'claude-code', reduced_motion: false, course, budgets: {} },
  };
  return { progress, E: w.E, model: c.model, day: target, c };
}

export async function openWith(app, theme, hash, progress, { viewport = { width: 1280, height: 900 } } = {}) {
  const context = await app.browser.newContext({ colorScheme: theme, viewport });
  await isolateDesk(context);
  await context.addInitScript((p) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('adhy.progress.v1', p); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(progress));
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || /save failed|load failed/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${app.base}/index.html${hash}`);
  await page.locator('.topbar .brand').waitFor();
  return { page, errors, close: () => context.close() };
}
