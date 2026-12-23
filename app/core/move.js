// His next move on a lesson page, and the ticks beside the steps. One answer for everything that shows the way: the lit
// key, Diya and the bead all ask here, so they can never disagree. Pure; tests/core/move.test.js.
//
// The facts (f):
//   running   Python is running, or its run is still being shown
//   how       how the shown run ended: 'done' | 'error' | 'stopped' | 'broken' | null (none, or not there yet)
//   unread    Python could not read the file: nothing ran
//   stale     the program was changed after that run
//   changed   the program is not what the screen started with
//   asks      a question is open (a guess before the run)
//   guessed   it has been answered
//   tests     { <id>: true | false } the checks of the last run

// Does the thing a step waits for hold right now?
export function holds(when, f) {
  const ran = !!f.how && !f.stale && !f.unread && f.how !== 'broken';
  switch (when) {
    case 'ran': return ran || (!!f.running && !f.stale && !f.starting);
    case 'failed': return ran && f.how === 'error';
    case 'stopped': return ran && f.how === 'stopped';
    case 'mended': return ran && f.how === 'done' && !!f.failedBefore;
    case 'guessed': return !!f.guessed;
    default: return ran && f.tests?.[when] === true;
  }
}

// One entry per step: true (ticked), false (still to do), null (nothing can check it: a number, never a tick). A step
// is ticked only while everything checked before it is. Steps follow each other, so one that nothing can check goes with
// the next one that can be: he could not have done the second without the first.
export function ticks(steps, f) {
  let all = true;
  const list = (steps || []).map((s) => {
    if (!s.when) return null;
    all &&= holds(s.when, f);
    return all;
  });
  for (let i = list.length - 2; i >= 0; i--) if (list[i] === null && list[i + 1]) list[i] = true;
  return list;
}

// Everything the screen can check is there. A screen that checks nothing is done after a run that reached its end.
export function done(steps, f) {
  if (f.running) return false;
  const t = ticks(steps, f).filter((_, i) => steps[i].when);
  return t.length ? t.every(Boolean) : f.how === 'done' && !f.stale && !f.asks;
}

// → 'run' | 'next' | 'line' (the line Python stopped at) | 'guess' | 'edit' (his program) | 'type' (input() waits)
export function move(steps, f) {
  if (f.waiting) return 'type';
  if (f.running) return 'run';                                 // the key says Stop now
  if (!f.program) return 'next';
  if (done(steps, f)) return 'next';                           // also after an error the screen asked for
  if (f.how === 'error' && !f.stale) return 'line';
  // the first step is a change nobody can check: until he has changed something, the program is the place
  if (steps?.[0] && !steps[0].when && !f.changed) return 'edit';
  if (f.asks) return 'guess';
  if (f.how && !f.stale && f.how !== 'broken') return 'edit';  // it ran, and something is still missing
  return 'run';
}
// The one key that may be lit. While Python runs none is: Stop is there, but it is not what we ask him to press.
export const litKey = (m, f) => (!f.running && (m === 'run' || m === 'next') ? m : null);
