import { review as fsrsReview, retrievability, spacingBonus, Rating } from './fsrs.js';
import { dayIndex } from './cal.js';
import { freshLadder, ladderStep } from './ladder.js';

export const RULES = 'adhy-core@1';
// The rule a practice set was made under, carried by its manifest: see practicedParts.
export const DONE_RULE = 'done@2';
export const CLOSED_TYPES = new Set(['study.encounter', 'study.claim', 'plan.day', 'plan.sitting', 'keep_going', 'review.more', 'hold', 'budget.change', 'set.frozen', 'set.submitted', 'paper.created', 'paper.started', 'paper.submitted', 'paper.flag', 'review.pass', 'analysis.confirm', 'ladder.move', 'plan.diff', 'override', 'placement.result', 'claim.audit', 'bank.attempt', 'job.state', 'worker.state', 'migration.applied']);
export const NEW_KC_CAP = 12;
const EXIT_MIN = { micro: 2, standard: 3, big: 4 };
const FIRST_SET_C = { 1: 3, 2: 5, 3: 6, 4: 7 };
export const firstSetItems = (nKc) => FIRST_SET_C[Math.min(4, Math.max(1, nKc))];
export const setMinutes = (c) => Math.ceil(1.5 * c);

// What a lesson's own problem list can ask: how many practice questions and code tasks it has, the ideas they cover,
// whether any is above the first level, and the ideas a quick recall can ask about. Known only where the app has the
// items; without it (null) nothing below is assumed about them.
export function stockOf(items = []) {
  const set = items.filter((x) => x.use === 'set' && x.class !== 'judged');
  const review = items.filter((x) => (x.use === 'set' || x.use === 'exit') && !['judged', 'code', 'parts'].includes(x.class));
  return { set: set.length, code: set.filter((x) => x.class === 'code').length, hard: set.some((x) => x.level >= 2), kcs: [...new Set(set.flatMap((x) => x.kcs))], review: [...new Set(review.flatMap((x) => x.kcs))] };
}

export function topicInfo(t, extra = {}) {
  const beats = (t.parts || []).flatMap((p) => p.beats.map((b) => ({ id: b.id, part: p.id, kcs: b.kcs, min: b.est_minutes })));
  const beatMin = beats.reduce((a, b) => a + b.min, 0);
  return {
    id: t.id, title: t.title, n: t.kcs.length, kcs: t.kcs.map((k) => k.id), mode: t.mode || t.mode_hint, size: t.size, est_min: t.est_min,
    exitSlots: (t.exit_ticket || []).length, exitMin: beats.length ? Math.max(0, t.est_min - beatMin) : EXIT_MIN[t.size], beats,
    parts: (t.parts || []).map((p) => p.id), status: t.status || 'stub', confusable: t.confusable_with || [], requires: t.requires || [], exit: t.exit_ticket || [],
    version: t.version || 1, kcStatements: t.kcs.map((k) => k.statement), unitTest: t.unit_test || null, ...extra,
  };
}

// Exit-ticket slots (1-based) whose item is not auto-graded: an open answer (class "judged") the learner compares with the
// model answer. They are practice, never scored, and never gate the pass (app batch 5, item 10).
export const isOpenItem = (item) => item?.class === 'judged';
export const exitOpenSlots = (t, items = []) => (t.exit_ticket || []).map((id, i) => (isOpenItem(items.find((x) => x.id === id)) ? i + 1 : 0)).filter(Boolean);
// How many exit slots must be right for the pass: the auto-graded ones. An exit ticket that is all open items passes once attempted.
export const exitNeeded = (info) => Math.max(0, (info.exitSlots || 0) - (info.exitOpen || []).length);
export const exitCorrect = (tp) => Object.values(tp.exitSlots).filter((x) => x.correct && !x.open).length;
export const exitPassed = (tp, info) => !!info.exitSlots && exitCorrect(tp) >= exitNeeded(info) && (exitNeeded(info) > 0 || tp.exitAttempted);

// Does the lesson end its unit in something the learner writes (the content's "unit_test"; without it, a code-mode
// lesson)? Whether there is a task to serve is for the paper to find out.
export const writes = (info) => (info.unitTest ? info.unitTest === 'write' : info.mode === 'code');
// The papers of the new rule: a few questions and then the writing, scored apart (topicResult).
export const isUnitPaper2 = (p) => /^(unit-test|retest)@2$/.test(p?.blueprint || '');

