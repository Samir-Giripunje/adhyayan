import { contractShape, cardDueDay, writes } from './evidence.js';
import { nextStudyDay, slotOnOrAfter, isStudyDay, dateOf } from './cal.js';
import { paperMinutes, analysisMinutes } from './contracts.js';

export const ITEM_MIN = { mcq: 1.0, predict: 1.25, code: 15 };
export const LAB_CHECK_MIN = 18;
const PRIORITY = { part: 0, held: 1, retest: 2, unit: 3, 'lab-check': 3, 'recall-aging': 4, stage: 5, final: 5, recall: 6, weekly: 6, mock: 7 };
const RECALL_CLASS = new Set(['weekly', 'recall', 'stage', 'final']);
export const REVISION_KINDS = new Set(['unit', 'recall', 'stage', 'final']);

export const contractMinutes = (info) => { const c = contractShape(info); return c.mcq * ITEM_MIN.mcq + c.predict * ITEM_MIN.predict; };
export const oneItemMinutes = (info) => (info.mode === 'quiz' ? ITEM_MIN.mcq : ITEM_MIN.predict);
// A lesson's part of a unit paper: two questions and a thing to write, or three questions (the paper itself says what
// its own items claim: core/blueprint.js topicMinutes).
export const unitMinutes = (writing) => (writing ? 8.5 : 3.75);
export const entryMinutes = (e, info) => (e.qualification === 'code' || (e.qualification === 'retained' && e.code) ? ITEM_MIN.code : e.qualification === 'concept' || e.qualification === 'retained' ? contractMinutes(info) : oneItemMinutes(info));

export function partMinutes(entries, info) {
  return paperMinutes(entries.reduce((a, e) => a + (e.minutes ?? entryMinutes(e, info[e.id])), 0));
}

export function sizePart(entries, info, M) {
  const out = [];
  for (const e of entries) {
    if (partMinutes([...out, e], info) > M) break;
    out.push(e);
  }
  return out;
}

const claimActive = (tp) => !!tp?.claim && tp.claim.audit !== 'unclaimed';
const claimedOrKept = (tp) => claimActive(tp);
export const stuckDay = (tp) => (tp && tp.practicedDay == null && tp.setsBeforePracticed >= 2 ? tp.setDays[1] ?? tp.setDays[tp.setDays.length - 1] : null);
export const isStuck = (tp) => stuckDay(tp) != null;
const fullProof = (tp) => tp?.fullProofDay != null;

// A test that was opened and had no question to put is not offered again for a while (the questions may be written).
export const noQuestions = (E, obligation, d) => E.noPaper?.[obligation] != null && d - E.noPaper[obligation] < 14;

export function papersFor(E, obligation) {
  return Object.values(E.papers).filter((p) => p.meta?.obligation === obligation || p.meta?.obligation?.startsWith?.(`${obligation}#`));
}

// A test handed in with nothing at all answered was only opened: it is not a sitting, and the test is still there to take.
export const handedIn = (p) => p.status === 'done' && !(p.parts?.length && p.parts.every((x) => x.answered === 0));

export function retainedQual(tp, info) {
  if (!tp) return null;
  if (info.mode === 'code' && tp.proof.code != null) return tp.retained.code ? null : { q: 'code', p: tp.proof.code };
  if (tp.proof.concept != null) return tp.retained.concept ? null : { q: 'concept', p: tp.proof.concept };
  return null;
}

export function retainedSealed(info, q) {
  if (info.status !== 'stocked') return false;
  if (info.forms && info.forms.transfer != null) return q === 'code' ? info.forms.transferCode > 0 : info.forms.transfer > 0;
  return true;
}

export function eligibleRetained(tp, info, d) {
  const r = retainedQual(tp, info);
  if (!r || d - r.p < 7 || !retainedSealed(info, r.q)) return null;
  const lastFail = [...(tp.retainedFails || [])].reverse().find((f) => f.q === r.q);
  if (lastFail && d - lastFail.day < 7) return null;
  return r;
}

export function holdOf(tp, info, d, slotWd) {
  const r = retainedQual(tp, info);
  if (!r || !retainedSealed(info, r.q)) return null;
  const s0 = slotOnOrAfter(r.p + 7, slotWd);
  if (d > s0 || s0 - d > 7) return null;
  return { q: r.q, slot: s0 };
}

