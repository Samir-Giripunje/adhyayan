// Kind: question-bank. Past papers, sample papers and asked-before questions, grouped into sets.
import { ID, DATE, str, int, obj, def, list } from './schema.js';
import { lastAttempt, attempted } from '../core/sections.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const Source = obj({
  title: str, publisher: str, url: { type: 'string', pattern: '^https?://' }, file: str,
  kind: { description: 'own-file: the learner\'s own file, kept in full for personal use. public: a public web page or document, kept with its link and attribution.', enum: ['own-file', 'public'] },
  year: int(1950, 2100), fetched: DATE, sha256: { $ref: 'defs.json#/$defs/Sha256' },
  redistribute: { description: 'public only: true when the publisher\'s licence or written permission allows its full questions to be shared. Without it the set stays where it was added and is left out of course files and the catalogue (bridge/pack.mjs).', type: 'boolean' },
}, ['title', 'kind', 'fetched'], { allOf: [{ if: { properties: { kind: { const: 'public' } } }, then: { required: ['url', 'publisher'] } }] });
const Set_ = obj({
  id: ID, title: str, label: { description: 'Year and source in plain words, e.g. "AWS · sample exam questions".', ...str }, kind: { enum: ['paper', 'set', 'interview'] },
  minutes: int(1), questions: { type: 'array', items: ID, minItems: 1 }, source: def('Source'),
  dropped: { description: 'Questions removed as duplicates of earlier ones, by their number in the source.', type: 'array', items: { type: 'integer' } },
}, ['id', 'title', 'label', 'kind', 'minutes', 'questions', 'source']);
const Option = obj({ id: { type: 'string', pattern: '^[a-z]$' }, md: str, correct: { type: 'boolean' } }, ['id', 'md']);
const Question = obj({
  id: ID, set: ID, n: int(1), kind: { enum: ['single', 'multi'] }, stem_md: str, options: list('Option', { minItems: 2, maxItems: 8 }), explain_md: str,
  topics: { type: 'array', items: ID, minItems: 1, maxItems: 3 }, kcs: { type: 'array', items: ID }, level: { $ref: 'defs.json#/$defs/Rung' },
  key_from: { description: 'source: the source\'s own answer key; check: the source had no key and the blind solve supplied it.', enum: ['source', 'check'] },
  check: obj({ solved: { type: 'array', items: { type: 'string', pattern: '^[a-z]$' } }, agree: { type: 'boolean' }, confidence: { enum: ['sure', 'think', 'guess'] }, note: { type: 'string' } }, ['solved', 'agree']),
}, ['id', 'set', 'n', 'kind', 'stem_md', 'options', 'topics', 'level', 'key_from', 'check']);

const from = (src) => (!src ? '' : src.kind === 'own-file' ? `From your file “${src.title}”.` : `From ${src.publisher}${src.year ? `, ${src.year}` : ''}: [the source](${src.url}).`);

export default {
  id: 'question-bank',
  noun: 'section',
  label: 'Papers',
  schema: { properties: { sets: list('Set'), questions: list('Question') }, then: { required: ['sets', 'questions'] }, defs: { Source, Set: Set_, Option, Question } },
  template: { id: 'papers', title: 'Previous year questions and sample papers', blurb: 'Real exam-style papers. Take one as a timed test, or practise it question by question.' },
  archetypes: {
    syllabus: { id: 'papers', title: 'Previous year questions and sample papers', blurb: 'Real exam-style papers. Take one as a timed test, or practise it question by question.' },
    interview: { id: 'asked', title: 'Asked in interviews', blurb: 'Questions candidates were asked before, grouped by round.' },
  },
  make: () => ({ status: 'empty', sets: [], questions: [] }),
  writer: null,
  preview: (s) => (s.sets.length ? `, with ${plural(s.sets.length, 'paper')} and ${s.questions.length} questions` : '. Attach past papers or links to fill it'),
  ready: (s) => s.sets.length > 0,
  done: (s, { events, course }) => { const seen = attempted(events, course, s.id); return s.sets.length > 0 && s.sets.every((x) => seen.has(x.id)); },
  minutes: (s, { events, course }) => { const seen = attempted(events, course, s.id); return s.sets.find((x) => !seen.has(x.id))?.minutes || null; },
  evidence: () => [],
  page: (s, { marks }) => (!s.sets.length ? { says: ['There are no papers here yet. Attach a past paper or a link to one under **Change this course**, and its questions come here.'], wantsPapers: true } : {
    name: s.sets.length === 1 ? 'The paper' : 'The papers', rows: s.sets.map((set) => {
      const last = lastAttempt(marks.events, marks.course, s.id, set.id);
      const flagged = set.questions.filter((id) => !s.questions.find((q) => q.id === id)?.check.agree).length;
      return { id: set.id, done: !!last, title: set.title, say: `${plural(set.questions.length, 'question')}, about ${set.minutes} minutes.${last ? ` Last time: ${last.correct} of ${last.total}.` : ''}${flagged ? ` ${plural(flagged, 'answer')} to check.` : ''} ${from(set.source)}`.trim(),
        ways: [{ words: 'Take it as a test', mode: 'test' }, { words: 'Practise it', mode: 'practice' }], testid: 'paper-row' };
    }),
  }),
};