export const contractShape = (info) => (info.mode === 'quiz' ? { mcq: 2 * info.n, predict: 0 } : { mcq: 0, predict: info.n + 1 });
export const contractSize = (info) => { const c = contractShape(info); return c.mcq + c.predict; };
export const conceptLabel = (info) => (info.mode === 'quiz' ? 'concept' : 'prediction');
export const XP = {
  quizSlot: (cls) => (cls === 'predict' ? 5 : 4),
  firstPass: (info) => (info.mode === 'code' ? 60 : info.mode === 'prediction' ? 5 * (info.n + 1) : Math.round(3.75 * (info.n + 1))),
  proof: (info) => (info.mode === 'quiz' ? Math.round(7 * 1.5 * info.n) : 7 * (info.n + 1)),
  proofCode: (info) => 7 * (12 + info.n),
  conceptEst: (info) => (info.mode === 'quiz' ? 1.5 * info.n : info.n + 1),
  retained: (info, I) => Math.round(5 * XP.conceptEst(info) * spacingBonus(I)) + 2 * XP.conceptEst(info),
  retainedCode: (I) => Math.round(60 * spacingBonus(I)) + 24,
  // the biggest single reward in the app: the learner made something on their own
  project: 300,
  review: (cls, I) => Math.round(5 * (cls === 'predict' ? 1.0 : 0.75) * spacingBonus(I)),
};

export function ratingFor(g) {
  if (!g.correct || g.revealed) return Rating.Again;
  if (!g.first || g.assisted || (g.hints || 0) > 0 || g.confidence === 'guess') return Rating.Hard;
  return g.confidence === 'sure' ? Rating.Easy : Rating.Good;
}

const PRACTICE = new Set(['exit', 'set', 'halfway', 'forge', 'extra', 'lab']);
const SET_CTX = new Set(['set']);

function newTopic(id) {
  return {
    id, beats: new Set(), parts: new Set(), lessonDay: null, studiedDay: null, exitSlots: {}, exitPassedDay: null, exitAttempted: false,
    setFirst: [], missed: {}, setKcs: new Set(), setsBeforePracticed: 0, setDays: [], practicedDay: null, practicedAssisted: false, codePracticeDay: null,
    proof: { concept: null, code: null }, labPassedDay: null, retained: { concept: null, code: null }, fullProofDay: null, firstProofDay: null,
    failed: [], lastFailDay: null, claim: null, ladder: freshLadder(), redeemable: new Set(), seenItems: new Set(), retainedFails: [],
  };
}

export function emptyEvidence() {
  return {
    written: {}, topics: {}, kcs: {}, items: {}, exposure: new Set(), sets: {}, papers: {}, days: {}, xp: 0, ledger: [], paid: new Set(), milestones: [],
    external: {}, overrides: [], actions: [], holds: [], later: {}, flags: [], mended: new Set(), newKcsByDay: {}, reviewsByDay: {}, lastDay: null, pending: new Map(), cardsT: {},
  };
}

export function foldEvidence(events, info, { paid = new Set(), extraPaid } = {}) {
  const E = emptyEvidence();
  for (const k of paid) E.paid.add(k);
  for (const ev of events) applyEvent(E, ev, info);
  flushRatings(E, Infinity);
  finalize(E, info);
  return E;
}

const evDay = (ev) => (ev.di != null ? ev.di : dayIndex(ev.ts ?? ev.t));
const T = (E, id) => (E.topics[id] ||= newTopic(id));
const D = (E, day) => (E.days[day] ||= { day, studied: false, studiedMin: 0, testMin: 0, handsOnMin: 0, D_day: null, plan: null, plans: 0, sittings: [], keepGoing: [], reviewMore: [], budget: null, closed: false, deferredMin: 0, admittedKcs: 0, reviewMin: 0 });

function pay(E, key, amount, label, ev, kind, topic) {
  if (E.paid.has(key)) return 0;
  E.paid.add(key);
  if (amount <= 0) return 0;
  E.xp += amount;
  E.ledger.push({ key, xp: amount, label, t: ev.ts ?? ev.t, kind, topic });
  return amount;
}

function milestone(E, id, label, ev) {
  if (E.milestones.some((m) => m.id === id)) return;
  E.milestones.push({ id, label, t: ev.ts ?? ev.t });
}

function rate(E, kc, g, t, day) {
  const key = `${day}|${kc}`;
  const cur = E.pending.get(key);
  if (!cur || g < cur.g) E.pending.set(key, { kc, day, g, t: cur ? Math.min(cur.t, t) : t });
}

export function flushRatings(E, beforeDay) {
  const due = [...E.pending.values()].filter((p) => p.day < beforeDay).sort((a, b) => a.day - b.day || a.t - b.t || (a.kc < b.kc ? -1 : 1));
  for (const p of due) {
    const k = (E.kcs[p.kc] ||= { card: null, probed: null, rated: [] });
    k.card = fsrsReview(k.card || { state: 0, stability: 0, difficulty: 0, reps: 0, lapses: 0, scheduled_days: 0, due: null, last_review: null }, p.t, p.g);
    k.rated.push({ day: p.day, g: p.g });
    E.pending.delete(`${p.day}|${p.kc}`);
  }
}

