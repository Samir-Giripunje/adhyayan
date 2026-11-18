import { join } from 'node:path';
import { existsSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { at, readJson, writeJson, validator, loadCourseBundle } from './node.mjs';
import { makeAgent } from './agent.mjs';
import { slug } from '../app/core/util.js';

const str = { type: 'string', minLength: 1 };
const strs = { type: 'array', items: str };
export const WRITE_SCHEMAS = {
  projects: { type: 'object', additionalProperties: false, required: ['projects'], properties: { projects: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'object', additionalProperties: false, required: ['id', 'title', 'brief_md', 'steps', 'done_when', 'topics', 'minutes'], properties: { id: str, title: str, brief_md: str, steps: strs, done_when: strs, topics: strs, minutes: { type: 'integer' } } } } } },
  cases: { type: 'object', additionalProperties: false, required: ['cases'], properties: { cases: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'object', additionalProperties: false, required: ['id', 'title', 'brief_md', 'topics', 'questions', 'minutes'], properties: { id: str, title: str, brief_md: str, topics: strs, questions: strs, minutes: { type: 'integer' } } } } } },
};
const MODE = { 'case-study': ['cases', 'cases'], projects: ['projects', 'projects'] };

export const sectionFile = (course, id) => at('courses', course, 'sections', `${id}.json`);

export function registerSections(course, ids) {
  const idx = at('courses', 'index.json');
  const list = existsSync(idx) ? readJson(idx) : { courses: [] };
  const have = list.sections?.[course] || [];
  const next = [...new Set([...have, ...ids])];
  if (next.length === have.length) return;
  writeJson(idx, { ...list, sections: { ...(list.sections || {}), [course]: next } });
}

export function lessonList(bundle) {
  const route = new Set(bundle.course.committed_route.topics);
  return Object.entries(bundle.course.placements).sort((a, b) => a[1].order - b[1].order).filter(([id]) => route.has(id)).map(([id]) => ({ id, title: bundle.topics[id]?.title || id }));
}

export function cleanWritten(kind, out, bundle) {
  const known = new Set(Object.keys(bundle.course.placements));
  const list = (out[MODE[kind][1]] || []).map((x, i) => ({ ...x, id: slug(x.id || x.title || `x-${i + 1}`), topics: [...new Set(x.topics.filter((t) => known.has(t)))], minutes: Math.max(kind === 'projects' ? 30 : 15, Math.min(240, Math.round(x.minutes) || 30)) })).filter((x) => x.topics.length);
  return list;
}

export async function writeSection({ course, id, vendor = 'claude', model = null, effort = 'high', log = () => {}, agent: given = null }) {
  const bundle = loadCourseBundle(course);
  const section = readJson(sectionFile(course, id));
  if (!MODE[section.kind]) throw new Error(`${id} is a ${section.kind}: nothing to write`);
  const [mode, key] = MODE[section.kind];
  const schema = WRITE_SCHEMAS[mode];
  const check = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
  const agent = given || makeAgent({ vendor, model, effort, log, attempts: 2, validate: (job, out) => (check(out) ? [] : check.errors.map((e) => `${e.instancePath || '/'} ${e.message}`)) });
  const out = await agent.run({ id: `section-${course}-${id}`, skill: 'adhy-sections', mode, input: { course: { title: bundle.course.title, aim: bundle.course.goal.target }, section: { title: section.title, blurb: section.blurb }, lessons: lessonList(bundle) }, schema });
  const filled = { ...section, [key]: cleanWritten(section.kind, out, bundle), status: 'ready' };
  if (!filled[key].length) throw new Error(`${id}: nothing usable came back`);
  const errors = validator()('section', filled);
  if (errors.length) throw new Error(`${id} fails its schema:\n${errors.join('\n')}`);
  writeJson(sectionFile(course, id), filled);
  const u = agent.calls.filter((c) => c.usage).reduce((a, c) => ({ input: a.input + c.usage.input, cache_read: a.cache_read + c.usage.cache_read, cache_write: a.cache_write + c.usage.cache_write, output: a.output + c.usage.output, ms: a.ms + (c.ms || 0) }), { input: 0, cache_read: 0, cache_write: 0, output: 0, ms: 0 });
  log(`section ${id}: ${filled[key].length} ${key} written`);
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
