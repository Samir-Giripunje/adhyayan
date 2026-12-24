// A screen lesson: the learner-first lesson shape (docs/LESSON-DESIGN.md §4, §8). A topic opts in with `format` (one of
// FORMATS) and `screens`; a topic with `flow` stays a flow lesson and is untouched. Pure: the shape, the block ids the
// tutor and notes anchor to, the page layout, the reveal rule the Referee runs (a screen must not show the answer to
// its own question), the text the tutor and the critic read, and the learner's carried answers. The gates (G1 rows)
// are in app/core/stock.js (screenChecks); the page is app/views/screens.js.
//
// topic: { format, screens: [screen], recall?: [turn] (1–3, no marks, before screen 1, skippable), recap?, deeper?,
//          visual_fit, … }
// screen: { id: "s-<slug>", title, md?, blocks?: [prose · code · code_cell · diagram · compare · callout · visual · systems ·
//           carried · worked_example · steps (lesson desk: what to do, ticked by itself)] (`prose`, { type, md }: body text placed between or after the other blocks), turn?, guess?: true (the turn is a guess: never marked), after_md? (shown once the
//           turn is answered: the reveal), then?: { turn, guess?: true, after_md? } (a second turn that opens once the
//           first is answered, with its own reveal), introduces?: [term] (at most two), sitting?: { title, recap_md?,
//           recap?: { ask, points: [1–3], pitfall } } (this screen starts a sitting; its recap is shown at the
//           sitting's end), skip?: { label?, turn, to: "s-<slug>" } ("you know this": pass the check, jump ahead),
//           layout?: "wide" | "columns", hide_record?: true (on a screen in a later sitting: the sitting's "Last time" card hides
//           the learner's record until this screen's turn is answered),
//           beside?: "s-<slug>" (an earlier screen whose picture, table or tool these words go on from: it stands beside them) }
// A turn with `carry: "<label>"` is a carried answer: a `carried` block ({ type: "carried", title?, turns: [turn ids] })
// on a later screen shows what the learner answered, and the "Last time" card of a later sitting shows them all.
import { words, mdText, V2_BEAT, EXIT_MIN, STEP_ID, RESERVED_STEP_SLUGS } from './lesson.js';
import { turnWords, turnFeedbackWords, turnText, isTyped, fmtAmount, normOutput } from './turn.js';
import { cellWords, cellFeedbackWords } from './cell.js';
import { steppedFrom } from './diagram.js';