export const cardDueDay = (card) => (card ? dayIndex(card.due) : null);
export const isDue = (E, kc, day) => { const c = E.kcs[kc]?.card; return !!c && cardDueDay(c) <= day; };

function newMaterialOk(E, info, day) {
  const set = (E.newKcsByDay[day] ||= new Set());
  if (info.kcs.every((k) => set.has(k))) return true;
  const n = info.kcs.filter((k) => !set.has(k)).length;
  if (set.size + n > NEW_KC_CAP) return false;
  for (const k of info.kcs) set.add(k);
  return true;
}

function studiedDay(E, ev, day, minutes = 0) {
  const d = D(E, day);
  d.studied = true;
  d.studiedMin += minutes;
  E.lastDay = Math.max(E.lastDay ?? day, day);
}

export function applyEvent(E, ev, info) {
  const day = evDay(ev);
  if (E.pending.size) flushRatings(E, day);
  const t = ev.ts ?? ev.t;
  switch (ev.type) {
    case 'lesson.beat': {
      const tp = T(E, ev.topic);
      tp.beats.add(ev.beat);
      tp.lessonDay ??= day;
      studiedDay(E, ev, day, ev.minutes || 0);
      break;
    }
    case 'study.encounter': {
      const tp = T(E, ev.topic);
      tp.parts.add(ev.part);
      tp.lessonDay ??= day;
      for (const b of info[ev.topic]?.beats || []) if (b.part === ev.part) tp.beats.add(b.id);
      studiedDay(E, ev, day, 0);
      checkStudied(E, tp, info[ev.topic], day);
      checkPracticed(E, tp, info[ev.topic], ev, day);
      break;
    }
    case 'lesson.slice': {
      const tp = T(E, ev.topic);
      tp.lessonDay ??= day;
      studiedDay(E, ev, day, ev.minutes || 0);
      break;
    }
    case 'revision.done': studiedDay(E, ev, day, ev.minutes || 0); (E.revisionDone ||= {})[`${day}|${ev.ref}`] = true; break;
    case 'study.claim': {
      for (const id of ev.topics) E.external[id] ??= day;
      break;
    }
    case 'placement.result': {
      if (ev.result === 'claimed') T(E, ev.topic).claim = { day, audit: null };
      break;
    }
    case 'graded': gradedEvent(E, ev, info, day, t); break;
    // A written answer the learner checked for themself: it is remembered (so the set moves on, and it can come back),
    // and nothing else. No rating, no ladder, no "Practiced".
    case 'written.checked': {
      E.written[ev.item] = { done: !!ev.done, stuck: !!ev.stuck, day };
      if (E.sets[ev.ref]) E.sets[ev.ref].answers[ev.item] = { correct: null };
      (E.lastGraded ||= {})[`${ev.ref}|${ev.item}`] = { correct: null, day };
      studiedDay(E, ev, day, 0);
      break;
    }
    case 'set.frozen': {
      const m = ev.manifest;
      // a set with no question in it was never a practice: it is not kept, so its "submitted" counts for nothing either
      // (one an earlier version saved does no harm)
      if (!m.items.length) break;
      E.sets[m.id] = { manifest: m, day, status: 'open', answers: {}, halfway: m.items.length > 0 && m.items.every((x) => x.slot === 'halfway') };
      for (const it of m.items) E.exposure.add(it.item);
      break;
    }
    case 'set.submitted': {
      const s = E.sets[ev.set];
      if (!s || s.status !== 'open') break;
      s.status = 'submitted';
      s.submittedDay = day;
      for (const sc of s.manifest.scope.topics) {
        const tp = T(E, sc.id);
        sc.kcs.forEach((k) => tp.setKcs.add(k));
        tp.setDays.push(day);
        if (!tp.practicedDay) tp.setsBeforePracticed += 1;
        // a practice finished under the earlier rule (its set carries no rule) made its lessons done: old records keep that
        if (!s.halfway && s.manifest.rule !== DONE_RULE) markPracticed(E, tp, info[sc.id], ev, day);
        else checkPracticed(E, tp, info[sc.id], ev, day);
      }
      break;
    }
    case 'paper.created': {
      E.papers[ev.attempt] = { attempt: ev.attempt, blueprint: ev.blueprint, kind: ev.blueprint.replace(/@\d+$/, '').replace(/-test$/, ''), day, manifest: ev.manifest, parts: [], graded: {}, flags: [], reviewPass: {}, causes: {}, assisted: false, status: 'open', analysisDone: false, voided: new Set(), meta: {} };
      break;
    }
    case 'paper.none': {
      (E.noPaper ||= {})[ev.obligation] = day;
      // a second try for a lesson with no task anywhere: there is nothing to write, so the reading is the proof
      if (ev.noTask && String(ev.obligation).startsWith('lab:')) { const tp = T(E, String(ev.obligation).slice(4)); if (tp.proof.concept) { tp.writeOwed = false; tp.fullProofDay ??= day; } }
      break;
    }
    case 'paper.meta': {
      const p = E.papers[ev.attempt];
      if (p) p.meta = { ...p.meta, ...ev.meta };
      break;
    }
    case 'paper.cut': {
      const p = E.papers[ev.attempt];
      if (p) p.parts[ev.part] = { topics: ev.topics, minutes: ev.minutes, items: ev.items || [], startedDay: null, submittedDay: null };
      break;
    }
    case 'paper.started': {
      const p = E.papers[ev.attempt];
      const part = p?.parts[ev.part];
      if (!part) break;
      part.startedDay ??= day;
      for (const id of part.items) E.exposure.add(id);
      break;
    }
    case 'paper.assist': {
      const p = E.papers[ev.attempt];
      if (p) p.assisted = true;
      break;
    }
    case 'paper.submitted': {
      const p = E.papers[ev.attempt];
      const part = p?.parts[ev.part];
      if (!part || part.submittedDay != null) break;
      part.submittedDay = day;
      part.answered = ev.answered; part.blanks = ev.blanks; part.sat = ev.minutes;
      if (ev.rule) p.readRule = ev.rule;
      D(E, day).testMin += part.minutes;
      studiedDay(E, ev, day, part.minutes);
      evaluatePart(E, p, part, info, ev, day);
      if (p.parts.length && p.parts.every((x) => x.submittedDay != null) && coveredAll(p)) { p.status = 'done'; p.doneDay = day; }
      break;
    }
    case 'paper.flag': {
      const p = E.papers[ev.attempt];
      if (p) p.flags.push({ item: ev.item, reason: ev.reason, note: ev.note, day });
      E.flags.push({ attempt: ev.attempt, item: ev.item, reason: ev.reason });
      break;
    }
    case 'void': {
      const p = E.papers[ev.attempt];
      if (p) p.voided.add(ev.item);
      break;
    }
    case 'review.pass': {
      const p = E.papers[ev.attempt];
      if (p) p.reviewPass[ev.item] = ev.correct;
      break;
    }
    case 'analysis.confirm': {
      const p = E.papers[ev.attempt];
      if (p) p.causes[ev.item] = ev.cause;
      break;
    }
    case 'analysis.done': {
      const p = E.papers[ev.attempt];
      if (!p || p.analysisDone) break;
      p.analysisDone = true;
      p.analysisDay = day;
      D(E, day).testMin += ev.minutes || 0;
      studiedDay(E, ev, day, ev.minutes || 0);
      (ev.actions || []).forEach((a, i) => E.actions.push({ ...a, attempt: ev.attempt, index: i, day, status: a.auto === false && !a.accepted ? 'rejected' : 'accepted' }));
      break;
    }
    case 'repair.done': {
      const a = E.actions.find((x) => x.attempt === ev.attempt && x.index === ev.index);
      if (a) { a.status = 'done'; a.doneDay = day; }
      studiedDay(E, ev, day, ev.minutes || 0);
      break;
    }
    case 'ladder.move': {
      const tp = T(E, ev.topic);
      tp.ladder = { ...tp.ladder, rung: ev.to, hits: [], misses: 0, history: [...tp.ladder.history, { from: ev.from, to: ev.to, why: ev.why }] };
      break;
    }
    case 'override': E.overrides.push({ op: ev.op, topic: ev.topic, day, why: ev.why }); break;
    case 'plan.day': {
      const d = D(E, day);
      d.plan = ev; d.plans += 1; d.D_day = ev.D_day; d.deferredMin = ev.deferred_min;
      break;
    }
    case 'plan.sitting': D(E, day).sittings.push(ev); break;
    case 'keep_going': D(E, day).keepGoing.push(ev.minutes); break;
    case 'review.more': D(E, day).reviewMore.push(ev); break;
    case 'budget.change': D(E, day).budget = ev.D_day; break;
    case 'hold': E.holds.push({ kc: ev.kc, topic: ev.topic, slot: ev.slot, day }); break;
    case 'later': E.later[ev.obligation] = day; break;
    case 'project.finish': {
      const k = `${ev.course}/${ev.unit}`;
      (E.projects ||= {})[k] = { done: true, day };
      studiedDay(E, ev, day, 0);
      pay(E, `project:${k}`, XP.project, `Project finished: ${ev.title || ev.unit}`, ev, 'project', null);
      break;
    }
    case 'project.later': {
      const k = `${ev.course}/${ev.unit}`;
      const p = (E.projects ||= {})[k];
      if (!p?.done) E.projects[k] = { later: !!ev.on };
      break;
    }
    case 'handson.done': {
      const d = D(E, day);
      d.handsOnMin += ev.minutes || 0;
      studiedDay(E, ev, day, ev.minutes || 0);
      break;
    }
    case 'day.closed': D(E, day).closed = true; break;
    case 'exercise_submit': {
      if (ev.rules !== RULES || !ev.passed) break;
      const key = `${day}|${ev.ex}`;
      if ((E.exDone ||= new Set()).has(key)) break;
      E.exDone.add(key);
      D(E, day).handsOnMin += ev.est || 0;
      studiedDay(E, ev, day, ev.est || 0);
      break;
    }
    default: break;
  }
}

