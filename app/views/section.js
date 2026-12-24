// The page of one activity of a course: a "Try it", a case, a project to build outside the app, a build task, papers. What
// stands on it says its kind (app/kinds/<kind>.js, page); this draws it with the desk's own parts.
import { html, Md, useEffect } from '../lib.js';
import { useStore, emit, emitMany, getState, getDerived, getDraft } from '../store.js';
import { poolFor, marksOf, anchorOf, sectionsOf, skippedOf, lessonsWithoutPractice } from '../core/sections.js';
import { exerciseItem, exerciseEvents } from '../core/exercise.js';
import { codeGraded } from '../core/tryit.js';
import { KINDS, statusOf } from '../kinds/index.js';
import { courseNext, go } from '../learner.js';
import { setCtx, cheerDiya } from './tutor.js';
import { Runner } from './runner.js';
import { useLessons, sectionStateOf } from './generate.js';
import { Nowhere } from './chrome/nowhere.js';
import { Ending } from './desk/ending.js';
import { Writing } from './desk/writing.js';
import { ToWrite } from './desk/unwritten.js';
import { wayTo } from './desk/ways.js';

const ctxOf = (content, state, courseId) => ({ marks: { events: state.events, course: courseId }, events: state.events, course: courseId, content,
  pool: () => poolFor(content, courseId, getDerived().E), missing: () => lessonsWithoutPractice(content, courseId).length });

// "Skip for now" of a Try it: it stays where it is, and is not offered again by itself.
const skipOf = (courseId, section) => () => { emit('activity.skip', { course: courseId, activity: section.id, kind: section.kind, on: true }); go(courseId, `#/c/${courseId}`); };

const skipWay = (courseId, section, skipped) => (skipped ? { words: 'Put it back on my path', onClick: () => emit('activity.skip', { course: courseId, activity: section.id, kind: section.kind, on: false }), testid: 'tryit-unskip' }
  : { words: 'Skip for now', onClick: skipOf(courseId, section), testid: 'tryit-skip' });

export function ActivityPage({ courseId, sectionId }) {
  const { content, state } = useStore();
  const s = sectionsOf(content, courseId).find((x) => x.id === sectionId);
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: s?.title || 'Course', selection: '' }), [courseId, sectionId]);
  const page = s && KINDS[s.kind]?.page(s, ctxOf(content, state, courseId));
  if (!page) return html`<${Nowhere} title="This is not here">It may have left the course.</${Nowhere}>`;
  const at = { key: s.id, courseId, section: s, topicId: anchorOf(s.after).at === 'topic' ? anchorOf(s.after).id : s.brief?.topics?.at(-1) || null };
  if (page.work === 'code') return html`<${TryCode} ...${at} />`;
  if (page.work) return html`<${Writing} ...${at} onSkip=${skipOf(courseId, s)} />`;
  return html`<${Activity} ...${at} page=${page} />`;
}

function Checks({ courseId, section, checks }) {
  const { state } = useStore();
  const m = marksOf(state.events, courseId, section.id);
  return html`<fieldset class="d-points" data-testid="done-checks"><legend>It is done when</legend>${checks.list.map((x, i) => html`<label key=${i}><input type="checkbox" data-testid="done-check" checked=${m.has(checks.part, i)}
    onChange=${(e) => emit('activity.mark', { course: courseId, activity: section.id, kind: section.kind, part: checks.part, check: i, on: e.target.checked })} /><span><${Md} inline src=${x} /></span></label>`)}</fieldset>`;
}
function Tick({ courseId, section, tick }) {
  const { state } = useStore();
  return html`<fieldset class="d-points"><label data-testid="activity-tick"><input type="checkbox" checked=${marksOf(state.events, courseId, section.id).has(tick.part)}
    onChange=${(e) => emit('activity.mark', { course: courseId, activity: section.id, kind: section.kind, part: tick.part, check: null, on: e.target.checked })} /><span>${tick.label}</span></label></fieldset>`;
}