export function heldKcs(model, E, d) {
  const out = new Map();
  for (const id of model.order) {
    const tp = E.topics[id], info = model.info[id];
    if (!tp || !info) continue;
    const h = holdOf(tp, info, d, model.budget.slot);
    if (!h) continue;
    for (const kc of info.kcs) {
      const c = E.kcs[kc]?.card;
      if (c && cardDueDay(c) <= d) out.set(kc, { topic: id, slot: h.slot, q: h.q });
    }
  }
  return out;
}

export function recallCounter(model, E) {
  const recallPapers = Object.values(E.papers).filter((p) => p.meta?.recall && p.status === 'done').sort((a, b) => a.doneDay - b.doneDay);
  const last = recallPapers.length ? recallPapers[recallPapers.length - 1].doneDay : -Infinity;
  const fresh = model.order.filter((id) => model.route.has(id) && E.topics[id]?.firstProofDay != null && E.topics[id].firstProofDay > last);
  const i = recallPapers.length;
  const K = i < model.recallK.length ? model.recallK[i] : model.recallRepeat;
  const proofDays = fresh.map((id) => E.topics[id].firstProofDay).sort((a, b) => a - b);
  return { C: fresh.length, K, i, last, reachedDay: proofDays.length >= K ? proofDays[K - 1] : null };
}

function unitStarted(model, E, uid) {
  return model.units[uid].topics.some((id) => E.topics[id]?.lessonDay != null || claimActive(E.topics[id]));
}

export function currentStage(model, E) {
  let cur = model.stages[0];
  for (const s of model.stages) if (s.units.some((u) => unitStarted(model, E, u))) cur = s;
  return cur;
}

export function unitReady(model, E, uid) {
  const u = model.units[uid];
  if (!u.route.length) return null;
  let ready = -Infinity;
  let anyNonClaimed = false;
  for (const id of u.route) {
    const tp = E.topics[id];
    if (claimedOrKept(tp)) { ready = Math.max(ready, tp.claim.auditDay ?? tp.claim.day); continue; }
    anyNonClaimed = true;
    const d = tp?.practicedDay ?? stuckDay(tp);
    if (d == null) return null;
    ready = Math.max(ready, d);
  }
  return anyNonClaimed ? ready : null;
}

// What a unit paper asks of one lesson: whether it asks for writing too (the learner has not already written it).
export function lessonEntry(model, E, id, extra = false) {
  const tp = E.topics[id], info = model.info[id];
  const writing = writes(info) && tp?.labPassedDay == null && tp?.proof.code == null;
  return { id, qualification: 'concept', kcs: info.kcs, writes: writing, minutes: unitMinutes(writing), ...(extra ? { extra: true } : {}) };
}

export function unitTestEntries(model, E, uid) {
  const u = model.units[uid];
  const out = [], extras = [];
  for (const id of u.topics) {
    const tp = E.topics[id];
    const info = model.info[id];
    if (!info) continue;
    if (u.route.includes(id)) {
      if (claimedOrKept(tp)) out.push({ id, qualification: 'sampled', kcs: [] });
      // every lesson of the unit, one practised twice and still shaky too: the test is about the whole unit
      else if ((tp?.practicedDay != null || stuckDay(tp) != null) && !tp.proof.concept) out.push(lessonEntry(model, E, id));
    } else if (tp?.practicedDay != null && !tp.proof.concept) extras.push(lessonEntry(model, E, id, true));
  }
  // lesson by lesson in the course's order; an optional lesson that was studied comes last, marked as extra
  return [...out, ...extras];
}

export function unitObligation(model, E, uid, due) {
  const ob = `unit:${uid}`;
  const entries = unitTestEntries(model, E, uid);
  if (!entries.some((e) => e.qualification === 'concept')) return null;
  return { id: ob, obligation: ob, kind: 'unit', blueprint: 'unit-test@2', priority: PRIORITY.unit, cls: 'proof', dueDay: due, since: due, unit: uid, entries, revision: true, why: `every route topic of ${model.units[uid].title} is practised${entries.some((e) => e.qualification === 'sampled') ? ' or claimed' : ''}` };
}

function sortSections(entries, info) {
  return entries;
}

