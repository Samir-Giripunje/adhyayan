import { roundHalfUp } from './util.js';
import { review as fsrsReview, Rating, emptyCard } from './fsrs.js';
import { atDay, dayIndex, isStudyDay, nextStudyDay, studyDaysIn, weekStart, WEEKDAYS } from './cal.js';
import { cardDueDay, firstSetItems, setMinutes, contractShape, practicedParts } from './evidence.js';
import { fitCode } from './assemble.js';
import { writtenMinutes } from './written.js';
import { handedIn, obligations, analysisDue, sizePart, partMinutes, contractMinutes, isStuck, papersFor, REVISION_KINDS, label as paperLabel, LAB_CHECK_MIN, eligibleRetained } from './obligations.js';
import { analysisMinutes, PAPER_FACTOR } from './contracts.js';

export const HALFWAY_MIN = 8;
export const CODE_PRACTICE_MIN = 15;
export const PRE_GATE_K = 6;
export const reviewMinutes = (mode) => (mode === 'quiz' ? 1.0 : 1.3);
export const debriefMin = (D_day) => (D_day <= 30 ? 2 : 3);
export const revisionMin = (D_day) => (D_day >= 45 ? 6 : 0);
export const rDay = (R, D_day) => Math.max(0, Math.min(R, D_day - debriefMin(D_day) - revisionMin(D_day) - 13));
export const repairCap = (D_day) => Math.min(20, Math.floor(D_day / 3));
export const setCap = (share, D_day) => roundHalfUp(share * D_day);
export const firstSetMin = (n) => setMinutes(firstSetItems(n));
const later = (n) => setMinutes(n <= 1 ? 3 : 4);

export function kFor(admission, D, R) {
  if (!admission?.k_by_D?.length) return PRE_GATE_K;
  const Dg = Math.max(60, D);
  const rows = admission.k_by_D.filter((r) => r.D <= Dg).sort((a, b) => b.D - a.D);
  const rClass = R >= roundHalfUp(0.25 * D) && R > 15 ? '25%' : '15';
  const row = rows.find((r) => r.R === rClass) || rows[0];
  return row ? row.k : PRE_GATE_K;
}

export function sFor(admission, D, R) {
  if (!admission?.k_by_D?.length) return admission?.s_pregate ?? 0.4;
  const Dg = Math.max(60, D);
  const rows = admission.k_by_D.filter((r) => r.D <= Dg).sort((a, b) => b.D - a.D);
  const rClass = R >= roundHalfUp(0.25 * D) && R > 15 ? '25%' : '15';
  return (rows.find((r) => r.R === rClass) || rows[0])?.s ?? 0.4;
}

export function trailing(E, day, n = 14) {
  let test = 0, studiedD = 0, studiedMin = 0, handsOn = 0, days = 0;
  for (let d = day - n + 1; d <= day; d++) {
    const x = E.days[d];
    if (!x) continue;
    test += x.testMin;
    if (x.studied && d < day) { studiedD += x.D_day ?? 0; studiedMin += x.studiedMin; handsOn += x.handsOnMin; days++; }
  }
  return { test, studiedD, studiedMin, handsOn, days };
}

export function handsOnFloor(E, day, D_day) {
  let studied = 0, handsOn = 0;
  for (let d = day - 13; d < day; d++) { const x = E.days[d]; if (x?.studied) { studied += x.studiedMin; handsOn += x.handsOnMin; } }
  const surplus = Math.max(0, handsOn - 0.10 * studied);
  return Math.max(0, Math.ceil(Math.ceil(0.10 * D_day) - surplus - 1e-9));
}

function testShare(E, day, D_day, extraMin = 0) {
  const t = trailing(E, day, 14);
  const denom = t.studiedD + D_day;
  return { test: t.test + extraMin, denom, share: denom ? (t.test + extraMin) / denom : 0 };
}

export function welcomeBack(E, day) {
  const studied = Object.values(E.days).filter((x) => x.studied && x.day < day).map((x) => x.day).sort((a, b) => a - b);
  if (!studied.length) return false;
  let gapStart = null;
  for (let i = 0; i < studied.length; i++) {
    const prev = i ? studied[i - 1] : null;
    if (prev != null && studied[i] - prev > 10) gapStart = studied[i];
  }
  const last = studied[studied.length - 1];
  if (day - last > 10) return true;
  if (gapStart == null) return false;
  return !studied.some((d) => d >= gapStart && E.days[d].plan && E.days[d].deferredMin === 0);
}

export function dueReviews(model, E, day, { exempt = new Set(), held = new Map() } = {}) {
  const byTopic = new Map();
  for (const id of model.order) {
    const info = model.info[id];
    if (!info) continue;
    for (const kc of info.kcs) {
      const k = E.kcs[kc];
      if (!k?.card || cardDueDay(k.card) > day || k.probed === day) continue;
      if (held.has(kc) || exempt.has(kc) || (info.stock && !info.stock.review.includes(kc))) continue;
      const due = cardDueDay(k.card);
      const t = byTopic.get(id) || { topic: id, kcs: [], urgent: Infinity, min: 0 };
      t.kcs.push({ kc, due, probed: k.probed ?? -Infinity, min: reviewMinutes(info.mode) });
      t.urgent = Math.min(t.urgent, due);
      byTopic.set(id, t);
    }
  }
  const topics = [...byTopic.values()].sort((a, b) => a.urgent - b.urgent || model.info[a.topic].order - model.info[b.topic].order);
  for (const t of topics) { t.kcs.sort((a, b) => a.probed - b.probed || a.due - b.due || (a.kc < b.kc ? -1 : 1)); t.min = t.kcs.reduce((s, k) => s + k.min, 0); }
  return topics;
}

