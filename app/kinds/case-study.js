// Kind: case-study. Real situations to reason through with the whole course; each case is marked done by the learner.
import { ID, str, int, obj, list } from './schema.js';
import { marksOf } from '../core/sections.js';
import { slug } from '../core/util.js';

const Case = obj({ id: ID, title: str, brief_md: str, topics: { type: 'array', items: ID, minItems: 1 }, questions: { type: 'array', items: str, minItems: 1 }, minutes: int(1) });
const sstr = { type: 'string', minLength: 1 };
const sstrs = { type: 'array', items: sstr };

export default {
  id: 'case-study',
  noun: 'section',
  label: 'Case studies',
  schema: { properties: { cases: list('Case') }, then: { required: ['cases'] }, defs: { Case } },
  template: { id: 'cases', title: 'Case studies', blurb: 'Real situations to reason through with the whole course.' },
  archetypes: { concept: { id: 'cases', title: 'Case studies', blurb: 'Real situations to reason through with the whole course.' } },
  make: () => ({ status: 'writing', cases: [] }),
  writer: {
    mode: 'cases',
    schema: { type: 'object', additionalProperties: false, required: ['cases'], properties: { cases: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'object', additionalProperties: false, required: ['id', 'title', 'brief_md', 'topics', 'questions', 'minutes'], properties: { id: sstr, title: sstr, brief_md: sstr, topics: sstrs, questions: sstrs, minutes: { type: 'integer' } } } } } },
    apply: (s, out, known) => {
      const cases = (out.cases || []).map((x, i) => ({ ...x, id: slug(x.id || x.title || `x-${i + 1}`), topics: [...new Set(x.topics.filter((t) => known.has(t)))], minutes: Math.max(15, Math.min(240, Math.round(x.minutes) || 30)) })).filter((x) => x.topics.length);
      return cases.length ? { cases } : null;
    },
  },
  preview: () => ', written for this course',
  ready: (s) => s.cases.length > 0,
  done: (s, { events, course }) => { const m = marksOf(events, course, s.id); return s.cases.length > 0 && s.cases.every((c) => m.has(c.id)); },
  minutes: (s, { events, course }) => { const m = marksOf(events, course, s.id); return s.cases.find((c) => !m.has(c.id))?.minutes || null; },
  evidence: () => [],
  page: (s, { marks }) => {
    if (!s.cases.length) return { toWrite: true };
    const m = marksOf(marks.events, marks.course, s.id);
    return { name: s.cases.length === 1 ? 'The case' : 'The cases', rows: s.cases.map((c) => ({ id: c.id, done: m.has(c.id), title: c.title, say: `About ${c.minutes} min.`, md: c.brief_md, steps: c.questions, tick: { part: c.id, label: 'I have worked through this case' }, testid: 'case' })) };
  },
};
