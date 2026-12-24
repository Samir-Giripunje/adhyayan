// Kind: projects. Real tasks for tool and skill courses; each project is done when the learner ticks every "done when" check.
import { ID, str, int, obj, list } from './schema.js';
import { marksOf } from '../core/sections.js';
import { slug } from '../core/util.js';

const Project = obj({ id: ID, title: str, brief_md: str, steps: { type: 'array', items: str, minItems: 1, maxItems: 10 }, done_when: { type: 'array', items: str, minItems: 1 }, topics: { type: 'array', items: ID, minItems: 1 }, minutes: int(10) });
const sstr = { type: 'string', minLength: 1 };
const sstrs = { type: 'array', items: sstr };
const finished = (m, p) => p.done_when.every((_, i) => m.has(p.id, i));

export default {
  id: 'projects',
  noun: 'section',
  label: 'Projects',
  schema: { properties: { projects: list('Project') }, then: { required: ['projects'] }, defs: { Project } },
  template: { id: 'projects', title: 'Projects', blurb: 'Real tasks to build with what you learned.' },
  archetypes: { tool: { id: 'projects', title: 'Projects', blurb: 'Real tasks to build with what you learned.' } },
  make: () => ({ status: 'writing', projects: [] }),
  writer: {
    mode: 'projects',
    schema: { type: 'object', additionalProperties: false, required: ['projects'], properties: { projects: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'object', additionalProperties: false, required: ['id', 'title', 'brief_md', 'steps', 'done_when', 'topics', 'minutes'], properties: { id: sstr, title: sstr, brief_md: sstr, steps: sstrs, done_when: sstrs, topics: sstrs, minutes: { type: 'integer' } } } } } },
    apply: (s, out, known) => {
      const projects = (out.projects || []).map((x, i) => ({ ...x, id: slug(x.id || x.title || `x-${i + 1}`), topics: [...new Set(x.topics.filter((t) => known.has(t)))], minutes: Math.max(30, Math.min(240, Math.round(x.minutes) || 30)) })).filter((x) => x.topics.length);
      return projects.length ? { projects } : null;
    },
  },
  preview: () => ', written for this course',
  ready: (s) => s.projects.length > 0,
  done: (s, { events, course }) => { const m = marksOf(events, course, s.id); return s.projects.length > 0 && s.projects.every((p) => finished(m, p)); },
  minutes: (s, { events, course }) => { const m = marksOf(events, course, s.id); return s.projects.find((p) => !finished(m, p))?.minutes || null; },
  evidence: () => [],
  page: (s, { marks }) => {
    if (!s.projects.length) return { toWrite: true };
    const m = marksOf(marks.events, marks.course, s.id);
    return { name: s.projects.length === 1 ? 'The project' : 'The projects', rows: s.projects.map((p) => ({ id: p.id, done: finished(m, p), title: p.title, say: `About ${p.minutes} min.`, md: p.brief_md, stepsName: 'Step by step', steps: p.steps, checks: { part: p.id, list: p.done_when }, testid: 'project' })) };
  },
};