// The formats (§4) and what each must show to be that format. `screens`: the range of screens over the whole lesson;
// `sittings`: at most this many; `needs`: the format's signature, as a check (null when it holds).
const turnsOf = (t) => (t.screens || []).flatMap((s) => [s?.turn, s?.then?.turn, s?.skip?.turn, ...pauseTurnsOf(s)]).filter((x) => x?.type === 'turn');
// marked questions: a screen's turn and its second turn (then), unless a guess or an open answer
const isMarked = (b, guess) => b?.type === 'turn' && guess !== true && b.form !== 'open';
const marked = (t) => (t.screens || []).reduce((a, s) => a + isMarked(s?.turn, s?.guess) + isMarked(s?.then?.turn, s?.then?.guess), 0);
const blocksIn = (t, pred) => (t.screens || []).some((s) => (s?.blocks || []).some(pred));
const pauseTurnsOf = (s) => (s?.blocks || []).filter((b) => b?.type === 'diagram' && Array.isArray(b.pauses)).flatMap((b) => b.pauses.map((p) => p?.turn));
const need = (ok, msg) => (ok ? null : msg);
export const FORMATS = {
  'predict-step': { n: 1, title: 'Predict and step', screens: [6, 14], sittings: 2,
    needs: (t) => need(blocksIn(t, (b) => b?.type === 'diagram' && steppedFrom(b) && (b.pauses || []).some((p) => p?.turn)) || (t.screens || []).some((s) => s?.guess && s.turn), 'a prediction before the reveal: a picture that opens at step 1 and pauses, or a guess screen') },
  'tinker-lab': { n: 2, title: 'Tinker lab', screens: [5, 14], sittings: 2,
    needs: (t) => need(blocksIn(t, (b) => b?.type === 'code_cell' && !b.readonly && b.check), 'a code cell with a check: the learner finds the rule by running code') },
  'before-pain-after': { n: 3, title: 'Before, pain, after', screens: [6, 16], sittings: 2,
    needs: (t) => need((t.screens || []).slice(0, Math.ceil((t.screens || []).length / 2)).some((s) => s?.turn && (s.guess || s.turn.form === 'open' || blocksIn({ screens: [s] }, (b) => b?.type === 'code_cell'))), 'the learner meets the pain first: a guess, an open answer or a code cell in the first half') },
  'diagnosis-clinic': { n: 4, title: 'Diagnosis clinic', screens: [6, 14], sittings: 2,
    needs: (t) => need(blocksIn(t, (b) => ['code', 'code_cell'].includes(b?.type)) && marked(t) >= 2, 'a broken artefact (a code block or cell) and at least two marked questions (where to look, what the cause is)') },
  'do-along-terminal': { n: 5, title: 'Do-along terminal', screens: [6, 16], sittings: 2,
    needs: (t) => need(blocksIn(t, (b) => b?.type === 'systems' || (b?.type === 'code' && ['shell', 'console', 'text', 'bash'].includes(b.lang))), 'commands to type: a systems block (one variant per system) or a shell code block') },
  'model-explorer': { n: 6, title: 'Model explorer', screens: [6, 14], sittings: 2,
    needs: (t) => need(blocksIn(t, (b) => b?.type === 'visual') && turnsOf(t).some(isTyped), 'a widget to explore (a visual block) and a typed number the learner works out') },
  'protocol-stepper': { n: 7, title: 'Protocol stepper with faults', screens: [6, 16], sittings: 2,
    needs: (t) => need(blocksIn(t, (b) => b?.type === 'diagram' && ['sequence', 'flow', 'architecture'].includes(b.kind) && steppedFrom(b)), 'a sequence, flow or architecture picture that opens at step 1') },
  'contrasting-cases': { n: 8, title: 'Contrasting cases and decisions', screens: [5, 14], sittings: 2,
    needs: (t) => need((blocksIn(t, (b) => b?.type === 'compare') || (t.screens || []).some((s) => s?.layout === 'columns')) && marked(t) >= 3, 'the options side by side (a compare block or a columns screen) and at least three decisions') },
  'design-walkthrough': { n: 9, title: 'Design walkthrough', screens: [8, 32], sittings: 3,
    needs: (t) => need(turnsOf(t).some((x) => x.form === 'open') && turnsOf(t).some((x) => x.carry) && blocksIn(t, (b) => b?.type === 'carried'), 'the learner decides and says it: an open answer, carried answers and a carried block that shows them again') },
  'fluency-drill': { n: 10, title: 'Fluency drill', screens: [4, 12], sittings: 1,
    needs: (t) => need(marked(t) >= 5, 'reps: at least five marked questions') },
  'family-map': { n: 11, title: 'Family map', screens: [5, 14], sittings: 1,
    needs: (t) => need((blocksIn(t, (b) => b?.type === 'compare') || turnsOf(t).some((x) => x.form === 'sort')) && marked(t) >= 3, 'the members in one layout (a compare block or a sort) and at least three "which one is this?" questions') },
  'edge-sweep': { n: 12, title: 'Edge sweep', screens: [5, 12], sittings: 1,
    needs: (t) => need(marked(t) >= 6, 'six or more predictions, from obvious to surprising') },
  // a theory lesson may be explanation only: nothing is asked of it (user, 2026-12-22)
  'clear-explanation': { n: 13, title: 'Clear explanation', screens: [2, 6], sittings: 1,
    needs: () => null },
};
export const FORMAT_IDS = Object.keys(FORMATS);
// A format's `screens` range and `sittings` count are what the format usually has, not caps (app batch 5, items 9 and 13): a
// lesson outside them gets a warning (lint L24, and a note on the Referee's `format` and `sittings` rows), because a lesson
// the topic needs must never be cut to fit. Only a runaway lesson is refused: these are sanity ceilings.
export const SCREEN_SANITY = { screens: 60, sittings: 8 };
export function formatAdvice(t) {
  const fmt = FORMATS[t?.format];
  if (!fmt || !Array.isArray(t.screens)) return [];
  const n = t.screens.length, k = sittingsOf(t).length;
  const out = [];
  if (n < fmt.screens[0] || n > fmt.screens[1]) out.push(`${n} screens: a ${fmt.title} lesson usually has ${fmt.screens[0]}–${fmt.screens[1]}. This is a warning, not a cap: never cut a screen that teaches; split the lesson into sittings of about ${SITTING_MINUTES} minutes or less`);
  if (k > fmt.sittings) out.push(`${k} sittings: a ${fmt.title} lesson usually has at most ${fmt.sittings}. This is a warning, not a cap: add a sitting when a sitting would run past about ${SITTING_MINUTES} minutes`);
  return out;
}

