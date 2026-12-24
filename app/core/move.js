// His next move on a lesson page, and the ticks beside the steps. One answer for everything that shows the way: the lit
// key, Diya and the bead all ask here, so they can never disagree. Pure; tests/core/move.test.js.
//
// The facts (f):
//   program   the screen has a program (or the prompt, >>>)
//   prompt    … and it is the prompt: he types there
//   running   Python is running, or its run is still being shown
//   checking  the run is shown, and the lesson is still looking at it
//   how       how the shown run ended: 'done' | 'error' | 'stopped' (by him) | 'ended' (by the app) | 'broken' | null (none, or not there yet)
//   wants     how a run of this program is meant to end: 'done' (the usual) | 'error' | 'stopped'
//   unread    Python could not read the file: nothing ran
//   stale     the program was changed after that run
//   changed   the program is not what the screen started with
//   tried     how many different programs he has run on this screen
//   asks      a question before the run is open (a guess)
//   guessed   it has been answered
//   tests     { <id>: true | false } the checks of the last run
//   passed    the lesson's check as a whole: true | false | null (not known yet) | undefined (there is none)
//   question  the question that follows, or stands alone: 'open' | 'ready' | 'wrong' | 'done' | null
//   picture   a picture has steps left ('step'), or its own question is open ('open' | 'ready' | 'wrong') | null
//   reading   the program is only carried along: nothing on the screen asks for a run, an answer or a change
//   tries     a tool beside the words (sliders and a graph) still has something for him to try
//   first     'picture' when the picture stands before the program
//   finished  everything this screen asked for has been done once. That stays: he may try more, and Next goes on waiting
//   fresh     Python stopped a moment ago, and he has not touched anything since: the broken line comes first

// Does the thing a step waits for hold right now?
export function holds(when, f) {
  const ran = !!f.how && !f.stale && !f.unread && f.how !== 'broken';
  switch (when) {
    case 'ran': return ran || (!!f.running && !f.stale && !f.starting);
    case 'failed': return ran && f.how === 'error';
    case 'stopped': return ran && f.how === 'stopped';
    // he may have mended it a screen earlier: a program the lesson's check finds right is mended
    case 'mended': return ran && f.how === 'done' && (!!f.failedBefore || f.passed === true);
    case 'guessed': return !!f.guessed;
    default: return (ran || !!f.prompt) && f.tests?.[when] === true;
  }
}

// The same for one step: with `once`, what held once stays (f.held, kept with the learner's place).
// And the step that asks for the slip (`failed`) holds once the program that stopped here runs again, where a later step
// asks for that (`mended`): the two can never hold at the same run.
const stepHolds = (s, f, steps) => (s.once && !!f.held?.includes(s.when)) || holds(s.when, f)
  || (s.when === 'failed' && !!f.failedBefore && holds('mended', f) && steps.some((x) => x.when === 'mended'));

// What a step asks for: a run, a change to the program, or an answer. A step with a check says it itself; the others are
// read as he reads them, by their first words.
const RUNS = ['ran', 'failed', 'stopped', 'mended'];
const CHANGE = /^\W*(change|add|delete|remove|put|write|replace|mend|fix|rename|move|take|give|set|make (?!your guess))\b/i;
export function asksFor(step) {
  if (step?.when) return step.when === 'guessed' ? 'guess' : RUNS.includes(step.when) ? 'run' : 'edit';
  const md = String(step?.md || '');
  return /^\W*(answer|guess|make your guess|before you press)\b/i.test(md) ? 'guess' : /^\W*(press|click) \W*run\b/i.test(md) ? 'run' : 'edit';
}
// Steps after the last one that is checked. Nobody can say what came of them. Where one asks for another change
// ("change it, and run again"), a second, different program that ran shows that he did them. Where none does ("read the
// last line", "run again and type stop") no run could ever show it, so nothing waits for them.
const CHANGES = /(^|[.:;!?,]\s+|\b(then|now|and)\s+)\W*(change|add|delete|remove|put|write|replace|mend|fix|rename|move|take|give|set|make (?!your guess))\b/i;
const tail = (steps) => (steps || []).slice((steps || []).findLastIndex((s) => s.when) + 1);
const loose = (steps) => (steps || []).length > 1 && tail(steps).some((s) => CHANGES.test(String(s.md || '')));
// How many steps at the end a finished screen leaves as they are: it cannot say that he did them.
const unseen = (steps) => (loose(steps) || tail(steps).length === (steps || []).length ? 0 : tail(steps).length);