export function lastUnitTestDay(model, E) {
  let last = null;
  for (const uid of model.unitOrder) {
    const u = model.units[uid];
    if (!u.route.length) continue;
    const allClaimed = u.route.every((id) => claimedOrKept(E.topics[id]));
    if (allClaimed) continue;
    const ps = papersFor(E, `unit:${uid}`).filter(handedIn);
    if (!ps.length) return { done: false };
    last = Math.max(last ?? -Infinity, ...ps.map((p) => p.doneDay));
  }
  return { done: true, day: last };
}

function lastAuditDay(model, E) {
  const days = model.order.map((id) => E.topics[id]?.claim?.auditDay).filter((x) => x != null);
  return days.length ? Math.max(...days) : null;
}

export function auditsDue(model, E, d) {
  const inOpen = new Set(Object.values(E.papers).filter((p) => p.status === 'open').flatMap((p) => p.manifest.topics.filter((t) => t.qualification === 'audit').map((t) => t.id)));
  return model.order.filter((id) => {
    const tp = E.topics[id];
    return tp?.claim && !tp.claim.audit && d - tp.claim.day >= 3 && model.route.has(id) && !inOpen.has(id);
  });
}

function startedPaperParts(model, E, d, study) {
  const out = [];
  for (const p of Object.values(E.papers)) {
    if (p.status !== 'open' || !p.parts.length) continue;
    const inParts = new Set(p.parts.flatMap((x) => x.topics));
    const remaining = p.manifest.topics.filter((t) => !inParts.has(t.id)).map((t) => ({ id: t.id, qualification: t.qualification, items: t.items, minutes: p.meta?.minutes?.[t.id], kcs: t.qualification === 'concept' || t.qualification === 'retained' ? model.info[t.id]?.kcs || [] : [], code: t.qualification === 'code' || !!p.meta?.codeRetained?.includes(t.id) }));
    const lastPart = p.parts[p.parts.length - 1];
    if (lastPart.submittedDay == null) continue;
    if (!remaining.length) continue;
    const due = nextStudyDay(lastPart.submittedDay, study);
    if (due > d) continue;
    out.push({ id: `part:${p.attempt}`, obligation: p.meta?.obligation, attempt: p.attempt, kind: p.kind, blueprint: p.blueprint, priority: PRIORITY.part, cls: 'protected', dueDay: due, since: due, entries: remaining, revision: false, why: `next part of the ${label(p.kind)} you started` });
  }
  return out;
}

export const label = (k) => ({ unit: 'unit test', retest: 'retest', 'lab-check': 'second try', weekly: 'weekly recall', recall: 'recall exam', stage: 'stage exam', final: 'final test', mock: 'mock' }[k] || k);

// The day a unit's test was last handed in, or null.
export function unitTestDay(E, uid) {
  const done = papersFor(E, `unit:${uid}`).filter(handedIn);
  return done.length ? Math.max(...done.map((p) => p.doneDay)) : null;
}

// The questions that come back after a unit test: for a lesson whose questions did not hold (after its fix-up), for one
// practised twice that has since got there, and, once, for one an older test left without a verdict (it asked too
// little of it to say). `ready` false: the plan doesn't offer it yet (the fix-up is still to do), though the learner may
// take it now. Null when the lesson has nothing to come back for.
export function retestOf(model, E, id, d) {
  const tp = E.topics[id], info = model.info[id];
  if (!tp || !info || tp.proof.concept || tp.practicedDay == null || claimActive(tp)) return null;
  const fails = tp.failed.length;
  const n = papersFor(E, `retest:${id}`).length;
  const tested = unitTestDay(E, info.unit);
  const stuckOwed = tp.setsBeforePracticed >= 2 && tested != null ? 1 : 0;
  const owed = n < fails + stuckOwed;
  const chance = !fails && !stuckOwed && !n && tested != null;
  if (!owed && !chance) return null;
  const repair = E.actions.find((a) => a.target === id && a.kind === 'repair' && a.status === 'done' && a.doneDay >= (tp.lastFailDay ?? -Infinity));
  const stuckRetest = !fails && stuckOwed && owed;
  const ready = chance ? Math.max(tested, tp.practicedDay) : fails ? repair?.doneDay ?? null : tp.practicedDay;
  const due = nextStudyDay(ready ?? tp.lastFailDay ?? d, model.budget.study);
  const why = chance ? `the last test asked too little about ${info.title} to say: one short go, once` : stuckRetest ? `${info.title} was stuck and is now Practiced` : `a few new questions after the fix-up of ${info.title}`;
  return { id: `retest:${id}`, obligation: `retest:${id}`, kind: 'retest', blueprint: 'retest@2', priority: chance ? PRIORITY['recall-aging'] : PRIORITY.retest, cls: 'proof', dueDay: due, since: due, entries: [lessonEntry(model, E, id)], form: 'B', revision: false, why, ready: ready != null, ...(chance ? { chance: true } : {}) };
}