export function fitReviews(topics, cap) {
  const take = [], defer = [];
  let used = 0;
  for (const t of topics) for (const k of t.kcs) {
    if (used + k.min <= cap + 1e-9) { take.push({ ...k, topic: t.topic }); used += k.min; } else defer.push({ ...k, topic: t.topic });
  }
  return { take, defer, min: round1(used), deferMin: round1(defer.reduce((s, k) => s + k.min, 0)) };
}

const round1 = (x) => Math.round(x * 10) / 10;
const kcsOfEntries = (entries) => new Set(entries.flatMap((e) => (e.qualification === 'concept' || e.qualification === 'retained' || e.qualification === 'code' ? e.kcs || [] : [])));

function goodPath(card, from, until, study) {
  const days = [];
  let c = card, d = cardDueDay(c);
  for (let guard = 0; guard < 8; guard++) {
    if (d <= from) d = from + 1;
    const x = isStudyDay(d, study) ? d : nextStudyDay(d, study);
    if (x == null || x > until) break;
    days.push(x);
    c = fsrsReview(c, atDay(x), Rating.Good);
    d = cardDueDay(c);
  }
  return days;
}

let newKcCache = new Map();
function newKcDays(day, study, until) {
  const key = `${day}|${[...study].join()}|${until}`;
  if (newKcCache.has(key)) return newKcCache.get(key);
  let c = fsrsReview(emptyCard(), atDay(day), Rating.Good);
  const first = isStudyDay(day + 3, study) ? day + 3 : nextStudyDay(day + 3, study);
  const out = [];
  let x = first;
  for (let i = 0; i < 6 && x != null && x <= until; i++) {
    out.push(x);
    c = fsrsReview(c, atDay(x), Rating.Good);
    const due = cardDueDay(c);
    x = isStudyDay(due, study) ? due : nextStudyDay(due, study);
  }
  if (newKcCache.size > 200) newKcCache = new Map();
  newKcCache.set(key, out);
  return out;
}

export function reviewForecast(model, E, day, { reviewedToday = new Set(), deferredToday = new Set(), held = new Map(), admittedKcs = [] } = {}) {
  const study = model.budget.study;
  const until = day + 14;
  const load = {};
  const add = (d, m) => { load[d] = (load[d] || 0) + m; };
  for (const id of model.order) {
    const info = model.info[id];
    if (!info) continue;
    const m = reviewMinutes(info.mode);
    for (const kc of info.kcs) {
      const k = E.kcs[kc];
      if (!k?.card) continue;
      let card = k.card;
      const due = cardDueDay(card);
      if (held.has(kc)) {
        const slot = held.get(kc).slot;
        card = fsrsReview(card, atDay(slot), Rating.Good);
        for (const d of goodPath(card, slot, until, study)) add(d, m);
        continue;
      }
      if (due <= day && reviewedToday.has(kc)) card = fsrsReview(card, atDay(day), Rating.Good);
      else if (due <= day && deferredToday.has(kc)) { const n = nextStudyDay(day, study); if (n != null && n <= until) add(n, m); card = fsrsReview(card, atDay(n ?? day + 1), Rating.Good); for (const d of goodPath(card, n ?? day + 1, until, study)) add(d, m); continue; }
      for (const d of goodPath(card, day, until, study)) add(d, m);
    }
  }
  for (const { mode } of admittedKcs) for (const d of newKcDays(day, study, until)) add(d, reviewMinutes(mode));
  return load;
}

export const forecastPeak = (load) => Math.max(0, ...Object.values(load));

export function topicE(info) {
  const c = contractMinutes(info) / PAPER_FACTOR;
  const lab = info.mode === 'code' ? 18 : 0;
  const r = info.mode === 'code' ? 18 : contractMinutes(info) / PAPER_FACTOR;
  return { c, lab, r, e: 1.25 * (1.2 * (c + lab) + r) };
}

export function owedOf(model, E, extraAdmitted = []) {
  let owed = 0;
  const parts = [];
  for (const id of model.order) {
    const info = model.info[id], tp = E.topics[id];
    if (!info || !model.route.has(id)) continue;
    const admitted = (tp && tp.lessonDay != null) || extraAdmitted.includes(id);
    if (!admitted || (tp?.claim && tp.claim.audit !== 'unclaimed')) continue;
    const { c, lab, r } = topicE(info);
    let x = 0;
    if (tp?.firstProofDay == null) x += 1.5 * c;
    if (lab && tp?.proof.code == null && tp?.labPassedDay == null) x += 1.5 * lab;
    if (!(tp?.retained.concept || tp?.retained.code)) x += 1.25 * r;
    owed += x;
    parts.push({ id, owed: x });
  }
  return { owed, parts };
}

export function bookedOf(model, E, day, obls) {
  let booked = 0;
  for (const o of obls) {
    if (o.cls !== 'room' || o.dueDay > day + 13) continue;
    const pm = partMinutes(o.entries, model.info);
    const am = analysisMinutes(pm);
    let carry = 0;
    for (const e of o.entries) if (e.qualification === 'retained') { const info = model.info[e.id]; carry += 1.25 * (e.code ? 18 : contractMinutes(info) / PAPER_FACTOR); }
    booked += pm + am - carry;
  }
  return booked;
}

export function m14(model, day, D_day) {
  const days = studyDaysIn(day, 14, model.budget.study);
  return days.reduce((a, d) => a + (d === day ? D_day : model.budget.D), 0);
}

function unitOpened(model, E, uid, admittedToday) {
  return model.units[uid].topics.some((id) => E.topics[id]?.lessonDay != null || admittedToday.includes(id) || (E.topics[id]?.claim && E.topics[id].claim.audit !== 'unclaimed'));
}

function unitTestDone(E, uid) {
  return papersFor(E, `unit:${uid}`).some(handedIn);
}

