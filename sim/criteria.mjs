export const COL = { off: 0, defer: 1, age: 2, dueRev: 3, share: 4, bind: 5, admitted: 6, review: 7, test: 8, handsOn: 9, studied: 10, floor: 11, proofPath: 12, pre: 13 };
const BINDS = ['time', 'tests', 'reviews', 'ceiling', 'guard', 'none'];
const G6_KEYS = ['dueMissed', 'proofBeforePracticed', 'retainedEarly', 'doublePay', 'overBudget', 'monotone', 'sittings', 'stall10', 'closed3'];

export function emptyAgg() {
  return {
    n: 0, weeks: [], studyDays: 0, deferDays: 0, ageHist: {}, revSum: {}, revCnt: {}, shareBins: new Array(201).fill(0), shareSum: 0, shareN: 0,
    unitWaits: {}, budgetWaitMax: 0, roomMax: 0, roomOver14: 0, roomN: 0, roomByKind: {}, g5: { eligible: 0, retained: 0 }, g6: Object.fromEntries(G6_KEYS.map((k) => [k, 0])),
    stallSeeds: 0, closedSeeds: 0, incomplete: 0, months: {}, deferOff: {}, monotonePaper: 0, monotoneChecks: 0, mins: {}, minsN: 0, floor: 0, proofPath: 0, retainedShare: 0, retainedN: 0, minutes: { review: 0, test: 0, handsOn: 0, studied: 0, days: 0 }, xp: [],
  };
}

const bump = (o, k, x = 1) => { o[k] = (o[k] || 0) + x; };

export function addSeed(agg, out) {
  agg.n++;
  agg.weeks.push(out.complete != null ? Math.round(((out.complete + 1) / 7) * 100) / 100 : null);
  if (out.complete == null && !out.xp.length) agg.incomplete++;
  for (const r of out.days) {
    agg.studyDays++;
    if (r[COL.defer]) { agg.deferDays++; bump(agg.ageHist, r[COL.age]); bump(agg.deferOff, r[COL.off]); }
    bump(agg.revSum, r[COL.off], r[COL.dueRev]); bump(agg.revCnt, r[COL.off]);
    if (r[COL.pre]) {
      agg.shareBins[Math.min(200, Math.round(r[COL.share] * 200))]++;
      agg.shareSum += r[COL.share]; agg.shareN++;
      const m = Math.floor(r[COL.off] / 28) + 1;
      const mo = (agg.months[m] ||= { topics: 0, days: 0, review: 0, test: 0, handsOn: 0, studied: 0, bind: {} });
      mo.topics += r[COL.admitted]; mo.days++; mo.review += r[COL.review]; mo.test += r[COL.test]; mo.handsOn += r[COL.handsOn]; mo.studied += r[COL.studied];
      bump(mo.bind, r[COL.bind]);
      agg.minutes.review += r[COL.review]; agg.minutes.test += r[COL.test]; agg.minutes.handsOn += r[COL.handsOn]; agg.minutes.studied += r[COL.studied]; agg.minutes.days++;
    }
    agg.floor += r[COL.floor]; agg.proofPath += r[COL.proofPath];
  }
  for (const w of out.unitWaits) bump(agg.unitWaits, w);
  agg.budgetWaitMax = Math.max(agg.budgetWaitMax, out.budgetWait || 0);
  for (const [w, kind] of out.roomWaits) { agg.roomN++; agg.roomMax = Math.max(agg.roomMax, w); if (w > 14) { agg.roomOver14++; bump(agg.roomByKind, kind); } }
  agg.g5.eligible += out.g5.eligible; agg.g5.retained += out.g5.retained;
  for (const k of G6_KEYS) agg.g6[k] += out.g6[k];
  agg.monotonePaper += out.monotonePaper || 0; agg.monotoneChecks += out.monotoneChecks || 0;
  if (out.g6.stall10) agg.stallSeeds++;
  if (out.g6.closed3) agg.closedSeeds++;
  if (out.complete != null) { agg.retainedShare += out.retainedShare; agg.retainedN++; agg.minsN++; for (const [k, v] of Object.entries(out.mins || {})) bump(agg.mins, k, v); }
  if (out.xp.length) agg.xp.push(out.xp);
  return agg;
}