// The second try at a lesson's writing (form B's task), after a unit paper whose task did not pass. A record from before
// the unit test held the writing still has its code check, offered once the unit is tested. It is never locked; the
// plan offers it on the next study day, and after two tries leaves a week.
export function secondTryOf(model, E, id, d) {
  const tp = E.topics[id], info = model.info[id];
  if (!tp || !info || tp.practicedDay == null || tp.proof.code != null || tp.labPassedDay != null || tp.fullProofDay != null) return null;
  const tested = unitTestDay(E, info.unit);
  const old = tp.writeOwed === undefined && info.mode === 'code' && tested != null && papersFor(E, `unit:${info.unit}`).some((p) => p.status === 'done' && p.blueprint === 'unit-test@1');
  if (!old && !(tp.writeOwed && tp.proof.concept != null)) return null;
  const tries = papersFor(E, `lab:${id}`);
  if (tries.some((p) => p.status === 'open')) return null;
  const last = tries.length ? Math.max(...tries.map((p) => p.day)) : null;
  const from = last != null ? last + (tries.length >= 2 ? 6 : 0) : Math.max(tp.labLastFail ?? tp.practicedDay, tested ?? tp.practicedDay);
  const due = nextStudyDay(from, model.budget.study);
  return { id: `lab:${id}`, obligation: `lab:${id}`, kind: 'lab-check', blueprint: 'lab-check@1', priority: PRIORITY['lab-check'], cls: 'proof', short: true, dueDay: due, since: due, entries: [{ id, qualification: 'code', kcs: info.kcs, code: true }], form: old && !tries.length ? 'A' : 'B', revision: false, indivisible: true, why: old ? `${info.title} is Practiced; writing its code is what is left to show` : `you can read ${info.title}; writing it is next` };
}

export function obligations(model, E, d, { extra = [] } = {}) {
  const study = model.budget.study;
  const slotWd = model.budget.slot;
  const list = [];
  const notes = [];
  list.push(...startedPaperParts(model, E, d, study));
  const busy = new Set(list.map((o) => o.obligation));

  for (const uid of model.unitOrder) {
    const ob = `unit:${uid}`;
    if (busy.has(ob) || papersFor(E, ob).some((p) => p.status === 'open' || handedIn(p))) continue;
    const ready = unitReady(model, E, uid);
    if (ready == null) continue;
    const due = nextStudyDay(ready, study);
    if (due > d) continue;
    const o = unitObligation(model, E, uid, due);
    if (o) list.push(o);
  }

  for (const id of model.order) {
    if (!E.topics[id] || !model.info[id] || !model.route.has(id)) continue;
    const retest = retestOf(model, E, id, d);
    if (retest?.ready && !busy.has(retest.id) && retest.dueDay <= d) list.push(retest);
    const second = secondTryOf(model, E, id, d);
    if (second && !busy.has(second.id) && second.dueDay <= d) list.push(second);
  }

  const recallPapers = recallClass(model, E, d, slotWd, study, busy, notes);
  list.push(...recallPapers);
  list.push(...extra.filter((o) => o.dueDay <= d && !papersFor(E, o.obligation).some((p) => p.status === 'done') && !busy.has(o.obligation)).map((o) => ({ priority: PRIORITY[o.kind] ?? 7, cls: 'room', since: o.dueDay, ...o, id: o.id || o.obligation })));

  if (isStudyDay(d, study) && d === slotOnOrAfter(d, slotWd) && list.some((o) => o.recallClass && o.dueDay === d)) {
    for (const o of list) if (o.kind === 'unit' && o.dueDay === d) { o.movedFromSlot = true; o.blockedToday = true; o.why += ' (moved off the weekly slot: one recall-class paper a slot)'; }
  }
  list.sort((a, b) => a.priority - b.priority || a.since - b.since || (a.id < b.id ? -1 : 1));
  return { list: list.filter((o) => !noQuestions(E, o.obligation, d)), notes, held: heldKcs(model, E, d) };
}