export function guardCheck(model, E, day, D_day, topicId, { obls = [], admittedToday = [], todayTest = 0 } = {}) {
  const uid = model.info[topicId].unit;
  if (unitOpened(model, E, uid, admittedToday)) return { ok: true, opened: true };
  const u = model.units[uid];
  const sumE = u.route.filter((id) => !(E.topics[id]?.claim && E.topics[id].claim.audit !== 'unclaimed')).reduce((a, id) => a + topicE(model.info[id]).e, 0);
  const { owed } = owedOf(model, E, admittedToday);
  const budget = model.budget.s * m14(model, day, D_day);
  const booked = bookedOf(model, E, day, obls);
  const need = owed + sumE;
  const lhs = round1(need), rhs = round1(budget - booked);
  if (need <= budget - booked + 1e-9) return { ok: true, sumE, owed, budget, booked, check: true, text: `guard ${lhs} ≤ ${rhs}` };
  const waiting = model.unitOrder.filter((x) => x !== uid && unitOpened(model, E, x, admittedToday) && !unitTestDone(E, x) && model.units[x].route.some((id) => (E.topics[id]?.lessonDay != null || admittedToday.includes(id)) && !(E.topics[id]?.claim && E.topics[id].claim.audit !== 'unclaimed') && E.topics[id]?.firstProofDay == null));
  const sh = testShare(E, day, D_day, todayTest);
  if (!waiting.length && sh.share <= model.budget.s + 1e-9) return { ok: true, floor: true, sumE, owed, budget, booked, share: sh.share, text: `opened by the guard floor (evidence ${lhs} > ${rhs}; tests ${Math.round(sh.share * 100)}% ≤ ${Math.round(model.budget.s * 100)}% of the last 14 days)` };
  const text = waiting.length
    ? `Next unit waits for ${model.units[waiting[0]].title}'s test: evidence ${lhs} > ${rhs}`
    : `Next unit waits: tests took ${Math.round(sh.share * 100)}% of the last 14 days, limit ${Math.round(model.budget.s * 100)}%`;
  return { ok: false, sumE, owed, budget, booked, share: sh.share, waiting, text };
}

export function debtBlocked(model, E, topicId, admittedToday = []) {
  const j = model.units[model.info[topicId].unit].index;
  for (const uid of model.unitOrder) {
    const u = model.units[uid];
    if (u.index > j - 2) break;
    if (!u.route.length) continue;
    const opened = unitOpened(model, E, uid, admittedToday);
    if (!opened) continue;
    const allClaimed = u.route.every((id) => E.topics[id]?.claim && E.topics[id].claim.audit !== 'unclaimed');
    if (allClaimed) continue;
    const testPending = !unitTestDone(E, uid);
    const retestPending = u.route.some((id) => (E.topics[id]?.failed.length || 0) > 0 && !E.topics[id].proof.concept);
    if (testPending || retestPending) {
      if (E.overrides.some((o) => o.op === 'study-anyway' && model.info[o.topic]?.unit === model.info[topicId].unit)) return null;
      return { unit: uid, text: `${model.units[uid].title}'s ${testPending ? 'test' : 'retest'} is pending: unit ${u.index + 3} can't start yet (debt rule)` };
    }
  }
  return null;
}

export function halfwayDue(model, E, day) {
  const out = [];
  for (const uid of model.unitOrder) {
    const u = model.units[uid];
    if (!u.halfwayAfter) continue;
    if (Object.values(E.sets).some((s) => s.halfway && s.status === 'submitted' && s.manifest.scope.topics.some((t) => model.info[t.id]?.unit === uid))) continue;
    const first = u.route.slice(0, u.halfwayAfter).filter((id) => !(E.topics[id]?.claim && E.topics[id].claim.audit !== 'unclaimed'));
    // nothing to mix is not a step
    if (!first.some((id) => !model.info[id]?.stock || model.info[id].stock.set > model.info[id].stock.code)) continue;
    const days = first.map((id) => E.topics[id]?.practicedDay);
    if (days.some((x) => x == null)) continue;
    const due = nextStudyDay(Math.max(...days), model.budget.study);
    if (due <= day) out.push({ unit: uid, topics: first, dueDay: due });
  }
  return out;
}

export function lessonRemainder(info, tp) {
  const done = tp?.beats || new Set();
  const left = info.beats.filter((b) => !done.has(b.id));
  const exit = tp?.exitAttempted || !info.exitSlots ? 0 : info.exitMin;
  return { beats: left, min: left.reduce((a, b) => a + b.min, 0) + exit, exit };
}

export function sliceLesson(info, tp, cap, { allowPartial = true, withSet = true } = {}) {
  const rem = lessonRemainder(info, tp);
  const metBefore = new Set(info.beats.filter((b) => tp?.beats?.has(b.id)).flatMap((b) => b.kcs));
  const covered = tp?.setKcs || new Set();
  const setFor = (met) => { const fresh = [...met].filter((k) => !covered.has(k)); return withSet && fresh.length ? (covered.size ? later(fresh.length) : firstSetMin(fresh.length)) : 0; };
  let taught = 0;
  const beats = [];
  const met = new Set(metBefore);
  for (const b of rem.beats) {
    const m2 = new Set([...met, ...b.kcs]);
    if (taught + b.min + setFor(m2) > cap + 1e-9) break;
    taught += b.min; beats.push(b); b.kcs.forEach((k) => met.add(k));
  }
  let exit = false;
  if (beats.length === rem.beats.length && rem.exit && taught + rem.exit + setFor(met) <= cap + 1e-9) { taught += rem.exit; exit = true; }
  if (!rem.exit && beats.length === rem.beats.length) exit = true;
  let partial = null;
  if (!beats.length && rem.beats.length && allowPartial && cap > 0) { partial = { beat: rem.beats[0].id, min: Math.min(cap, rem.beats[0].min) }; taught = partial.min; }
  const complete = beats.length === rem.beats.length && exit;
  const setKcs = [...met].filter((k) => !covered.has(k));
  return { beats: beats.map((b) => b.id), taught, exit, partial, complete, setKcs: partial ? [] : setKcs, setMin: partial ? 0 : setFor(met), remainder: rem.min - taught };
}

