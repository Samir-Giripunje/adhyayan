import { join } from 'node:path';
import { existsSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { at, readJson, writeJson, validator, loadCourseBundle, LOCAL_INDEX } from './node.mjs';
import { makeAgent } from './agent.mjs';
import { KIND_LIST, writerOf } from '../app/kinds/index.js';
import { anchorOf } from '../app/core/sections.js';
import { gateTryit } from './tryit.mjs';

export const WRITE_SCHEMAS = Object.fromEntries(KIND_LIST.filter((k) => k.writer).map((k) => [k.writer.mode, k.writer.schema]));

export const sectionFile = (course, id) => at('courses', course, 'sections', `${id}.json`);

// Sections are registered in courses/index.json. A section already registered in the gitignored
// courses/index.local.json stays there only (it is kept on this computer and never goes into the shared list).
export function registerSections(course, ids) {
  const idx = at('courses', 'index.json');
  const local = at('courses', LOCAL_INDEX);
  const localIds = existsSync(local) ? readJson(local).sections?.[course] || [] : [];
  const list = existsSync(idx) ? readJson(idx) : { courses: [] };
  const have = list.sections?.[course] || [];
  const next = [...new Set([...have, ...ids.filter((id) => !localIds.includes(id))])];
  if (next.length === have.length) return;
  writeJson(idx, { ...list, sections: { ...(list.sections || {}), [course]: next } });
}

export function unregisterSections(course, ids) {
  if (!ids.length) return;
  for (const idx of [at('courses', 'index.json'), at('courses', LOCAL_INDEX)]) {
    if (!existsSync(idx)) continue;
    const list = readJson(idx);
    const have = list.sections?.[course];
    if (!have || !have.some((x) => ids.includes(x))) continue;
    writeJson(idx, { ...list, sections: { ...(list.sections || {}), [course]: have.filter((x) => !ids.includes(x)) } });
  }
}

export function lessonList(bundle) {
  const route = new Set(bundle.course.committed_route.topics);
  return Object.entries(bundle.course.placements).sort((a, b) => a[1].order - b[1].order).filter(([id]) => route.has(id)).map(([id]) => ({ id, title: bundle.topics[id]?.title || id }));
}

export function focusOf(section, bundle) {
  const placements = bundle.course.placements;
  const route = new Set(bundle.course.committed_route.topics);
  const a = anchorOf(section.after);
  const ids = new Set(section.scope?.topics || []);
  const units = new Set(section.scope?.units || []);
  if (a.at === 'topic') ids.add(a.id);
  if (a.at === 'unit') units.add(a.id);
  for (const [t, p] of Object.entries(placements)) if (units.has(p.unit) && route.has(t)) ids.add(t);
  return Object.entries(placements).sort((x, y) => x[1].order - y[1].order).map(([id]) => id).filter((id) => ids.has(id));
}

export function cleanWritten(section, out, bundle) {
  return writerOf(section.kind).apply(section, out, new Set(Object.keys(bundle.course.placements)), focusOf(section, bundle));
}

export async function writeSection({ course, id, vendor = 'claude', model = null, effort = 'high', log = () => {}, agent: given = null }) {
  const bundle = loadCourseBundle(course);
  const section = readJson(sectionFile(course, id));
  const w = writerOf(section.kind);
  if (!w) throw new Error(`${id} is a ${section.kind}: nothing to write`);
  const { mode, schema } = w;
  const check = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
  // A kind with gates (try-it: rubric, coverage, the code run in python3) is gated inside the retry loop, so the writer
  // gets the problems back and one more try; nothing that fails a gate is saved.
  const gated = (out) => {
    const patch = cleanWritten(section, out, bundle);
    if (!patch) return { problems: ['nothing usable came back for this mode'] };
    const filled = { ...section, ...patch, status: 'ready' };
    return { patch, filled, problems: section.kind === 'try-it' ? gateTryit(filled, bundle) : validator()('section', filled) };
  };
  const agent = given || makeAgent({ vendor, model, effort, log, attempts: 2, validate: (job, out) => (check(out) ? gated(out).problems : check.errors.map((e) => `${e.instancePath || '/'} ${e.message}`)) });
  const titleOf = (t) => bundle.topics[t]?.title || t;
  const focus = focusOf(section, bundle).map((t) => ({ id: t, title: titleOf(t) }));
  const extra = w.input ? w.input(section, { topicOf: (t) => bundle.topics[t] || null }) : {};
  const out = await agent.run({ id: `section-${course}-${id}`, skill: 'adhy-sections', mode, input: { course: { title: bundle.course.title, aim: bundle.course.goal.target }, section: { title: section.title, blurb: section.blurb }, lessons: lessonList(bundle), ...(focus.length ? { focus } : {}), ...extra }, schema });
  const { patch, filled, problems } = gated(out);
  if (!filled) throw new Error(`${id}: nothing usable came back`);
  if (problems.length) throw new Error(`${id} fails its checks:\n${problems.join('\n')}`);
  writeJson(sectionFile(course, id), filled);
  const u = agent.calls.filter((c) => c.usage).reduce((a, c) => ({ input: a.input + c.usage.input, cache_read: a.cache_read + c.usage.cache_read, cache_write: a.cache_write + c.usage.cache_write, output: a.output + c.usage.output, ms: a.ms + (c.ms || 0) }), { input: 0, cache_read: 0, cache_write: 0, output: 0, ms: 0 });
  log(`section ${id}: ${Object.entries(patch).map(([k, x]) => (Array.isArray(x) ? `${x.length} ${k}` : k)).join(', ')} written`);
  log(`tokens: in ${u.input} + cache read ${u.cache_read} + cache write ${u.cache_write}, out ${u.output} (${agent.calls.length} call(s), ${(u.ms / 1000).toFixed(1)} s)`);
  return filled;
}

export async function sectionCmd(rest, flag) {
  const sub = rest[0];
  const course = flag('course');
  if (sub !== 'write' || !course) throw new Error('usage: adhy section write --course <id> [--section <id>] [--vendor claude|codex] [--model m] [--effort e]');
  const bundle = loadCourseBundle(course);
  const ids = flag('section') ? [flag('section')] : bundle.sections.filter((s) => s.status === 'writing').map((s) => s.id);
  for (const id of ids) await writeSection({ course, id, vendor: flag('vendor', 'claude'), model: flag('model', null), effort: flag('effort', flag('claude-effort', 'high')), log: (m) => console.log(m) });
  if (!ids.length) console.log(`adhy section write · ${course}: nothing to write`);
}

export const sectionsDir = (course) => join(at('courses', course), 'sections');