export function mergeAgg(a, b) {
  a.n += b.n; a.weeks.push(...b.weeks); a.studyDays += b.studyDays; a.deferDays += b.deferDays;
  for (const [k, v] of Object.entries(b.ageHist)) bump(a.ageHist, k, v);
  for (const [k, v] of Object.entries(b.revSum)) bump(a.revSum, k, v);
  for (const [k, v] of Object.entries(b.revCnt)) bump(a.revCnt, k, v);
  for (const [k, v] of Object.entries(b.deferOff)) bump(a.deferOff, k, v);
  b.shareBins.forEach((v, i) => { a.shareBins[i] += v; });
  a.shareSum += b.shareSum; a.shareN += b.shareN;
  for (const [k, v] of Object.entries(b.unitWaits)) bump(a.unitWaits, k, v);
  a.budgetWaitMax = Math.max(a.budgetWaitMax, b.budgetWaitMax);
  a.roomMax = Math.max(a.roomMax, b.roomMax); a.roomOver14 += b.roomOver14; a.roomN += b.roomN;
  for (const [k, v] of Object.entries(b.roomByKind)) bump(a.roomByKind, k, v);
  a.g5.eligible += b.g5.eligible; a.g5.retained += b.g5.retained;
  for (const k of G6_KEYS) a.g6[k] += b.g6[k];
  a.monotonePaper += b.monotonePaper; a.monotoneChecks += b.monotoneChecks;
  a.stallSeeds += b.stallSeeds; a.closedSeeds += b.closedSeeds; a.incomplete += b.incomplete;
  for (const [m, x] of Object.entries(b.months)) {
    const mo = (a.months[m] ||= { topics: 0, days: 0, review: 0, test: 0, handsOn: 0, studied: 0, bind: {} });
    for (const k of ['topics', 'days', 'review', 'test', 'handsOn', 'studied']) mo[k] += x[k];
    for (const [bk, bv] of Object.entries(x.bind)) bump(mo.bind, bk, bv);
  }
  for (const [k, v] of Object.entries(b.mins)) bump(a.mins, k, v);
  a.minsN += b.minsN;
  a.floor += b.floor; a.proofPath += b.proofPath; a.retainedShare += b.retainedShare; a.retainedN += b.retainedN;
  for (const k of Object.keys(a.minutes)) a.minutes[k] += b.minutes[k];
  a.xp.push(...b.xp);
  return a;
}

export function quantile(xs, q) {
  const s = xs.slice().sort((a, b) => a - b);
  if (!s.length) return null;
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1));
  return s[i];
}

function histQuantile(h, q) {
  const keys = Object.keys(h).map(Number).sort((a, b) => a - b);
  const total = keys.reduce((a, k) => a + h[k], 0);
  if (!total) return 0;
  let c = 0;
  for (const k of keys) { c += h[k]; if (c >= q * total - 1e-9) return k; }
  return keys[keys.length - 1];
}

const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
const modeOf = (o) => Object.entries(o).filter(([k]) => k !== 'none').sort((a, b) => b[1] - a[1])[0]?.[0] || 'none';

export function byMonth(agg) {
  return Object.entries(agg.months).map(([m, x]) => ({ month: +m, topics_per_day: r2(x.topics / Math.max(1, x.days)), review_min: r2(x.review / Math.max(1, x.days)), test_min: r2(x.test / Math.max(1, x.days)), hands_on_min: r2(x.handsOn / Math.max(1, x.days)), days: x.days, binding: modeOf(x.bind) })).sort((a, b) => a.month - b.month);
}

export function paceOf(agg, { from = 4, minShare = 0.5 } = {}) {
  const months = byMonth(agg);
  const peak = Math.max(1, ...months.map((m) => m.days));
  const sustained = months.filter((m) => m.month >= from && m.days >= minShare * peak);
  const tot = sustained.reduce((a, m) => ({ t: a.t + m.topics_per_day * m.days, d: a.d + m.days }), { t: 0, d: 0 });
  const bind = {};
  for (const m of sustained) bump(bind, m.binding, m.days);
  return { month1: months[0]?.topics_per_day ?? null, sustained: tot.d ? r2(tot.t / tot.d) : null, binding1: months[0]?.binding ?? null, bindingSustained: modeOf(bind) };
}

