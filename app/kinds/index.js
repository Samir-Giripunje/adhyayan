// The registry of course activity kinds. One module per kind (app/kinds/<kind>.js) declares everything about it:
// schema fragment, defaults (make), what its page holds (page), writer (skill mode and output schema, or null), preview line,
// ready/done rules, minutes and evidence policy. Everything else (the section schema's kind enum and per-kind
// blocks, archetype defaults, the writer modes, the pages) is derived from this list.
// Plain ES module: no DOM, so Node tools import it too.
// page(section, { marks: { events, course }, pool(), missing() }) says what stands on its page; app/views/section.js draws it:
//   { toWrite }: not written yet · { wantsPapers }: papers to attach · { work: 'code' | 'written' | 'design' }: a place to work
//   says: [markdown] · minutes · checks: { part, list }, to tick · name, rows: [{ id, no, done, title, say, md, stepsName, steps, checks, tick: { part, label }, ways: [{ words, mode }] }]
import questionBank from './question-bank.js';
import mockExam from './mock-exam.js';
import caseStudy from './case-study.js';
import projects from './projects.js';
import buildTask from './build-task.js';
import tryIt from './try-it.js';

export const KIND_LIST = [questionBank, mockExam, caseStudy, projects, buildTask, tryIt];
export const KINDS = Object.fromEntries(KIND_LIST.map((k) => [k.id, k]));
export const KIND_IDS = KIND_LIST.map((k) => k.id);

const FN = ['make', 'preview', 'ready', 'done', 'minutes', 'evidence', 'page'];
export const PARTS = ['id', 'noun', 'label', 'schema', 'template', 'archetypes', 'writer', ...FN];

export function kindIssues(list = KIND_LIST) {
  const out = [];
  for (const k of list) {
    const name = k?.id || '(no id)';
    for (const p of PARTS) if (!(p in (k || {}))) out.push(`${name}: missing ${p}`);
    for (const p of FN) if (k && p in k && typeof k[p] !== 'function') out.push(`${name}: ${p} is not a function`);
    if (k && typeof k.id === 'string' && !/^[a-z][a-z-]*$/.test(k.id)) out.push(`${name}: id must be lower-case words`);
    if (k?.schema && (typeof k.schema.properties !== 'object' || typeof k.schema.then !== 'object' || typeof k.schema.defs !== 'object')) out.push(`${name}: schema needs properties, then and defs`);
    if (k?.template && !(k.template.id && k.template.title && k.template.blurb)) out.push(`${name}: template needs id, title and blurb`);
    if (k?.writer != null && !(k.writer.mode && k.writer.schema && typeof k.writer.apply === 'function')) out.push(`${name}: writer needs mode, schema and apply (or writer: null)`);
  }
  const ids = list.map((k) => k?.id);
  for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) out.push(`${id}: registered twice`);
  const props = list.flatMap((k) => Object.keys(k?.schema?.properties || {}));
  for (const p of props.filter((x, i) => props.indexOf(x) !== i)) out.push(`property ${p} is declared by two kinds`);
  return out;
}

const ALIAS = { field: 'concept', 'pattern-track': 'interview' };
const FAMILIES = [...new Set(KIND_LIST.flatMap((k) => Object.keys(k.archetypes)))];
export const ARCHETYPE_SECTIONS = Object.fromEntries(FAMILIES.map((f) => [f, KIND_LIST.filter((k) => k.archetypes[f]).map((k) => ({ kind: k.id, ...k.archetypes[f] }))]));
for (const [a, f] of Object.entries(ALIAS)) ARCHETYPE_SECTIONS[a] = ARCHETYPE_SECTIONS[f];

export const WRITABLE = new Set(KIND_LIST.filter((k) => k.writer).map((k) => k.id));
export const writerOf = (kind) => KINDS[kind]?.writer || null;

const templateFor = (k, course) => (course.goal.target === 'interview' ? k.archetypes.interview : k.archetypes.syllabus) || k.template;

function build(k, { course, id, title, blurb, after = 'end', origin, created, banks = [], scope = null, format = null }) {
  const sc = scope && (scope.topics?.length || scope.units?.length) ? { scope: { ...(scope.units?.length ? { units: scope.units } : {}), ...(scope.topics?.length ? { topics: scope.topics } : {}) } } : {};
  return { schema: 'adhy.section/1', id: `${course.id}-${id}`, course: course.id, kind: k.id, title: String(title).slice(0, 80), blurb, after, ...sc, origin, created, ...k.make({ course, banks, scope, after, format }) };
}

// `format` is read by kinds that come in formats (try-it: code, written or design); others ignore it.
export function makeActivity(kind, { course, title, created, origin = 'learner', banks = [], after = 'end', scope = null, format = null }) {
  const k = KINDS[kind];
  if (!k) throw new Error(`unknown activity kind ${kind}`);
  const t = templateFor(k, course);
  return build(k, { course, id: t.id, title: title || t.title, blurb: t.blurb, after, origin, created, banks, scope, format });
}

export function defaultActivities(course, { created }) {
  const plan = ARCHETYPE_SECTIONS[course.goal.target === 'interview' ? 'interview' : course.archetype] || [];
  const banks = plan.filter((s) => s.kind === 'question-bank').map((s) => `${course.id}-${s.id}`);
  return plan.map((s) => build(KINDS[s.kind], { course, id: s.id, title: s.title, blurb: s.blurb, origin: 'default', created, banks }));
}

export function sectionSchema(base, list = KIND_LIST) {
  const s = JSON.parse(JSON.stringify(base));
  s.properties.kind = { ...s.properties.kind, enum: list.map((k) => k.id) };
  s.allOf = [...(s.allOf || [])];
  s.$defs = { ...(s.$defs || {}) };
  for (const k of list) {
    Object.assign(s.properties, k.schema.properties);
    s.allOf.push({ if: { properties: { kind: { const: k.id } } }, then: k.schema.then });
    Object.assign(s.$defs, k.schema.defs);
  }
  return s;
}

export function statusOf(section, ctx) {
  const k = KINDS[section.kind];
  if (!k) return { ready: false, done: false, minutes: null };
  const ready = !!k.ready(section, ctx);
  return { ready, done: ready && !!k.done(section, ctx), minutes: ready ? k.minutes(section, ctx) : null };
}
