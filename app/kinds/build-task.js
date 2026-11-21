// Kind: build-task. A short self-checked task that sits between topics: "implement what you just learned".
// Done when the learner ticks every "done when" check. It never counts as proof of learning.
import { ID, str, int, obj } from './schema.js';
import { marksOf } from '../core/sections.js';

const Task = obj({ brief_md: str, steps: { type: 'array', items: str, minItems: 1, maxItems: 8 }, done_when: { type: 'array', items: str, minItems: 1, maxItems: 6 }, topics: { type: 'array', items: ID, minItems: 1 }, minutes: int(5, 240) });
const sstr = { type: 'string', minLength: 1 };
const sstrs = { type: 'array', items: sstr };
const ticked = (s, ctx) => { const m = marksOf(ctx.events, ctx.course, s.id); return s.task.done_when.every((_, i) => m.has('task', i)); };

export default {
  id: 'build-task',
  noun: 'build task',
  label: 'Build task',
  schema: { properties: { task: { $ref: '#/$defs/Task' } }, then: { if: { properties: { status: { const: 'ready' } } }, then: { required: ['task'] } }, defs: { Task } },
  template: { id: 'build', title: 'Build it yourself', blurb: 'A short task: use what you just learned on your own, then tick each check.' },
  archetypes: {},
  make: () => ({ status: 'writing' }),
  writer: {
    mode: 'build',
    schema: { type: 'object', additionalProperties: false, required: ['task'], properties: { task: { type: 'object', additionalProperties: false, required: ['brief_md', 'steps', 'done_when', 'topics', 'minutes'], properties: { brief_md: sstr, steps: sstrs, done_when: sstrs, topics: sstrs, minutes: { type: 'integer' } } } } },
    apply: (s, out, known, focus = []) => {
      const t = out.task;
      if (!t?.steps?.length || !t?.done_when?.length) return null;
      const topics = [...new Set(t.topics.filter((x) => known.has(x)))];
      return { task: { brief_md: t.brief_md, steps: t.steps.slice(0, 8), done_when: t.done_when.slice(0, 6), topics: topics.length ? topics : focus.filter((x) => known.has(x)).slice(0, 3), minutes: Math.max(10, Math.min(120, Math.round(t.minutes) || 30)) } };
    },
  },
  preview: (s) => (s.task ? `, about ${s.task.minutes} min` : ', written for this course'),
  ready: (s) => s.status === 'ready' && !!s.task,
  done: (s, ctx) => !!s.task && ticked(s, ctx),
  minutes: (s) => s.task?.minutes || null,
  evidence: () => [],
  view: ({ html, Md, SectionState, Checks }) => function BuildTask({ courseId, section }) {
    if (!section.task) return html`<${SectionState} courseId=${courseId} section=${section} />`;
    const t = section.task;
    return html`<div class="build-task" data-testid="build-task" data-content>
      <${Md} src=${t.brief_md} /><p class="small muted">About ${t.minutes} min</p>
      <h4>Steps</h4><ol>${t.steps.map((x) => html`<li><${Md} src=${x} inline /></li>`)}</ol>
      <h4>Done when</h4><${Checks} courseId=${courseId} section=${section} part="task" checks=${t.done_when} />
    </div>`;
  },
};
