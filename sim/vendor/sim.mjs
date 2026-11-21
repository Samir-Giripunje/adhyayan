// Seeded learner simulator for FINAL_PLAN §8–§9 (rules core@1, planner §9.2, ts-fsrs 6.0.0).
import { fsrs, generatorParameters, createEmptyCard, Rating } from 'ts-fsrs';
import { MODES, award } from './rules.mjs';

export const DAY = 86400000;
export const T0 = Date.UTC(2026, 10, 23, 9); // day 0 = Monday 2026-11-23
const schedulers = {};
export const sched = r => (schedulers[r] ||= fsrs(generatorParameters({ enable_short_term: false, request_retention: r })));
export const at = d => new Date(T0 + d * DAY);
export const dueDay = c => Math.round((c.due.getTime() - T0) / DAY);
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;

export const ASSUME = {
  T: 40, cap: 15, studyDays: [0, 1, 3, 5], nKc: 3, buffer: 2, seedPack: 3,
  min: { brief: 3, quizItem: 1, code: 13, reviewPredict: 1.3, reviewMcq: 1.0, checkItemPredict: 1.25, checkItemMcq: 1.0,
         codeCheckpoint: 15, codeRetained: 13, redeem: 5, explain: 6, debrief: 2, contrast: 2 },
  quiz: [0.35, 0.40, 0.10, 0.15],          // first try: sure-correct, think-correct, guess-correct, wrong
  retryCorrect: 0.85,                       // each retry of a wrong item uses a fresh item
  code: [0.48, 0.24, 0.25, 0.03],           // first-submit pass, later pass, assisted pass, solution revealed
  checkFirstSubmit: 0.7,                    // share of passing code checks passed on submit 1
  checkpointPass: [0.80, 0.85], retainedPass: 0.80, redeemPass: 0.85,
  passWithOneWrong: 0.2,                    // a passing check still had one wrong predict/MCQ
  explainMet: 0.80, explainScore: [0.7, 1.0], explainTries: 2,
  welcomeBackGap: 10, bossItems: 12, bossKcs: 6, bossPass: 10, sectionSize: 5,
};
const CONF = (() => { const c = ASSUME.quiz.slice(0, 3); const s = c.reduce((x, y) => x + y, 0); return c.map(x => x / s); })();

export function allocate({ due, checks, redemptions, T, cap, debrief }) {
  const budget = Math.min(cap, 0.4 * T);
  let planned = checks.slice();
  for (;;) {
    const covered = new Set(planned.flatMap(c => c.kcIds));
    const queue = due.filter(k => !covered.has(k.id));
    const reviews = []; let revMin = 0;
    for (const k of queue) { if (revMin + k.min > budget + 1e-9) break; reviews.push(k); revMin += k.min; }
    let rem = T - debrief - revMin;
    const reds = [];
    for (const r of redemptions) if (rem >= r.min) { reds.push(r); rem -= r.min; }
    const alloc = [];
    for (const c of planned) if (rem >= c.min) { alloc.push(c); rem -= c.min; }
    if (alloc.length === planned.length)
      return { reviews, deferred: queue.slice(reviews.length), checks: alloc, dropped: checks.filter(c => !alloc.includes(c)), redemptions: reds, rem, revMin, covered };
    planned = alloc;
  }
}

export function admission({ deferred, cap, forecastMin, newToday, welcomeBack, stock, unfinished }) {
  if (welcomeBack || deferred > 0 || stock <= 0 || unfinished) return 0;
  return Math.max(0, (forecastMin > cap ? 1 : 2) - newToday);
}

