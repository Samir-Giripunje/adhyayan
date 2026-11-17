import { DAY_MS } from './util.js';

export const Rating = { Again: 1, Hard: 2, Good: 3, Easy: 4 };
export const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
export const RETENTION = 0.9;
const S_MIN = 0.001, S_MAX = 36500, MAX_IVL = 36500;
const DECAY = -W[20];
const round8 = (x) => Math.round(x * 1e8) / 1e8;
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
const FACTOR = round8(Math.exp(Math.log(0.9) / DECAY) - 1);

export const forgettingCurve = (t, s) => round8(Math.pow(1 + (FACTOR * t) / s, DECAY));
const initStability = (g) => clamp(W[g - 1], S_MIN, S_MAX);
const initDifficulty = (g) => round8(W[4] - Math.exp((g - 1) * W[5]) + 1);
export const nextInterval = (s) => Math.max(Math.round((s / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1)), 1);
const meanReversion = (init, cur) => round8(W[7] * init + (1 - W[7]) * cur);
const damping = (delta, d) => round8((delta * (10 - d)) / 9);
const nextDifficulty = (d, g) => clamp(meanReversion(initDifficulty(Rating.Easy), d + damping(-W[6] * (g - 3), d)), 1, 10);
const recallStability = (d, s, r, g) => round8(clamp(s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * (g === Rating.Hard ? W[15] : 1) * (g === Rating.Easy ? W[16] : 1)), S_MIN, S_MAX));
const forgetStability = (d, s, r) => round8(clamp(W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]), S_MIN, S_MAX));

function step(card, t, g) {
  if (card.state === 0) return { difficulty: clamp(initDifficulty(g), 1, 10), stability: initStability(g) };
  const { difficulty: d, stability: s } = card;
  const r = forgettingCurve(t, s);
  const stability = g === Rating.Again ? clamp(round8(s), S_MIN, forgetStability(d, s, r)) : recallStability(d, s, r, g);
  return { difficulty: nextDifficulty(d, g), stability };
}

export const utcDays = (from, to) => {
  const a = new Date(from), b = new Date(to);
  return Math.floor((Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()) - Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate())) / DAY_MS);
};

export const emptyCard = () => ({ state: 0, stability: 0, difficulty: 0, reps: 0, lapses: 0, scheduled_days: 0, due: null, last_review: null });

export function review(card, now, g) {
  const t = card.state === 0 ? 0 : utcDays(card.last_review, now);
  const next = [1, 2, 3, 4].map((x) => step(card, t, x));
  const raw = next.map((x) => Math.min(nextInterval(x.stability), MAX_IVL));
  const ivl = [];
  for (let i = 0; i < 4; i++) ivl.push(i === 0 ? raw[0] : Math.min(Math.max(raw[i], ivl[i - 1] === 0 ? 0 : ivl[i - 1] + 1), MAX_IVL));
  const pick = next[g - 1];
  return {
    state: 2, stability: pick.stability, difficulty: pick.difficulty, reps: card.reps + 1,
    lapses: card.lapses + (card.state !== 0 && g === Rating.Again ? 1 : 0),
    scheduled_days: ivl[g - 1], due: now + ivl[g - 1] * DAY_MS, last_review: now,
  };
}

export const retrievability = (card, now) => (card && card.state !== 0 ? forgettingCurve(Math.max(0, Math.floor((now - card.last_review) / DAY_MS)), card.stability) : 0);

export const spacingBonus = (interval) => Math.min(2, 1 + 0.25 * Math.log2(1 + Math.max(0, interval)));