// Per-piece limits. They only catch accidents: an explanation may take the words it needs, and the writer splits a
// screen when it holds two ideas, not when it passes a number. There is no total word cap and no step count: the format sets the
// number of screens. Words count as in a flow lesson (code, labels and table cells do not count).
export const SCREEN_CAPS = {
  title: 10, md: 300, after_md: 250, option: 50, blocks: 10, introduces: 2, recall: [1, 3], sitting_screens: [3, 16],
  sitting_title: 8, sitting_recap: 100, sitting_points: [1, 5], skip_label: 12, carried_turns: [1, 6], systems: [2, 4], system_blocks: [1, 3],
};
// Minutes and words do not decide what a screen lesson teaches: it has no minute cap. A sitting that runs past about
// this many minutes is only a warning (lint L24): split it with a sitting break.
export const SITTING_MINUTES = 25;
// What a screen lesson may hold that a flow lesson may not (the topic schema and lint L10 read the same numbers).
export const SCREEN_TOPIC = { kcs_max: 6, big_kcs: [4, 6], deeper_sections: 8, exit_level_max: 3 };
export const SCREEN_BLOCKS = ['prose', 'code', 'code_cell', 'diagram', 'compare', 'callout', 'visual', 'systems', 'carried', 'worked_example', 'steps'];
export const SCREEN_LAYOUTS = ['wide', 'columns'];
// Systems a `systems` block's variants are labelled with. The learner picks theirs (mac, linux, windows-cmd or
// windows-ps); `mac-linux` and `windows` serve both of theirs.
export const SYSTEMS = {
  mac: 'Mac', linux: 'Linux', 'mac-linux': 'Mac or Linux', windows: 'Windows', 'windows-cmd': 'Windows Command Prompt', 'windows-ps': 'Windows PowerShell',
};
export const LEARNER_SYSTEMS = ['mac', 'linux', 'windows-cmd', 'windows-ps'];
const COVERS = { 'mac-linux': ['mac', 'linux'], windows: ['windows-cmd', 'windows-ps'] };
export const covers = (variant, mine) => variant === mine || (COVERS[variant] || []).includes(mine);
// The variant of a systems block for the learner's system: the exact one, else one that covers it, else the first.
export const variantFor = (block, mine) => {
  const vs = block?.variants || [];
  return vs.find((v) => v.system === mine) || vs.find((v) => covers(v.system, mine)) || vs[0] || null;
};
// A first guess at the learner's system from the browser (they can change it; the choice is kept in settings).
// The learner's system: what they picked once, else what this computer looks like.
export const mySystem = (settings) => (LEARNER_SYSTEMS.includes(settings?.system) ? settings.system : guessSystem());
export function guessSystem(nav = typeof navigator !== 'undefined' ? navigator : {}) {
  const p = `${nav.userAgentData?.platform || ''} ${nav.platform || ''} ${nav.userAgent || ''}`.toLowerCase();
  if (/win/.test(p)) return 'windows-cmd';
  if (/mac|iphone|ipad/.test(p)) return 'mac';
  if (/linux|x11|cros/.test(p)) return 'linux';
  return 'mac';
}

export const isScreens = (t) => Array.isArray(t?.screens);
// A screen lesson, or a stub that names the format its screen lesson will have.
export const screenShaped = (t) => isScreens(t) || (typeof t?.format === 'string' && t.format !== '');
// The fields an author writes for a screen lesson (besides recap, deeper, glossary and the rest every shape has).
export const SCREEN_FIELDS = ['format', 'screens', 'recall'];
export const screenSlug = (s) => String(s?.id || '').replace(/^s-/, '');
export const stableScreenIds = (t) => (t.screens || []).length > 0 && (t.screens || []).every((s) => STEP_ID.test(String(s?.id || '')) && !RESERVED_STEP_SLUGS.test(screenSlug(s)) && !/^recall/.test(screenSlug(s)));

// ── sittings ────────────────────────────────────────────────────────────────────────────────────────────────────────
// [{ n (1-based), title, recap_md, from, to (screen indexes, 0-based, inclusive), hideRecord (the index of the screen whose
// turn must be answered before the "Last time" record shows, or null) }]. A sitting starts at screen 0 and
// at every screen with `sitting`; sitting 1 takes its title from screen 0's sitting, if any.
export function sittingsOf(t) {
  const screens = t.screens || [];
  const out = [];
  screens.forEach((s, i) => {
    if (i === 0 || s?.sitting) out.push({ n: out.length + 1, title: s?.sitting?.title || (i === 0 ? null : `Part ${out.length + 1}`), recap_md: s?.sitting?.recap_md || null, from: i, to: i, hideRecord: null });
    else out[out.length - 1].to = i;
    // a screen with `hide_record` keeps its sitting's "Last time" record hidden until its turn is answered (item 3)
    if (s?.hide_record === true && out[out.length - 1].hideRecord == null) out[out.length - 1].hideRecord = i;
  });
  return out;
}
export const sittingAt = (t, i) => sittingsOf(t).find((x) => i >= x.from && i <= x.to) || null;