export function nextTopics(model, E) {
  return model.order.filter((id) => {
    if (!model.route.has(id)) return false;
    const tp = E.topics[id];
    if (tp?.claim && tp.claim.audit !== 'unclaimed') return false;
    return !(tp && (tp.lessonDay != null || tp.beats.size));
  });
}

function unfinishedLessons(model, E) {
  return model.order.filter((id) => {
    const tp = E.topics[id], info = model.info[id];
    return tp && info && (tp.lessonDay != null || tp.beats.size) && tp.studiedDay == null && info.beats.length;
  });
}

function owedSets(model, E, day, stock) {
  const out = [];
  for (const id of model.order) {
    const tp = E.topics[id], info = model.info[id];
    if (!tp || !info || tp.practicedDay != null) continue;
    // with the unseen questions used up, a lesson already practised once still gets sets: earlier questions come back
    if (stock && stock(id) === 0 && !tp.setDays.length) continue;
    const met = new Set(info.beats.filter((b) => tp.beats.has(b.id)).flatMap((b) => b.kcs));
    const fresh = [...met].filter((k) => !tp.setKcs.has(k));
    const openSet = Object.values(E.sets).find((s) => s.status === 'open' && s.manifest.scope.topics.some((x) => x.id === id));
    if (openSet) { out.push({ id, kcs: openSet.manifest.scope.topics.find((x) => x.id === id).kcs, min: openSet.manifest.minutes, open: openSet.manifest.id, why: 'finish the open set' }); continue; }
    if (fresh.length && tp.studiedDay != null) out.push({ id, kcs: fresh, min: tp.setKcs.size ? later(fresh.length) : firstSetMin(fresh.length), why: 'set on the KCs taught yesterday' });
    else if (fresh.length && tp.lessonDay != null && tp.lessonDay < day) out.push({ id, kcs: fresh, min: tp.setKcs.size ? later(fresh.length) : firstSetMin(fresh.length), why: 'set on the KCs met so far' });
    else if (!fresh.length && tp.studiedDay != null && tp.setDays.length && !tp.setDays.includes(day) && !practicedParts(tp, info).b) out.push({ id, kcs: info.kcs, min: later(info.n), why: isStuck(tp) ? 'stuck: another set before its retest' : 'not Practiced yet: one more set' });
  }
  return out;
}

