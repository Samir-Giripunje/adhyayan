import { rng, shuffle } from './util.js';

const words = (s) => String(s).toLowerCase().replace(/`[^`]*`/g, (m) => m.slice(1, -1)).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const bag = (q) => new Set([...words(q.stem_md), ...q.options.flatMap((o) => words(o.md))]);

function jaccard(a, b) {
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n || 1);
}

export function dedupe(questions, known = [], threshold = 0.85) {
  const seen = known.map((q) => ({ q, b: bag(q) }));
  const kept = [], dropped = [];
  for (const q of questions) {
    const b = bag(q);
    const hit = seen.find((s) => jaccard(s.b, b) >= threshold);
    if (hit) { dropped.push({ q, of: hit.q }); continue; }
    seen.push({ q, b });
    kept.push(q);
  }
  return { kept, dropped };
}

export const keyOf = (q) => q.options.filter((o) => o.correct).map((o) => o.id).sort();

export function compareSolve(q, answer) {
  const solved = [].concat(answer?.response ?? []).map(String).sort();
  const key = keyOf(q);
  const agree = key.length > 0 && solved.length === key.length && solved.every((x, i) => x === key[i]);
  return { solved, agree, ...(answer?.confidence ? { confidence: answer.confidence } : {}), ...(answer?.note ? { note: answer.note } : {}) };
}

export const itemId = (section, q) => `bank-${section.id}-${q.id}`;

export function bankItem(section, q, set) {
  const explain = q.explain_md || null;
  return {
    id: itemId(section, q), version: 1, family: `${section.id}-${q.id}`, kind: q.kind, class: 'mcq', scaffold: 'independent', level: q.level,
    topic: q.topics[0], kcs: q.kcs || [], use: 'set', origin: 'curated-ref', seal: 'public', est_seconds: 75,
    prompt_md: q.stem_md,
    options: q.options.map((o) => ({ id: o.id, md: o.md, ...(o.correct ? { correct: true } : {}), why_md: o.correct ? 'This is the answer.' : 'Not this one.' })),
    hints: [], solution_md: explain || `The answer: ${q.options.filter((o) => o.correct).map((o) => o.md).join('; ')}.`,
    provenance: { origin: 'static', from: set?.source?.url || set?.source?.file || section.id },
    bank: { section: section.id, set: q.set, question: q.id, n: q.n, topics: q.topics, flagged: !q.check.agree },
  };
}

export const setItems = (section, setId) => {
  const set = section.sets.find((s) => s.id === setId);
  const byId = Object.fromEntries(section.questions.map((q) => [q.id, q]));
  return set ? set.questions.map((id) => byId[id]).filter(Boolean).map((q) => bankItem(section, q, set)) : [];
};

export function bankStats(section) {
  const flagged = section.questions.filter((q) => !q.check.agree).length;
  return { sets: section.sets.length, questions: section.questions.length, flagged, minutes: section.sets.reduce((a, s) => a + s.minutes, 0) };
}

export const paperMinutes = (n) => Math.max(5, Math.round(n * 1.5));

export function inScope(scope, unitOf = () => null) {
  const topics = new Set(scope?.topics || []), units = new Set(scope?.units || []);
  if (!topics.size && !units.size) return () => true;
  return (t) => topics.has(t) || units.has(unitOf(t));
}

// A mock over the course asks only about lessons the learner has done, and is offered once there are a few of them.
export const MOCK_LESSONS = 3;
export function mockReady(section, pool) {
  const items = mockPaper(section, 1, pool).items;
  const courseOnly = section.mock.from.every((x) => x === 'course');
  return items.length > 0 && (!courseOnly || pool.learned == null || pool.learned >= MOCK_LESSONS);
}

// `ids`: a paper already sat (or being sat) keeps its questions, whatever has been learned since.
export function mockPaper(section, n, { banks = {}, courseItems = [], unitOf, learnedItems = null } = {}, ids = null) {
  const m = section.mock;
  const pool = [];
  for (const src of m.from) {
    if (src === 'course') pool.push(...(ids ? courseItems : learnedItems || courseItems).filter((it) => it.use === 'set' && it.class === 'mcq'));
    else {
      const bank = banks[src.slice(5)];
      if (bank) for (const q of bank.questions) pool.push(bankItem(bank, q, bank.sets.find((s) => s.id === q.set)));
    }
  }
  const seen = new Set();
  const want = inScope(section.scope, unitOf);
  const unique = pool.filter((it) => !seen.has(it.id) && seen.add(it.id) && (it.bank?.topics || [it.topic]).some(want));
  const byId = ids && new Map(unique.map((it) => [it.id, it]));
  const picked = ids ? ids.map((id) => byId.get(id)).filter(Boolean) : shuffle(unique, rng(`${section.id}:mock-${n}`)).slice(0, m.questions);
  return { id: `mock-${n}`, title: `Mock ${n}`, minutes: picked.length >= m.questions ? m.minutes : Math.max(5, Math.round((m.minutes * picked.length) / m.questions)), items: picked };
}

export function topicMisses(items, answers, titleOf) {
  const by = {};
  for (const it of items) {
    const ok = answers[it.id]?.correct;
    for (const t of it.bank?.topics || [it.topic]) {
      const row = (by[t] ||= { topic: t, title: titleOf(t), wrong: 0, total: 0 });
      row.total++;
      if (!ok) row.wrong++;
    }
  }
  return Object.values(by).filter((r) => r.wrong > 0).sort((a, b) => b.wrong - a.wrong || b.total - a.total);
}

// courses/index.local.json (optional, gitignored in the course repository): sections registered only on this
// computer, such as papers you own and may not share. Its `sections` entries are added to the course list's own; nothing
// else in it is read. Course files and the catalogue never read it (bridge/pack.mjs reads courses/index.json only).
export function withLocalSections(index, local) {
  const base = index && typeof index === 'object' ? index : { courses: [] };
  const extra = local?.sections;
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return base;
  const sections = { ...(base.sections || {}) };
  for (const [course, ids] of Object.entries(extra)) {
    if (!Array.isArray(ids)) continue;
    const have = sections[course] || [];
    const add = ids.filter((id) => typeof id === 'string' && !have.includes(id));
    if (add.length) sections[course] = [...have, ...add];
  }
  return { ...base, sections };
}

export const sectionsOf = (content, courseId) => content.courses.courses[courseId]?.sections || [];
export const banksOf = (sections) => Object.fromEntries(sections.filter((s) => s.kind === 'question-bank').map((s) => [s.id, s]));

export function topicQuestions(sections, topicId) {
  const out = [];
  for (const s of sections) {
    if (s.kind !== 'question-bank') continue;
    for (const q of s.questions) if (q.topics.includes(topicId)) out.push({ section: s, q, set: s.sets.find((x) => x.id === q.set) });
  }
  return out;
}

export const PAPER_EVENTS = new Set(['activity.paper', 'bank.paper']);
export const ANSWER_EVENTS = new Set(['activity.answer', 'bank.answer']);
export const activityOf = (e) => e.activity ?? e.section;

export function lastAttempt(events, course, section, set) {
  return [...events].reverse().find((e) => PAPER_EVENTS.has(e.type) && e.course === course && activityOf(e) === section && e.set === set) || null;
}

export const attempted = (events, course, section, mode = null) => new Set(events.filter((e) => PAPER_EVENTS.has(e.type) && e.course === course && activityOf(e) === section && (!mode || e.mode === mode)).map((e) => e.set));

export function marksOf(events, course, activity) {
  const on = new Map();
  for (const e of events) if (e.type === 'activity.mark' && e.course === course && e.activity === activity) on.set(`${e.part}|${e.check ?? ''}`, !!e.on);
  return { has: (part, check = null) => on.get(`${part}|${check ?? ''}`) === true };
}

export function answeredBank(events) {
  const right = new Set();
  for (const e of events) {
    if (PAPER_EVENTS.has(e.type)) for (const r of e.items || []) if (r.correct) right.add(r.item);
    if (ANSWER_EVENTS.has(e.type) && e.correct) right.add(e.item);
  }
  return right;
}

// With `E`, the pool also says what has been learned: the lessons practised to the end (or claimed as known).
export function poolFor(content, courseId, E = null) {
  const course = content.courses.courses[courseId];
  const placements = course.course.placements;
  const topics = Object.keys(placements).filter((t) => content.courses.atlas.topics[t]?.status !== 'stub');
  const learned = E && topics.filter((t) => E.topics[t]?.practicedDay != null || E.topics[t]?.claim);
  const itemsOf = (list) => list.flatMap((t) => content.courses.atlas.items[t] || []);
  return { banks: banksOf(course.sections || []), courseItems: itemsOf(topics), unitOf: (t) => placements[t]?.unit || null, ...(E ? { learned: learned.length, learnedItems: itemsOf(learned) } : {}) };
}

export function lessonsWithoutPractice(content, courseId) {
  const course = content.courses.courses[courseId].course;
  const route = new Set(course.committed_route.topics);
  return Object.keys(course.placements).filter((t) => route.has(t) && content.courses.atlas.topics[t] && content.courses.atlas.topics[t].status !== 'stub' && !(content.courses.atlas.items[t] || []).some((x) => x.use === 'set'));
}

export function anchorOf(after = 'end') {
  if (!after || after === 'end') return { at: 'end', id: null };
  const m = /^(topic|unit|stage):(.+)$/.exec(after);
  return m ? { at: m[1], id: m[2] } : { at: 'stage', id: after };
}
export const anchorText = (a) => (a.at === 'end' ? 'end' : `${a.at}:${a.id}`);

export function anchorKnown(a, course) {
  if (a.at === 'end') return true;
  if (a.at === 'topic') return !!course.placements[a.id];
  if (a.at === 'unit') return course.stages.some((s) => s.units.includes(a.id));
  return course.stages.some((s) => s.id === a.id);
}

export function placeSection(section, existing, { created, change }) {
  const taken = new Set(existing.map((x) => x.id));
  let id = section.id, k = 2;
  while (taken.has(id)) id = `${section.id}-${k++}`;
  return { ...section, id, created, ...(change ? { change } : {}) };
}

// What a "Try it" of the course is made of (code, written, design), by its id.
export const formatOfFor = (content, courseId) => {
  const byId = Object.fromEntries(sectionsOf(content, courseId).map((s) => [s.id, s]));
  return (id) => byId[id]?.tryit?.format || byId[id]?.brief?.format || null;
};

// "Skip for now": the latest activity.skip for this activity wins. Skipping is not failing; it only leaves Next.
export function skippedOf(events, course, activity) {
  let on = false;
  for (const e of events) if (e.type === 'activity.skip' && e.course === course && e.activity === activity) on = !!e.on;
  return on;
}

// A unit's hands-on work with something still open, left for today: Next goes on without it, and tomorrow it is back.
export const handsOnId = (unit) => `hands-on-${unit}`;
export const leftToday = (events, course, unit, dayKey) => events.some((e) => e.type === 'activity.skip' && e.course === course && e.activity === handsOnId(unit) && e.on && e.day === dayKey);

// The course-level switch for hands-on tasks (You → Settings). On unless the learner turned it off.
export const handsOnOn = (settings, course) => settings?.handson?.[course] !== false;
