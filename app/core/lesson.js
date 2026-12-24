import { turnWords, turnFeedbackWords } from './turn.js';
import { cellWords, cellFeedbackWords } from './cell.js';
import { isScreens, screenLayout, screensMinutes } from './screens.js';

export const V2_FIELDS = ['answer', 'example', 'how', 'check', 'deeper'];
// A flow lesson (hook, answer, flow of steps, recap) also has an answer: test isFlow before isV2 everywhere.
export const isFlow = (topic) => Array.isArray(topic?.flow);
// A screen lesson (format + screens, app/core/screens.js) is neither: test isScreens first where the shapes differ.
export const isV2 = (topic) => typeof topic.answer === 'string' && topic.answer.trim().length > 0 && !isFlow(topic) && !Array.isArray(topic?.screens);

export const WORD_CAPS = { micro: 400, standard: 800, big: 1200 };
export const PART_CAPS = { answer: 40, example: 80, how: 150, deeper: 250 };
export const V2_MINUTES = { micro: [5, 8], standard: [6, 12], big: [10, 16] };
export const EXIT_MIN = { micro: 2, standard: 3, big: 4 };
// The exit ticket's minutes: about one a question, never under the size's base (the count is a range per size, so a
// standard topic's ticket of 5 takes 5). The lesson's own beat minutes still use EXIT_MIN: they are derived before the
// setter writes the ticket.
export const exitMinutes = (t) => Math.max(EXIT_MIN[t?.size] || 0, Array.isArray(t?.exit_ticket) ? t.exit_ticket.length : 0);
export const V2_BEAT = 'b-lesson';

// Every cap a flow lesson is held to (the contract's numbers; the gates and the turn checks read them from here).
export const FLOW_FIELDS = ['hook', 'answer', 'flow', 'recap', 'deeper'];
export const STEP_KINDS = ['explain', 'example', 'worked', 'try'];
export const FLOW_CAPS = {
  hook: 60, answer: 40, title: 8, step_md: 90, lead: 40, worked_step: 40, worked_steps: [2, 5],
  steps: { micro: [3, 4], standard: [3, 5], big: [4, 6] },
  doing: { micro: [1, 2], standard: [1, 2], big: [1, 3] },
  main: { micro: 300, standard: 450, big: 650 }, total: WORD_CAPS,
  concrete_within: 3, diagrams: 2, widgets: 1, deeper_diagrams: 1, callouts: 1,
  compare_columns: 4, compare_rows: 8, compare_cell: 20, text_code_lines: 24, caption: 50,
  ask: 40, points: [2, 5], point: 35, pitfall: 50, deeper: 400, deeper_sections: 3,
  prompt: 80, explain: 80, why: 70, pick_list: [2, 4], pick_chips: [4, 10], chip_words: 3, order_items: [3, 6],
  sort_buckets: [2, 3], sort_items: [4, 8], fill_blanks: [1, 3], fill_options: [2, 4], output_lines: 12, output_options: [2, 4],
  // code cells (app/core/cell.js) and the questions a stepped picture stops for (app/core/diagram.js, pauseIssues)
  cell_lines: 30, cell_width: 60, cell_goal: 80, cell_hints: [1, 4], cell_hint: 60, cell_output_lines: 20, cell_tests: [1, 5], cell_variants: [2, 6], pauses: 3,
  // a cell with `mine: true` is the learner's own file, which grows through the whole course: these are far above what a
  // real report.py or check.py meets, and only catch accidents (a small example keeps the cell_* numbers above)
  mine: { cell_lines: 200, cell_width: 79, cell_output_lines: 60, cell_tests: [1, 8] },
  // open answers and carried answers (app/core/turn.js), used by screen lessons (app/core/screens.js)
  open_prompt: 120, open_rubric: [3, 5], open_point: 40, open_model: 300, carry_label: 8,
};
export const STEP_BLOCKS = { explain: ['diagram', 'compare', 'code', 'code_cell', 'callout', 'visual'], example: ['diagram', 'compare', 'code', 'code_cell', 'callout', 'visual'], worked: ['worked_example'], try: ['diagram', 'code', 'code_cell'] };

