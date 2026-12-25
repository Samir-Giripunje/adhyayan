// Every lesson as the lesson page (app/views/desk/page.js) wants it: one screen after another. A lesson written in screens
// is that already. The course writer still makes the older form (a question to guess at, its answer, a few steps, what to
// keep), and some old course files hold one that is older still; both are turned into screens here, while the lesson
// opens. No file changes, every block keeps its id, so notes, marks and what Diya added stay where they were, and a lesson
// left half done is taken over (draftOf). Pure; tests/core/desk-layout.test.js.
import { lessonLayout, isV2 } from './lesson.js';
import { deskOf } from './stops.js';
import { boardOf } from './board.js';

const NONE = Object.freeze([]);
export const OPENING = 'open';
export const stepKey = (s, n) => s.id || `n${n}`;

const screen = (i, key, title, rest) => ({ n: i + 1, i, key, id: key, title, screen: {}, text: null, blocks: [], turn: null, after: null, then: null, skip: null, guess: false, layout: null, sitting: 1, ...rest });
const lesson = (L, steps, rest) => ({
  screens: true, flow: false, v2: false, format: null, beats: L.beats, beat: L.beat || L.beats[0] || null, recall: NONE, steps,
  sittings: [{ n: 1, title: null, recap_md: null, from: 0, to: steps.length - 1, hideRecord: null, recap: null }], recap: null, deeper: L.deeper || [], ...rest,
});

// ── a lesson in steps ── The opening is the first screen; the answer comes under his guess. opening: the answer again, for
// the second screen, should he have gone on without a guess (page.js).
function fromSteps(topic, L) {
  const { hook, answer } = L;
  const first = screen(0, OPENING, topic.title, hook.guess
    ? { text: { id: hook.id, md: hook.md }, turn: hook.guess, guess: true, after: { id: answer.id, md: answer.md } }
    : { text: { id: hook.id, md: hook.md }, blocks: [{ id: answer.id, block: { type: 'prose', md: answer.md } }] });
  const steps = L.steps.map((s, i) => screen(i + 1, stepKey(s, s.n), s.title, {
    screen: topic.flow[i], text: s.text, blocks: s.block ? [s.block] : [], turn: s.turn, beside: topic.flow[i].beside,
  }));
  return lesson(L, [first, ...steps], { older: 'flow', opening: hook.guess ? answer : null, recap: L.recap });
}

// ── the oldest ones ── an answer, an example, how it works, a check; or parts with their blocks
// A question with options, as a question of a lesson.
export const pickOf = (q, id) => (q?.options ? { id, block: { type: 'turn', id: q.id || id, form: 'pick', prompt_md: q.prompt_md, spec: { options: q.options, ...(q.kind === 'multi' ? { multi: true } : {}) }, ...(q.explain_md ? { explain_md: q.explain_md } : {}) } } : null);
const questionOf = (x) => pickOf(x?.block?.question || x?.block, x?.id);
const prose = (x) => x && { id: x.id, block: { type: 'prose', md: x.md } };
function fromParts(topic, L) {
  const of = (list) => list.map(([title, x, key], i) => screen(i, key, title, x));
  if (isV2(topic)) {
    return lesson(L, of([
      [topic.title, { text: L.answer, blocks: [prose(L.example)].filter(Boolean) }, 'answer'],
      (L.how.length || L.visual) && ['How it works', { text: L.how[0] || null, blocks: [L.visual].filter(Boolean) }, 'how'],
      L.check && ['A question', { turn: questionOf(L.check) }, 'check'],
    ].filter(Boolean)), { older: 'v2' });
  }
  return lesson({ ...L, deeper: [] }, of(L.beats.map((b) => {
    const asks = b.blocks.filter((x) => x.block.type === 'check').map(questionOf).filter(Boolean);
    return [b.title, { blocks: b.blocks.filter((x) => x.block.type !== 'check'), turn: asks[0] || null, then: asks[1] ? { ...asks[1], guess: false, after: null } : null }, b.id];
  })), { older: 'parts' });
}

