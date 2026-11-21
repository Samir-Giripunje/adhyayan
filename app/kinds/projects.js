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
  view: ({ html, Md, SectionState, Checks }) => function Projects({ courseId, section }) {
    if (section.status === 'writing' && !section.projects.length) return html`<${SectionState} courseId=${courseId} section=${section} />`;
    return html`<div class="case-list">${section.projects.map((p) => html`<details class="case" data-testid="project"><summary><span class="case-title" data-content>${p.title}</span><span class="small muted">about ${p.minutes} min</span></summary>
      <div data-content><${Md} src=${p.brief_md} /><h4>Steps</h4><ol>${p.steps.map((x) => html`<li><${Md} src=${x} inline /></li>`)}</ol><h4>Done when</h4>
      <${Checks} courseId=${courseId} section=${section} part=${p.id} checks=${p.done_when} /></div></details>`)}</div>`;
  },
};