// ── block ids (stable, from the screen ids, like a flow lesson's steps) ─────────────────────────────────────────────
// <slug>-01 the screen's md, -11…-14 its blocks, -03 its turn, -04 its after_md, -06 its second turn (then), -07 that
// turn's after_md, -05 its skip check, -08 the recap at the end of the sitting it starts; recall-01…03; recap-01;
// deeper<i>-01 and -02.
function screenSlots(t) {
  const deeper = t.deeper || [];
  const recaps = sittingRecaps(t);
  return [
    ...(t.recall || []).map((b, i) => [`recall-0${i + 1}`, b]),
    ...(t.screens || []).flatMap((s, i) => {
      const k = stableScreenIds(t) ? screenSlug(s) : `n${i + 1}`;
      return [
        ...(s?.md ? [[`${k}-01`, { type: 'prose', title: s.title, md: s.md }]] : []),
        ...(s?.blocks || []).map((b, j) => [`${k}-1${j + 1}`, b]),
        ...(s?.turn ? [[`${k}-03`, s.turn]] : []),
        ...(s?.after_md ? [[`${k}-04`, { type: 'prose', md: s.after_md }]] : []),
        ...(s?.then?.turn ? [[`${k}-06`, s.then.turn]] : []),
        ...(s?.then?.after_md ? [[`${k}-07`, { type: 'prose', md: s.then.after_md }]] : []),
        ...(s?.skip?.turn ? [[`${k}-05`, s.skip.turn]] : []),
        // a sitting's recap closes the sitting, after its last screen; its id is the sitting's first screen's
        ...recaps.filter((x) => x.to === i).map((x) => [`${x.slug}-08`, x.block]),
      ];
    }),
    ...(t.recap && (t.recap.ask || t.recap.points) ? [['recap-01', { type: 'remember', ...(t.recap.ask != null ? { ask: t.recap.ask } : {}), points: t.recap.points || [], pitfall: t.recap.pitfall, ...(t.recap.formula != null ? { formula: t.recap.formula } : {}) }]] : []),
    ...deeper.map((d, i) => [`deeper${i + 1}-01`, { type: 'callout', kind: 'tip', title: d.title, md: d.md }]),
    ...deeper.map((d, i) => [`deeper${i + 1}-02`, d.visual]).filter(([, x]) => x),
  ];
}

// The recaps that close a sitting: [{ n (the sitting), slug, block (a remember block) }], in lesson order. Only a sitting
// that is not the last has one shown (the lesson's own recap closes the last); the gate refuses one on the last.
const slugAt = (t, i) => (stableScreenIds(t) ? screenSlug(t.screens[i]) : `n${i + 1}`);
export const remember = (r) => ({ type: 'remember', ...(r.ask != null ? { ask: r.ask } : {}), points: r.points || [], ...(r.pitfall != null ? { pitfall: r.pitfall } : {}) });
export const sittingRecaps = (t) => sittingsOf(t).map((x) => ({ x, r: (t.screens || [])[x.from]?.sitting?.recap }))
  .filter(({ r }) => r && typeof r === 'object' && Array.isArray(r.points)).map(({ x, r }) => ({ n: x.n, to: x.to, slug: slugAt(t, x.from), block: remember(r) }));

// The engine skeleton (`parts`): one part, one beat, as a flow lesson's.
export function screenParts(t) {
  return [{ id: 'p1', title: t.title, beats: [{
    id: V2_BEAT, title: t.title, kcs: (t.kcs || []).map((k) => k.id), est_minutes: Math.max(1, (t.est_min || 10) - (EXIT_MIN[t.size] || 0)),
    blocks: screenSlots(t).map(([slot, block]) => ({ id: `blk-${t.id}-${slot}`, block })),
  }] }];
}