export function deskLayout(topic) {
  const L = topic ? lessonLayout(topic) : null;
  if (!L) return null;
  return L.screens ? { ...L, steps: L.steps.map((s) => (s.screen?.beside ? { ...s, beside: s.screen.beside } : s)) } : L.flow ? fromSteps(topic, L) : fromParts(topic, L);
}

// What an earlier screen showed and these words go on from: the author names it (`beside`: its id). Else nothing: a picture
// that only happens to have been there last would seem to be about the new words.
export const besideOf = (L, s) => { const from = s.beside && L.steps.find((x) => x.key === s.beside); return from && from.i < s.i ? from : null; };

// Nothing to work with beside these words: no program, no picture, nothing shown again. A look has only its scenery there,
// alone or under a table or a question.
const onlyScenery = (L, s) => !!s && !deskOf({ blocks: s.blocks.map((x) => x.block) }).length && !besideOf(L, s);
// He has seen that scenery on the screen before this one, too: from here on a look lets it step back.
export const sceneryAgain = (L, s) => onlyScenery(L, s) && onlyScenery(L, L.steps[s.i - 1]);

// What the author must know about `beside`. topic: a lesson in screens or in steps, as the file has it.
export function besideIssues(topic) {
  const list = topic?.screens || topic?.flow || [];
  const things = (x) => {
    const blocks = [...(x.md ? [{ type: 'prose', md: x.md }] : []), ...[x.blocks || x.block || []].flat()].filter(Boolean);
    const kinds = deskOf({ blocks }).map((k) => k.kind);
    return kinds.length ? kinds : boardOf(blocks.map((block, i) => ({ id: String(i), block }))).pieces.length ? ['table'] : [];
  };
  return list.flatMap((x, i) => {
    if (x?.beside == null) return [];
    const at = `${topic.screens ? 'screen' : 'step'} ${i + 1}`;
    const from = list.findIndex((y) => y?.id === x.beside);
    if (from < 0) return [`${at}: beside names “${x.beside}”, and there is none with that id`];
    if (from >= i) return [`${at}: beside names “${x.beside}”, which does not come before it`];
    if (things(x).length) return [`${at}: has something of its own to show, so beside is not read: take it out`];
    const has = things(list[from]);
    if (!has.length || has.includes('file') || has.includes('prompt')) return [`${at}: beside names “${x.beside}”, which has no picture, table or tool to show again`];
    return [];
  });
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// A lesson left half done on the page before this one. raw: its draft (`flow:<course>:<topic>`), where everything is kept
// by its step; here a program, a picture and an opened box are kept by their own ids. What fits is for kept.js to say.
export function draftOf(raw, L) {
  if (!isObj(raw) || L.older !== 'flow') return null;
  const N = L.steps.length;
  const by = (part, only = () => true) => {
    const out = {};
    for (const s of L.steps.slice(1)) { const x = s.blocks[0], rec = isObj(raw[part]) ? raw[part][s.key] : null; if (x && rec != null && only(x.block)) out[part === 'opened' ? x.id : x.block.id] = rec; }
    return out;
  };
  const was = Number.isInteger(raw.at) ? Math.max(0, Math.min(N, raw.at)) : 0; // 0 the opening, then the steps, then what to keep
  const place = raw.place === 'open' ? OPENING : raw.place === 'recap' ? 'recap' : L.steps.some((s) => s.key === raw.place) ? raw.place : was >= N ? 'recap' : L.steps[was].key;
  const at = place === 'recap' ? N + 1 : L.steps.find((s) => s.key === place).n;
  return {
    at, place, recallDone: true, recap: raw.recap === true,
    turns: { ...(isObj(raw.turns) ? raw.turns : {}), ...(isObj(raw.guess) ? { [OPENING]: raw.guess } : {}) },
    cells: by('cells'), pics: by('pics'), opened: by('opened'),
    past: L.steps.filter((s) => s.n < at).map((s) => s.key),
  };
}

// Its screens in order, by their keys: where he is in a lesson, for the pages that only say so (app/looks/data.js).
export const screenKeys = (topic) => (topic?.screens ? topic.screens.map((s, i) => stepKey(s, i + 1)) : topic && lessonLayout(topic) ? deskLayout(topic).steps.map((s) => s.key) : []);