export function planDay({ model, E, day, D_day, admission, reviewMore = 0, extra = [], today = {}, stock = null, codeFor = null, writtenFor = null }) {
  D_day ??= E.days[day]?.budget ?? model.budget.D;
  const B = model.budget;
  const R = B.R;
  const R_day = rDay(R, D_day);
  const debrief = debriefMin(D_day);
  const P = repairCap(D_day);
  const S = setCap(model.setShare, D_day);
  const h = handsOnFloor(E, day, D_day);
  const K = kFor(admission, D_day, R);
  const Kweek = kFor(admission, B.D, R) * B.study.size;
  const items = [];
  const notes = [];
  let b = D_day - (today.spent || 0);
  const reserve = (it) => { b = round1(b - it.min); items.push(it); return it; };

  if (!E.days[day]?.closed) reserve({ kind: 'debrief', ref: 'debrief', min: debrief, why: D_day <= 30 ? 'closes the day (2 min at D ≤ 30)' : 'closes the day' });

  const ob = obligations(model, E, day, { extra });
  const held = ob.held;
  const laterIds = Object.keys(E.later || {}).filter((id) => E.later[id] < day);
  for (const o of ob.list.filter((x) => laterIds.includes(x.id) && x.indivisible)) {
    const pm = partMinutes(o.entries, model.info);
    if (pm <= b) { reserve({ kind: 'paper', ref: o.id, ob: o, part: o.entries, min: pm, short: true, why: `${paperLabel(o.kind)} reserved after [Later]: it needs ${pm} min in one go` }); o.placed = true; }
  }

  // only this course's tests: another course's result waits in that course
  const carried = analysisDue(E, day).filter((a) => a.doneDay < day && !(E.papers[a.attempt]?.manifest.topics || []).every((t) => !model.info[t.id]) || !E.papers[a.attempt]?.manifest.topics.length);
  for (const a of carried) { const m = Math.min(a.minutes, b); if (m > 0) reserve({ kind: 'analysis', ref: a.attempt, min: m, of: a.minutes, why: `analysis of yesterday's ${paperLabel(a.kind)}${m < a.minutes ? ` (${m} of ${a.minutes} min; the rest tomorrow)` : ''}` }); }

  const halfway = halfwayDue(model, E, day);
  for (const hw of halfway) if (b >= HALFWAY_MIN) reserve({ kind: 'halfway', ref: hw.unit, topics: hw.topics, min: HALFWAY_MIN, why: `topics ${hw.topics.map((x) => label(model, x)).join(', ')} are Practiced: formative check, never blocks` });

  const wb = welcomeBack(E, day);
  const reviewedToday = new Set(Object.entries(E.kcs).filter(([, k]) => k.probed === day).map(([kc]) => kc));
  const reviewsDoneMin = today.reviewMin || 0;
  const capR = Math.max(0, R_day - reviewsDoneMin);

  let paper = null, shortPaper = null, reviews = null;
  const longToday = (today.longPaper || 0) > 0;
  const shortOb = (o) => o.short || o.kind === 'lab-check';
  const candidates = ob.list.filter((o) => !o.placed && !o.blockedToday).sort((a, c) => a.priority - c.priority || shortOb(a) - shortOb(c) || a.since - c.since);
  const rejected = [];
  let testOffers = 0;
  for (const o of candidates) {
    if (wb && testOffers >= 1) { rejected.push({ o, why: 'welcome-back: one test offer' }); continue; }
    const pmAll = partMinutes(o.entries, model.info);
    const isShort = pmAll <= 20 && (o.short || o.kind === 'lab-check');
    if (isShort ? shortPaper : (paper || longToday)) continue;
    if (o.cls === 'room') {
      const waited = day - o.since;
      const empty = B.s * m14(model, day, D_day);
      const tr = testShare(E, day, D_day);
      const fits = tr.test + pmAll + analysisMinutes(pmAll) <= B.s * tr.denom + 1e-9;
      if (!fits && waited < 14 && pmAll + analysisMinutes(pmAll) <= empty) { rejected.push({ o, why: `waits for the test budget (${Math.round(tr.test)} + ${pmAll + analysisMinutes(pmAll)} > ${Math.round(B.s * tr.denom)}), day ${waited + 1} of ≤ 14` }); continue; }
      if (!fits) o.proofPath = true;
    }
    let partEntries = o.entries;
    let fit = null;
    for (let i = 0; i < 6; i++) {
      const exempt = kcsOfEntries(partEntries);
      const due = dueReviews(model, E, day, { exempt, held });
      const rv = fitReviews(due, Math.min(capR, b - (shortPaper?.min || 0)));
      const rev = REVISION_KINDS.has(o.kind) && !o.attempt ? revisionMin(D_day) : 0;
      const M = Math.min(60, b - rv.min - rev);
      const part = sizePart(o.entries, model.info, M);
      if (!part.length || (o.indivisible && part.length < o.entries.length)) { fit = null; break; }
      fit = { part, rv, rev, M, exempt };
      if (part.length === partEntries.length) break;
      partEntries = part;
    }
    testOffers++;
    if (!fit) { rejected.push({ o, why: o.indivisible ? `${paperLabel(o.kind)} needs ${pmAll} min in one go` : 'no whole topic contract fits today' }); continue; }
    const pm = partMinutes(fit.part, model.info);
    const completes = fit.part.length === o.entries.length;
    if (!completes && !o.indivisible && Math.ceil(pmAll / Math.max(1, pm)) >= 3) notes.push({ kind: 'longer-day', ref: o.id, minutes: pmAll + debrief + fit.rv.min + fit.rev, split: true, text: `This needs a longer day (${pmAll + debrief + fit.rv.min + fit.rev} min) to sit the ${paperLabel(o.kind)} in one go; at today's budget it takes ≥ 3 parts: [Make today ${pmAll + debrief + fit.rv.min + fit.rev}] [Later]` });
    const am = completes ? analysisMinutes(o.attempt ? pm + (o.sat || 0) : pm) : 0;
    const it = { kind: 'paper', ref: o.id, ob: o, part: fit.part, min: pm, short: isShort, revision: fit.rev, why: `${o.why}${o.proofPath ? ' · waited 14 days: runs as proof path' : ''}${fit.part.length < o.entries.length ? ` · part of whole topic contracts ≤ ${fit.M} min` : ''}` };
    if (isShort) { shortPaper = it; } else { paper = it; reviews = fit.rv; }
    if (fit.rev) reserve({ kind: 'revision', ref: o.id, min: fit.rev, why: 'revision sheet: recap cards and your notes for the covered topics' });
    reserve(it);
    if (am) {
      if (b - am >= 0 && b - am >= (isShort ? 0 : 0)) reserve({ kind: 'analysis', ref: o.id, min: am, pending: true, why: 'right after the paper: review pass, causes, ≤ 3 actions' });
      else notes.push({ kind: 'analysis-tomorrow', text: `analysis of the ${paperLabel(o.kind)} (${am} min) is the first item tomorrow` });
    }
  }
  const exempt = new Set([...(paper ? kcsOfEntries(paper.part) : []), ...(shortPaper ? kcsOfEntries(shortPaper.part) : [])]);
  const due = dueReviews(model, E, day, { exempt, held });
  const extraReview = reviewMore > 0 ? (E.days[day]?.reviewMore || []).reduce((a, x) => a + x.minutes, 0) : 0;
  const rv = fitReviews(due, Math.min(capR + extraReview, b));
  if (rv.take.length) {
    const topics = [...new Set(rv.take.map((k) => k.topic))];
    items.splice(1, 0, { kind: 'review', ref: 'reviews', topics, kcs: rv.take.map((k) => k.kc), min: rv.min, why: `${topics.length} due topic${topics.length > 1 ? 's' : ''} · ${rv.take.length} KC${rv.take.length > 1 ? 's' : ''}${wb ? ' · welcome back: one easy review first' : ''}` });
    b = round1(b - rv.min);
  }
  const deferred = rv.defer;
  for (const r of rejected) notes.push({ kind: 'test-waits', ref: r.o.id, text: `${paperLabel(r.o.kind)}: ${r.why}` });

  const repairs = E.actions.filter((a) => a.status === 'accepted' && a.minutes).sort((a, b) => a.day - b.day);
  let repairMin = 0;
  for (const a of repairs) {
    const m = Math.min(a.minutes, P - repairMin, Math.floor(b));
    if (m < Math.min(a.minutes, 5)) continue;
    repairMin += m;
    reserve({ kind: 'repair', ref: `${a.attempt}#${a.index}`, action: a, min: m, why: m < a.minutes ? `${a.reason} (cut to ${m} min: repairs ≤ P = ${P} today)` : a.reason });
  }

  const admittedToday = [...(today.admitted || [])];
  const taughtToday = [];
  for (const id of unfinishedLessons(model, E)) {
    if (b <= 0) break;
    const sl = sliceLesson(model.info[id], E.topics[id], b, { allowPartial: true, withSet: false });
    if (!sl.taught) continue;
    reserve({ kind: 'learn', ref: id, topic: id, min: sl.taught, beats: sl.beats, exit: sl.exit, partial: sl.partial, continued: true, why: `continue ${label(model, id)}: ${sl.complete ? 'the rest of the lesson' : 'the next beats'}` });
    taughtToday.push({ id, kcs: sl.setKcs });
  }
  for (const id of model.order) {
    const tp = E.topics[id], info = model.info[id];
    if (!tp || !info || tp.practicedDay != null || tp.studiedDay == null) continue;
    const pp = practicedParts(tp, info);
    if (!pp.a && info.exitSlots && b >= info.exitMin) reserve({ kind: 'learn', ref: id, topic: id, min: info.exitMin, beats: [], exit: true, retryExit: true, continued: true, why: `finish the exit ticket of ${label(model, id)}` });
    if (pp.a && pp.b && !pp.c && b >= CODE_PRACTICE_MIN) reserve({ kind: 'lab-practice', ref: id, topic: id, min: CODE_PRACTICE_MIN, why: `${label(model, id)} needs its practice code item passed to be Practiced (code mode)` });
  }
  // code tasks and a written answer come on top of a set's questions (S caps the questions), and the plan counts their
  // minutes as the set will; the set takes one written answer, whatever the number of topics
  let wrote = false;
  const extraOn = (id, kcs, base) => {
    const task = !wrote && writtenFor?.(id, kcs);
    const write = task ? writtenMinutes(task) : 0;
    const code = codeFor ? fitCode([codeFor(id, kcs)], base + write, S) : 0;
    return { code, write, sum: code + write };
  };
  // a set waits for a day with room for these, unless no day this long could ever hold it
  const waits = (id, kcs, min, left) => { const need = min + extraOn(id, kcs, min).sum; return need > left && need <= D_day - debrief; };
  const setWork = [];
  let owedSum = 0;
  const addSet = (s, base, x) => {
    setWork.push({ ...s, min: base + x.sum, code: x.code, write: x.write });
    if (x.write) wrote = true;
    return base + x.sum;
  };
  const NONE = { code: 0, write: 0, sum: 0 };
  for (const t of taughtToday) {
    const tp = E.topics[t.id];
    if (!t.kcs.length || (stock && stock(t.id) === 0)) continue;
    const min = tp?.setKcs?.size ? later(t.kcs.length) : firstSetMin(t.kcs.length);
    if (owedSum + min > b || waits(t.id, t.kcs, min, b - owedSum) || 5 * (setWork.length + 1) > S) continue;
    owedSum += addSet({ id: t.id, kcs: t.kcs, why: 'what this sitting taught' }, min, extraOn(t.id, t.kcs, min));
  }
  for (const s of owedSets(model, E, day, stock)) {
    if (setWork.some((x) => x.id === s.id) || owedSum + s.min > b || (!s.open && waits(s.id, s.kcs, s.min, b - owedSum)) || 5 * (setWork.length + 1) > S) continue;
    owedSum += addSet(s, s.min, s.open ? NONE : extraOn(s.id, s.kcs, s.min));
  }

  let binding = 'time';
  let open = true;
  const closeWhy = [];
  if (deferred.length) { open = false; closeWhy.push('a review was deferred today (Review more clears it)'); binding = 'closed'; }
  if (wb) { open = false; closeWhy.push('welcome back: no new topic until a day ends with nothing deferred'); binding = 'closed'; }
  let microOnly = false;
  if (paper && !paper.short) {
    const left = b - h;
    if (left < 12) { open = false; closeWhy.push(`long-paper day: ${Math.max(0, Math.round(left))} min left after the paper, its analysis and h`); binding = 'closed'; }
    else if (left < 30) microOnly = true;
  }
  const stockedNext = nextTopics(model, E);
  if (!stockedNext.length) { open = false; binding = 'closed'; closeWhy.push('every route topic is admitted'); }
  else if (!model.info[stockedNext[0]].stocked) { open = false; binding = 'closed'; closeWhy.push(`${label(model, stockedNext[0])} is not stocked yet: queued until your agent is connected`); }

  const newItems = [];
  let kcsToday = today.admittedKcs || 0;
  const weekKcs = weekAdmittedKcs(model, E, day) + kcsToday;
  let setSum = setWork.reduce((a, s) => a + s.min, 0);
  let taughtSum = 0;
  const admittedKcs = [];
  let guardNote = null;
  if (open) {
    const studyAnyway = new Set(E.overrides.filter((o) => o.op === 'study-anyway').map((o) => o.topic));
    for (const id of stockedNext) {
      const info = model.info[id];
      if (!info.stocked) { binding = 'closed'; notes.push({ kind: 'queued', text: `${label(model, id)} is queued: not stocked yet` }); break; }
      if (microOnly && info.size !== 'micro') { binding = 'time'; break; }
      const first = admittedToday.length === 0 && newItems.length === 0;
      const room = b - h - taughtSum - setSum;
      const debt = debtBlocked(model, E, id, [...admittedToday, ...newItems.map((x) => x.topic)]);
      if (debt && !studyAnyway.has(id)) { binding = 'closed'; notes.push({ kind: 'debt', text: debt.text, unit: debt.unit, topic: id }); break; }
      const g = guardCheck(model, E, day, D_day, id, { obls: ob.list, admittedToday: [...admittedToday, ...newItems.map((x) => x.topic)], todayTest: (paper?.min || 0) + (shortPaper?.min || 0) });
      if (!g.ok) { binding = 'guard'; guardNote = g.text; notes.push({ kind: 'guard', text: g.text }); break; }
      const fc = reviewForecast(model, E, day, { reviewedToday: new Set([...reviewedToday, ...rv.take.map((k) => k.kc)]), deferredToday: new Set(deferred.map((k) => k.kc)), held, admittedKcs: [...admittedKcs, ...info.kcs.map(() => ({ mode: info.mode }))] });
      const peak = forecastPeak(fc);
      if (peak > R + 1e-9) { binding = 'forecast'; notes.push({ kind: 'forecast', text: `${label(model, id)} would push reviews to ${round1(peak)} min on a day in the next 14 (allowance ${R})` }); break; }
      const first1 = extraOn(id, info.kcs, firstSetMin(info.n));
      const full = info.est_min + firstSetMin(info.n) + first1.sum;
      const sCap = Math.max(0, S - setSum);
      if (first && room >= 10 && (full > room || kcsToday + info.n > K || weekKcs + info.n > Kweek)) {
        const sl = sliceLesson(info, E.topics[id], room - first1.sum, { allowPartial: true, withSet: true });
        newItems.push({ kind: 'learn', ref: id, topic: id, min: sl.taught, beats: sl.beats, exit: sl.exit, partial: sl.partial, firstTopic: true, why: `first topic today${full > room ? `: ${sl.complete ? 'all of it' : 'beats in order'} up to ${Math.round(room)} min less a set${sl.complete ? '' : '; the rest continues next study day'}` : ''}${kcsToday + info.n > K ? ` (ceiling waived: ${info.n} > ${K - kcsToday} KCs left)` : ''}${g.floor ? ` · ${g.text}` : g.check ? ` · ${g.text}` : ''}` });
        taughtSum += sl.taught;
        if (sl.setKcs.length) setSum += addSet({ id, kcs: sl.setKcs, why: 'what this sitting taught' }, sl.setMin, extraOn(id, sl.setKcs, sl.setMin));
        kcsToday += info.n; admittedKcs.push(...info.kcs.map(() => ({ mode: info.mode })));
        binding = g.floor ? 'guard-floor' : 'first-topic';
        if (!sl.complete) break;
        continue;
      }
      if (kcsToday + info.n > K) { binding = 'ceiling'; notes.push({ kind: 'ceiling', text: `${label(model, id)}: ${kcsToday} + ${info.n} KCs > K = ${K}` }); break; }
      if (weekKcs + info.n > Kweek) { binding = 'ceiling'; notes.push({ kind: 'ceiling', text: `this week ${weekKcs} + ${info.n} KCs > ${Kweek}` }); break; }
      if (taughtSum + info.est_min + setSum + firstSetMin(info.n) + first1.sum > b - h + 1e-9) { binding = 'time'; if (!first) notes.push({ kind: 'time', text: `${label(model, id)} needs ${info.est_min} + ${firstSetMin(info.n)} min; ${Math.max(0, Math.round(b - h - taughtSum - setSum))} left before the hands-on floor` }); break; }
      if (5 * (setWork.length + 1) > S) { binding = 'time'; notes.push({ kind: 'time', text: `the day's sets would pass S = ${S} even cut to 3 items a topic` }); break; }
      newItems.push({ kind: 'learn', ref: id, topic: id, min: info.est_min, beats: info.beats.map((x) => x.id), exit: true, why: whyNew(model, E, id, g, admittedToday.length + newItems.length) });
      taughtSum += info.est_min;
      setSum += addSet({ id, kcs: info.kcs, why: 'first set: ≤ 50% of its pre-built stock' }, firstSetMin(info.n), first1);
      kcsToday += info.n;
      admittedKcs.push(...info.kcs.map(() => ({ mode: info.mode })));
      if (g.floor) binding = 'guard-floor';
      if (microOnly) break;
    }
  } else if (closeWhy.length) notes.push({ kind: 'closed', text: `New topics closed: ${closeWhy.join('; ')}` });
  for (const it of newItems) reserve(it);
  const codeSum = setWork.reduce((a, s) => a + (s.code || 0), 0);
  const writeSum = setWork.reduce((a, s) => a + (s.write || 0), 0);
  const onTop = codeSum + writeSum;
  if (setSum - onTop > S) {
    const scale = S / (setSum - onTop);
    for (const s of setWork) { const extra = (s.code || 0) + (s.write || 0); const base = s.min - extra; s.min = Math.max(Math.min(base, 5), Math.floor(base * scale)) + extra; }
    setSum = setWork.reduce((a, s) => a + s.min, 0);
  }
  if (setWork.length) {
    reserve({ kind: 'set', ref: 'set', topics: setWork.map((s) => ({ id: s.id, kcs: s.kcs, min: s.min, open: s.open, why: s.why })), min: setSum, why: setWork.length === 1 && setWork[0].open ? 'finish the open Session Set' : `Session Set on what you studied${setSum - onTop >= S ? ` (≤ S = ${S})` : ''}${codeSum ? `, ${codeSum} min of it writing code` : ''}${writeSum ? `, ${writeSum} min writing an answer` : ''}` });
  }

  const unplanned = b;
  if (deferred.length && unplanned >= 10) notes.push({ kind: 'review-more', n: deferred.length, minutes: Math.min(round1(deferred.reduce((a, k) => a + k.min, 0)), unplanned), text: `Review ${deferred.length} more (~${Math.ceil(Math.min(deferred.reduce((a, k) => a + k.min, 0), unplanned))} min) to reopen new topics` });
  const handsOn = Math.floor(b);
  if (handsOn >= 5 && model.practice !== 'none') reserve({ kind: 'hands-on', ref: handsOnRef(model, E, day), min: handsOn, why: h > 0 ? `hands-on floor ${Math.min(h, handsOn)}${handsOn > h ? ` + ${handsOn - h} spare` : ''}: the unit's Lab first, then Field and Interview` : 'spare minutes: Lab, Field, Interview or Forge' });

  const order = { review: 0, revision: 1, paper: 2, analysis: 3, repair: 5, learn: 6, set: 7, halfway: 7.5, 'lab-practice': 8, 'hands-on': 8.5, debrief: 9 };
  const sorted = items.map((x, i) => ({ x, i })).sort((a, c) => order[a.x.kind] - order[c.x.kind] || a.i - c.i).map((y) => y.x);
  const total = round1(sorted.reduce((a, x) => a + x.min, 0));
  const deferMin = round1(deferred.reduce((a, k) => a + k.min, 0));
  const offer = longerDayOffer(model, E, day, ob.list, rejected);
  if (offer) notes.push(offer);
  return {
    day, D_day, R, R_day, s: B.s, h, K, Kweek, S, P, debrief, items: sorted, total, deferred: deferred.map((k) => k.kc), deferredMin: deferMin,
    admitted: newItems.map((x) => x.topic), binding: newItems.length ? binding : (open ? binding : 'closed'), open, notes, held: [...held.entries()].map(([kc, v]) => ({ kc, ...v })),
    welcomeBack: wb, guard: guardNote, obligations: ob.list.map((o) => ({ id: o.id, kind: o.kind, cls: o.cls, priority: o.priority, dueDay: o.dueDay })), pending: ob.notes,
  };
}