export function evaluate(agg, { A, R, s, progressOnly = false }) {
  const done = agg.weeks.filter((w) => w != null);
  const all = agg.weeks.map((w) => (w == null ? Infinity : w));
  const median = quantile(all, 0.5), p90 = quantile(all, 0.9);
  const g1 = { median_weeks: r2(median), p90_weeks: r2(p90), A, ratio: A && Number.isFinite(median) ? r3(median / A) : null };
  const g6inv = ['dueMissed', 'proofBeforePracticed', 'retainedEarly', 'doublePay', 'overBudget', 'monotone', 'sittings'].every((k) => agg.g6[k] === 0);
  const g6prog = agg.incomplete === 0 && agg.stallSeeds === 0 && agg.closedSeeds === 0 && Number.isFinite(p90) && p90 <= 1.3 * median + 1e-9;
  const G6 = { pass: (progressOnly || g6inv) && g6prog, invariants: g6inv, progress: g6prog, counts: { ...agg.g6 }, incomplete: agg.incomplete, monotone_checks: agg.monotoneChecks, monotone_paper_days: agg.monotonePaper, stall_seeds: agg.stallSeeds, closed3_seeds: agg.closedSeeds, p90_over_median: Number.isFinite(median) ? r3(p90 / median) : null };
  if (progressOnly) return { g1, G6, done: done.length, n: agg.n };
  const deferShare = agg.studyDays ? agg.deferDays / agg.studyDays : 0;
  const ageP95 = histQuantile(agg.ageHist, 0.95);
  const G2 = { pass: deferShare <= 0.05 + 1e-12 && ageP95 <= 3, defer_share: r3(deferShare), age_p95: ageP95 };
  const offs = Object.keys(agg.revCnt).map(Number).sort((a, b) => a - b);
  const maxOff = offs.length ? offs[offs.length - 1] : 0;
  const need = 0.5 * agg.n * 14;
  let peak = 0, peakAt = null;
  for (let o = 0; o + 27 <= maxOff; o++) {
    let sum = 0, cnt = 0;
    for (let x = o; x < o + 28; x++) { sum += agg.revSum[x] || 0; cnt += agg.revCnt[x] || 0; }
    if (cnt < need) continue;
    const m = sum / cnt;
    if (m > peak) { peak = m; peakAt = o; }
  }
  const G3 = { pass: peak <= R + 1e-9, peak_4wk_review_min: r2(peak), at_day: peakAt, R };
  const shareMean = agg.shareN ? agg.shareSum / agg.shareN : 0;
  const shareP95 = histQuantile(Object.fromEntries(agg.shareBins.map((v, i) => [i / 200, v]).filter(([, v]) => v)), 0.95);
  const uwMed = histQuantile(agg.unitWaits, 0.5), uwP90 = histQuantile(agg.unitWaits, 0.9);
  const G4 = { pass: shareMean <= s + 1e-9 && shareP95 <= s + 0.08 + 1e-9 && uwMed <= 2 && uwP90 <= 5 && agg.budgetWaitMax <= 14, share_mean: r3(shareMean), share_p95: r3(shareP95), unit_wait_median: uwMed, unit_wait_p90: uwP90, budget_wait_max: agg.budgetWaitMax, room_wait_max: agg.roomMax, room_over_14: agg.roomOver14, room_over_14_by_kind: { ...agg.roomByKind }, room_papers: agg.roomN };
  const g5 = agg.g5.eligible ? agg.g5.retained / agg.g5.eligible : 1;
  const G5 = { pass: g5 >= 0.9 - 1e-12, retained_share: r3(g5), eligible: agg.g5.eligible };
  const minutes = agg.minutes.days ? { review: r2(agg.minutes.review / agg.minutes.days), test: r2(agg.minutes.test / agg.minutes.days), hands_on: r2(agg.minutes.handsOn / agg.minutes.days), studied: r2(agg.minutes.studied / agg.minutes.days) } : null;
  return {
    g1, G2, G3, G4, G5, G6, n: agg.n, done: done.length,
    reported: { by_month: byMonth(agg), pace: paceOf(agg), minutes_per_study_day: minutes, retained_coverage: agg.retainedN ? r3(agg.retainedShare / agg.retainedN) : null, guard_floor_openings: agg.floor, proof_path_papers: agg.proofPath },
  };
}