function unitHasTest(model, E, uid) {
  return papersFor(E, `unit:${uid}`).some(handedIn);
}

function recallClass(model, E, d, slotWd, study, busy, notes) {
  const out = [];
  const slotToday = isStudyDay(d, study) && d === slotOnOrAfter(d, slotWd);
  const heldTopics = new Map();
  for (const [, h] of heldKcs(model, E, d)) heldTopics.set(h.topic, h);
  const inOpen = new Set(Object.values(E.papers).filter((p) => p.status === 'open').flatMap((p) => p.manifest.topics.filter((t) => t.qualification === 'retained' || t.qualification === 'audit').map((t) => t.id)));
  const eligible = model.order.filter((id) => E.topics[id] && model.info[id] && model.route.has(id) && !inOpen.has(id) && eligibleRetained(E.topics[id], model.info[id], d)).sort((a, b) => retainedQual(E.topics[a], model.info[a]).p - retainedQual(E.topics[b], model.info[b]).p);
  const audits = auditsDue(model, E, d);
  const retainedEntries = (ids) => ids.map((id) => { const r = eligibleRetained(E.topics[id], model.info[id], d); return { id, qualification: 'retained', code: r.q === 'code', kcs: model.info[id].kcs, held: heldTopics.has(id) }; });

  const ut = lastUnitTestDay(model, E);
  const allTested = ut.done;
  const finalDone = papersFor(E, 'final').some((p) => p.status === 'done');
  const finalBusy = busy.has('final') || papersFor(E, 'final').some((p) => p.status === 'open');
  let finalDue = null;
  if (allTested && !finalDone && !finalBusy) {
    const anchor = ut.day ?? lastAuditDay(model, E);
    if (anchor != null) finalDue = nextStudyDay(anchor + 6, study);
  }
  if (finalDue != null && finalDue <= d) {
    const entries = finalEntries(model, E, d, retainedEntries, audits);
    if (entries.length) out.push({ id: 'final', obligation: 'final', kind: 'final', blueprint: 'final@1', priority: PRIORITY.final, cls: 'proof', dueDay: finalDue, since: finalDue, entries, revision: true, recallClass: true, recall: !model.small, why: model.small ? 'first study day ≥ 7 days after the last unit test' : 'the final absorbs the last stage exam and any due recall' });
  }

  const rc = model.small ? null : recallCounter(model, E);
  const stage = currentStage(model, E);
  const unstarted = stage.units.filter((u) => !unitStarted(model, E, u)).length;
  if (rc && rc.C >= rc.K && eligible.length) {
    const merges = unstarted <= 1;
    if (merges) notes.push({ text: `recall exam (C = ${rc.C} ≥ ${rc.K}) merges into the ${stage.last ? 'final' : `${stage.title} exam`}` });
    else if (!busy.has(`recall:${rc.i}`) && !papersFor(E, `recall:${rc.i}`).length) {
      const since = slotOnOrAfter(firstEligibleDay(model, E, rc.reachedDay ?? d), slotWd);
      if (since <= d && (slotToday || d > since)) out.push({ id: `recall:${rc.i}`, obligation: `recall:${rc.i}`, kind: 'recall', blueprint: 'recall@1', priority: d - since >= 7 ? PRIORITY['recall-aging'] : PRIORITY.recall, cls: 'room', dueDay: since, since, entries: [...retainedEntries(eligible), ...audits.map((id) => ({ id, qualification: 'audit', kcs: [] }))], revision: true, recallClass: true, recall: true, why: `${rc.C} topics proven since the last recall (trigger ${rc.K})` });
    }
  }
  for (const s of model.stages) {
    if (!s.exam || s.last) continue;
    const ob = `stage:${s.id}`;
    if (busy.has(ob) || papersFor(E, ob).length) continue;
    const tested = s.units.every((u) => !model.units[u].route.length || model.units[u].route.every((id) => claimedOrKept(E.topics[id])) || unitHasTest(model, E, u));
    if (!tested) continue;
    const tests = s.units.flatMap((u) => papersFor(E, `unit:${u}`).filter(handedIn).map((p) => p.doneDay));
    if (!tests.length) continue;
    const since = slotOnOrAfter(Math.max(...tests) + 1, slotWd);
    if (since > d) continue;
    const entries = model.order.filter((id) => s.units.includes(model.info[id]?.unit) && model.route.has(id)).map((id) => ({ id, qualification: 'sampled', kcs: [] }));
    const merged = rc && rc.C >= rc.K;
    out.push({ id: ob, obligation: ob, kind: 'stage', blueprint: 'stage@1', priority: PRIORITY.stage, cls: 'room', dueDay: since, since, entries: [...retainedEntries(eligible), ...entries], revision: true, recallClass: true, recall: merged, why: `every unit of ${s.title} is tested${merged ? '; carries the merged recall exam' : ''}` });
  }

  const recallToday = out.some((o) => o.recallClass && o.dueDay <= d);
  const S = slotOnOrAfter(d - 6, slotWd);
  const weeklyOb = `weekly:${dateOf(S)}`;
  if (!busy.has(weeklyOb) && !papersFor(E, weeklyOb).length && S <= d && (slotToday || S < d)) {
    const heldS = new Map();
    for (const [, h] of heldKcs(model, E, S)) heldS.set(h.topic, h);
    const eligS = eligible.filter((id) => eligibleRetained(E.topics[id], model.info[id], S));
    const auditsS = auditsDue(model, E, S);
    if (heldS.size || eligS.length || auditsS.length) {
      const heldElig = [...heldS.keys()].filter((id) => eligibleRetained(E.topics[id], model.info[id], d));
      const others = eligible.filter((id) => !heldElig.includes(id));
      const entries = [...audits.map((id) => ({ id, qualification: 'audit', kcs: [] })), ...retainedEntries([...heldElig, ...others])];
      if (entries.length && !(recallToday && slotToday)) {
        const protectedPaper = heldElig.length > 0 && d === S;
        out.push({ id: weeklyOb, obligation: weeklyOb, kind: 'weekly', blueprint: 'weekly@1', priority: protectedPaper ? PRIORITY.held : PRIORITY.weekly, cls: protectedPaper ? 'protected' : 'room', dueDay: S, since: S, entries, heldCount: heldElig.length, revision: false, recallClass: true, why: protectedPaper ? `carries ${heldElig.length} held topic${heldElig.length > 1 ? 's' : ''}: their reviews fold into it` : audits.length && !eligible.length ? 'audit-only: claims ≥ 3 days old' : 'weekly slot: eligible Retained contracts' });
      } else if (entries.length && recallToday && slotToday) {
        const host = out.find((o) => o.recallClass && o.dueDay <= d);
        for (const e of entries) if (!host.entries.some((x) => x.id === e.id)) host.entries.unshift(e);
        host.carriesHeld = heldElig.length;
      }
    }
  }
  return out;
}

