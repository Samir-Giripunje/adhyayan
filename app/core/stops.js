// The stops of a lesson on the lesson page: one for each screen, and between them the few places where a learner turns
// round: a warm-up before the first screen, the end of a part ("sitting"), and what to keep at the very end. Pure.
//
//   { at, kind, title, s?, sit?, next? }   at: its place in the address (#/c/python/t/<topic>/<at>)
//   kind: 'recall' (at 'start') · 'screen' (at '1' … 'N') · 'part' (at 'part-1' …) · 'keep' (at 'end')
import { gradeTurn } from './turn.js';

export function stopsOf(L) {
  const out = L.recall.length ? [{ at: 'start', kind: 'recall', title: 'From earlier lessons' }] : [];
  for (const s of L.steps) {
    out.push({ at: String(s.n), kind: 'screen', title: s.title, s });
    const sit = L.sittings.find((x) => x.to === s.i);
    if (sit && sit.n < L.sittings.length) out.push({ at: `part-${sit.n}`, kind: 'part', title: `The end of part ${sit.n}`, sit, next: L.sittings[sit.n] });
  }
  out.push({ at: 'end', kind: 'keep', title: 'What to keep' });
  return out;
}

// Where the lesson opens. wanted: the place in the address, if there is one. st: the saved state (restoreScreens).
export function openAt(stops, st, wanted) {
  const find = (at) => stops.findIndex((x) => x.at === String(at));
  for (const at of [wanted, st.stop]) if (at != null && find(at) >= 0) return find(at);
  if (!st.recallDone && find('start') >= 0) return 0;
  const n = find(st.at);
  return n >= 0 ? n : st.at > 1 ? stops.length - 1 : 0;
}

// The place in the address of the stop where a block of the lesson stands (a note Diya added goes there with it).
export function stopWith(L, id) {
  const s = L.steps.find((x) => [x.text, x.turn, x.after, x.then, ...x.blocks].some((b) => b?.id === id));
  return s ? String(s.n) : 'end';
}

// ── a question ── Where he is with it:
//   open   nothing (or not enough) is chosen      ready  it can be handed in
//   wrong  handed in, and not right yet           done   answered (or the answer was shown)
export function phaseOf(block, guess, rec) {
  if (!block) return null;
  const s = rec?.s || 'idle';
  const complete = !!rec && gradeTurn(block, rec.v).complete;
  if (guess) return s !== 'idle' ? 'done' : complete ? 'ready' : 'open';
  if (block.form === 'open') return s === 'review' ? 'done' : (s === 'pushback' ? String(rec.v?.again || '').trim() : complete) ? 'ready' : 'open';
  return s === 'right' || s === 'shown' ? 'done' : s === 'wrong' ? 'wrong' : complete ? 'ready' : 'open';
}

// ── what a screen puts beside its words ──
// The parts of the desk, in the order of the lesson's own blocks: its program, the prompt (>>>), its pictures, and the
// tools he tries something with (sliders beside a graph, a table he opens row by row).
export function deskOf(screen) {
  const out = [];
  for (const b of screen?.blocks || []) {
    if (b.type === 'code_cell') out.push(b.prompt ? { id: 'prompt', kind: 'prompt', block: b } : { id: 'file', kind: 'file', block: b });
    if (b.type === 'diagram') out.push({ id: b.id || `picture-${out.length}`, kind: 'picture', block: b });
    if (b.type === 'visual') out.push({ id: b.id || `tool-${out.length}`, kind: 'tool', block: b });
  }
  return out;
}

// The prompt gets its tab beside every program once the lessons have introduced it; the first lesson does that itself,
// on one of its screens, and before that screen the tab would only be a riddle.
export function promptShown(topic, i) {
  const at = (topic.screens || []).findIndex((s) => (s.introduces || []).some((t) => /^(python prompt|repl)$/i.test(t)));
  return at < 0 || i >= at;
}

// Do the words of a screen ask for a run? "Run it and compare" does; "Press Run if you want to see it once more" and
// "you can open it next week and run it again" do not.
export const asksToRun = (md) => String(md ?? '').replace(/[*_`]/g, '').split(/(?<=[.!?:])\s+|\n+/).some((x) => /\b(press|click) run\b|(^|[,;:] |\b(then|now|and) )run\b|\b(before|when) you (press )?run\b/i.test(x) && !/\bif you\b|\byou (can|could|may|change)\b/i.test(x));

// A screen that is only read, though his program stands beside it: no step, no question, no check, and no word that asks
// for a run. Next is the lit key from the start; Run stays quiet, and works.
export const isReading = (screen, cell) => !!cell && !cell.raises && !cell.endless && !screen.turn && !screen.then && !screen.blocks.some((x) => x.block.type === 'steps')
  && !asksToRun([screen.text?.md, ...screen.blocks.map((x) => x.block.md)].filter(Boolean).join('\n'));
