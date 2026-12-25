// A measure of the page that then changes the page may never agree with itself: what A measures says B, and what B
// measures says A. In a layout effect that goes round in microtasks and the whole page stops; across frames it flickers.
// So every measure that changes what is drawn goes through a settler: it takes new answers for a few rounds, and then
// keeps the best it had. Pure; tests/core/settle.test.js. The page's half is useMeasured in app/lib.js.
//
// A new question starts the count again: the person has done something, the window has another size, or the measure has
// been quiet for a while. A loop can make none of these happen.
export const ROUNDS = 4;     // changes taken before the measure must stop
export const QUIET_MS = 400; // without a change this long, it was not going round

const equal = (a, b) => Object.is(a, b);

// same(a, b): no change worth drawing · best(a, b): which of two answers to keep when they go on taking turns
// -> offer(was, next, question) -> the answer to use
export function settler({ same = equal, best = (was, next) => next, most = ROUNDS, quiet = QUIET_MS, now = () => performance.now() } = {}) {
  let rounds = 0, last = -Infinity, about, held = false;
  return (was, next, question = '') => {
    if (same(was, next)) return was;
    const t = now();
    if (question !== about || t - last > quiet) { rounds = 0; held = false; about = question; }
    last = t;
    if (held) return was;
    if (++rounds <= most) return next;
    held = true;
    return best(was, next);
  };
}