// What the page renders: the recall, each screen with its block ids, the sittings, the recap and Go deeper.
export function screenLayout(t, beats) {
  const ids = new Map(screenParts(t)[0].beats[0].blocks.map((x) => [x.block, x.id]));
  const id = (b) => ids.get(b) || null;
  const screens = (t.screens || []).map((s, i) => ({
    n: i + 1, i, key: s?.id || `n${i + 1}`, id: s?.id || null, title: s?.title || `Screen ${i + 1}`, screen: s,
    text: s?.md ? { id: `blk-${t.id}-${stableScreenIds(t) ? screenSlug(s) : `n${i + 1}`}-01`, md: s.md } : null,
    blocks: (s?.blocks || []).map((b) => ({ id: id(b), block: b })),
    turn: s?.turn ? { id: id(s.turn), block: s.turn } : null,
    after: s?.after_md ? { id: `blk-${t.id}-${stableScreenIds(t) ? screenSlug(s) : `n${i + 1}`}-04`, md: s.after_md } : null,
    then: s?.then?.turn ? { id: id(s.then.turn), block: s.then.turn, guess: s.then.guess === true,
      after: s.then.after_md ? { id: `blk-${t.id}-${stableScreenIds(t) ? screenSlug(s) : `n${i + 1}`}-07`, md: s.then.after_md } : null } : null,
    skip: s?.skip?.turn ? { id: id(s.skip.turn), block: s.skip.turn, to: s.skip.to, label: s.skip.label || null } : null,
    guess: s?.guess === true, layout: s?.layout || null, sitting: sittingAt(t, i)?.n || 1,
  }));
  const beat = beats[0] || null;
  const recapId = beat?.blocks.find((x) => x.id === `blk-${t.id}-recap-01`)?.id || null;
  return {
    screens: true, flow: false, v2: false, format: t.format, beats, beat,
    recall: (t.recall || []).map((b) => ({ id: id(b), block: b })),
    steps: screens, sittings: sittingsOf(t).map((x) => { const r = sittingRecaps(t).find((y) => y.n === x.n); return { ...x, recap: r ? { id: `blk-${t.id}-${r.slug}-08`, block: r.block } : null }; }),
    recap: recapId ? { id: recapId, block: beat.blocks.find((x) => x.id === recapId).block } : null,
    deeper: (t.deeper || []).map((d, i) => ({ id: `blk-${t.id}-deeper${i + 1}-01`, title: d.title, md: d.md, ...(d.visual ? { visual: { id: `blk-${t.id}-deeper${i + 1}-02`, block: d.visual } } : {}) })),
  };
}

// ── words and reading time ─────────────────────────────────────────────────────────────────────────────────────────
function blockWords(b) {
  if (!b) return 0;
  if (b.type === 'prose') return words(mdText(b.md));
  if (b.type === 'callout') return words(`${b.title || ''} ${mdText(b.md)}`);
  if (b.type === 'code_cell') return cellWords(b);
  if (b.type === 'systems') return Math.max(0, ...(b.variants || []).map((v) => words(v.md) + (v.blocks || []).reduce((a, x) => a + blockWords(x), 0)));
  if (b.type === 'steps') return words((b.items || []).map((x) => mdText(x?.md)).join(' '));
  if (b.type === 'worked_example') return words([b.title, b.problem_md, ...(b.steps || []).flatMap((x) => [x?.md, x?.why_md]), b.answer_md].filter((x) => x != null).map(mdText).join(' '));
  if (b.type === 'diagram') return (b.pauses || []).reduce((a, p) => a + (p?.turn ? turnWords(p.turn) : words(mdText(p?.note_md))), 0);
  return 0;
}
export const screenWords = (s) => words(`${s?.title || ''} ${mdText(s?.md)}`) + (s?.blocks || []).reduce((a, b) => a + blockWords(b), 0) + (s?.turn ? turnWords(s.turn) : 0) + (s?.then?.turn ? turnWords(s.then.turn) : 0);
export const screenFeedbackWords = (s) => words(mdText(s?.after_md)) + words(mdText(s?.then?.after_md)) + (s?.turn ? turnFeedbackWords(s.turn) : 0) + (s?.then?.turn ? turnFeedbackWords(s.then.turn) : 0)
  + (s?.blocks || []).reduce((a, b) => a + (b?.type === 'code_cell' ? cellFeedbackWords(b) : 0), 0);
export function screensMinutes(t) {
  const screens = t.screens || [];
  const read = screens.reduce((a, s) => a + screenWords(s) + screenFeedbackWords(s), 0) + (t.recall || []).reduce((a, b) => a + turnWords(b), 0);
  const blocks = screens.flatMap((s) => s?.blocks || []);
  const pictures = blocks.filter((b) => ['diagram', 'visual'].includes(b?.type)).length;
  const cells = blocks.filter((b) => b?.type === 'code_cell').length;
  const turns = screens.flatMap((s) => [s?.turn, s?.then?.turn]).filter(Boolean);
  const open = turns.filter((x) => x.form === 'open').length;
  return Math.ceil(read / 200 + pictures + cells * 1.5 + 0.5 * (turns.length - open) + 3 * open + 0.5 * (t.recall || []).length);
}