function gradedEvent(E, g, info, day, t) {
  const tp = T(E, g.topic);
  const ti = info[g.topic];
  E.exposure.add(g.item);
  tp.seenItems.add(g.item);
  const it = (E.items[g.item] ||= { attempts: 0, lastDay: null, everCorrect: false });
  it.attempts += 1; it.lastDay = day; it.everCorrect ||= !!g.correct; it.solved ||= !!g.correct && !g.revealed;
  if (g.ctx !== 'paper') studiedDay(E, g, day, 0);
  for (const kc of g.kcs || []) {
    const k = (E.kcs[kc] ||= { card: null, probed: null, rated: [] });
    k.probed = day;
  }
  const ratesAll = g.ctx === 'paper' || g.ctx === 'review';
  for (const kc of g.kcs || []) {
    const card = E.kcs[kc]?.card;
    const pendingNew = !card;
    const due = card && cardDueDay(card) <= day;
    if (g.correct != null && (ratesAll || (PRACTICE.has(g.ctx) && (pendingNew || due) && !g.extra))) rate(E, kc, ratingFor(g), t, day);
    if (g.correct && due && card && (ratesAll || PRACTICE.has(g.ctx)) && !g.extra) {
      const dueDate = new Date(card.due).toISOString().slice(0, 10);
      pay(E, `review:${kc}:${dueDate}`, XP.review(g.cls, card.scheduled_days), `Review recalled: ${kc}`, g, 'review', g.topic);
    }
  }
  if (g.ctx === 'review') (E.reviewsByDay[day] ||= new Set()).add(g.topic);
  (E.lastGraded ||= {})[`${g.ref}|${g.item}`] = { correct: g.correct, day };
  if (E.sets[g.ref]) E.sets[g.ref].answers[g.item] = { correct: g.correct, ...(g.tries ? { tries: g.tries } : {}) };
  // a lesson's own quick-check question asked inside a practice: the practice's score counts it
  if (g.ctx === 'exit' && E.sets[g.in]) (E.sets[g.in].exits ||= {})[`${g.topic}:${g.slot}`] = { topic: g.topic, slot: g.slot, item: g.item, correct: g.correct };
  if (g.ctx === 'paper') {
    const p = E.papers[g.ref];
    if (p) p.graded[g.item] = g;
    return;
  }
  if (!ti) return;
  if (g.ctx === 'exit') {
    tp.exitAttempted = true;
    tp.lessonDay ??= day;
    const s = (tp.exitSlots[g.slot] ||= { correct: false, items: [] });
    s.items.push(g.item);
    if (isOpenItem({ class: g.cls }) || (ti.exitOpen || []).includes(g.slot)) s.open = true;
    if (g.correct && !s.correct && !s.open) {
      s.correct = true;
      if (!g.revealed) s.kcs = g.kcs;
      if (newMaterialOk(E, ti, day)) pay(E, `quiz:${g.topic}:${g.slot}`, XP.quizSlot(g.cls), `Exit ticket slot ${g.slot}: ${ti.title || g.topic}`, g, 'quiz', g.topic);
    }
    if (!tp.exitPassedDay && exitPassed(tp, ti)) tp.exitPassedDay = day;
    checkStudied(E, tp, ti, day);
  }
  // What a practice missed stays to be put right: the same question answered right later, or the one asked in its
  // place (`mends`). A code task is not a question: one that passes is what a writing lesson asks.
  if (g.correct && !g.revealed) {
    delete tp.missed[g.mends || g.item];
    if (g.mends) E.mended.add(g.mends);
  }
  else if (SET_CTX.has(g.ctx) && g.slot !== 'interleave' && g.correct === false && g.cls !== 'judged' && g.cls !== 'code') tp.missed[g.item] = { kcs: g.kcs || [] };
  if (SET_CTX.has(g.ctx) && g.first && g.slot !== 'interleave' && g.cls !== 'judged' && !(g.cls === 'code' && !g.correct)) {
    tp.setFirst.push({ item: g.item, family: g.family, kcs: g.kcs, level: g.level, correct: !!g.correct, assisted: !!g.assisted, revealed: !!g.revealed, day, confidence: g.confidence, cls: g.cls });
    const r = ladderStep(tp.ladder, { level: g.level, first: true, correct: !!g.correct, assisted: !!(g.assisted || g.hints), revealed: !!g.revealed, confidence: g.confidence, family: g.family });
    tp.ladder = r.state;
    if (r.move) tp.ladder.lastMove = { ...r.move, day };
  }
  if (g.cls === 'code' && g.correct && !g.revealed && ['set', 'halfway', 'lab', 'extra', 'forge'].includes(g.ctx)) {
    tp.codePracticeDay ??= day;
    if (g.assisted) tp.codeAssisted = true;
  }
  if (g.assisted && g.correct) tp.redeemable.add(g.item);
  else if (g.correct && g.first === false && !g.assisted && tp.redeemable.has(g.item) && tp.practicedAssisted) {
    const firstDay = tp.practicedDay;
    if (firstDay != null && day - firstDay >= 2) {
      pay(E, `redeem:${g.topic}`, XP.firstPass(ti) - Math.round(XP.firstPass(ti) / 2), `Redemption: clean redo of ${ti.title || g.topic}`, g, 'redeem', g.topic);
      milestone(E, 'first-redemption', 'First redemption: solved it alone later', g);
    }
  }
  checkPracticed(E, tp, ti, g, day);
}