function longerDayOffer(model, E, day, list, rejected) {
  for (const r of rejected) {
    const o = r.o;
    if (!o.indivisible || E.later?.[o.id] != null) continue;
    const missed = Object.values(E.days).filter((d) => d.day >= o.since && d.day < day && d.plan && !d.plan.items.some((x) => x.ref === o.id)).length;
    if (missed >= 3) { const need = partMinutes(o.entries, model.info); return { kind: 'longer-day', ref: o.id, minutes: need + 2 + 13, need, text: `This needs a longer day (${need} min): [Make today ${need + 2 + 13}] [Later]` }; }
  }
  return null;
}

function weekAdmittedKcs(model, E, day) {
  const ws = weekStart(day);
  let n = 0;
  for (const id of model.order) { const tp = E.topics[id]; if (tp?.lessonDay != null && tp.lessonDay >= ws && tp.lessonDay < day) n += model.info[id]?.n || 0; }
  return n;
}

function handsOnRef(model, E, day) {
  const opened = model.unitOrder.filter((u) => model.units[u].topics.some((id) => E.topics[id]?.lessonDay != null));
  return opened.length ? opened[opened.length - 1] : model.unitOrder[0];
}

export const label = (model, id) => `${model.info[id]?.label || ''}${model.info[id]?.label ? ' ' : ''}${model.info[id]?.title || id}`;

