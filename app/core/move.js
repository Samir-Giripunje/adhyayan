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
//   asks      a question before the run is open (a guess)
//   guessed   it has been answered
//   tests     { <id>: true | false } the checks of the last run
//   passed    the lesson's check as a whole: true | false | null (not known yet) | undefined (there is none)
//   question  the question that follows, or stands alone: 'open' | 'ready' | 'wrong' | 'done' | null
//   picture   a picture has steps left ('step'), or its own question is open ('open' | 'ready' | 'wrong') | null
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
    case 'mended': return ran && f.how === 'done' && !!f.failedBefore;
    case 'guessed': return !!f.guessed;
    default: return (ran || !!f.prompt) && f.tests?.[when] === true;
  }
}

// One entry per step: true (ticked), false (still to do), null (nothing can check it: a number, never a tick). A step
// is ticked only while everything checked before it is. Steps follow each other, so one that nothing can check goes with
// the next one that can be: he could not have done the second without the first.
// Once the screen is finished its ticks stay, whatever he tries after that.
export function ticks(steps, f) {
  if (f.finished) return (steps || []).map((s, i) => (s.when || steps.slice(i).some((x) => x.when) ? true : null));
  let all = true;
  const list = (steps || []).map((s) => {
    if (!s.when) return null;
    all &&= holds(s.when, f);
    return all;
  });
  for (let i = list.length - 2; i >= 0; i--) if (list[i] === null && list[i + 1]) list[i] = true;
  return list;
}

// Everything the screen can check about his program is there. A screen that checks nothing is done after a run that
// ended as it is meant to.
export function done(steps, f) {
  if (f.running || f.checking) return false;
  if (f.passed === false || f.passed === null) return false;
  if (f.prompt) return f.passed === true;
  const t = ticks(steps, f).filter((_, i) => steps[i].when);
  if (t.length) return t.every(Boolean);
  return !!f.how && !f.stale && !f.asks && (f.how === (f.wants || 'done') || (f.wants === 'error' && f.unread));
}

const ASK = { open: 'guess', ready: 'answer', wrong: 'answer' };
const asking = (phase) => ASK[phase] || null;
const looking = (phase) => (phase === 'step' ? 'step' : asking(phase));

// → 'run' | 'next' | 'line' (the line Python stopped at) | 'guess' (choose) | 'answer' (hand it in) | 'step' (a picture)
//   | 'edit' (his program) | 'type' (input() waits, or >>>) | 'wait' (nothing to do for a moment)
export function move(steps, f) {
  if (f.waiting) return 'type';
  if (f.running) return 'run';                                 // the key says Stop now
  if (f.checking) return 'wait';
  // what went wrong is looked at before anything goes on, also when the lesson asked for it
  if (f.how === 'error' && f.fresh && !f.stale) return 'line';
  if (f.first === 'picture' && !f.how && looking(f.picture)) return looking(f.picture);
  const after = () => looking(f.picture) || asking(f.question) || 'next';
  if (!f.program || f.finished) return after();
  if (done(steps, f)) return after();                          // also after an error the screen asked for
  if (f.prompt) return f.asks ? 'guess' : 'type';
  if (f.how === 'error' && !f.stale) return 'line';
  // the first step is a change nobody can check: until he has changed something, the program is the place
  if (steps?.[0] && !steps[0].when && !f.changed) return 'edit';
  if (f.asks) return 'guess';
  if (f.how && !f.stale && f.how !== 'broken' && f.how !== 'ended') return 'edit';  // it ran, and something is still missing
  return 'run';
}
// The first step that is still to be done, or null: what a sentence says when a run was fine and something is missing.
export function openStep(steps, f) {
  const t = ticks(steps, f);
  const i = t.findIndex((x) => x === false);
  if (i < 0) return null;
  // the steps before it that nothing can check belong to it, and the first of them is where he left off
  let k = i;
  while (k > 0 && t[k - 1] === null) k--;
  return steps[k];
}

// The one key that may be lit. While Python runs none is: Stop is there, but it is not what we ask him to press.
export const litKey = (m, f) => (!f.running && ['run', 'next', 'answer', 'step'].includes(m) ? m : null);