// One entry per step: true (ticked), false (still to do), null (nothing can check it: a number, never a tick). A step
// is ticked only while everything checked before it is. Steps follow each other, so one that nothing can check goes with
// the next one that can be: he could not have done the second without the first.
// Once the screen is finished its ticks stay, whatever he tries after that.
export function ticks(steps, f) {
  if (f.finished || (loose(steps) && !f.prompt && f.tried > 1 && done(steps, f))) return (steps || []).map((s, i) => (i < steps.length - unseen(steps) ? true : null));
  let all = true;
  const list = (steps || []).map((s) => {
    // answering is something he did, whether a check was written for it or not
    if (!s.when) return all && f.guessed && asksFor(s) === 'guess' && (f.how || !/\brun\b/i.test(s.md)) ? true : null;
    all &&= stepHolds(s, f, steps);
    return all;
  });
  // not one that plainly asks for a change, while the program is as the screen gave it: a later step that holds then
  // came from another run than the job
  const unchanged = (s, after) => !f.changed && !f.prompt && f.passed !== true && !(after.once && f.held?.includes(after.when)) && CHANGE.test(String(s.md || ''));
  for (let i = list.length - 2; i >= 0; i--) if (list[i] === null && list[i + 1] && !unchanged(steps[i], steps[i + 1])) list[i] = true;
  return list;
}

// Everything the screen can check about his program is there. A screen that checks nothing is done after a run that
// ended as it is meant to.
export function done(steps, f) {
  if (f.running || f.checking) return false;
  if (f.passed === false || f.passed === null) return false;
  if (f.prompt) return f.passed === true;
  if (loose(steps) && !(f.tried > 1)) return false;
  let checked = 0;
  for (const s of steps || []) if (s.when) { checked++; if (!stepHolds(s, f, steps)) return false; }
  if (checked) return true;
  return !!f.how && !f.stale && !f.asks && (f.how === (f.wants || 'done') || (f.wants === 'error' && f.unread));
}

const ASK = { open: 'guess', ready: 'answer', wrong: 'answer' };
const asking = (phase) => ASK[phase] || null;
const looking = (phase) => (phase === 'step' ? 'step' : asking(phase));

// → 'run' | 'next' | 'line' (the line Python stopped at) | 'guess' (choose) | 'answer' (hand it in) | 'step' (a picture)
//   | 'try' (a tool's handle) | 'edit' (his program) | 'type' (input() waits, or >>>) | 'wait' (nothing to do for a moment)
export function move(steps, f) {
  if (f.waiting) return 'type';
  if (f.running) return 'run';                                 // the key says Stop now
  if (f.checking) return 'wait';
  // what went wrong is looked at before anything goes on, also when the lesson asked for it
  if (f.how === 'error' && f.fresh && !f.stale) return 'line';
  if (f.first === 'picture' && !f.how && looking(f.picture)) return looking(f.picture);
  const after = () => looking(f.picture) || (f.tries ? 'try' : null) || asking(f.question) || 'next';
  if (!f.program || f.reading || f.finished) return after();
  if (done(steps, f)) return after();                          // also after an error the screen asked for
  if (f.prompt) return f.asks ? 'guess' : 'type';
  if (f.how === 'error' && !f.stale) return 'line';
  // the first thing it asks for is a change: until he has changed something, the program is the place
  if (steps?.[0] && asksFor(steps[0]) === 'edit' && !f.changed) return 'edit';
  if (f.asks) return 'guess';
  if (f.how && !f.stale && f.how !== 'broken' && f.how !== 'ended') return 'edit';  // it ran, and something is still missing
  return 'run';
}
// The first step that is still to be done, or null: what a sentence says when a run was fine and something is missing.
export function openStep(steps, f) {
  const t = ticks(steps, f);
  const i = t.findIndex((x) => x === false);
  if (i < 0) { // the rest cannot be checked: it goes on after what is ticked, or after the first run
    if (unseen(steps) && (f.finished || done(steps, f))) return null; // … and is never held against him
    const last = Math.max(t.lastIndexOf(true), f.how && asksFor(steps?.[0]) === 'run' ? 0 : -1);
    return t.includes(null) ? steps[last + 1] || null : null;
  }
  // the steps before it that nothing can check belong to it, and the first of them is where he left off
  let k = i;
  while (k > 0 && t[k - 1] === null) k--;
  return steps[k];
}

// The one key that may be lit. While Python runs none is: Stop is there, but it is not what we ask him to press.
export const litKey = (m, f) => (!f.running && ['run', 'next', 'answer', 'step'].includes(m) ? m : null);