function whyNew(model, E, id, g, k) {
  const info = model.info[id];
  const tier = info.tier === 'must' ? 'next must topic' : `next ${info.tier} topic`;
  const prev = model.order[model.order.indexOf(id) - 1];
  const prevTp = prev && E.topics[prev];
  const bits = [tier];
  if (prevTp?.practicedDay != null) bits.push(`${model.info[prev]?.label || prev} Practiced`);
  if (g.floor) bits.push(g.text);
  else if (!g.opened && g.check) bits.push(`unit opens: ${g.text}`);
  return bits.join('; ');
}

export function sittings(plan, chips) {
  const out = [];
  const setTopics = new Map((plan.items.find((x) => x.kind === 'set')?.topics || []).map((t) => [t.id, t]));
  const queue = plan.items.filter((x) => x.kind !== 'debrief' && x.kind !== 'set').map((x) => ({ ...x }));
  const debrief = plan.items.find((x) => x.kind === 'debrief');
  const SLICE = new Set(['hands-on']);
  let i = 0;
  chips.forEach((T, si) => {
    const s = { T, items: [] };
    let used = 0;
    const last = si === chips.length - 1;
    const room = () => T - used - (last && debrief ? debrief.min : 0);
    while (i < queue.length) {
      const it = queue[i];
      const st = it.kind === 'learn' ? setTopics.get(it.topic) : null;
      const need = it.min + (st ? st.min : 0);
      if (need <= room() + 1e-9) {
        s.items.push(it); used += it.min; i++;
        if (st) { s.set ||= { kind: 'set', ref: 'set', topics: [], min: 0, why: 'what this sitting taught' }; s.set.topics.push(st); s.set.min += st.min; used += st.min; setTopics.delete(it.topic); }
        continue;
      }
      if (SLICE.has(it.kind) && room() >= 5) { const part = Math.floor(room()); s.items.push({ ...it, min: part }); it.min -= part; used += part; }
      break;
    }
    if (s.set) s.items.push(s.set);
    out.push(s);
  });
  const rest = [...setTopics.values()];
  const tail = out[out.length - 1];
  if (i < queue.length) tail.items.push(...queue.slice(i));
  if (rest.length) tail.items.push({ kind: 'set', ref: 'set', topics: rest, min: rest.reduce((a, t) => a + t.min, 0), why: 'Session Set' });
  if (debrief) tail.items.push(debrief);
  return out;
}

