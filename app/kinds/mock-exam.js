// Kind: mock-exam. Full timed papers, assembled by code from the course's banks and its own practice questions.
import { int, obj } from './schema.js';
import { mockPaper, mockReady, MOCK_LESSONS, poolFor, lessonsWithoutPractice, lastAttempt, attempted } from '../core/sections.js';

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
  view: ({ html, useStore, SectionState }) => function MockExam({ courseId, section, content }) {
    const { state, derived } = useStore();
    const pool = poolFor(content, courseId, derived.E);
    const papers = Array.from({ length: section.mock.papers }, (_, i) => mockPaper(section, i + 1, pool));
    if (!mockReady(section, pool)) return html`<div class="section-empty"><p class="small muted" data-testid="mock-empty">This asks only about lessons you have done, so it opens once you have done ${MOCK_LESSONS} of them.</p>${lessonsWithoutPractice(content, courseId).length > 0 && html`<${SectionState} courseId=${courseId} section=${section} />`}</div>`;
    return html`<div class="paper-list">${papers.map((p) => {
      const last = lastAttempt(state.events, courseId, section.id, p.id);
      return html`<article class="paper-row" data-testid="mock-row" data-set=${p.id}>
        <div class="pr-main"><h3 class="pr-title">${p.title}</h3><p class="small muted pr-meta">${plural(p.items.length, 'question')} · ${p.minutes} min, timed${section.mock.pass_pct ? ` · pass mark ${section.mock.pass_pct}%` : ''}${last ? ` · last time ${last.correct} of ${last.total}` : ''}</p></div>
        <div class="pr-actions"><a class="btn sm" data-testid="mock-start" href=${`#/bank/${courseId}/${section.id}/${p.id}/test`}>Start</a></div>
      </article>`;
    })}</div>`;
  },
};