export function run(opts = {}) {
  const o = { seed: 7, weeks: 4, mode: 'code', studyDays: ASSUME.studyDays, cap: ASSUME.cap, T: ASSUME.T, skip: [-1, -1],
    initialStock: undefined, agentP: 1, boss: false, budgetFit: false, trace: null, log: null, snapshots: null, snapOut: null,
    force: {}, nKc: ASSUME.nKc, catchUp: true, ledger: null, bossGate: 'retained', bossFlat: false, ...opts };
  const A = ASSUME, M = A.min, mode = o.mode, MD = MODES[mode], nKc = o.nKc;
  const rnd = mulberry(o.seed), agentRnd = mulberry(o.seed * 7919 + 17);
  const pick = ps => { const x = rnd(); let s = 0; for (let i = 0; i < ps.length; i++) { s += ps[i]; if (x < s) return i; } return ps.length - 1; };
  const conf = () => [Rating.Easy, Rating.Good, Rating.Hard][pick(CONF)];
  const reviewMin = MD.reviewKind === 'mcq' ? M.reviewMcq : M.reviewPredict;
  const itemMin = MD.reviewKind === 'mcq' ? M.checkItemMcq : M.checkItemPredict;
  const checkpointMin = mode === 'code' ? M.codeCheckpoint : (mode === 'prediction' ? (nKc + 1) : 2 * nKc) * itemMin;
  const retainedMin = mode === 'code' ? M.codeRetained : checkpointMin;
  const bossMin = A.bossItems * itemMin, bossEst = A.bossItems * (MD.reviewKind === 'mcq' ? 0.75 : 1.0);
  const kcs = [], nodes = [], sections = [], weeks = [];
  const paid = new Set();
  const audit = { doublePay: 0, omitted: 0, practicedEarly: 0, retainedPendingStock: 0, checkpointPendingStock: 0, checks: 0, droppedChecks: 0 };
  let stock = o.initialStock ?? (mode === 'code' ? A.seedPack : 0);
  let lastStudy = null, welcomeBack = false, wk = null;
  const isDue = (k, d) => !k.fresh && dueDay(k.card) <= d;
  const tries = () => { let n = 0; while (rnd() >= A.retryCorrect) n++; return n + 1; };

  for (let d = 0; d < o.weeks * 7; d++) {
    if (d % 7 === 0) {
      wk = { xp: 0, src: { learn: 0, quiz: 0, review: 0, proof: 0, transfer: 0, redeem: 0, explain: 0, boss: 0 }, sessions: 0,
             dueCounts: [], revMin: [], catchMin: [], planned: [], deferredSessions: 0, overBudgetSessions: 0, newNodes: 0 };
      weeks.push(wk);
    }
    if (!o.studyDays.includes(d % 7) || (d >= o.skip[0] && d <= o.skip[1])) continue;
    const agent = agentRnd() < o.agentP;
    if (lastStudy !== null && d - lastStudy > A.welcomeBackGap) welcomeBack = true;
    lastStudy = d;
    wk.sessions++;
    const now = at(d);
    const L = o.log ? [] : null;
    if (o.snapshots && o.snapshots.includes(d))
      o.snapOut.push({ d, h: nodes.filter(n => n.proven != null).map(n => Math.min(1, mean(n.kcs.map(k => sched(k.target).retrievability(k.card, now))) / n.kcs[0].target)) });
    const today = new Map();
    const rate = (k, r) => today.set(k, Math.min(today.get(k) ?? 99, r));
    const pay = (key, src, x, what) => {
      if (paid.has(key)) { audit.doublePay++; return; }
      paid.add(key); o.ledger?.push({ key, xp: x, d }); wk.xp += x; wk.src[src] += x; L?.push(`  ${what}: +${x}  [${key}]`);
    };

    if (agent) {
      for (const n of nodes) if (n.proven != null && n.retained == null && n.transferSealed == null) n.transferSealed = d;
      if (mode === 'code') for (const n of nodes) if (n.proven == null && n.cpSets === 0) { n.cpSets = 1; n.cpSealed = d; }
      for (let i = 0; i < (mode === "code" ? 1 : 2) && stock < A.buffer; i++) stock++;
    }

    const dueAll = kcs.filter(k => isDue(k, d));
    const tNodes = nodes.filter(n => n.proven != null && n.retained == null && n.transferNext <= d && n.kcs.some(k => isDue(k, d)));
    const tReady = tNodes.filter(n => n.transferSealed != null && n.transferSealed < d);
    audit.retainedPendingStock += tNodes.length - tReady.length;
    const cpNodes = nodes.filter(n => n.proven == null && n.practiced < d && n.cpNext <= d);
    const cpReady = cpNodes.filter(n => mode !== 'code' || (n.cpSets > 0 && n.cpSealed < d));
    audit.checkpointPendingStock += cpNodes.length - cpReady.length;
    const bossSecs = o.boss ? sections.filter(s => !s.passed && s.nodes.length === A.sectionSize && s.nodes.every(n => n[o.bossGate] != null)
      && d >= Math.max(...s.nodes.map(n => n[o.bossGate])) + 7 && s.next <= d) : [];
    const kcR = k => sched(k.target).retrievability(k.card, now);
    const checks = [
      ...tReady.map(n => ({ kind: 'retained', n, kcIds: n.kcs.map(k => k.id), min: retainedMin })),
      ...cpReady.map(n => ({ kind: 'checkpoint', n, kcIds: n.kcs.map(k => k.id), min: checkpointMin })),
      ...bossSecs.map(s => { const ks = s.nodes.flatMap(n => n.kcs).sort((a, b) => kcR(a) - kcR(b)).slice(0, A.bossKcs);
        return { kind: 'boss', s, ks, kcIds: ks.map(k => k.id), min: bossMin }; }),
    ];
    const prio = k => Math.max(0, k.target - kcR(k)) * (1 + k.lapses / 3) + 1e-6 * (d - dueDay(k.card));
    const dueSorted = dueAll.slice().sort((a, b) => prio(b) - prio(a)).map(k => ({ id: k.id, k, min: reviewMin }));
    const reds = nodes.filter(n => n.deferred > 0 && n.redeemDue <= d).map(n => ({ id: n.id, n, min: M.redeem }));
    const plan = allocate({ due: dueSorted, checks, redemptions: reds, T: o.T, cap: o.cap, debrief: M.debrief });
    audit.checks += checks.length; audit.droppedChecks += plan.dropped.length;
    const accounted = new Set([...plan.covered, ...plan.reviews.map(r => r.id), ...plan.deferred.map(r => r.id)]);
    for (const k of dueAll) if (!accounted.has(k.id)) audit.omitted++;
    let rem = plan.rem, used = o.T - plan.rem;

    const review = (k, tag) => {
      const R = kcR(k);
      if (rnd() < R) { rate(k, conf()); pay(`review:${k.id}:${dueDay(k.card)}`, 'review', award.review(MD.reviewKind, k.card.scheduled_days), `${tag} ${k.id} I=${k.card.scheduled_days} R=${R.toFixed(3)}`); }
      else { rate(k, Rating.Again); k.lapses++; L?.push(`  ${tag} ${k.id} I=${k.card.scheduled_days} failed`); }
    };
    for (const { k } of plan.reviews) review(k, 'review');
    for (const { n } of plan.redemptions) {
      if (rnd() < A.redeemPass) {
        pay(`redeem:${n.id}`, 'redeem', n.deferred, `redemption node${n.id}`); n.deferred = 0;
        if (!n.practicePass) { n.practicePass = true; markPracticed(n, d); }
      } else n.redeemDue = d + 2;
    }
    const codeRating = () => rnd() < A.checkFirstSubmit ? Rating.Good : Rating.Hard;
    for (const c of plan.checks) {
      if (c.kind === 'retained') {
        const n = c.n, I = Math.min(...n.kcs.filter(k => isDue(k, d)).map(k => k.card.scheduled_days));
        if (rnd() < A.retainedPass) {
          pay(`retained:${n.id}`, 'transfer', award.retained(mode, nKc, I), `Retained check node${n.id} I=${I}`); n.retained = d;
          const cr = mode === 'code' ? codeRating() : null;
          n.kcs.forEach(k => rate(k, cr ?? conf()));
        } else {
          n.transferNext = d + 7; n.transferSealed = agent ? d : null;
          const bad = Math.floor(rnd() * nKc);
          n.kcs.forEach((k, i) => rate(k, i === bad ? Rating.Again : mode === 'code' ? Rating.Hard : conf())); n.kcs[bad].lapses++;
          L?.push(`  Retained check node${n.id} failed`);
        }
      } else if (c.kind === 'checkpoint') {
        const n = c.n;
        if (!(n.quizDone && n.practicePass)) audit.practicedEarly++;
        const pass = o.force.checkpointPass ?? (rnd() < A.checkpointPass[n.cpFails === 0 ? 0 : 1]);
        if (pass) {
          pay(`proof:${n.id}`, 'proof', award.proof(mode, nKc), `checkpoint node${n.id} passed (Proven)`);
          n.proven = d; n.transferNext = d + 7; n.transferSealed = agent ? d : null;
          const cr = mode === 'code' ? codeRating() : Rating.Easy;
          const wrong = rnd() < A.passWithOneWrong ? Math.floor(rnd() * nKc) : -1;
          n.kcs.forEach((k, i) => rate(k, i === wrong ? Rating.Again : Math.min(cr, conf())));
          if (wrong >= 0) n.kcs[wrong].lapses++;
        } else {
          n.cpFails++; n.cpNext = d + 1;
          if (mode === 'code') { n.cpSets--; if (n.cpSets === 0 && agent) { n.cpSets = 1; n.cpSealed = d; } }
          const bad = Math.floor(rnd() * nKc);
          n.kcs.forEach((k, i) => rate(k, i === bad ? Rating.Again : mode === 'code' ? Rating.Hard : conf())); n.kcs[bad].lapses++;
          if (rem >= M.contrast) { rem -= M.contrast; used += M.contrast; }
          L?.push(`  checkpoint node${n.id} failed; contrast item, retake from day ${d + 1}`);
        }
      } else {
        const per = new Map(c.ks.map(k => [k, []]));
        for (const k of c.ks) for (let j = 0; j < A.bossItems / A.bossKcs; j++) per.get(k).push(rnd() < kcR(k));
        const correct = [...per.values()].flat().filter(Boolean).length;
        const pass = correct >= A.bossPass && [...per.values()].every(v => v.some(Boolean));
        for (const [k, v] of per) { rate(k, v.every(Boolean) ? conf() : Rating.Again); if (!v.every(Boolean)) k.lapses++; }
        if (pass) { const I = Math.min(...c.ks.map(k => k.card.scheduled_days)); c.s.passed = d; pay(`boss:${c.s.id}`, 'boss', o.bossFlat ? Math.round(7 * bossEst) : award.boss(bossEst, I), `section boss ${c.s.id} ${correct}/${A.bossItems} I=${I}`); }
        else { c.s.next = d + 7; L?.push(`  section boss ${c.s.id} failed ${correct}/${A.bossItems}`); }
      }
    }

    const progress = n => {
      while (n.work.length && rem > 1e-9) {
        const w = n.work[0], m = Math.min(rem, w.left);
        rem -= m; used += m; w.left -= m;
        if (w.left > 1e-9) { L?.push(`  node${n.id} ${w.kind}: resumes next session`); return; }
        n.work.shift(); complete(n, w, d);
      }
    };
    const complete = (n, w) => {
      if (w.kind === 'quiz') {
        w.first.forEach((o2, i) => {
          rate(n.kcs[i % nKc], [Rating.Easy, Rating.Good, Rating.Hard, Rating.Again][o2]);
          pay(`quiz:${n.id}:${i + 1}`, 'quiz', award.quizSlot(MD.quizKinds[i]), `quiz node${n.id} slot ${i + 1}${o2 === 3 ? ' (after retry)' : ''}`);
        });
        n.quizDone = true; markPracticed(n, d);
      } else if (w.kind === 'practice' && mode === 'code') {
        const c = o.force.codeOutcome ?? pick(A.code);
        n.kcs.forEach(k => rate(k, [Rating.Good, Rating.Hard, Rating.Hard, Rating.Again][c]));
        if (c <= 1) { pay(`first-pass:${n.id}`, 'learn', 60, `code node${n.id} ${c === 0 ? 'first submit' : 'later submit'}`); n.practicePass = true; }
        else if (c === 2) { pay(`first-pass:${n.id}`, 'learn', 30, `code node${n.id} assisted (30 deferred)`); n.deferred = 30; n.redeemDue = d + 2; n.practicePass = true; }
        else { n.deferred = 30; n.redeemDue = d + 2; L?.push(`  code node${n.id} solution revealed: not Practiced until redemption (30 deferred)`); }
        markPracticed(n, d);
      } else if (w.kind === 'practice') {
        w.first.forEach((o2, i) => rate(n.kcs[i % nKc], [Rating.Easy, Rating.Good, Rating.Hard, Rating.Again][o2]));
        pay(`first-pass:${n.id}`, 'learn', award.practice(mode, nKc), `practice set node${n.id}`);
        n.practicePass = true; markPracticed(n, d);
      }
    };
    function markPracticed(n, day) { if (n.quizDone && n.practicePass && n.practiced === Infinity) { n.practiced = day; n.cpNext = day + 1; } }

    for (const n of nodes) if (n.work.length && rem > 0.5) progress(n);
    if (agent) for (const n of nodes) if (!n.explainDone && n.explainTries < A.explainTries && n.practiced <= d && n.explainNext <= d && rem >= M.explain) {
      n.explainTries++; rem -= M.explain; used += M.explain;
      if (rnd() < A.explainMet) { const sc = A.explainScore[0] + (A.explainScore[1] - A.explainScore[0]) * rnd(); n.explainDone = true; pay(`explain:${n.id}`, 'explain', award.explain(sc), `explain-back node${n.id} score ${sc.toFixed(2)}`); }
      else { n.explainNext = d + 2; L?.push(`  explain-back node${n.id}: revise`); }
      break;
    }
    const deferredLeft = plan.deferred.slice(); let catchMin = 0;
    if (o.catchUp && !welcomeBack) while (deferredLeft.length && rem >= deferredLeft[0].min - 1e-9) {
      const r = deferredLeft.shift(); rem -= r.min; used += r.min; catchMin += r.min; review(r.k, 'catch-up review');
    }
    let newToday = 0;
    const nextStudy = (() => { for (let e = d + 1; ; e++) if (o.studyDays.includes(e % 7)) return e; })();
    const forecastMin = kcs.filter(k => !k.fresh && dueDay(k.card) <= nextStudy).length * reviewMin;
    while (rem >= M.brief + 3 * M.quizItem && admission({ deferred: deferredLeft.length, cap: o.cap, forecastMin, newToday, welcomeBack, stock,
      unfinished: nodes.some(n => n.work.length > 0) }) > 0) {
      const n = { id: nodes.length + 1, kcs: [], practiced: Infinity, cpNext: Infinity, cpFails: 0, cpSets: 2, cpSealed: d, deferred: 0,
        explainDone: false, explainTries: 0, explainNext: 0, quizDone: false, practicePass: false, work: [] };
      for (let i = 0; i < nKc; i++) { const k = { id: `n${n.id}k${i + 1}`, card: createEmptyCard(now), target: 0.9, lapses: 0, node: n, fresh: true }; n.kcs.push(k); kcs.push(k); }
      const qFirst = MD.quizKinds.map((_, i) => o.force.quizFirst?.[i] ?? pick(A.quiz));
      const qMin = qFirst.reduce((s, x) => s + (x === 3 ? 1 + tries() : 1), 0) * M.quizItem;
      n.work.push({ kind: 'brief', left: M.brief }, { kind: 'quiz', left: qMin, first: qFirst });
      if (mode === 'code') n.work.push({ kind: 'practice', left: M.code });
      else { const pf = Array.from({ length: MD.practiceItems(nKc) }, () => pick(A.quiz)); n.work.push({ kind: 'practice', left: pf.reduce((s, x) => s + (x === 3 ? 1 + tries() : 1), 0) * M.quizItem, first: pf }); }
      nodes.push(n); stock--; newToday++; wk.newNodes++;
      const sec = Math.floor((n.id - 1) / A.sectionSize);
      (sections[sec] ||= { id: sec + 1, nodes: [], passed: null, next: 0 }).nodes.push(n);
      L?.push(`  new node${n.id}`);
      progress(n);
    }
    for (const [k, r] of today) { k.card = sched(k.target).next(k.card, now, r).card; k.fresh = false; }
    if (welcomeBack && deferredLeft.length === 0) welcomeBack = false;
    if (o.budgetFit) {
      const studyIn14 = [...Array(14).keys()].map(i => d + 1 + i).filter(e => o.studyDays.includes(e % 7));
      const perSession = kcs.filter(k => !k.fresh && dueDay(k.card) <= d + 14).length * reviewMin / studyIn14.length;
      if (perSession > o.cap * 0.8 || plan.deferred.length > 0) {
        const old = nodes.filter(n => n.proven != null).sort((a, b) => a.proven - b.proven);
        for (const tgt of [0.85, 0.80]) { const n = old.find(n => n.kcs[0].target > tgt); if (n) { n.kcs.forEach(k => k.target = tgt); break; } }
      }
    }
    const forReview = plan.reviews.length + plan.deferred.length;
    wk.dueCounts.push(forReview); wk.revMin.push(plan.revMin + catchMin); wk.catchMin.push(catchMin); wk.planned.push(used);
    if (deferredLeft.length > 0) wk.deferredSessions++;
    if (plan.deferred.length > 0) wk.overBudgetSessions++;
    o.trace?.push({ d, due: forReview, nRev: plan.reviews.length + (plan.deferred.length - deferredLeft.length), deferred: deferredLeft.length, overBudget: plan.deferred.length, catchMin, newToday, revMin: plan.revMin, used,
      tracked: kcs.filter(k => !k.fresh).length, low: kcs.filter(k => !k.fresh && k.target < 0.9).length, welcomeBack });
    if (L) {
      const touched = [...today.keys()].map(k => `${k.id} ${['', 'Again', 'Hard', 'Good', 'Easy'][today.get(k)]} → S ${k.card.stability.toFixed(2)}, due day ${dueDay(k.card)}`);
      o.log.push({ d, used, xp: L.filter(s => s.includes(': +')).reduce((s, x) => s + +x.match(/: \+(\d+)/)[1], 0), revMin: plan.revMin + catchMin, lines: L, effects: touched });
    }
  }
  const end = i => (i + 1) * 7 - 1;
  let cum = 0;
  return {
    audit, nodes,
    weeks: weeks.map((w, i) => { cum += w.xp; return { week: i + 1, ...w, cum,
      practiced: nodes.filter(n => n.practiced <= end(i)).length, proven: nodes.filter(n => n.proven != null && n.proven <= end(i)).length,
      retained: nodes.filter(n => n.retained != null && n.retained <= end(i)).length, tracked: kcs.filter(k => !k.fresh).length }; }),
  };
}