function checkStudied(E, tp, ti, day) {
  if (tp.studiedDay != null || !ti) return;
  const allParts = ti.parts.length ? ti.parts.every((p) => tp.parts.has(p)) : true;
  if (allParts && (tp.exitAttempted || !ti.exitSlots)) tp.studiedDay = day;
}

// A lesson is done when the learner has been through it, its quick check (`a`) and its practice, and every question
// they missed has been put right (`b`); a lesson with writing also asks one written task that passes (`c`). No score
// decides it: the unit test is what judges. An idea missed at first is remembered by the recalls.
export function practicedParts(tp, ti) {
  const a = ti.exitSlots ? exitPassed(tp, ti) : tp.exitAttempted;
  const read = tp.studiedDay != null || (ti.beats || []).every((x) => tp.beats.has(x.id));
  // a lesson is asked only for what its problem list can ask, or it could never be done
  const stock = ti.stock;
  const missed = Object.keys(tp.missed || {}).length;
  const b = !!stock && !stock.set ? true : tp.setDays.length > 0 && !missed;
  const c = ti.mode !== 'code' || tp.codePracticeDay != null || (!!stock && !stock.code);
  return { a, b, c, read, missed, practised: tp.setDays.length > 0 };
}

function markPracticed(E, tp, ti, ev, day) {
  if (!ti || tp.practicedDay != null) return;
  tp.practicedDay = day;
  const assisted = tp.setFirst.slice(-6).some((x) => x.assisted && x.correct) || !!tp.codeAssisted;
  tp.practicedAssisted = assisted;
  const full = XP.firstPass(ti);
  if (newMaterialOk(E, ti, day)) pay(E, `first-pass:${ti.id}`, assisted ? Math.round(full / 2) : full, assisted ? `Practiced with help: ${ti.title || ti.id} (½ now, ½ on a clean redo)` : `Practiced: ${ti.title || ti.id}`, ev, 'practiced', ti.id);
  milestone(E, 'first-practiced', 'First topic Practiced', ev);
}

