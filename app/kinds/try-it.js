// Kind: try-it. One short hands-on task right after a lesson, practising it and the one or two lessons before it:
// `code` (write it and pass the tests, in the browser), `written` (a question, a model answer, a 3–5 point rubric) or
// `design` (a scenario, constraints, numbers to estimate, an outline answer, a 3–6 point rubric). Always skippable.
// Done: code once its tests pass on Submit (that also emits the Lab's graded event, so the code-practice rule applies
// unchanged); written and design once submitted and checked (by the AI judge or by the learner). Written and design
// answers never count as proof of learning.
import { ID, str, int, obj, def, list } from './schema.js';
import { FORMATS, TITLE, BASE_MINUTES, MINUTES, FORMAT_WORD, tryitDone } from '../core/tryit.js';
import { anchorOf } from '../core/sections.js';
import { slug } from '../core/util.js';

const EXERCISE = { $ref: 'https://strata.local/schemas/topic-schema.json#/$defs/exercise' };
const Brief = obj({
  format: { enum: FORMATS }, topics: { type: 'array', items: ID, maxItems: 3 }, kcs: { type: 'array', items: ID },
  minutes: int(MINUTES[0], MINUTES[1]), why: { type: 'string', minLength: 1, maxLength: 200 },
}, ['format', 'topics', 'kcs', 'minutes', 'why']);
const Criterion = obj({ id: ID, text: str });
const Estimate = obj({ id: ID, ask: str, unit: str, hint: str }, ['id', 'ask']);
const TryIt = {
  oneOf: [
    obj({ format: { const: 'code' }, exercise: EXERCISE }),
    obj({ format: { const: 'written' }, question_md: str, model_md: str, rubric: list('Criterion', { minItems: 3, maxItems: 5 }) }),
    obj({ format: { const: 'design' }, scenario_md: str, constraints: { type: 'array', items: str, minItems: 1, maxItems: 6 }, estimates: list('Estimate', { minItems: 1, maxItems: 4 }), model_md: str, rubric: list('Criterion', { minItems: 3, maxItems: 6 }) }),
  ],
};

const sstr = { type: 'string', minLength: 1 };
const text = { type: 'string' };
const sstrs = { type: 'array', items: sstr };
const pickFormat = (f) => (FORMATS.includes(f) ? f : 'written');
const kcList = (xs) => [...new Set((xs || []).map(String).filter((k) => /^kc-[a-z0-9-]+$/.test(k)))];
const cleanId = (x, i, p) => slug(String(x || `${p}${i + 1}`)).replace(/^-+|-+$/g, '') || `${p}${i + 1}`;

