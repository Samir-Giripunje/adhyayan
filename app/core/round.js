// A practice interview with a clock (blocks `round` and `round-review`). Pure: the clock, what is written down while a
// round runs, what the review makes of it, the gate's words and the text version. Nothing here reads the time: every
// function is handed `t`, in milliseconds. The page is app/views/desk/round.js; tests/core/round.test.js.
//
// round:        { type: 'round', id: 'rd-…', title?, minutes, steps?: [[name, minutes]], deep?: <step name>, from?,
//                 cards: [{ at, md, from?, blocks?: [{ type: 'table', title?, head?, rows }] }] }
// from: who speaks, where it is not "the interviewer" (a card's own word counts before the round's).
// round-review: { type: 'round-review', id?, of: 'rd-…', title?, show?: ['steps', 'first-box', 'cards'], ask?,
//                 others?: [[name, [minutes, one per step], { box?, deep? }?]] }
// A round without steps (a short prompt) has only its cards: no "next step", and no bar afterwards.
//
// A live round: { started, ms (run before this stretch), since (when this stretch began, null: paused), seen (the last
// moment it was known to run), visits: [{ step, at }], box: at | null, pauses: [{ at, why }] }. `at` is time on the
// round's own clock, which stands still during a pause.
export const MIN = 60000;
export const ASK = 12;
// A round that was not heard from for this long was not running: the lid was closed. A window that is out of sight gets
// its timers far less often, so it is given longer.
export const GAP = { seen: 20000, hidden: 90000 };