function checkPracticed(E, tp, ti, ev, day) {
  if (!ti || tp.practicedDay != null) return;
  const p = practicedParts(tp, ti);
  if (p.a && p.b && p.c && p.read) markPracticed(E, tp, ti, ev, day);
}

function coveredAll(p) {
  const inParts = new Set(p.parts.flatMap((x) => x.topics));
  return p.manifest.topics.every((t) => inParts.has(t.id));
}

// A lesson's part of a unit paper of the new rule: its questions and its writing are judged apart. It passes when the
// task passes every check and at most one question is wrong (a lesson that ends in writing), or at most one is wrong,
// none of two (an understanding lesson).
export const READ_RULE = 'read@2';

function unitResult(p, entry, ti, items) {
  const gs = items.map((id) => p.graded[id]).filter(Boolean);
  const read = items.filter((id) => p.graded[id] && p.graded[id].cls !== 'code');
  const code = gs.filter((g) => g.cls === 'code');
  const wrongRead = read.filter((id) => !p.graded[id]?.correct).length;
  const allowed = ti && writes(ti) ? 1 : read.length <= 2 ? 0 : 1;
  const writing = entry.writes ? { pass: code.length > 0 && code.every((g) => g.correct) } : null;
  // The allowance is for a slip beside something shown: a question answered right, or the task passed. With neither (one
  // question left blank, the task too) nothing was shown. Hand-ins recorded before READ_RULE keep what they were given.
  const shown = wrongRead < read.length || !!writing?.pass || p.readRule !== READ_RULE;
  const reading = read.length ? { n: read.length, wrong: wrongRead, pass: wrongRead <= allowed && shown } : null;
  const correct = gs.filter((g) => g.correct).length;
  return { items: items.length, correct, wrong: items.length - correct, kcOk: true, reading, writing, pass: items.length > 0 && (!reading || reading.pass) && (!writing || writing.pass) };
}