export function keepGoing(plan, doneRefs) {
  const left = plan.items.filter((x) => !doneRefs.has(`${x.kind}:${x.ref}`) && x.kind !== 'debrief');
  if (!left.length) return null;
  const learn = left.find((x) => x.kind === 'learn');
  if (learn) {
    const st = plan.items.find((x) => x.kind === 'set')?.topics.find((t) => t.id === learn.topic);
    return { kind: 'learn', topic: learn.topic, min: learn.min, setMin: st?.min || 0, items: [learn, ...(st ? [{ kind: 'set', topics: [st], min: st.min }] : [])] };
  }
  return { kind: left[0].kind, min: left[0].min, items: [left[0]] };
}

export function paceLine(D, R, s, K = PRE_GATE_K, h = Math.ceil(0.10 * D)) {
  const avail = D - 3 - h;
  const m1 = Math.max(0, Math.min(avail / (35.2 + 15.3 + 6.45), (s * D) / 15.3, R / 6.45, K / 2.35) - (D <= 60 ? 0.1 : 0));
  const time4 = avail / (35.2 + 27 + 12.9);
  const caps = { time: time4, tests: (s * D) / 27, reviews: R / 12.9, ceiling: K / 2.35 };
  const binds = Object.entries(caps).sort((a, b) => a[1] - b[1])[0];
  const m4 = Math.max(0, binds[1] - (D <= 60 ? 0.05 : 0));
  return { month1: Math.round(m1 * 10) / 10, sustained: Math.round(m4 * 10) / 10, binds: binds[0], h, reviews: Math.round(12.9 * m4), estimate: true };
}