export const total = (round) => round.minutes * MIN;
export const stepsOf = (round) => (round?.steps || []).map(([name, minutes]) => ({ name, minutes }));
export const othersOf = (b) => (b?.others || []).map(([name, minutes, more]) => ({ name, minutes, box: more?.box, deep: more?.deep }));
export const SHOW = ['steps', 'first-box', 'cards'];
export const INTERVIEWER = 'The interviewer';
export const speaker = (round, card) => card?.from || round?.from || INTERVIEWER;
// somebody other than the interviewer speaks somewhere in this round
export const named = (round) => !!(round.from || round.cards?.some((c) => c.from));
export const hasTable = (card) => !!card.blocks?.length || /^\|/m.test(Array.isArray(card.md) ? card.md.join('\n') : String(card.md));
export const running = (r) => !!r && r.since != null;
export const elapsed = (r, t, round) => Math.min(total(round), r.ms + (r.since != null ? Math.max(0, t - r.since) : 0));
export const minuteOf = (ms) => Math.floor(ms / MIN);
export const clockText = (ms) => `${minuteOf(ms)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export const startRound = (t, round) => ({ started: t, ms: 0, since: t, seen: t, visits: round?.steps?.length ? [{ step: 0, at: 0 }] : [], box: null, pauses: [] });
export const stepOf = (r) => r.visits[r.visits.length - 1]?.step ?? 0;
export const beat = (r, t) => (running(r) ? { ...r, seen: t } : r);

export function pause(r, t, round, why = 'asked') {
  if (!running(r)) return r;
  const ms = elapsed(r, t, round);
  return { ...r, ms, since: null, seen: t, pauses: [...r.pauses, { at: ms, why, from: t }] };
}
// `to`: when it went on: how long the clock stood still, which a recording running beside it did not
export const resume = (r, t) => (running(r) ? r : { ...r, since: t, seen: t, pauses: r.pauses.map((p, i) => (i === r.pauses.length - 1 && p.to == null ? { ...p, to: t } : p)) });

// Going back is kept as it was done: a second visit, not an undone one.
function go(r, t, round, by) {
  const step = stepOf(r) + by;
  if (!running(r) || !r.visits.length || step < 0 || step >= round.steps.length) return r;
  return { ...r, seen: t, visits: [...r.visits, { step, at: elapsed(r, t, round) }] };
}
export const nextStep = (r, t, round) => go(r, t, round, 1);
export const backStep = (r, t, round) => go(r, t, round, -1);
export const markBox = (r, t, round) => (running(r) && r.box == null ? { ...r, seen: t, box: elapsed(r, t, round) } : r);
export const unmarkBox = (r) => ({ ...r, box: null });

// A running round that was found again (a reload, the app quit, the computer asleep) stands paused at the last moment it
// was known to run. `seen`: that moment, from wherever it was noted.
export function restore(r, seen, round, why = 'closed') {
  if (!running(r)) return r;
  return pause(r, Math.max(r.since, r.seen || 0, seen || 0), round, why);
}
// null, or the round paused at `last` because nothing ran between `last` and `t`
export const slept = (r, last, t, hidden, round) => (running(r) && t - last > (hidden ? GAP.hidden : GAP.seen) ? pause(r, last, round, 'slept') : null);

// The card that stands at this time: the last one whose minute has come.
export const cardAt = (round, ms) => Math.max(0, round.cards.filter((c) => c.at * MIN <= ms).length - 1);

// The round as it is kept. how: 'end' (the clock ran out) | 'stopped'
export function finish(r, t, round, how = 'stopped') {
  const ms = elapsed(r, t, round);
  return { date: r.started, ms, how: ms >= total(round) ? 'end' : how, visits: r.visits.filter((v) => v.at <= ms), box: r.box, pauses: r.pauses.filter((p) => p.at < ms) };
}
// a round that was opened and closed again at once is not one
export const worthKeeping = (run) => run.ms >= MIN;

// ── the review ──
// [{ step, from, to }] in the order it was done
export const stretches = (run) => run.visits.map((v, i) => ({ step: v.step, from: v.at, to: run.visits[i + 1]?.at ?? run.ms })).filter((x) => x.to > x.from);

// Whole numbers that add up to the whole: each is rounded down, and what is left goes to the largest remainders.
export function wholes(xs, sum = Math.round(xs.reduce((a, x) => a + x, 0))) {
  const out = xs.map(Math.floor);
  const order = xs.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0, left = sum - out.reduce((a, x) => a + x, 0); k < left && k < order.length; k++) out[order[k][1]] += 1;
  return out;
}

export const stepAt = (run, minute) => (minute * MIN < run.ms ? [...run.visits].reverse().find((v) => v.at <= minute * MIN)?.step ?? null : null);

// Where a minute of the round falls in a recording begun with it and left running: later by every pause before it.
export const recordedAt = (run, minute) => minute * MIN + run.pauses.filter((p) => p.at < minute * MIN && p.to != null).reduce((a, p) => a + p.to - p.from, 0);

export function review(round, run, ask = ASK) {
  const steps = stepsOf(round);
  const parts = stretches(run);
  const exact = steps.map((_, i) => parts.filter((p) => p.step === i).reduce((a, p) => a + p.to - p.from, 0) / MIN);
  const deepStep = steps.findIndex((s) => s.name === round.deep);
  const deep = run.visits.find((v) => v.step === deepStep && v.at < run.ms);
  return {
    date: run.date,
    minutes: minuteOf(run.ms),
    perStep: wholes(exact, steps.length ? minuteOf(run.ms) : 0),
    bar: parts.map((p) => ({ step: p.step, minutes: (p.to - p.from) / MIN })),
    box: run.box == null ? null : minuteOf(run.box),
    deep: deep ? minuteOf(deep.at) : null,
    // recorded: only where a pause has moved the card in a recording
    cards: round.cards.filter((c) => c.at * MIN < run.ms).map((c) => ({ at: c.at, who: speaker(round, c), step: stepAt(run, c.at), recorded: recordedAt(run, c.at) - c.at * MIN >= 1000 ? recordedAt(run, c.at) : null })),
    asked: stepAt(run, ask) == null ? null : { at: ask, step: stepAt(run, ask) },
    pauses: run.pauses.map((p) => minuteOf(p.at)),
  };
}

// The rounds of a lesson by the block's id: a review names the one it looks back on.
export const roundsIn = (topic) => (topic?.screens || []).flatMap((s) => s?.blocks || []).filter((b) => b?.type === 'round');

// Does this review ask "what were you deciding there?". One earlier in the lesson has then asked it of the same round:
// a later one asks only if it says "ask" itself.
export function asksAgain(topic, block) {
  if (block.ask != null) return true;
  const all = (topic?.screens || []).flatMap((s) => s?.blocks || []).filter((b) => b?.type === 'round-review');
  const at = all.findIndex((b) => b === block || (!!block.id && b.id === block.id));
  return !all.slice(0, Math.max(0, at)).some((b) => b.of === block.of && (b.show || SHOW).includes('steps'));
}

// ── the gate, in plain words ──
const whole = (x, lo = 0) => Number.isInteger(x) && x >= lo;
const badFrom = (x) => x != null && !(typeof x === 'string' && x.trim() && x.length <= 60);
const tableIssues = (t) => t?.type === 'table' && Array.isArray(t.rows) && t.rows.length > 0 && t.rows.every((r) => Array.isArray(r) && r.length);
export function roundIssues(b) {
  const out = [];
  if (!/^rd-[a-z0-9-]+$/.test(b.id || '')) out.push('a round needs its own id, like "rd-news-feed": what the learner does in it is kept under that name');
  if (!whole(b.minutes, 5) || b.minutes > 120) out.push('a round says how long it is: "minutes", a whole number from 5 to 120');
  const steps = Array.isArray(b.steps) ? b.steps : [];
  if (b.steps != null) {
    if (steps.length < 2 || steps.length > 8) out.push('a round has 2 to 8 steps, or none at all (leave "steps" out)');
    if (steps.some((s) => !Array.isArray(s) || !String(s[0] || '').trim() || !whole(s[1], 1))) out.push('every step is [name, planned whole minutes], like ["Questions", 5]');
    else if (new Set(steps.map((s) => s[0])).size !== steps.length) out.push('two steps have the same name');
    else if (steps.reduce((a, s) => a + s[1], 0) !== b.minutes) out.push(`the steps' minutes add up to ${steps.reduce((a, s) => a + s[1], 0)}, and the round has ${b.minutes}`);
  }
  if (b.deep != null && !steps.some((s) => s?.[0] === b.deep)) out.push('"deep" names the step that is the deep part, as it is written in "steps"');
  const cards = Array.isArray(b.cards) ? b.cards : [];
  if (badFrom(b.from) || cards.some((c) => badFrom(c?.from))) out.push('"from" says who speaks, in up to 60 letters, like "Kaya"');
  if (!cards.length || cards.length > 12) out.push('a round has 1 to 12 cards');
  if (cards.some((c) => !String(c?.md || '').trim() || !whole(c?.at))) out.push('every card needs its minute ("at") and the interviewer\'s words ("md")');
  else if (cards.length) {
    if (cards[0].at !== 0) out.push('the first card comes at minute 0');
    if (cards.some((c, i) => i && c.at <= cards[i - 1].at)) out.push('the cards stand in the order of their minutes, each later than the one before');
    if (cards[cards.length - 1].at >= b.minutes) out.push(`the last card comes before minute ${b.minutes}, where the round ends`);
  }
  if (cards.some((c) => c?.blocks != null && !(Array.isArray(c.blocks) && c.blocks.length <= 3 && c.blocks.every(tableIssues)))) out.push('a card\'s "blocks" are up to three tables: { "type": "table", "head"?, "rows": [[…]] }');
  return out;
}
export function reviewIssues(b, rounds) {
  const round = rounds.find((r) => r.id === b.of);
  if (!round) return [`"of" names a round on this screen or an earlier one by its id, and there is no round "${b.of || ''}" there`];
  const out = [];
  const steps = round.steps?.length || 0;
  if (b.show != null && !(Array.isArray(b.show) && b.show.length && b.show.every((x) => SHOW.includes(x)))) out.push(`"show" lists what the review holds: ${SHOW.join(', ')}`);
  if (b.ask != null && !(whole(b.ask, 1) && b.ask < round.minutes)) out.push(`"ask" is a minute inside the round, from 1 to ${round.minutes - 1}`);
  if (b.others?.length && !steps) out.push(`"others" are minutes per step, and the round "${b.of}" has no steps`);
  else for (const o of b.others || []) {
    const [who = 'somebody', minutes, more] = Array.isArray(o) ? o : [];
    if (!Array.isArray(o) || !String(o[0] || '').trim()) out.push('each of the other people is [name, [minutes per step]]');
    else if (!Array.isArray(minutes) || minutes.length !== steps || !minutes.every((m) => whole(m))) out.push(`${who}: one whole number for each of the ${steps} steps, 0 for a step never reached`);
    else if (minutes.reduce((a, m) => a + m, 0) > round.minutes) out.push(`${who}: more minutes than the round has`);
    for (const k of ['box', 'deep']) if (more?.[k] != null && !(whole(more[k]) && more[k] <= round.minutes)) out.push(`${who}: "${k}" is a minute of the round`);
  }
  return out;
}