export function topicResult(p, entry, ti) {
  const items = entry.items.filter((id) => !p.voided.has(id));
  if (isUnitPaper2(p) && entry.qualification === 'concept') return unitResult(p, entry, ti, items);
  const gs = items.map((id) => p.graded[id]).filter(Boolean);
  const correct = gs.filter((g) => g.correct).length;
  const wrong = items.length - correct;
  const single = entry.qualification === 'code' || entry.qualification === 'audit' || entry.qualification === 'sampled' || gs.some((g) => g.cls === 'code');
  if (single) return { items: items.length, correct, wrong, kcOk: true, pass: items.length > 0 && wrong === 0 };
  const kcOk = (ti?.kcs || []).every((k) => gs.some((g) => g.correct && g.confidence !== 'guess' && (g.kcs || []).includes(k)));
  const allowed = items.length <= 2 ? 0 : 1;
  return { items: items.length, correct, wrong, kcOk, pass: kcOk && wrong <= allowed && items.length > 0 };
}

function evaluatePart(E, p, part, info, ev, day) {
  for (const id of part.topics) {
    const entry = p.manifest.topics.find((x) => x.id === id);
    const ti = info[id];
    const tp = T(E, id);
    if (!entry || !ti) continue;
    const r = topicResult(p, entry, ti);
    (p.results ||= {})[id] = r;
    if (p.assisted) continue;
    if (isUnitPaper2(p) && entry.qualification === 'concept') { unitEvidence(E, p, part, entry, tp, ti, r, ev, day); continue; }
    // a lesson practised twice and still not done is done by getting its part of a test right
    const stuck = tp.practicedDay == null && tp.setsBeforePracticed >= 2 && entry.qualification === 'concept';
    if (stuck && r.pass) tp.practicedDay = day;
    // `early`: a unit test the learner chose to take before the day the plan had for it. It counts like any other.
    const laterThanPracticed = tp.practicedDay != null && (day > tp.practicedDay || !!p.meta?.early || stuck);
    if (entry.qualification === 'concept') {
      if (!tp.proof.concept && r.pass && laterThanPracticed) {
        tp.proof.concept = day;
        tp.firstProofDay ??= day;
        pay(E, `proof:${id}`, XP.proof(ti), `Proven (${conceptLabel(ti)}): ${ti.title || id}`, ev, 'proof', id);
        milestone(E, `first-proven-${conceptLabel(ti)}`, `First Proven (${conceptLabel(ti)})`, ev);
        if (ti.mode === 'code' && tp.labPassedDay != null) proveCode(E, tp, ti, ev, day);
        else if (ti.mode !== 'code') tp.fullProofDay ??= day;
      } else if (!tp.proof.concept && !r.pass) { tp.failed.push({ attempt: p.attempt, day, kind: p.kind }); tp.lastFailDay = day; }
    } else if (entry.qualification === 'code') {
      if (r.pass && laterThanPracticed) {
        if (tp.proof.concept) { if (!tp.proof.code) proveCode(E, tp, ti, ev, day); }
        else tp.labPassedDay ??= day;
      } else if (!r.pass) { tp.labFailed = (tp.labFailed || 0) + 1; tp.labLastFail = day; }
    } else if (entry.qualification === 'retained') {
      const q = entry.items.some((x) => p.graded[x]?.cls === 'code') ? 'code' : 'concept';
      if (!tp.retained[q] && r.pass) {
        tp.retained[q] = day;
        const I = Math.min(...ti.kcs.map((k) => E.kcs[k]?.card?.scheduled_days ?? 0));
        if (q === 'concept') pay(E, `retained:${id}`, XP.retained(ti, I), `Retained (${conceptLabel(ti)}): ${ti.title || id}`, ev, 'retained', id);
        else {
          const prior = E.ledger.find((l) => l.key === `retained:${id}`)?.xp || 0;
          pay(E, `retained-code:${id}`, Math.max(0, XP.retainedCode(I) - prior), `Retained (code): ${ti.title || id}`, ev, 'retained', id);
        }
        milestone(E, 'first-retained', 'First topic Retained', ev);
      } else if (!r.pass) tp.retainedFails.push({ day, q });
    } else if (entry.qualification === 'audit') {
      if (tp.claim && !tp.claim.audit) tp.claim = { ...tp.claim, audit: r.pass ? 'kept' : 'unclaimed', auditDay: day };
    }
  }
}

