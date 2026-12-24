// Kind: mock-exam. Full timed papers, assembled by code from the course's banks and its own practice questions.
import { int, obj } from './schema.js';
import { mockPaper, mockReady, MOCK_LESSONS, lastAttempt, attempted } from '../core/sections.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const SIZE = { syllabus: { papers: 2, questions: 30, minutes: 45, pass_pct: 70 }, interview: { papers: 2, questions: 10, minutes: 30 }, concept: { papers: 1, questions: 15, minutes: 25 } };
const Mock = obj({
  papers: int(1, 6), questions: int(5, 100), minutes: int(5, 240), pass_pct: int(1, 100),
  from: { description: 'Where the questions come from: "bank:<section id>" for a question bank, "course" for the course\'s own practice questions.', type: 'array', items: { type: 'string', pattern: '^(course|bank:[a-z0-9][a-z0-9-]*)$' }, minItems: 1 },
}, ['papers', 'questions', 'minutes', 'from']);

export default {
  id: 'mock-exam',
  noun: 'section',
  label: 'Mock exam',
  schema: { properties: { mock: { $ref: '#/$defs/Mock' } }, then: { required: ['mock'] }, defs: { Mock } },
  template: { id: 'mocks', title: 'Timed mock exams', blurb: 'Full papers under exam time, mixed from across the course.' },
  archetypes: {
    syllabus: { id: 'mocks', title: 'Timed mock exams', blurb: 'Full papers under exam time, mixed from across the course.' },
    interview: { id: 'mock-interviews', title: 'Mock interviews', blurb: 'A timed round mixed from across the course.' },
    concept: { id: 'mixed', title: 'Mixed practice', blurb: 'Questions mixed from across the course, so you practise choosing the idea.' },
  },
  make: ({ course, banks = [] }) => ({ status: 'ready', mock: { ...SIZE[course.goal.target === 'interview' ? 'interview' : course.archetype === 'syllabus' ? 'syllabus' : 'concept'], from: [...banks.map((b) => `bank:${b}`), 'course'] } }),
  writer: null,
  needsPractice: true,
  preview: (s, { scopeWords } = {}) => `: ${plural(s.mock.papers, 'timed paper')} of up to ${s.mock.questions} questions, mixed from ${scopeWords || 'your course'}`,
  ready: (s, { pool }) => mockReady(s, pool()),
  done: (s, { events, course }) => { const seen = attempted(events, course, s.id, 'test'); return Array.from({ length: s.mock.papers }, (_, i) => `mock-${i + 1}`).every((p) => seen.has(p)); },
  minutes: (s) => s.mock.minutes,
  evidence: () => [],
  page: (s, { marks, pool, missing }) => {
    const from = pool();
    if (!mockReady(s, from)) return { says: [`It asks only about lessons you have done, so it opens once you have done ${MOCK_LESSONS} of them.`], toWrite: missing() > 0 };
    return { name: s.mock.papers === 1 ? 'The paper' : 'The papers', rows: Array.from({ length: s.mock.papers }, (_, i) => {
      const p = mockPaper(s, i + 1, from), last = lastAttempt(marks.events, marks.course, s.id, p.id);
      return { id: p.id, done: !!last, title: p.title, say: `${plural(p.items.length, 'question')} in ${p.minutes} minutes, with a clock.${s.mock.pass_pct ? ` ${s.mock.pass_pct}% is a pass.` : ''}${last ? ` Last time: ${last.correct} of ${last.total}.` : ''}`, ways: [{ words: 'Take it', mode: 'test' }], testid: 'mock-row' };
    }) };
  },
};