// Each sitting's minutes, read the way screensMinutes reads the whole lesson (the recall opens sitting 1).
export const sittingMinutes = (t) => sittingsOf(t).map((x) => ({ n: x.n, title: x.title, screens: x.to - x.from + 1,
  min: screensMinutes({ screens: (t.screens || []).slice(x.from, x.to + 1), recall: x.n === 1 ? t.recall || [] : [] }) }));

// ── the reveal rule: a screen never shows the answer to its own question ───────────────────────────────────────────
// What the screen itself shows before the learner answers: its md and its blocks (code, cells, callouts, tables,
// captions, worked examples, systems variants, and a playable picture's final state when it does not open at step 1).
function shownBits(s, { desk = false } = {}) {
  const out = [{ where: 'md', text: mdText(s?.md) }];
  const walk = (b, where) => {
    if (!b) return;
    if (b.type === 'prose') out.push({ where, text: mdText(b.md) });
    else if (b.type === 'code') out.push({ where, text: String(b.code ?? ''), code: true }, { where, text: mdText(b.caption_md) });
    // the lesson desk shows what the program should print from the start, with its notes beside it
    else if (b.type === 'code_cell') out.push({ where, text: String(b.code ?? ''), code: true, cell: b }, { where, text: mdText(b.goal_md) }, ...(desk && b.check?.output != null ? [{ where: `${where}'s “It should print”`, text: String(b.check.output), code: true }, { where: `${where}'s notes`, text: (b.check.notes || []).join('\n') }] : []));
    else if (b.type === 'callout') out.push({ where, text: `${b.title || ''} ${mdText(b.md)}` });
    else if (b.type === 'steps') out.push({ where, text: (b.items || []).map((x) => mdText(x?.md)).join('\n') });
    else if (b.type === 'compare') out.push({ where, text: [b.title, ...(b.columns || []), ...(b.rows || []).flat()].map(mdText).join('\n') });
    else if (b.type === 'worked_example') out.push({ where, text: [b.title, b.problem_md, ...(b.steps || []).flatMap((x) => [x?.md, x?.why_md]), b.answer_md].map(mdText).join('\n') });
    else if (b.type === 'systems') (b.variants || []).forEach((v) => { out.push({ where, text: mdText(v.md) }); (v.blocks || []).forEach((x) => walk(x, `${where} (${v.system})`)); });
    else if (b.type === 'diagram') {
      out.push({ where, text: mdText(b.caption_md) });
      const steps = b.kind === 'memory' ? b.spec?.steps || [] : [];
      const last = steps[steps.length - 1];
      if (!steppedFrom(b) && Array.isArray(last?.output)) out.push({ where: `${where}'s final state`, text: last.output.join('\n'), code: true });
    }
  };
  (s?.blocks || []).forEach((b, j) => walk(b, `block ${j + 1} (${b?.type})`));
  return out.filter((x) => x.text && x.text.trim());
}
const plainOf = (x) => mdText(x).replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasNumber = (text, v) => {
  const forms = new Set([String(v), fmtAmount(v)]);
  return [...forms].some((f) => new RegExp(`(^|[^\\d.,])${esc(f)}(?![\\d]|[.,]\\d)`).test(text));
};
// A screen's second turn (then) is checked the same way against everything shown before it: the screen, the first
// turn's reveal (after_md) and the first turn's own explanation.
export function revealIssues(s, opts = {}) {
  const first = turnReveal(s?.turn, shownBits(s, opts), 'after_md');
  if (!s?.then?.turn) return first;
  const before = [...shownBits(s, opts), { where: 'after_md', text: mdText(s.after_md) }, { where: 'the first turn\'s explanation', text: mdText(s.turn?.explain_md) }].filter((x) => x.text && x.text.trim());
  return [...first, ...turnReveal(s.then.turn, before, 'then.after_md').map((m) => `then: ${m}`)];
}
function turnReveal(t, bits, later) {
  if (!t || t.type !== 'turn') return [];
  const out = [];
  const bad = (where, what) => out.push(`${where} shows ${what} before the learner answers: move it to ${later} or a later screen`);
  const sp = t.spec || {};
  if (t.form === 'output') {
    const ans = normOutput(sp.answer).trim();
    for (const b of bits) {
      if (b.cell && normOutput(b.cell.code).trim() === normOutput(sp.code).trim()) bad(b.where, 'the same code as a cell the learner can run (the output turn\'s answer)');
      else if (ans && normOutput(b.text).trim() === ans) bad(b.where, `the output the question asks for (${JSON.stringify(ans.slice(0, 40))})`);
      else if (ans && ans.includes('\n') && normOutput(b.text).includes(ans)) bad(b.where, 'the output the question asks for');
    }
  } else if (t.form === 'pick' && !sp.multi) {
    const opts = sp.options || [];
    const right = opts.find((o) => o.correct === true);
    const key = plainOf(right?.md);
    if (key.length >= 12) {
      for (const b of bits) {
        const text = plainOf(b.text).toLowerCase();
        if (text.includes(key.toLowerCase()) && !opts.some((o) => o !== right && plainOf(o.md).length >= 4 && text.includes(plainOf(o.md).toLowerCase()))) bad(b.where, `the right choice ("${key.slice(0, 50)}")`);
      }
    }
  } else if (t.form === 'number') {
    const a = sp.answer;
    if (Number.isFinite(a) && (Math.abs(a) >= 10 || !Number.isInteger(a))) for (const b of bits) if (hasNumber(b.text, a)) bad(b.where, `the answer, ${fmtAmount(a)}`);
  } else if (t.form === 'fill') {
    for (const k of sp.blanks || []) {
      const a = String(k.answer ?? '').trim();
      if (k.options || a.length < 4) continue;
      for (const b of bits) if (new RegExp(`(^|\\W)${esc(a)}(?=\\W|$)`, 'i').test(b.text)) bad(b.where, `blank ${k.id}'s answer (${JSON.stringify(a)})`);
    }
  }
  return [...new Set(out)];
}

