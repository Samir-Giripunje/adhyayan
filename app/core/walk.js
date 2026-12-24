import { atDay, dateOf, isStudyDay } from './cal.js';
import { applyEvent, emptyEvidence, flushRatings, RULES, CLOSED_TYPES, isOpenItem, READ_RULE } from './evidence.js';
import { planDay } from './planner.js';
import { freezeSet, freezeHalfway, reviewSession, practicePool, codeTasks, codeWanted } from './assemble.js';
import { writtenTask, isWritten, selfCheck, pointsOf } from './written.js';
import { assemblePaper, partItems, topicMinutes } from './blueprint.js';
import { obligations } from './obligations.js';
import { analyse } from './analysis.js';
import { analysisMinutes } from './contracts.js';

export { CLOSED_TYPES };

export function makeWalker({ model, items, sealed = {}, admission = null, learner = {}, extra = [], dev = 'walk', events = [], hour = 9 }) {
  const info = model.info;
  const lookup = {};
  for (const [t, xs] of Object.entries(items)) for (const it of xs) lookup[it.id] = it;
  for (const s of Object.values(sealed)) for (const it of [...(s.A || []), ...(s.B || []), ...(s.transfer || [])]) lookup[it.id] = it;
  const E = emptyEvidence();
  const log = [];
  let seq = 0;
  let clockDay = null, minute = 0;
  const attemptOf = {};
  for (const ev of events) { applyEvent(E, ev, info); seq = Math.max(seq, ev.seq || 0); }

  function emit(type, payload) {
    seq += 1;
    const ts = atDay(clockDay, hour) + (minute++) * 1000;
    const ev = { v: 1, id: `ev-${dev}-${seq}`, dev, seq, ts, day: dateOf(clockDay), type, ...payload };
    if (!CLOSED_TYPES.has(type)) { ev.t = ts; ev.rules = RULES; }
    log.push(ev);
    applyEvent(E, ev, info);
    return ev;
  }

  const answer = (ctx, it, extraInfo = {}) => {
    const a = (learner.answer && learner.answer({ ctx, item: it, topic: it.topic, day: clockDay, ...extraInfo })) || {};
    return { correct: a.correct ?? true, confidence: a.confidence ?? 'think', seconds: a.seconds ?? it.est_seconds ?? 60, assisted: !!a.assisted, blank: !!a.blank };
  };

  function graded(ctx, it, ref, extraFields = {}) {
    const a = answer(ctx, it, { ...extraFields, ref });
    return emit('graded', { item: it.id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: extraFields.kcs || it.kcs, ctx, ref, slot: extraFields.slot ?? null, correct: a.blank ? false : a.correct, blank: a.blank, first: extraFields.first ?? true, assisted: a.assisted, revealed: false, confidence: a.confidence, hints: 0, seconds: a.seconds, misconception: a.correct ? null : (it.options || []).find((o) => !o.correct && o.misconception)?.misconception || null, ...(extraFields.extra ? { extra: true } : {}), ...(extraFields.mends ? { mends: extraFields.mends } : {}) });
  }

  const sliced = {};
  for (const ev of events) if (ev.type === 'lesson.slice') sliced[`${ev.topic}/${ev.beat}`] = (sliced[`${ev.topic}/${ev.beat}`] || 0) + ev.minutes;

  function readBeat(topic, b) {
    const ti = info[topic];
    emit('lesson.beat', { topic, beat: b.id, part: b.part, kcs: b.kcs, minutes: b.min });
    const partBeats = ti.beats.filter((x) => x.part === b.part);
    if (partBeats.every((x) => E.topics[topic].beats.has(x.id)) && !E.topics[topic].parts.has(b.part)) emit('study.encounter', { topic, topic_version: ti.version || 1, part: b.part, kcs: [...new Set(partBeats.flatMap((x) => x.kcs))], minutes: partBeats.reduce((a, x) => a + x.min, 0), source: 'lesson' });
  }

  function doLearn(it) {
    const ti = info[it.topic];
    const tp = E.topics[it.topic];
    if (it.partial) {
      const { beat, min } = it.partial;
      emit('lesson.slice', { topic: it.topic, beat, minutes: min });
      // A beat longer than the day goes on where it stopped: once the days' minutes add up to it, it is read.
      const b = ti.beats.find((x) => x.id === beat);
      const key = `${it.topic}/${beat}`;
      sliced[key] = (sliced[key] || 0) + min;
      if (sliced[key] >= b.min) readBeat(it.topic, b);
      return;
    }
    for (const bid of it.beats) readBeat(it.topic, ti.beats.find((x) => x.id === bid));
    if (it.exit && (!E.topics[it.topic]?.exitAttempted || it.retryExit)) {
      const used = new Set();
      (ti.exit || []).forEach((id, i) => {
        if (E.topics[it.topic]?.exitSlots[i + 1]?.correct || E.topics[it.topic]?.exitSlots[i + 1]?.open) return;
        const tried = E.topics[it.topic]?.exitSlots[i + 1]?.items || [];
        let cur = tried.length ? (items[it.topic] || []).find((x) => x.use === 'set' && x.level <= 2 && !E.exposure.has(x.id) && x.kcs.some((k) => lookup[id].kcs.includes(k)) && !['judged', 'code'].includes(x.class)) : lookup[id];
        for (let tries = 0; cur && tries < 4; tries++) {
          used.add(cur.id);
          const g = graded('exit', cur, it.topic, { slot: i + 1 });
          if (g.correct || isOpenItem(cur)) break; // an open item is practice: answered once, never retried
          cur = (items[it.topic] || []).find((x) => x.use === 'set' && x.level <= 2 && !used.has(x.id) && !E.exposure.has(x.id) && x.kcs.some((k) => lookup[id].kcs.includes(k)) && !['judged', 'code'].includes(x.class));
        }
      });
    }
  }

  function doSet(it, day, plan) {
    const open = it.topics.find((t) => t.open);
    let manifest;
    if (open) manifest = E.sets[open.open].manifest;
    else {
      manifest = freezeSet({ id: `set-${dateOf(day)}-${seq}`, created: new Date(atDay(day, hour)).toISOString(), day, scope: it.topics.map((t) => ({ id: t.id, kcs: t.kcs })), model, E, items, seed: `${dev}:${day}:${seq}`, S: plan.S });
      emit('set.frozen', { manifest });
    }
    for (const row of manifest.items) {
      const x = lookup[row.item];
      if (!x || E.sets[manifest.id].answers?.[row.item]) continue;
      // a written answer is checked by the learner, never graded
      if (isWritten(x)) { const ticked = pointsOf(x).map((c) => c.id); emit('written.checked', { item: x.id, topic: x.topic, ref: manifest.id, ticked, stuck: false, done: selfCheck(x, ticked).done }); continue; }
      graded('set', x, manifest.id, { slot: row.slot, extra: row.slot === 'interleave' && /extra practice/.test(row.reason) });
    }
    // what was missed comes back at the end of the same practice until it is right (the last try is taken as right)
    for (const t of it.topics) for (const id of Object.keys(E.topics[t.id]?.missed || {})) {
      const x = lookup[id];
      for (let tries = 0; x && E.topics[t.id].missed[id] && tries < 3; tries++) graded('extra', x, `retry:${manifest.id}`, { extra: true, first: false, mends: id });
      if (x && E.topics[t.id].missed[id]) emit('graded', { item: x.id, version: x.version, family: x.family, kind: x.kind, cls: x.class, level: x.level, topic: x.topic, kcs: x.kcs, ctx: 'extra', ref: `retry:${manifest.id}`, slot: null, correct: true, first: false, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: 30, misconception: null, extra: true, mends: id });
    }
    emit('set.submitted', { set: manifest.id });
  }

  function doHalfway(it, day) {
    const manifest = freezeHalfway({ id: `half-${it.ref}-${day}`, created: new Date(atDay(day, hour)).toISOString(), unit: it.ref, topics: it.topics, model, E, items, seed: `${dev}:half:${day}` });
    emit('set.frozen', { manifest });
    for (const row of manifest.items) graded('halfway', lookup[row.item], manifest.id, { slot: 'halfway' });
    emit('set.submitted', { set: manifest.id });
  }

  function doPaper(it, day) {
    const ob = it.ob;
    let attempt = ob.attempt;
    if (!attempt) {
      attempt = `${ob.kind}-${dateOf(day)}-${seq + 1}`.replace(/[^a-z0-9-]/g, '-');
      const res = assemblePaper({ ob, model, E, sealed, items, attempt });
      if (ob.kind === 'mock' && !res.manifest.topics.length) res.manifest.topics = ob.entries.map((e) => ({ id: e.id, qualification: 'sampled', items: [] }));
      if (!res.manifest.topics.length) return null;
      emit('paper.created', { attempt, blueprint: ob.blueprint, manifest: res.manifest });
      const tm = topicMinutes(res.manifest, lookup);
      const minutes = Object.fromEntries(Object.entries(tm).map(([t, m]) => [t, m || ob.entries.find((e) => e.id === t)?.minutes || 0]));
      emit('paper.meta', { attempt, meta: { obligation: ob.obligation, unit: ob.unit, recall: !!ob.recall, minutes, codeRetained: ob.entries.filter((e) => e.code && e.qualification === 'retained').map((e) => e.id), pending: res.pending } });
    }
    attemptOf[ob.id] = attempt;
    const p = E.papers[attempt];
    const inParts = new Set(p.parts.flatMap((x) => x.topics));
    const topics = it.part.map((e) => e.id).filter((id) => p.manifest.topics.some((t) => t.id === id) && !inParts.has(id));
    if (!topics.length) return attempt;
    const partNo = p.parts.length;
    const ids = partItems(p.manifest, topics, lookup, attempt);
    emit('paper.cut', { attempt, part: partNo, topics, minutes: it.min, items: ids });
    emit('paper.started', { attempt, part: partNo });
    let blanks = 0;
    for (const id of ids) { const g = graded('paper', lookup[id], attempt, { attempt, kind: p.kind }); if (g.blank) blanks++; }
    emit('paper.submitted', { attempt, part: partNo, rule: READ_RULE, answered: ids.length - blanks, blanks, minutes: it.min });
    for (const t of p.manifest.topics.filter((x) => x.qualification === 'audit' && topics.includes(x.id))) emit('claim.audit', { topic: t.id, result: E.topics[t.id]?.claim?.audit === 'kept' ? 'kept' : 'unclaimed' });
    return attempt;
  }

  function doAnalysis(attempt, day, minutes) {
    const p = E.papers[attempt];
    if (!p || p.analysisDone || p.status !== 'done') return;
    for (const id of p.manifest.topics.flatMap((t) => t.items)) {
      const g = p.graded[id];
      if (g?.correct) continue;
      const again = learner.reviewPass ? learner.reviewPass({ item: lookup[id], topic: g?.topic, attempt }) : false;
      emit('review.pass', { attempt, item: id, correct: !!again });
    }
    const a = analyse({ paper: E.papers[attempt], lookup, model, E, day });
    for (const l of a.losses) emit('analysis.confirm', { attempt, item: l.item, cause: l.suggested });
    emit('analysis.done', { attempt, minutes: minutes ?? analysisMinutes(p.parts.reduce((s, x) => s + x.minutes, 0)), actions: a.actions });
    return a;
  }

  function doHandsOn(it, day) {
    let left = it.min;
    for (const id of model.order) {
      const ti = info[id], tp = E.topics[id];
      if (!ti || ti.mode !== 'code' || !tp || tp.studiedDay == null || tp.codePracticeDay != null) continue;
      const code = practicePool(items, id, { includeCode: true }).find((x) => x.class === 'code' && !E.items[x.id]?.everCorrect);
      if (!code || left < 12) continue;
      graded('lab', code, `lab:${it.ref}`);
      left -= 15;
    }
    emit('handson.done', { unit: it.ref, ref: it.ref, kind: 'lab', minutes: it.min });
  }

  function studyDay(day, { D_day, reviewMore = 0, skip = false } = {}) {
    clockDay = day; minute = 0;
    flushRatings(E, day);
    if (!isStudyDay(day, model.budget.study) || skip) return null;
    if (D_day != null && D_day !== model.budget.D) emit('budget.change', { D_day, reason: 'walk override' });
    const plan = planDay({ model, E, day, D_day, admission, extra, reviewMore, stock: (t) => practicePool(items, t).filter((x) => !E.exposure.has(x.id)).length, codeFor: (t, kcs) => codeTasks(items, t, E, { kcs, max: codeWanted(E.topics[t], kcs), day }), writtenFor: (t, kcs) => writtenTask(items, t, E, { kcs, day }) });
    emit('plan.day', { D_day: plan.D_day, R: plan.R, R_day: plan.R_day, s: plan.s, h: plan.h, K: plan.K, items: plan.items.map((x) => ({ kind: x.kind, ref: String(x.ref), min: x.min, why: x.why })), admitted: plan.admitted, binding: plan.binding, deferred_min: plan.deferredMin });
    for (const h of plan.held) if (!E.holds.some((x) => x.kc === h.kc && x.slot === dateOf(h.slot))) emit('hold', { kc: h.kc, topic: h.topic, slot: dateOf(h.slot) });
    let lastAttempt = null;
    const run = learner.execute ? learner.execute(plan, day, E) : plan.items.map((it) => ({ it, min: it.min }));
    for (const { it, min } of run) {
      switch (it.kind) {
        case 'review': for (const r of reviewSession(model, E, items, it.kcs)) if (r.item) graded('review', r.item, 'reviews', { kcs: [r.kc] }); break;
        case 'revision': emit('revision.done', { ref: it.ref, minutes: it.min }); break;
        case 'paper': lastAttempt = doPaper(it, day); break;
        case 'analysis': doAnalysis(it.pending ? attemptOf[it.ref] ?? lastAttempt : it.ref, day, it.of ?? it.min); break;
        case 'halfway': doHalfway(it, day); break;
        case 'repair': emit('repair.done', { attempt: it.action.attempt, index: it.action.index, minutes: it.min }); break;
        case 'learn': doLearn(it); break;
        case 'set': doSet(it, day, plan); break;
        case 'hands-on': doHandsOn(min === it.min ? it : { ...it, min }, day); break;
        case 'lab-practice': { const code = practicePool(items, it.topic, { includeCode: true }).find((x) => x.class === 'code' && !E.topics[it.topic]?.seenItems.has(x.id)) || practicePool(items, it.topic, { includeCode: true }).find((x) => x.class === 'code'); if (code) graded('lab', code, `lab:${it.topic}`); emit('handson.done', { unit: model.info[it.topic].unit, ref: it.topic, kind: 'code-practice', minutes: it.min }); break; }
        case 'debrief': break;
        default: break;
      }
    }
    emit('day.closed', {});
    return plan;
  }

  function run(from, to, opts = {}) {
    const plans = [];
    for (let d = from; d <= to; d++) {
      const p = studyDay(d, { ...(opts.days?.[d] || {}), D_day: opts.days?.[d]?.D_day ?? opts.D_day });
      if (p) plans.push(p);
      if (opts.until && opts.until(E, d)) break;
    }
    clockDay = to + 1; flushRatings(E, to + 1);
    return plans;
  }

  return { E, log, emit, studyDay, run, lookup, setDay: (d) => { clockDay = d; minute = 0; }, obligations: (d) => obligations(model, E, d, { extra }) };
}

export function courseComplete(model, E) {
  const route = model.order.filter((id) => model.route.has(id));
  const finalDone = Object.values(E.papers).some((p) => p.meta?.obligation === 'final' && p.status === 'done');
  return finalDone && route.every((id) => E.topics[id]?.fullProofDay != null || E.topics[id]?.claim?.audit === 'kept');
}