function lsSlope(ys, from) {
  const pts = ys.map((y, i) => [i, y]).filter(([i]) => i >= from);
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const num = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0), den = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  return num / den;
}
const meanCurve = (xs) => xs[0].map((_, w) => xs.reduce((a, x) => a + x[w], 0) / xs.length);
function worstRolling(m, tau) {
  const roll = m.map((_, w) => (w >= 3 ? (m[w] + m[w - 1] + m[w - 2] + m[w - 3]) / 4 : null));
  let best = -Infinity, worst = Infinity;
  for (let w = 3; w < m.length; w++) {
    if (w > 3) worst = Math.min(worst, roll[w] / best - 1);
    best = Math.max(best, roll[w]);
  }
  return worst;
}
const sd = (xs) => { const mu = xs.reduce((a, x) => a + x, 0) / xs.length; return Math.sqrt(xs.reduce((a, x) => a + (x - mu) ** 2, 0) / (xs.length - 1)); };

export function evaluateG7(xp, tau = 0.01) {
  if (xp.length < 20) return { pass: false, reason: 'too few seeds' };
  const m = meanCurve(xp);
  const d = xp.map((x) => (x[2] + x[3]) / 2 - (1 - tau) * ((x[0] + x[1]) / 2));
  const dMean = d.reduce((a, x) => a + x, 0) / d.length;
  const aMargin = dMean / (sd(d) / Math.sqrt(d.length));
  const batches = Array.from({ length: 10 }, (_, b) => xp.filter((_, i) => i % 10 === b));
  const worst = worstRolling(m, tau);
  const bWorst = batches.map((b) => worstRolling(meanCurve(b), tau));
  const bMargin = (worst + tau) / (sd(bWorst) / Math.sqrt(10));
  const slope = lsSlope(m, 1);
  const bSlope = batches.map((b) => lsSlope(meanCurve(b), 1));
  const cMargin = slope / (sd(bSlope) / Math.sqrt(10));
  const a = dMean > 0, b = worst >= -tau, c = slope >= 0;
  const conclusive = Math.abs(aMargin) >= 4 && Math.abs(bMargin) >= 4 && Math.abs(cMargin) >= 4;
  return { pass: a && b && c && conclusive && aMargin > 0 && bMargin > 0 && cMargin > 0, a: { pass: a, weeks1to4: m.slice(0, 4).map(Math.round), margin_se: r2(aMargin) }, b: { pass: b, worst_pct: r3(worst * 100), margin_sd: r2(bMargin) }, c: { pass: c, slope: r2(slope), margin_sd: r2(cMargin) }, d: { pass: conclusive }, seeds: xp.length, mean_curve: m.map(Math.round) };
}

export function deferralBetween(agg, fromWeek, toWeek) {
  let d = 0, n = 0;
  for (let o = (fromWeek - 1) * 7; o < toWeek * 7; o++) { d += agg.deferOff[o] || 0; n += agg.revCnt[o] || 0; }
  return n ? r3(d / n) : null;
}

const CATEGORY = { learn: 'lessons', set: 'sets', halfway: 'halfway', revision: 'revision', repair: 'repairs', review: 'reviews', 'lab-practice': 'lab_practice', 'paper:unit': 'unit_tests', 'paper:retest': 'retests', 'paper:lab-check': 'lab_checks', 'paper:weekly': 'weekly', 'paper:recall': 'recall', 'paper:stage': 'stage', 'paper:final': 'final', 'paper:mock': 'mocks', analysis: 'analysis', 'hands-on': 'hands_on' };
export const TEST_COMPONENTS = ['unit_tests', 'retests', 'lab_checks', 'weekly', 'recall', 'stage', 'final', 'mocks', 'analysis'];

export function components(agg) {
  const out = {};
  for (const [k, v] of Object.entries(agg.mins)) { const c = CATEGORY[k] || k; out[c] = (out[c] || 0) + v; }
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] / Math.max(1, agg.minsN));
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}