// ── carried answers ─────────────────────────────────────────────────────────────────────────────────────────────────
// Every turn with `carry`, in lesson order: { turn, screen (index), label, then (true for a screen's second turn) }.
export const carriedTurns = (t) => (t.screens || []).flatMap((s, i) => [
  ...(s?.turn?.carry ? [{ turn: s.turn, screen: i, label: s.turn.carry, then: false }] : []),
  ...(s?.then?.turn?.carry ? [{ turn: s.then.turn, screen: i, label: s.then.turn.carry, then: true }] : []),
]);
// What the learner answered, as one line of text, or null when they have not answered (or the record does not fit).
export function carriedText(block, rec) {
  if (!rec || typeof rec !== 'object') return null;
  const v = rec.v, s = block?.spec || {};
  if (rec.s === 'idle' && !(rec.n > 0) && block.form !== 'open') return null;
  switch (block?.form) {
    case 'pick': { const ids = Array.isArray(v) ? v : [v]; const t = (s.options || []).filter((o) => ids.includes(o.id)).map((o) => plainOf(o.md)).join('; '); return t || null; }
    case 'number': return v === '' || v == null ? null : s.typed ? `${String(v).trim()}${s.unit && !String(v).includes(s.unit) ? ` ${s.unit}` : ''}` : `${v}${s.unit ? ` ${s.unit}` : ''}`;
    case 'order': return Array.isArray(v) ? v.map((id) => plainOf((s.items || []).find((x) => x.id === id)?.md)).join(' → ') : null;
    case 'sort': return v && typeof v === 'object' ? (s.items || []).filter((x) => v[x.id]).map((x) => `${plainOf(x.md)}: ${(s.buckets || []).find((b) => b.id === v[x.id])?.label || ''}`).join('; ') : null;
    case 'fill': return v && typeof v === 'object' ? String(s.text ?? '').replace(/\{\{(\d+)\}\}/g, (_, k) => (String(v[k] ?? '').trim() || '___')) : null;
    case 'output': return String(v ?? '').trim() || null;
    case 'open': { const a = String(v?.text ?? '').trim(); const b = String(v?.again ?? '').trim(); return a ? (b ? `${a}\n\nThen: ${b}` : a) : null; }
    default: return null;
  }
}

// ── a compact history of carried answers (app batch 5, item 1) ──────────────────────────────────────────────────────────
// rows: [{ id, label, text (the learner's answer, or null when not answered yet), where }]. Each row gets `line` (the answer
// on one line, cut at `max` characters), `long` (it does not fit on one line, so it opens to its full text) and `open`
// (the latest `openLast` answered rows start open; the rest start folded to their one line). A short answer is only a line.
export const CARRIED_LINE = 70, CARRIED_OPEN = 2;
export function compactCarried(rows, { max = CARRIED_LINE, openLast = CARRIED_OPEN } = {}) {
  const answered = rows.filter((r) => r.text);
  const latest = new Set(answered.slice(-openLast).map((r) => r.id));
  return rows.map((r) => {
    const flat = String(r.text ?? '').replace(/\s+/g, ' ').trim();
    const long = r.text != null && (flat.length > max || /\n/.test(String(r.text).trim()));
    return { ...r, line: flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat, long, open: long && latest.has(r.id) };
  });
}

