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
  view: ({ html, useStore, focusChange }) => {
    const sourceLine = (src) => {
      if (!src) return null;
      if (src.kind === 'own-file') return html`<span>From your file “${src.title}”</span>`;
      return html`<span>From ${src.publisher}${src.year ? ` · ${src.year}` : ''} · <a href=${src.url} target="_blank" rel="noopener noreferrer" data-testid="source-link">source</a></span>`;
    };
    const PaperRow = ({ courseId, section, set, last }) => {
      const flagged = set.questions.filter((id) => !section.questions.find((q) => q.id === id)?.check.agree).length;
      return html`<article class="paper-row" data-testid="paper-row" data-set=${set.id}>
        <div class="pr-main">
          <h3 class="pr-title" data-content>${set.title}</h3>
          <p class="small muted pr-meta">${plural(set.questions.length, 'question')} · about ${set.minutes} min${last ? html` · <span data-testid="paper-last">last time ${last.correct} of ${last.total}</span>` : ''}</p>
          <p class="small muted pr-source" data-testid="paper-source">${sourceLine(set.source)}${flagged ? html` · <span data-testid="paper-flagged">${plural(flagged, 'answer')} to check</span>` : ''}</p>
        </div>
        <div class="pr-actions">
          <a class="btn sm" data-testid="paper-test" href=${`#/bank/${courseId}/${section.id}/${set.id}/test`}>Take as a test</a>
          <a class="link-quiet small" data-testid="paper-practice" href=${`#/bank/${courseId}/${section.id}/${set.id}/practice`}>Practise</a>
        </div>
      </article>`;
    };
    return function QuestionBank({ courseId, section }) {
      const { state } = useStore();
      if (!section.sets.length) return html`<div class="section-empty"><p class="small muted" data-testid="bank-empty">No papers yet. Attach a past paper or a link in “Change this course” below to add one.</p><button class="btn sm gen-btn" data-testid="add-papers" onClick=${focusChange}>Add papers</button></div>`;
      return html`<div class="paper-list">${section.sets.map((set) => html`<${PaperRow} key=${set.id} courseId=${courseId} section=${section} set=${set} last=${lastAttempt(state.events, courseId, section.id, set.id)} />`)}</div>`;
    };
  },
};