export const mdText = (md) => (Array.isArray(md) ? md.join('\n\n') : String(md ?? ''));
export const hasDiagram = (md) => /```[\s\S]*?```/.test(mdText(md));
export function words(md) {
  return mdText(md).replace(/```[\s\S]*?```/g, ' ').replace(/[`*_#>|[\](){}]/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export function checkWords(q) {
  if (!q) return 0;
  return words([q.prompt_md, ...(q.options || []).flatMap((o) => [o.md, o.why_md])].map(mdText).join(' '));
}

export function lessonWords(topic) {
  const deeper = (topic.deeper || []).map((d) => words(`${d.title} ${mdText(d.md)}`));
  const parts = { answer: words(topic.answer), example: words(topic.example), how: words(topic.how?.md), check: checkWords(topic.check), deeper };
  return { ...parts, total: parts.answer + parts.example + parts.how + parts.check + deeper.reduce((a, n) => a + n, 0) };
}

export function readingMinutes(topic) {
  if (isScreens(topic)) return screensMinutes(topic);
  if (isFlow(topic)) {
    const blocks = flowSlots(topic).map(([, b]) => b);
    const pictures = blocks.filter((b) => b.type === 'diagram' || b.type === 'visual').length;
    const w = flowWords(topic);
    return Math.ceil((w.total + w.feedback) / 200 + pictures + 0.5 * blocks.filter((b) => b.type === 'turn').length);
  }
  const visual = topic.how?.visual || hasDiagram(topic.how?.md) ? 1 : 0;
  return Math.ceil(lessonWords(topic).total / 200) + visual + (topic.check ? 1 : 0);
}

// A widget visual keeps its place after "how it works". A diagram or comparison table (how.visual, or one in a Go
// deeper section) is appended after every other block, so adding one never renumbers the blocks a learner's tutor
// bridges are anchored to; the lesson page places it by field, not by position.
export const appendedVisual = (v) => !!v && v.type !== 'visual';
export function v2Parts(topic) {
  const blocks = [
    { type: 'prose', md: topic.answer },
    ...(topic.example ? [{ type: 'prose', md: topic.example }] : []),
    ...(topic.how ? [{ type: 'prose', md: topic.how.md }] : []),
    ...(topic.how?.visual && !appendedVisual(topic.how.visual) ? [topic.how.visual] : []),
    ...(topic.check ? [{ type: 'check', question: topic.check }] : []),
    ...(topic.deeper || []).map((d) => ({ type: 'callout', kind: 'tip', title: d.title, md: d.md })),
    ...(appendedVisual(topic.how?.visual) ? [topic.how.visual] : []),
    ...(topic.deeper || []).filter((d) => d.visual).map((d) => d.visual),
  ];
  let n = 0;
  return [{ id: 'p1', title: topic.title, beats: [{
    id: V2_BEAT, title: topic.title, kcs: topic.kcs.map((k) => k.id), est_minutes: Math.max(1, topic.est_min - EXIT_MIN[topic.size]),
    blocks: blocks.map((block) => ({ id: `blk-${topic.id}-${String(++n).padStart(2, '0')}`, block })),
  }] }];
}

// ── flow lessons ───────────────────────────────────────────────────────────────────────────────────────────────────
const workedWords = (b) => words([b.title, b.problem_md, ...(b.steps || []).flatMap((x) => [x.md, x.why_md]), b.answer_md].filter((x) => x != null).map(mdText).join(' '));
// A stepped picture's pause questions (diagram.pauses) are read before acting, like a turn.
const pauseTurns = (b) => (b?.type === 'diagram' && Array.isArray(b.pauses) ? b.pauses.map((p) => p?.turn).filter((t) => t?.type === 'turn') : []);
const blockWords = (b) => (!b ? 0 : b.type === 'worked_example' ? workedWords(b) : b.type === 'callout' ? words(`${b.title || ''} ${mdText(b.md)}`) : b.type === 'turn' ? turnWords(b)
  : b.type === 'code_cell' ? cellWords(b) : b.type === 'diagram' ? pauseTurns(b).reduce((a, t) => a + turnWords(t), 0) + (Array.isArray(b.pauses) ? b.pauses : []).reduce((a, p) => a + (p?.turn ? 0 : words(mdText(p?.note_md))), 0) : 0);
// What a learner reads in a step before acting: its title and md, its worked example (title, problem, steps and their
// why, answer), its callout, and its turn's prompt, options, items, buckets and fill sentence (turnWords). A turn's
// feedback (why_md, explain_md) is not counted here: see stepFeedbackWords.
export const stepWords = (s) => words(`${s.title || ''} ${mdText(s.md)}`) + blockWords(s.block) + blockWords(s.turn);
export const stepFeedbackWords = (s) => (s?.turn?.type === 'turn' ? turnFeedbackWords(s.turn) : 0)
  + (s?.block?.type === 'code_cell' ? cellFeedbackWords(s.block) : 0) + pauseTurns(s?.block).reduce((a, t) => a + turnFeedbackWords(t), 0);

// Per part, `main` (hook, answer, the steps: the cap per size in FLOW_CAPS.main) and `total` (all the learner can read,
// recap and Go deeper included: FLOW_CAPS.total). Feedback shown after the learner acts (why_md on options and items,
// explain_md) counts towards neither: it is `feedback`, capped per piece by the turn checks instead.
export function flowWords(topic) {
  const r = topic.recap || {};
  const hook = words(topic.hook?.md) + (topic.hook?.guess ? turnWords(topic.hook.guess) : 0);
  const answer = words(topic.answer);
  const steps = (topic.flow || []).map(stepWords);
  const recap = words([r.ask, ...(r.points || []), r.pitfall, r.formula].filter((x) => x != null).map(mdText).join(' '));
  const deeper = (topic.deeper || []).map((d) => words(`${d.title} ${mdText(d.md)}`));
  const main = hook + answer + steps.reduce((a, n) => a + n, 0);
  const feedback = (topic.hook?.guess ? turnFeedbackWords(topic.hook.guess) : 0) + (topic.flow || []).reduce((a, s) => a + stepFeedbackWords(s), 0);
  return { hook, answer, steps, recap, deeper, main, total: main + recap + deeper.reduce((a, n) => a + n, 0), feedback };
}

// The step's blocks in reading order. A step with no md carries its title on its worked example, else on its turn
// (the two block types with a step_title).
function stepBlocks(s) {
  const titled = !s.md && (s.block?.type === 'worked_example' ? 'block' : s.turn ? 'turn' : null);
  const put = (b, k) => (titled === k ? { ...b, step_title: s.title } : b);
  return {
    text: s.md ? { type: 'prose', title: s.title, md: s.md } : null,
    block: s.block ? put(s.block, 'block') : null,
    turn: s.turn ? put(s.turn, 'turn') : null,
  };
}

function remember(r = {}) {
  return { type: 'remember', ...(r.ask != null ? { ask: r.ask } : {}), points: r.points || [], pitfall: r.pitfall, ...(r.formula != null ? { formula: r.formula } : {}) };
}

// A step's id (`s-<slug>`, written by the author, kept when the lesson is revised) names its blocks, so editing the
// lesson later (adding, removing or moving a step, adding a picture) never moves a learner's saved tutor explanation
// onto other content. Reserved slugs would collide with the fixed blocks' ids or with the old ids.
export const STEP_ID = /^s-[a-z](?:[a-z0-9-]{0,36}[a-z0-9])?$/; // at most 40 characters
export const RESERVED_STEP_SLUGS = /^(hook|recap|deeper\d*|f)$/;
export const stepSlug = (s) => String(s?.id || '').replace(/^s-/, '');
// Every step carries a well-formed id: the lesson uses stable ids. Otherwise (a flow lesson written before step ids,
// as in an installed course) the blocks keep their old positional ids blk-<topic>-f-NN.
export const stableIds = (topic) => (topic.flow || []).length > 0 && (topic.flow || []).every((s) => STEP_ID.test(String(s?.id || '')) && !RESERVED_STEP_SLUGS.test(stepSlug(s)));

// [id suffix, block] in reading order: hook-01 the hook, hook-02 the guess, hook-03 the answer; <slug>-01 a step's text,
// -02 its block, -03 its turn (fixed slots); recap-01; deeper<i>-01 a Go deeper section and -02 its picture.
function flowSlots(topic) {
  const deeper = topic.deeper || [];
  return [
    ['hook-01', { type: 'prose', md: topic.hook?.md }],
    ...(topic.hook?.guess ? [['hook-02', topic.hook.guess]] : []),
    ['hook-03', { type: 'prose', md: topic.answer }],
    ...(topic.flow || []).flatMap((s) => { const b = stepBlocks(s); return [['01', b.text], ['02', b.block], ['03', b.turn]].filter(([, x]) => x).map(([k, x]) => [`${stepSlug(s)}-${k}`, x]); }),
    ['recap-01', remember(topic.recap)],
    ...deeper.map((d, i) => [`deeper${i + 1}-01`, { type: 'callout', kind: 'tip', title: d.title, md: d.md }]),
    ...deeper.map((d, i) => [`deeper${i + 1}-02`, d.visual]).filter(([, x]) => x),
  ];
}

// The engine skeleton of a flow lesson, stored in `parts`: one part, one beat, block ids from the step ids (above).
export function flowParts(topic) {
  const stable = stableIds(topic);
  let n = 0;
  return [{ id: 'p1', title: topic.title, beats: [{
    id: V2_BEAT, title: topic.title, kcs: topic.kcs.map((k) => k.id), est_minutes: Math.max(1, topic.est_min - EXIT_MIN[topic.size]),
    blocks: flowSlots(topic).map(([slot, block]) => ({ id: stable ? `blk-${topic.id}-${slot}` : `blk-${topic.id}-f-${String(++n).padStart(2, '0')}`, block })),
  }] }];
}

function flowLayout(topic, beats) {
  const ids = flowParts(topic)[0].beats[0].blocks;
  let k = 0;
  const next = () => ids[k++];
  const hookId = next().id;
  const guess = topic.hook?.guess ? next() : null;
  const hook = { id: hookId, md: topic.hook?.md, guess: guess && { id: guess.id, block: guess.block } };
  const answer = { id: next().id, md: topic.answer };
  const steps = (topic.flow || []).map((s, i) => {
    const b = stepBlocks(s);
    const at = (x) => (x ? next() : null);
    const text = at(b.text), block = at(b.block), turn = at(b.turn);
    return { n: i + 1, id: s.id ?? null, kind: s.kind, title: s.title, text: text && { id: text.id, md: s.md }, block: block && { id: block.id, block: block.block }, turn: turn && { id: turn.id, block: turn.block } };
  });
  const r = next();
  const recap = { id: r.id, block: r.block };
  const deeper = (topic.deeper || []).map((d) => ({ id: next().id, title: d.title, md: d.md }));
  (topic.deeper || []).forEach((d, i) => { if (d.visual) { const v = next(); deeper[i].visual = { id: v.id, block: v.block }; } });
  return { flow: true, v2: false, beats, beat: beats[0] || null, hook, answer, steps, recap, deeper };
}

export function benchNames(unit) {
  const head = String(unit?.bench?.title || '').split(/[:(–—]| - /)[0].trim();
  return /^[A-Z][\w.-]{2,}$/.test(head) ? [head] : [];
}

export function benchHits(text, names) {
  return names.filter((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text));
}

export function lessonBeats(topic) {
  return (topic.parts || []).flatMap((p) => p.beats.map((b) => ({ ...b, part: p.id })));
}

export function lessonLayout(topic) {
  const beats = lessonBeats(topic);
  if (isScreens(topic)) return screenLayout(topic, beats);
  if (isFlow(topic)) return flowLayout(topic, beats);
  if (isV2(topic)) {
    const ids = v2Parts(topic)[0].beats[0].blocks.map((x) => x.id);
    let k = 0;
    const next = (on) => (on ? ids[k++] : null);
    const answer = { md: topic.answer, id: next(true) };
    const example = topic.example ? { md: topic.example, id: next(true) } : null;
    const how = topic.how ? [{ md: topic.how.md, id: next(true) }] : [];
    const widget = topic.how?.visual && !appendedVisual(topic.how.visual);
    let visual = widget ? { id: next(true), block: topic.how.visual } : null;
    const check = topic.check ? { id: next(true), block: { type: 'check', question: topic.check } } : null;
    const deeper = (topic.deeper || []).map((d) => ({ id: next(true), title: d.title, md: d.md }));
    if (!widget && topic.how?.visual) visual = { id: next(true), block: topic.how.visual };
    (topic.deeper || []).forEach((d, i) => { if (d.visual) deeper[i].visual = { id: next(true), block: d.visual }; });
    return { v2: true, beats, beat: beats[0] || null, answer, example, how, visual, check, deeper };
  }
  const [first, ...rest] = beats;
  if (!first) return null;
  const of = (type) => first.blocks.filter((x) => x.block.type === type);
  const prose = of('prose');
  const answer = prose[0] || null;
  const example = of('worked_example')[0] || null;
  const visual = of('visual')[0] || of('diagram')[0] || null;
  const check = of('check')[0] || null;
  const how = prose.slice(1);
  const used = new Set([answer, example, visual, check, ...how].filter(Boolean).map((x) => x.id));
  const leftover = first.blocks.filter((x) => !used.has(x.id));
  return {
    v2: false, beats, beat: first, answer, example, how, visual, check,
    deeper: [...(leftover.length ? [{ id: `${first.id}-more`, title: 'More on this', beat: first, blocks: leftover }] : []), ...rest.map((b) => ({ id: b.id, title: b.title, beat: b, blocks: b.blocks }))],
  };
}

// Where a bridge with no focus goes: after the main body, never inside Go deeper or after an appended diagram. In a
// flow lesson the main body ends with the last step, just before the points to remember (the last remember block: in a
// screen lesson a sitting's own recap comes earlier, at the end of that sitting).
export const mainEnd = (beat) => {
  const recap = beat.blocks.findLastIndex((x) => x.block.type === 'remember');
  if (recap >= 0) return recap - 1;
  const tail = beat.blocks.findLastIndex((x) => x.block.type !== 'diagram');
  return beat.id === V2_BEAT ? beat.blocks.findLastIndex((x) => !['callout', 'diagram', 'compare'].includes(x.block.type)) : tail < 0 ? beat.blocks.length - 1 : tail;
};

export function finishEvents(topic, read) {
  const beats = lessonBeats(topic);
  const done = new Set(read.beats);
  const events = beats.filter((b) => !done.has(b.id)).map((b) => ['lesson.beat', { topic: topic.id, beat: b.id, part: b.part, kcs: b.kcs, minutes: b.est_minutes }]);
  for (const p of topic.parts || []) {
    if (read.parts.has(p.id)) continue;
    events.push(['study.encounter', { topic: topic.id, topic_version: topic.version, part: p.id, kcs: [...new Set(p.beats.flatMap((b) => b.kcs))], minutes: p.beats.reduce((a, b) => a + b.est_minutes, 0), source: 'lesson' }]);
  }
  return events;
}
