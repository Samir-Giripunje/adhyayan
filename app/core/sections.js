import { rng, shuffle } from './util.js';

export const SECTION_KINDS = ['question-bank', 'mock-exam', 'case-study', 'projects'];

export const ARCHETYPE_SECTIONS = {
  syllabus: [
    { kind: 'question-bank', id: 'papers', title: 'Previous year questions and sample papers', blurb: 'Real exam-style papers. Take one as a timed test, or practise it question by question.' },
    { kind: 'mock-exam', id: 'mocks', title: 'Timed mock exams', blurb: 'Full papers under exam time, mixed from across the course.' },
  ],
  interview: [
    { kind: 'question-bank', id: 'asked', title: 'Asked in interviews', blurb: 'Questions candidates were asked before, grouped by round.' },
    { kind: 'mock-exam', id: 'mock-interviews', title: 'Mock interviews', blurb: 'A timed round mixed from across the course.' },
  ],
  tool: [
    { kind: 'projects', id: 'projects', title: 'Projects', blurb: 'Real tasks to build with what you learned.' },
  ],
  concept: [
    { kind: 'mock-exam', id: 'mixed', title: 'Mixed practice', blurb: 'Questions mixed from across the course, so you practise choosing the idea.' },
    { kind: 'case-study', id: 'cases', title: 'Case studies', blurb: 'Real situations to reason through with the whole course.' },
  ],
};
ARCHETYPE_SECTIONS.field = ARCHETYPE_SECTIONS.concept;
ARCHETYPE_SECTIONS['pattern-track'] = ARCHETYPE_SECTIONS.interview;

const MOCK = { syllabus: { papers: 2, questions: 30, minutes: 45, pass_pct: 70 }, interview: { papers: 2, questions: 10, minutes: 30 }, concept: { papers: 1, questions: 15, minutes: 25 } };

const TEMPLATE = Object.fromEntries(Object.values(ARCHETYPE_SECTIONS).flat().reverse().map((s) => [s.kind, s]));

export function makeSection(kind, { course, title, created, origin = 'learner', banks = [] }) {
  const family = course.goal.target === 'interview' ? ARCHETYPE_SECTIONS.interview : ARCHETYPE_SECTIONS.syllabus;
  const t = family.find((x) => x.kind === kind) || TEMPLATE[kind];
  const base = { schema: 'adhy.section/1', id: `${course.id}-${t.id}`, course: course.id, kind, title: (title || t.title).slice(0, 80), blurb: t.blurb, after: 'end', origin, created };
  if (kind === 'question-bank') return { ...base, status: 'empty', sets: [], questions: [] };
  if (kind === 'mock-exam') return { ...base, status: 'ready', mock: { ...MOCK[course.goal.target === 'interview' ? 'interview' : course.archetype === 'syllabus' ? 'syllabus' : 'concept'], from: [...banks.map((b) => `bank:${b}`), 'course'] } };
  if (kind === 'case-study') return { ...base, status: 'writing', cases: [] };
  return { ...base, status: 'writing', projects: [] };
}

export function defaultSections(course, { created }) {
  const key = course.goal.target === 'interview' ? 'interview' : course.archetype;
  const plan = ARCHETYPE_SECTIONS[key] || [];
  const banks = plan.filter((s) => s.kind === 'question-bank').map((s) => `bank:${course.id}-${s.id}`);
  return plan.map((s) => {
    const base = { schema: 'adhy.section/1', id: `${course.id}-${s.id}`, course: course.id, kind: s.kind, title: s.title, blurb: s.blurb, after: 'end', origin: 'default', created };
    if (s.kind === 'question-bank') return { ...base, status: 'empty', sets: [], questions: [] };
    if (s.kind === 'mock-exam') return { ...base, status: 'ready', mock: { ...(MOCK[key === 'syllabus' ? 'syllabus' : key === 'interview' ? 'interview' : 'concept']), from: [...banks, 'course'] } };
    if (s.kind === 'case-study') return { ...base, status: 'writing', cases: [] };
    return { ...base, status: 'writing', projects: [] };
  });
}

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

export function mockPaper(section, n, { banks = {}, courseItems = [] } = {}) {
  const m = section.mock;
  const pool = [];
  for (const src of m.from) {
    if (src === 'course') pool.push(...courseItems.filter((it) => it.use === 'set' && it.class === 'mcq'));
    else {
      const bank = banks[src.slice(5)];
      if (bank) for (const q of bank.questions) pool.push(bankItem(bank, q, bank.sets.find((s) => s.id === q.set)));
    }
  }
  const seen = new Set();
  const unique = pool.filter((it) => !seen.has(it.id) && seen.add(it.id));
  const picked = shuffle(unique, rng(`${section.id}:mock-${n}`)).slice(0, m.questions);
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

export function lastAttempt(events, course, section, set) {
  return [...events].reverse().find((e) => e.type === 'bank.paper' && e.course === course && e.section === section && e.set === set) || null;
}

export function answeredBank(events) {
  const right = new Set();
  for (const e of events) {
    if (e.type === 'bank.paper') for (const r of e.items || []) if (r.correct) right.add(r.item);
    if (e.type === 'bank.answer' && e.correct) right.add(e.item);
  }
  return right;
}

export function placeSection(section, existing, { created, change }) {
  const taken = new Set(existing.map((x) => x.id));
  let id = section.id, k = 2;
  while (taken.has(id)) id = `${section.id}-${k++}`;
  return { ...section, id, created, ...(change ? { change } : {}) };
}