// ── the text version: what the tutor and the critic read ──
const mdOf = (md) => (Array.isArray(md) ? md.join('\n') : String(md || ''));
const tableText = (t) => [t.title, t.head && `| ${t.head.join(' | ')} |`, ...(t.rows || []).map((r) => `| ${r.join(' | ')} |`)].filter(Boolean).join('\n');
export function roundText(b) {
  if (b.type === 'round') {
    const steps = stepsOf(b);
    return [b.title || 'A practice interview', `${b.minutes} minutes, spoken aloud.${steps.length ? ` Steps: ${steps.map((s) => `${s.name} ${s.minutes} min`).join(', ')}.` : ''}`,
      ...(b.cards || []).map((c) => [`Minute ${c.at}, ${c.from || b.from || 'the interviewer'}:\n${mdOf(c.md)}`, ...(c.blocks || []).map(tableText)].join('\n'))].join('\n\n');
  }
  const others = othersOf(b);
  return [b.title || 'After the round', `What the learner's own round was, beside the plan${others.length ? ' and these people' : ''}.`,
    ...others.map((o) => `${o.name}: ${(o.minutes || []).join(', ')} minutes${o.box != null ? `; first box at minute ${o.box}` : ''}${o.deep != null ? `; deep part from minute ${o.deep}` : ''}.`)].join('\n');
}