// ── text for the tutor and the critic ──────────────────────────────────────────────────────────────────────────────
export function systemsText(b) {
  return [`Commands for each system (the learner sees theirs):`, ...(b.variants || []).map((v) => [`${SYSTEMS[v.system] || v.system}:`, mdText(v.md), ...(v.blocks || []).map((x) => (x.type === 'code' ? `\`\`\`${x.lang || ''}\n${x.code}\n\`\`\`${x.label ? ` (${x.label})` : ''}` : mdText(x.md)))].filter(Boolean).join('\n'))].join('\n');
}
export const stepsText = (b) => [`What to do:`, ...(b.items || []).map((x, i) => `${i + 1}. ${mdText(x.md)}`)].join('\n');
export const carriedBlockText = (b) => `The learner's own earlier answers are shown here again${b.title ? ` (“${b.title}”)` : ''}.`;
const rememberText = (r) => [r.ask && `Ask yourself: ${mdText(r.ask)}`, ...(r.points || []).map((p) => `- ${mdText(p)}`), r.pitfall && `Pitfall: ${mdText(r.pitfall)}`].filter(Boolean).join('\n');
export function screensText(t, { answers = false, block = (b) => '', turn = (b, a, o) => turnText(b) } = {}) {
  const r = t.recap || {};
  const sits = sittingsOf(t);
  const recaps = sittingRecaps(t);
  const recapsAt = (i) => recaps.filter((x) => x.to === i);
  return [`# ${t.title}`, `Format: ${FORMATS[t.format]?.title || t.format}`,
    ...(t.recall?.length ? [`\n## Quick recall (no marks, can be skipped)`, ...t.recall.map((b) => turn(b, answers, { guess: true }))] : []),
    ...(t.screens || []).flatMap((s, i) => {
      const sit = sits.length > 1 ? sits.find((x) => x.from === i) : null;
      return [sit ? `\n# Sitting ${sit.n}${sit.title ? `: ${sit.title}` : ''}${sit.recap_md ? `\nLast time: ${mdText(sit.recap_md)}` : ''}` : null,
        [`\n## Screen ${i + 1}: ${s.title}`, s.md ? mdText(s.md) : null, ...(s.blocks || []).map(block),
          s.turn ? turn(s.turn, answers, { guess: s.guess === true }) : null,
          s.after_md ? `(After the learner answers) ${mdText(s.after_md)}` : null,
          s.then?.turn ? `(Then, once that is answered) ${turn(s.then.turn, answers, { guess: s.then.guess === true })}` : null,
          s.then?.after_md ? `(After the learner answers that) ${mdText(s.then.after_md)}` : null,
          ...recapsAt(i).map((x) => `\n## To remember from part ${x.n}\n${rememberText(x.block)}`),
          s.skip?.turn ? `(“You know this” check: passing it skips to ${(t.screens || []).find((x) => x.id === s.skip.to)?.title || s.skip.to}) ${turn(s.skip.turn, answers, {})}` : null].filter(Boolean).join('\n')];
    }).filter(Boolean),
    (r.ask || r.points) ? `\n## To remember\n${rememberText(r)}` : null,
    ...(t.deeper || []).map((d) => `\n## Go deeper (collapsed): ${d.title}\n${mdText(d.md)}`)].filter(Boolean).join('\n');
}

// Every block of a screen lesson in reading order, nested systems blocks included (for code cells, diagrams, cells' ids).
export function screenBlocks(t) {
  const out = [];
  const walk = (b, where) => { if (!b) return; out.push({ block: b, where }); if (b.type === 'systems') (b.variants || []).forEach((v) => (v.blocks || []).forEach((x) => walk(x, where))); };
  (t.screens || []).forEach((s, i) => (s?.blocks || []).forEach((b) => walk(b, { screen: i, md: s.md ?? '' })));
  return out;
}

// "Last time", over the first screen of a later part: when there is something to say of it, and he did not just come
// from the screen beside it. A yes or a no, never a count: a 0 would be drawn on the page.
export const saysLastTime = (sit, carried, before, at) => !!(sit && (sit.recap_md || carried)) && !(before != null && Math.abs(before - at) <= 1);