function Activity({ courseId, topicId, section: s, page }) {
  const { content, state } = useStore();
  const lessons = useLessons(page.toWrite ? courseId : null);
  const done = statusOf(s, ctxOf(content, state, courseId)).done;
  const next = courseNext(courseId);
  const rows = page.rows || [];
  // the one to do now: its key is the lit one, until everything here is done
  const now = done ? null : rows.find((r) => r.ways && !r.done);
  const row = (r) => ({
    id: r.id, topic: r.id, testid: r.testid, is: r.done ? 'ok' : 'wait', no: r.no ? { n: r.no } : null, title: r.title, say: r.say, open: rows.length === 1,
    ...(r.ways ? { key: { words: r.ways[0].words, href: `#/bank/${courseId}/${s.id}/${r.id}/${r.ways[0].mode}`, testid: `paper-${r.ways[0].mode}`, lit: r === now },
      other: r.ways[1] && { words: r.ways[1].words, href: `#/bank/${courseId}/${s.id}/${r.id}/${r.ways[1].mode}`, testid: `paper-${r.ways[1].mode}` } } : {}),
    ...(r.md ? { more: () => html`<${Md} class="d-block" src=${r.md} />${r.steps?.length > 0 && html`${r.stepsName && html`<h4 class="d-block-name">${r.stepsName}</h4>`}<ol class="d-block d-steps" data-one=${r.steps.length === 1 ? '' : undefined}>${r.steps.map((x, i) => html`<li key=${i}><${Md} inline src=${x} /></li>`)}</ol>`}
      ${r.checks && html`<${Checks} courseId=${courseId} section=${s} checks=${r.checks} />`}${r.tick && html`<${Tick} courseId=${courseId} section=${s} tick=${r.tick} />`}` } : {}),
  });
  const says = [...(page.says || []), page.minutes && `Give yourself about ${page.minutes} minutes.`];
  const papers = page.wantsPapers && { words: 'Add papers', href: `#/c/${courseId}/path/change`, testid: 'add-papers' };
  return html`<${Ending} courseId=${courseId} topicId=${topicId} place=${{ name: s.title }} label=${s.title} testid="activity-page" kicker=${done ? 'Done' : KINDS[s.kind].label} title=${s.title} facts=${{ 'data-done': done || null, 'data-section': s.id }}
    says=${[page.toWrite || !page.says ? s.blurb : null, ...says]} move=${done ? 'next' : now || page.toWrite ? 'answer' : 'guess'} onward=${papers || wayTo(courseId, next.label, next.href, 'step-next')} others=${s.kind === 'try-it' ? [{ href: `#/c/${courseId}`, ...skipWay(courseId, s, skippedOf(state.events, courseId, s.id)) }] : []} name=${page.name} answers=${rows.map(row)}>
    ${page.toWrite && html`<${ToWrite} courseId=${courseId} state=${sectionStateOf(lessons, s.id)} what=${{ section: s.id }} />`}
    ${page.checks && html`<${Checks} courseId=${courseId} section=${s} checks=${page.checks} />`}
  </${Ending}>`;
}

// A Try it in code: one task of the desk's run. What it is worth is written down as before: the exercise, and what it
// says about each lesson it covers.
function TryCode({ courseId, topicId, section }) {
  const { derived, state } = useStore();
  const ex = section.tryit.exercise;
  const topic = topicId || derived.models[courseId]?.order[0];
  const passed = !!derived.ex[ex.id]?.passT;
  const onAnswer = (row, r, meta) => {
    const first = !getState().events.some((e) => e.type === 'graded' && e.ref === `tryit:${section.id}`);
    if (r.correct) cheerDiya();
    emitMany([...exerciseEvents(ex, topic, r, meta, getDerived().ex[ex.id]), ...codeGraded(section, { kcsOf: (t) => derived.models[courseId]?.info[t]?.kcs || [], passed: !!r.correct, hints: meta.hints, revealed: meta.revealed, first }).map((g) => ['graded', g])]);
    return [];
  };
  const next = courseNext(courseId);
  const skipped = skippedOf(state.events, courseId, section.id);
  return html`<${Runner} courseId=${courseId} title=${`Try it · ${section.title.replace(/^try it:\s*/i, '')}`} rows=${[{ key: `ex:${ex.id}`, item: exerciseItem(ex, topic, getDraft(`code:${ex.id}`)), topic }]} onAnswer=${onAnswer} onDone=${() => go(courseId, next.href)}
    testid="activity-page" ref=${`tryit:${section.id}`} last=${next.label} facts=${{ 'data-section': section.id, 'data-format': 'code' }} aside=${passed ? null : skipWay(courseId, section, skipped)} />`;
}
