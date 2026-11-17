import { readFileSync, existsSync } from 'node:fs';
import { planModel } from '../../app/core/model.js';
import { dayOfDate, weekday } from '../../app/core/cal.js';

const ROOT = new URL('../../', import.meta.url);
export const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const maybe = (p, d) => (existsSync(new URL(p, ROOT)) ? readJson(p) : d);

export function loadCourse(id, { budget } = {}) {
  const course = readJson(`courses/${id}/course.json`);
  const units = {};
  for (const u of course.stages.flatMap((s) => s.units)) units[u] = maybe(`courses/${id}/units/${u}.json`, null);
  const topics = {}, items = {}, sealed = {}, forms = {};
  for (const t of Object.keys(course.placements)) {
    topics[t] = readJson(`atlas/topics/${t}/topic.json`);
    items[t] = maybe(`atlas/topics/${t}/items.json`, []);
    const A = maybe(`atlas/topics/${t}/sealed/A.json`, []), B = maybe(`atlas/topics/${t}/sealed/B.json`, []), transfer = maybe(`atlas/topics/${t}/sealed/transfer.json`, []);
    sealed[t] = { A, B, transfer };
    forms[t] = { transfer: transfer.filter((x) => x.class !== 'code').length, transferCode: transfer.filter((x) => x.class === 'code').length, labCheck: [...A, ...B].filter((x) => x.use === 'lab-check').length };
  }
  const model = planModel({ course, units: Object.fromEntries(Object.entries(units).filter(([, u]) => u)), topics, budget, sealed: forms });
  return { course, units, topics, items, sealed, model };
}

export const MONDAY = dayOfDate('2026-11-23');
export const dayName = (d) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][weekday(d)];
