// The sentence over a result, in two parts: a headline and one line more. The words are app/core/result.js's; here they
// are only split, and shortened where a long program would make them a list of numbers.
//   → { is, head, line?, more }    is: idle | wait | run | ok | stop | bad      line: the number in the headline
import { sentence } from './result.js';
import { insideOf, caughtUp } from './run-record.js';

const big = (n) => n.toLocaleString('en-US');
const lines = (n) => `${big(n)} line${n === 1 ? '' : 's'}`;

export function said({ play, stale, idle, loop }) {
  if (!play) return { is: 'idle', head: 'Nothing has run yet', more: idle || '' };
  const { rec } = play;
  if (stale && play.arrived) return { is: 'wait', head: 'You have changed the program', more: 'Run it again to see what it does now.' };
  if (!play.arrived) {
    if (!rec.began) return { is: 'run', head: 'Starting Python', more: 'The first run takes a few seconds.' };
    if (rec.waiting && caughtUp(play)) return { is: 'run', head: 'It is waiting for you', more: 'Type your answer below, and press Enter.' };
    if (rec.paused && caughtUp(play)) return { is: 'run', head: `It printed ${lines(rec.paused.lines)}, so we paused it`, more: 'It is still going. Press Stop, or let it go on.', pause: true };
    if (loop) return { is: 'run', head: play.printed ? `${lines(play.printed)}, and still going` : 'Still going', more: 'It will not stop by itself. Press Stop.' };
    return { is: 'run', head: play.now ? `Running line ${play.now}` : 'Running', more: '' };
  }
  const e = rec.end;
  const [head, ...rest] = sentence(e, { code: rec.code, mine: rec.mine }).split(/(?<=\.) /);
  const out = { is: { done: 'ok', stopped: 'stop' }[e.how] || 'bad', head: head.replace(/\.$/, ''), more: rest.join(' '), line: e.how === 'error' ? e.error?.line || null : null };
  if (e.how === 'stopped') out.more = [out.more, e.why === 'user' && play.printed ? `It had printed ${lines(play.printed)}.` : ''].filter(Boolean).join(' ');
  const inside = e.how === 'error' && !e.error.unread && insideOf(e.error.traceback);
  if (inside) {
    // in a function: which one, and who called it; "lines 1 to 9, 14 to 22 … ran" helps nobody here
    out.head = `Python stopped at line ${e.error.line}`;
    out.inside = inside;
    out.more = [e.error.from && e.error.from !== e.error.line ? `called from line ${e.error.from}` : '', play.printed ? `${lines(play.printed)} had been printed by then` : 'nothing had been printed yet'];
  }
  return out;
}
