// Copies of one value, for the quorum-boxes widget (app/visuals.js) and its gate (app/core/vstate.js).
// The learner chooses which copies got a save and which copies a read asks. A copy that got the save holds the new
// value, the others still hold the old one, and the read hears what the asked copies hold. Nothing here states a rule:
// the widget keeps a count of the different choices tried for each pair of sizes, and whether one heard only the old.

const KEYS = ['copies', 'old', 'new', 'saved', 'asked', 'save_label', 'ask_label', 'hears_label'];
const NAME_MAX = 12;

const text = (v) => (typeof v === 'string' || Number.isFinite(v) ? String(v).trim() : '');
const say = (names) => names.join(', ');

export function quorumParams(params = {}) {
  const extra = Object.keys(params).find((k) => !KEYS.includes(k));
  if (extra) throw new Error(`“${extra}” is not a setting of quorum-boxes (it takes ${say(KEYS)})`);
  const { copies } = params;
  if (!Array.isArray(copies) || copies.length < 3 || copies.length > 5) throw new Error('copies must be a list of 3 to 5 names, such as ["A", "B", "C"]');
  const names = copies.map(text);
  if (names.some((n) => !n || n.length > NAME_MAX)) throw new Error(`every copy needs a name of 1 to ${NAME_MAX} characters`);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) throw new Error(`copy ${twice} is listed twice`);
  const value = (k) => {
    const v = text(params[k]);
    if (!v || v.length > NAME_MAX) throw new Error(`${k} must be the value a copy holds, 1 to ${NAME_MAX} characters`);
    return v;
  };
  const oldV = value('old'), newV = value('new');
  if (oldV === newV) throw new Error(`old and new are both ${oldV}: the two values must differ`);
  const some = (k) => {
    const list = params[k] ?? [];
    if (!Array.isArray(list)) throw new Error(`${k} must be a list of copy names, such as [${JSON.stringify(names[0])}]`);
    const got = list.map(text);
    const unknown = got.find((n) => !names.includes(n));
    if (unknown !== undefined) throw new Error(`${k} names ${unknown || 'an empty name'}, which is not one of the copies ${say(names)}`);
    const dup = got.find((n, i) => got.indexOf(n) !== i);
    if (dup) throw new Error(`${k} lists ${dup} twice`);
    return names.filter((n) => got.includes(n));
  };
  const label = (k, fallback) => {
    if (params[k] == null) return fallback;
    const v = text(params[k]);
    if (!v || v.length > 40) throw new Error(`${k} must be 1 to 40 characters`);
    return v;
  };
  return {
    copies: names, old: oldV, new: newV, saved: some('saved'), asked: some('asked'),
    saveLabel: label('save_label', 'The save got to'), askLabel: label('ask_label', 'The read asks'), hearsLabel: label('hears_label', 'The read hears'),
  };
}

// How many ways there are to pick k of n.
export function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let out = 1;
  for (let i = 1; i <= k; i++) out = (out * (n - k + i)) / i;
  return Math.round(out);
}

export const quorumHears = (saved, asked) => ({ new: asked.some((c) => saved.includes(c)), old: asked.some((c) => !saved.includes(c)) });

// What the learner has tried: { "2|2": { "A,B|A,C": true (the read heard the new value) } }, one entry for each pair of
// sizes. A read that asks nobody hears nothing, so it is not a try. The lists are kept in the copies' order.
export const quorumSizes = (saved, asked) => `${saved.length}|${asked.length}`;
export function quorumTry(log, saved, asked) {
  if (!asked.length) return log;
  const size = quorumSizes(saved, asked), key = `${saved.join(',')}|${asked.join(',')}`;
  if (log[size] && key in log[size]) return log;
  return { ...log, [size]: { ...log[size], [key]: quorumHears(saved, asked).new } };
}

// The board: a line for each pair of sizes, fewest saved first. picks: true where that choice heard the new value.
export function quorumBoard(P, log) {
  return Object.entries(log).map(([size, seen]) => {
    const [saved, asked] = size.split('|').map(Number);
    const picks = Object.values(seen);
    return { size, saved, asked, total: choose(P.copies.length, saved) * choose(P.copies.length, asked), tried: picks.length, onlyOld: picks.filter((x) => !x).length, picks };
  }).sort((a, b) => a.saved - b.saved || a.asked - b.asked);
}

// What the widget reports to its tasks.
export function quorumVars(saved, asked, log) {
  const hears = quorumHears(saved, asked);
  const picks = asked.length ? Object.values(log[quorumSizes(saved, asked)] || {}) : [];
  return { saved: saved.length, asked: asked.length, hears_new: hears.new ? 1 : 0, hears_old: hears.old ? 1 : 0, tried: picks.length, missed: picks.some((x) => !x) ? 1 : 0 };
}

// Every set of values the tasks can meet (the gate asks whether a task can be done at all).
export function quorumReach(P) {
  const n = P.copies.length, out = [];
  for (let s = 0; s <= n; s++) {
    out.push({ saved: s, asked: 0, hears_new: 0, hears_old: 0, tried: 0, missed: 0 });
    for (let a = 1; a <= n; a++) {
      const total = choose(n, s) * choose(n, a);
      const misses = choose(n, s) * choose(n - s, a);
      // k: how many asked copies got the save
      for (let k = Math.max(0, s + a - n); k <= Math.min(s, a); k++) {
        const base = { saved: s, asked: a, hears_new: k > 0 ? 1 : 0, hears_old: k < a ? 1 : 0 };
        for (let tried = 1; tried <= total; tried++) {
          if (k > 0 && tried <= total - misses) out.push({ ...base, tried, missed: 0 });
          if (misses > 0 && (k === 0 || tried >= 2)) out.push({ ...base, tried, missed: 1 });
        }
      }
    }
  }
  return out;
}

// The tool as words, for a reader without it (the tutor, a reviewer): how it starts and what can be tapped.
export function quorumWords(params) {
  let P;
  try { P = quorumParams(params); } catch { return ''; }
  const who = (list) => (list.length ? say(list) : 'no copy');
  return `Copies ${say(P.copies)}; a copy that got the save holds ${P.new}, the others hold ${P.old}. At the start: ${P.saveLabel.toLowerCase()} ${who(P.saved)}; ${P.askLabel.toLowerCase()} ${who(P.asked)}. The learner taps copies in both rows and sees what the read hears.`;
}