// What a unit paper (or a retest) of the new rule shows about a lesson: reading proves the idea, writing that the
// learner can write it; a lesson that ends in writing is fully proven only with both.
function unitEvidence(E, p, part, entry, tp, ti, r, ev, day) {
  const read = !r.reading || r.reading.pass;
  const wrote = r.writing ? r.writing.pass : null;
  // a lesson practised twice and still not done is done by getting its part of a test right
  const stuck = tp.practicedDay == null && tp.setsBeforePracticed >= 2;
  if (stuck && (r.reading ? r.reading.pass : false) || stuck && wrote) tp.practicedDay = day;
  const later = tp.practicedDay != null && (day > tp.practicedDay || !!p.meta?.early || stuck);
  if (wrote === false) { tp.labFailed = (tp.labFailed || 0) + 1; tp.labLastFail = day; tp.writeOwed = true; }
  if (wrote) tp.writeOwed = false;
  if (!tp.proof.concept && read && (r.reading || wrote) && later) {
    tp.proof.concept = day;
    tp.firstProofDay ??= day;
    pay(E, `proof:${entry.id}`, XP.proof(ti), `Proven (${conceptLabel(ti)}): ${ti.title || entry.id}`, ev, 'proof', entry.id);
    milestone(E, `first-proven-${conceptLabel(ti)}`, `First Proven (${conceptLabel(ti)})`, ev);
  } else if (!tp.proof.concept && !read) { tp.failed.push({ attempt: p.attempt, day, kind: p.kind }); tp.lastFailDay = day; }
  if (wrote && later && !tp.proof.concept) tp.labPassedDay ??= day;
  if (!tp.proof.concept || tp.proof.code != null) return;
  if (wrote || (wrote == null && tp.labPassedDay != null)) proveCode(E, tp, ti, ev, day);
  // a paper that asked for no writing (an understanding, or a lesson with no task) is the whole proof
  else if (wrote == null && !tp.writeOwed) tp.fullProofDay ??= day;
}

function proveCode(E, tp, ti, ev, day) {
  tp.proof.code = day;
  tp.firstProofDay ??= day;
  tp.fullProofDay ??= day;
  const paid = E.ledger.find((l) => l.key === `proof:${ti.id}`)?.xp || 0;
  pay(E, `proof-code:${ti.id}`, Math.max(0, XP.proofCode(ti) - paid), `Proven (code): ${ti.title || ti.id}`, ev, 'proof', ti.id);
  milestone(E, 'first-proven-code', 'First Proven (code)', ev);
}

function finalize(E) {
  E.pending.clear();
}

export function evidenceState(E, id, info) {
  const tp = E.topics[id];
  if (!tp) return 'new';
  if (tp.claim && tp.claim.audit === 'kept' && !tp.fullProofDay) return 'kept';
  if (tp.retained.code || (tp.retained.concept && (info?.mode !== 'code' || (tp.fullProofDay != null && tp.proof.code == null)))) return 'retained';
  if (tp.fullProofDay) return 'proven';
  if (tp.proof.concept) return 'partial';
  if (tp.practicedDay != null) return 'practiced';
  if (tp.claim && tp.claim.audit !== 'unclaimed') return 'claimed';
  if (tp.lessonDay != null || tp.beats.size) return 'learning';
  return 'new';
}

export const EVIDENCE_TEXT = {
  new: 'Not started', learning: 'Learning', claimed: 'Claimed (audit pending)', kept: 'Kept claim', practiced: 'Practiced',
  partial: 'Proven (reading) · writing is next', proven: 'Proven', retained: 'Retained',
};

export function evidenceLabel(E, id, info) {
  const s = evidenceState(E, id, info);
  const tp = E.topics[id];
  if (s === 'proven') return info?.mode === 'code' ? 'Proven' : `Proven (${conceptLabel(info)})`;
  if (s === 'retained') return info?.mode === 'code' && tp.retained.code ? 'Retained (code)' : `Retained (${conceptLabel(info)})`;
  if (s === 'practiced' && tp.labPassedDay != null) return 'Practiced · writing passed';
  return EVIDENCE_TEXT[s];
}

export function kcRecall(E, kc, now) {
  const c = E.kcs[kc]?.card;
  return c ? retrievability(c, now) : null;
}