export default {
  id: 'try-it',
  noun: 'hands-on task',
  label: 'Try it',
  switchable: true,
  reach: 'practice',
  schema: {
    properties: { brief: def('Brief'), tryit: def('TryIt') },
    then: { required: ['brief'], if: { properties: { status: { const: 'ready' } } }, then: { required: ['tryit'] } },
    defs: { Brief, Criterion, Estimate, TryIt },
  },
  template: { id: 'tryit', title: TITLE.written, blurb: 'A short hands-on task on what you just learned. Skip it if you like.' },
  archetypes: {},
  make: ({ course, after = 'end', scope = null, format = null }) => {
    const f = pickFormat(format);
    const a = anchorOf(after);
    const topics = [...new Set([...(a.at === 'topic' ? [a.id] : []), ...(scope?.topics || [])])].slice(0, 3);
    return { status: 'writing', brief: { format: f, topics, kcs: [], minutes: BASE_MINUTES[f], why: `${FORMAT_WORD[f]} on what you just learned.` } };
  },
  writer: {
    mode: 'tryit',
    schema: {
      type: 'object', additionalProperties: false,
      required: ['title', 'kcs', 'minutes', 'question_md', 'scenario_md', 'constraints', 'estimates', 'model_md', 'rubric', 'exercise'],
      properties: {
        title: sstr, kcs: sstrs, minutes: { type: 'integer' }, question_md: text, scenario_md: text, constraints: sstrs,
        estimates: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'ask', 'unit'], properties: { id: sstr, ask: sstr, unit: text } } },
        model_md: text,
        rubric: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'text'], properties: { id: sstr, text: sstr } } },
        exercise: {
          anyOf: [{ type: 'null' }, {
            type: 'object', additionalProperties: false, required: ['title', 'stage', 'difficulty', 'brief_md', 'starter', 'solution', 'tests', 'hints'],
            properties: {
              title: sstr, stage: { type: 'string', enum: ['worked', 'faded', 'scratch', 'debug', 'build'] }, difficulty: { type: 'integer' }, brief_md: sstr, starter: text, solution: sstr,
              tests: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'name', 'code', 'hidden', 'fail_md'], properties: { id: sstr, name: sstr, code: sstr, hidden: { type: 'boolean' }, fail_md: sstr } } },
              hints: sstrs,
            },
          }],
        },
      },
    },
    // What the writer reads besides the course and its lessons: the planned task and the lessons it practises, with their ideas.
    input: (s, { topicOf }) => ({
      task: { format: s.brief.format, minutes: s.brief.minutes, why: s.brief.why },
      practises: s.brief.topics.map((t) => { const x = topicOf(t); return { id: t, title: x?.title || t, written: x ? x.status !== 'stub' : false, kcs: (x?.kcs || []).map((k) => ({ id: k.id, statement: k.statement })) }; }),
    }),
    apply: (s, out, known, focus = []) => {
      const f = s.brief.format;
      const topics = s.brief.topics.length ? s.brief.topics : focus.filter((x) => known.has(x)).slice(-3);
      const kcs = kcList(out.kcs).length ? kcList(out.kcs) : s.brief.kcs;
      const minutes = Math.max(MINUTES[0], Math.min(MINUTES[1], Math.round(out.minutes) || s.brief.minutes));
      const rubric = (out.rubric || []).map((c, i) => ({ id: cleanId(c.id, i, 'c'), text: String(c.text).trim() })).filter((c) => c.text);
      let tryit = null;
      if (f === 'code') {
        const x = out.exercise;
        if (!x || !(x.tests || []).length) return null;
        const anchor = anchorOf(s.after).id || topics.at(-1) || 'task';
        tryit = { format: 'code', exercise: {
          id: `ex-tryit-${slug(anchor)}`.replace(/-+$/, ''), title: String(x.title).slice(0, 80), stage: x.stage, difficulty: Math.max(1, Math.min(4, Math.round(x.difficulty) || 2)), kcs: kcs.length ? kcs : ['kc-practice'],
          est_minutes: minutes, brief_md: x.brief_md, starter: x.starter, solution: x.solution,
          tests: x.tests.map((t, i) => ({ id: cleanId(t.id, i, 't'), name: t.name, code: t.code, ...(t.hidden ? { hidden: true } : {}), fail_md: t.fail_md })), hints: (x.hints || []).slice(0, 4),
        } };
      } else if (f === 'written') {
        if (!String(out.question_md).trim() || !String(out.model_md).trim()) return null;
        tryit = { format: 'written', question_md: out.question_md, model_md: out.model_md, rubric: rubric.slice(0, 5) };
      } else {
        if (!String(out.scenario_md).trim() || !String(out.model_md).trim()) return null;
        const estimates = (out.estimates || []).map((e, i) => ({ id: cleanId(e.id, i, 'e'), ask: e.ask, ...(String(e.unit || '').trim() ? { unit: String(e.unit).trim() } : {}) })).slice(0, 4);
        tryit = { format: 'design', scenario_md: out.scenario_md, constraints: (out.constraints || []).slice(0, 6), estimates, model_md: out.model_md, rubric: rubric.slice(0, 6) };
      }
      return { title: String(out.title || s.title).trim().slice(0, 80) || s.title, brief: { ...s.brief, topics, kcs, minutes }, tryit };
    },
  },
  preview: (s) => `: ${FORMAT_WORD[s.brief?.format] || 'a task'}, about ${s.brief?.minutes || 15} min, and you can skip it`,
  ready: (s) => s.status === 'ready' && !!s.tryit,
  done: (s, ctx) => tryitDone(s, ctx.events, ctx.course),
  minutes: (s) => s.brief?.minutes || null,
  evidence: () => [],
  view: ({ html, Md, SectionState, SkipBar, CodeTask, AnswerTask }) => function TryIt({ courseId, section }) {
    if (!section.tryit) return html`<${SectionState} courseId=${courseId} section=${section} /><${SkipBar} courseId=${courseId} section=${section} />`;
    const t = section.tryit;
    // The task pane carries the type tag, minutes, title and Skip for now (in its footer, after the task).
    return html`<div class="tryit" data-testid="tryit" data-format=${t.format}>
      ${t.format === 'code' ? html`<${CodeTask} courseId=${courseId} section=${section} />` : html`<${AnswerTask} courseId=${courseId} section=${section} />`}
    </div>`;
  },
};