function firstEligibleDay(model, E, from = -Infinity) {
  let best = Infinity;
  for (const id of model.order) {
    const tp = E.topics[id];
    if (!tp || tp.firstProofDay == null) continue;
    const start = Math.max(tp.firstProofDay + 7, from);
    const retained = [tp.retained.concept, tp.retained.code].filter((x) => x != null);
    if (!retained.length || start < Math.min(...retained)) best = Math.min(best, start);
  }
  return best;
}

function finalEntries(model, E, d, retainedEntries, audits) {
  const route = model.order.filter((id) => model.route.has(id));
  const elig = route.filter((id) => E.topics[id] && eligibleRetained(E.topics[id], model.info[id], d));
  const out = [...audits.map((id) => ({ id, qualification: 'audit', kcs: [] })), ...retainedEntries(elig)];
  for (const id of route) if (!out.some((e) => e.id === id)) out.push({ id, qualification: 'sampled', kcs: [] });
  return out;
}

export function analysisDue(E, d) {
  return Object.values(E.papers).filter((p) => p.status === 'done' && !p.analysisDone && p.doneDay <= d).map((p) => {
    const minutes = p.parts.reduce((a, x) => a + x.minutes, 0);
    return { attempt: p.attempt, kind: p.kind, minutes: analysisMinutes(minutes), paperMinutes: minutes, doneDay: p.doneDay };
  });
}

export function isRecallClass(kind) { return RECALL_CLASS.has(kind); }
