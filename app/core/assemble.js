import { rng, shuffle, hashStr, DAY_MS } from './util.js';
import { DONE_RULE, firstSetItems, setMinutes, cardDueDay, kcRecall } from './evidence.js';
import { HALFWAY_MIN } from './planner.js';
import { writtenTask, writtenMinutes, isWritten } from './written.js';

const ORIGIN_RANK = { static: 0, frozen: 1, generated: 2, 'curated-ref': 3 };
const PRACTICE_USES = new Set(['set']);
export const itemHash = (it) => hashStr(`${it.id}@${it.version}:${it.prompt_md || ''}`).toString(16);

export function practicePool(items, topic, { includeCode = false } = {}) {
  return (items[topic] || []).filter((x) => PRACTICE_USES.has(x.use) && x.class !== 'judged' && (includeCode || x.class !== 'code'));
}

// Code tasks (write or repair Python) sit in a set on top of its other questions: one or two, chosen apart from the rest
// (they take minutes, not seconds, so they never crowd out coverage). `max` is how many are wanted; a task counts as
// done only once passed, so one the learner left or failed comes back on a later day, after the unseen ones.
export const codeMinutes = (x) => Math.max(1, Math.round((x.est_seconds || 300) / 60));
export const isCodeTask = (x) => x.class === 'code';
export function codeTasks(items, topic, E, { kcs = null, max = 2, day = null } = {}) {
  const want = kcs ? new Set(kcs) : null;
  const open = new Set(Object.values(E.sets || {}).filter((s) => s.status === 'open').flatMap((s) => s.manifest.items.map((r) => r.item)));
  const fresh = (x) => (E.exposure.has(x.id) ? 1 : 0);
  const cands = practicePool(items, topic, { includeCode: true }).filter((x) => isCodeTask(x) && !open.has(x.id)
    && (!want || x.kcs.every((k) => want.has(k))) && !(E.items?.[x.id]?.solved ?? E.items?.[x.id]?.everCorrect) && !(day != null && E.items?.[x.id]?.lastDay >= day));
  // of two tasks one is written from scratch and one is mended, where the lesson has both: the writing one leads
  const mends = (x) => (x.kind === 'debug' ? 1 : 0);
  const order = (a, b) => fresh(a) - fresh(b) || mends(a) - mends(b) || a.level - b.level || (a.id < b.id ? -1 : 1);
  const first = cands.slice().sort(order)[0];
  if (!first || max < 1) return [];
  const adds = (x) => (x.kcs.some((k) => !first.kcs.includes(k)) ? 0 : 1);
  const second = max > 1 && cands.filter((x) => x.id !== first.id).sort((a, b) => fresh(a) - fresh(b) || (mends(a) === mends(first)) - (mends(b) === mends(first)) || adds(a) - adds(b) || b.level - a.level || (a.id < b.id ? -1 : 1))[0];
  return second ? [first, second].sort((a, b) => a.level - b.level) : [first];
}

// The lesson's own quick-check questions still to ask: the slots never answered, and with `retry` those answered wrong.
// A missed slot is asked with another question of the same idea; when no unseen one is left an earlier one comes back
// (one never answered right first, the oldest first), so a slot can always be got right. An open item is shown once.
export function exitRows(model, E, items, lookup, topics, { retry = false, avoid = new Set() } = {}) {
  const out = [];
  const used = new Set(avoid);
  for (const t of topics) {
    const tp = E.topics[t];
    (model.info[t]?.exit || []).forEach((id, k) => {
      const slot = k + 1;
      const s = tp?.exitSlots?.[slot];
      if (s?.correct || s?.open) return;
      if (s && !retry) return;
      const orig = lookup[id];
      if (!orig) return;
      let it = orig;
      if (s) {
        const like = (items[t] || []).filter((x) => x.use === 'set' && x.level <= 2 && !used.has(x.id) && x.kcs.some((kc) => orig.kcs.includes(kc)) && x.class !== 'judged' && x.class !== 'code');
        const rank = (x) => [E.items[x.id]?.everCorrect ? 1 : 0, E.items[x.id]?.lastDay ?? -1];
        it = like.find((x) => !E.exposure.has(x.id)) || [orig, ...like].filter((x) => !used.has(x.id)).sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1])[0] || orig;
      }
      used.add(it.id);
      out.push({ key: `exit:${t}:${slot}:${it.id}`, item: it, ctx: 'exit', topic: t, slot, label: 'Quick check', seed: `exit:${t}`, labelCtx: { ctx: 'exit', firstLearning: true } });
    });
  }
  return out;
}

// Whether a kept set still has a question to put: one whose questions have all left the course is not a step.
export const askable = (set, lookup) => set.manifest.items.some((r) => lookup[r.item]);

// A set after a lesson (the first on a topic, or one with ideas not practised yet) asks for two code tasks, a later
// one for one.
export function codeWanted(tp, kcs) { return !tp || tp.setKcs.size === 0 || kcs.some((k) => !tp.setKcs.has(k)) ? 2 : 1; }

// Code comes on top of the sets' share of the day (S). Only on a short day, when the set would take more than twice that
// share, is the second task of a topic left out: every topic with a task keeps one.
export function fitCode(perTopic, base, S) {
  const total = () => perTopic.reduce((a, xs) => a + xs.reduce((b, x) => b + codeMinutes(x), 0), 0);
  for (let i = perTopic.length - 1; i >= 0 && base + total() > 2 * S; i--) if (perTopic[i].length > 1) perTopic[i] = perTopic[i].slice(0, 1);
  return total();
}

export function laterSetItems(info) { return info.size === 'micro' ? 3 : 4; }

function levelTargets(c, rung, exitPassed) {
  const out = [];
  if (rung < 2) out.push(1);
  const top = exitPassed && c - out.length > 1 ? 1 : 0;
  while (out.length < c - top) out.push(rung);
  if (top) out.push(Math.min(5, rung + 1));
  return out;
}

function nearestLevels(L, wide = false) { return (wide ? [L, L + 1, L - 1, L + 2, L - 2, L + 3, L - 3, L + 4, L - 4] : [L, L + 1, L - 1, L + 2, L - 2, L + 3]).filter((x) => x >= 1 && x <= 5); }

export function pickItems(pool, targets, { seen, kcOrder, chosen = new Set(), r, allowSeen = false, wide = false }) {
  const picked = [];
  const kinds = new Set();
  const covered = new Set();
  const order = shuffle(pool, r).sort((a, b) => (ORIGIN_RANK[a.origin] ?? 9) - (ORIGIN_RANK[b.origin] ?? 9));
  for (const L of targets) {
    let best = null;
    for (const lv of nearestLevels(L, wide)) {
      const cands = order.filter((x) => x.level === lv && !chosen.has(x.id) && (allowSeen || !seen.has(x.id)));
      if (!cands.length) continue;
      const need = kcOrder.find((k) => !covered.has(k) && cands.some((x) => x.kcs.includes(k)));
      const score = (x) => (need && x.kcs.includes(need) ? 0 : 2) + (kinds.has(x.kind) ? 1 : 0);
      best = cands.slice().sort((a, b) => score(a) - score(b))[0];
      break;
    }
    if (!best) continue;
    chosen.add(best.id); picked.push(best); kinds.add(best.kind); best.kcs.forEach((k) => covered.add(k));
  }
  if (kinds.size < 2 && picked.length >= 2) {
    const alt = order.find((x) => !chosen.has(x.id) && (allowSeen || !seen.has(x.id)) && !kinds.has(x.kind) && x.level === picked[picked.length - 1].level);
    if (alt) { chosen.delete(picked[picked.length - 1].id); picked[picked.length - 1] = alt; chosen.add(alt.id); }
  }
  return picked;
}

const kcProbeOrder = (E, kcs) => kcs.slice().sort((a, b) => (E.kcs[a]?.probed ?? -Infinity) - (E.kcs[b]?.probed ?? -Infinity) || (a < b ? -1 : 1));

export function freezeSet({ id, created, day, mode = 'session', scope, model, E, items, seed, S = Infinity, reviewLeft = 0, reviewedToday = new Set() }) {
  const r = rng(String(seed));
  const seen = E.exposure;
  const chosen = new Set();
  const rows = [];
  const scopeTopics = [];
  const pending = [];
  const rungs = {};
  const tasks = []; // per topic in scope order: its code tasks
  const writing = []; // per topic that has one: its written task (the set takes one of them)
  for (const sc of scope) {
    const info = model.info[sc.id];
    const tp = E.topics[sc.id];
    const first = !tp || tp.setKcs.size === 0;
    const c = first ? firstSetItems(sc.kcs.length) : laterSetItems(info);
    const rung = tp?.ladder?.rung ?? 2;
    rungs[sc.id] = rung;
    const exitPassed = tp?.exitPassedDay != null;
    const pool = practicePool(items, sc.id).filter((x) => x.kcs.some((k) => sc.kcs.includes(k)));
    const picked = pickItems(pool, levelTargets(c, rung, exitPassed), { seen, kcOrder: kcProbeOrder(E, sc.kcs), chosen, r });
    const code = codeTasks(items, sc.id, E, { kcs: sc.kcs, max: codeWanted(tp, sc.kcs), day });
    for (const x of code) chosen.add(x.id);
    tasks.push(code);
    const written = writtenTask(items, sc.id, E, { kcs: sc.kcs, day });
    if (written) writing.push({ it: written, slot: 'current', topic: sc.id, reason: 'write an answer and check it yourself' });
    const coveredKcs = new Set([...picked, ...code].flatMap((x) => x.kcs));
    const missing = sc.kcs.filter((k) => !coveredKcs.has(k));
    if (missing.length) {
      const fill = pickItems(pool.filter((x) => x.kcs.some((k) => missing.includes(k))), missing.map(() => rung), { seen, kcOrder: missing, chosen, r, allowSeen: false, wide: true });
      picked.push(...fill);
      for (const k of missing) if (!fill.some((x) => x.kcs.includes(k))) pending.push(k);
    }
    // A later set on a lesson that is not done yet must be able to finish it: every idea not answered right so far gets
    // a question, and once the unseen ones run out, earlier ones come back (those never right first, oldest first).
    // Without this a lesson whose questions had all been seen could never be done, and its unit's test never opened.
    if (tp?.setDays.length && tp.practicedDay == null) {
      const hit = new Set(tp.setFirst.filter((x) => x.correct && !x.revealed).flatMap((x) => x.kcs));
      const last = (x) => E.items[x.id]?.lastDay ?? -Infinity;
      const again = pool.slice().sort((a, b) => (E.items[a.id]?.everCorrect ? 1 : 0) - (E.items[b.id]?.everCorrect ? 1 : 0) || last(a) - last(b) || (a.id < b.id ? -1 : 1));
      const take = (x) => { if (x && !chosen.has(x.id)) { picked.push(x); chosen.add(x.id); } };
      for (const k of sc.kcs) if (!hit.has(k) && !coveredKcs.has(k) && !picked.some((x) => x.kcs.includes(k))) take(again.find((x) => !chosen.has(x.id) && x.kcs.includes(k)));
      for (const x of again) if (picked.length < c) take(x);
    }
    scopeTopics.push({ id: sc.id, version: info?.version || 1, kcs: sc.kcs, c_t: c, picked, rung });
    for (const it of picked) rows.push({ it, slot: 'current', topic: sc.id, reason: it.level > rung ? `L${it.level}: one above your rung (exit ticket passed)` : it.level < rung ? `L${it.level}: below your rung, for support` : `L${it.level}: at your rung`, level: it.level, rung });
  }
  const current = rows.length;
  const nInter = Math.ceil(0.25 * current);
  const inter = [];
  const scopeIds = new Set(scope.map((x) => x.id));
  let revLeft = reviewLeft;
  const dueKcs = Object.entries(E.kcs).filter(([kc, k]) => k.card && cardDueDay(k.card) <= day && !reviewedToday.has(kc) && k.probed !== day).map(([kc]) => kc);
  const topicOfKc = (kc) => model.order.find((t) => model.info[t]?.kcs.includes(kc));
  for (const kc of dueKcs) {
    if (inter.length >= nInter) break;
    const t = topicOfKc(kc);
    const m = model.info[t]?.mode === 'quiz' ? 1.0 : 1.3;
    if (!t || revLeft < m) continue;
    const it = reviewItem(items[t] || [], kc, model.info[t].mode, E, chosen);
    if (it) { chosen.add(it.id); revLeft -= m; inter.push({ it, slot: 'interleave', topic: t, reason: `due review: ${kc}` }); }
  }
  if (model.archetype === 'pattern-track' && inter.length < nInter) {
    const blind = model.order.filter((t) => !scopeIds.has(t) && E.topics[t]?.studiedDay != null).flatMap((t) => practicePool(items, t).filter((x) => x.kind === 'pattern_id' && x.labels?.hide_in_mixed && !chosen.has(x.id) && !seen.has(x.id)))[0];
    if (blind) { chosen.add(blind.id); inter.push({ it: blind, slot: 'interleave', topic: blind.topic, extra: true, reason: 'blind pattern: label hidden, name the pattern' }); }
  }
  const confusable = [...new Set(scope.flatMap((s) => model.info[s.id]?.confusable || []))].filter((t) => !scopeIds.has(t) && model.info[t] && E.topics[t]?.studiedDay != null); // never a question from a lesson not yet had
  for (const t of confusable) {
    if (inter.length >= nInter) break;
    const it = practicePool(items, t).find((x) => !chosen.has(x.id) && !seen.has(x.id));
    if (it) { chosen.add(it.id); inter.push({ it, slot: 'interleave', topic: t, extra: true, reason: `confusable with ${scope.map((s) => s.id).filter((s) => model.info[s]?.confusable?.includes(t)).join(', ')}: extra practice` }); }
  }
  const claimedPre = [...new Set(scope.flatMap((s) => model.info[s.id]?.requires || []))].filter((t) => E.topics[t]?.claim && model.info[t]);
  for (const t of claimedPre) {
    if (inter.length >= nInter) break;
    const it = practicePool(items, t).find((x) => !chosen.has(x.id) && !seen.has(x.id));
    if (it) { chosen.add(it.id); inter.push({ it, slot: 'interleave', topic: t, extra: true, reason: 'claimed prerequisite: extra practice' }); }
  }
  if (inter.length < nInter) {
    const units = new Set(scope.map((s) => model.info[s.id]?.unit));
    const earlier = model.order.filter((t) => model.info[t] && !units.has(model.info[t].unit) && E.topics[t]?.practicedDay != null && model.units[model.info[t].unit].index < Math.min(...[...units].map((u) => model.units[u]?.index ?? 0)));
    const kcs = earlier.flatMap((t) => model.info[t].kcs.map((kc) => ({ t, kc, R: kcRecall(E, kc, (day + 0.5) * DAY_MS) ?? 1 }))).sort((a, b) => a.R - b.R || (a.kc < b.kc ? -1 : 1));
    for (const { t, kc } of kcs) {
      if (inter.length >= nInter) break;
      const it = practicePool(items, t).find((x) => x.kcs.includes(kc) && !chosen.has(x.id));
      if (it) { chosen.add(it.id); inter.push({ it, slot: 'interleave', topic: t, extra: true, reason: `lowest-recall KC from an earlier unit (${kc}): extra practice` }); }
    }
  }
  const scopeKcs = new Set(scope.flatMap((s) => s.kcs));
  const stretchPool = scope.flatMap((s) => practicePool(items, s.id)).filter((x) => !chosen.has(x.id) && !seen.has(x.id) && x.level >= 3 && x.level <= 4 && x.kcs.filter((k) => scopeKcs.has(k)).length >= 2);
  const stretch = stretchPool.length ? [{ it: stretchPool[0], slot: 'stretch', topic: stretchPool[0].topic, reason: `integration: ${stretchPool[0].kcs.filter((k) => scopeKcs.has(k)).length} scope KCs at L${stretchPool[0].level}` }] : [];
  let minutes = scopeTopics.reduce((a, t) => a + setMinutes(t.c_t), 0);
  let interKeep = inter, stretchKeep = stretch;
  if (minutes > S) {
    interKeep = [];
    if (minutes > S) stretchKeep = [];
    let over = minutes - S;
    for (const t of scopeTopics) {
      while (over > 0 && t.picked.length > 3) {
        const counts = {};
        for (const x of t.picked) for (const k of x.kcs) counts[k] = (counts[k] || 0) + 1;
        let at = -1;
        for (let j = t.picked.length - 1; j >= 0; j--) if (t.picked[j].kcs.every((k) => counts[k] > 1)) { at = j; break; }
        const drop = t.picked.splice(at >= 0 ? at : t.picked.length - 1, 1)[0];
        const i = rows.findIndex((x) => x.it.id === drop.id);
        if (i >= 0) rows.splice(i, 1);
        t.c_t -= 1;
        over = scopeTopics.reduce((a, x) => a + setMinutes(x.c_t), 0) - S;
      }
    }
    minutes = Math.min(S, scopeTopics.reduce((a, t) => a + setMinutes(t.c_t), 0));
  }
  // one written answer a set: one the learner has never tried before one that comes back
  const [write] = writing.sort((a, b) => (E.written?.[a.it.id] ? 1 : 0) - (E.written?.[b.it.id] ? 1 : 0));
  const writeMin = write ? writtenMinutes(write.it) : 0;
  const codeMin = fitCode(tasks, minutes + writeMin, S);
  minutes += codeMin + writeMin;
  const blocked = rows.filter((x) => x.level <= x.rung).sort((a, b) => scope.findIndex((s) => s.id === a.topic) - scope.findIndex((s) => s.id === b.topic) || a.level - b.level);
  const mixed = shuffle(rows.filter((x) => x.level > x.rung), r);
  const ordered = [...blocked, ...mixed, ...shuffle(interKeep, r), ...stretchKeep];
  // the first task of a topic comes after one warm-up question on it, the second near the end (before any stretch)
  const codeRow = (x, i, reason) => ({ it: x, slot: 'current', topic: scopeTopics[i].id, reason });
  const late = [];
  tasks.forEach((xs, i) => {
    if (!xs.length) return;
    const at = ordered.findIndex((x) => x.topic === scopeTopics[i].id);
    ordered.splice(at < 0 ? ordered.length : at + 1, 0, codeRow(xs[0], i, 'write or repair code: after a warm-up'));
    if (xs[1]) late.push(codeRow(xs[1], i, 'write or repair code: once you have warmed up'));
  });
  ordered.splice(ordered.length - stretchKeep.length, 0, ...late, ...(write ? [write] : []));
  const mixedRows = mixRows(ordered);
  const manifest = {
    id, created, scope: { mode, topics: scopeTopics.map((t) => ({ id: t.id, version: t.version, kcs: t.kcs, c_t: t.c_t })) }, minutes, seed,
    items: mixedRows.map((x) => ({ item: x.it.id, version: x.it.version, hash: itemHash(x.it), slot: x.slot, reason: x.reason })), rule: DONE_RULE, pending_coverage: [...new Set(pending)], rungs_at_start: rungs, status: 'open',
  };
  return manifest;
}

// The question asked in place of a missed one, at the end of the same practice: another on the same idea where the
// lesson has one (one never seen first), else the same question again. `used`: ids already in the run.
export function comeBack(items, E, orig, used = new Set()) {
  const like = practicePool(items, orig.topic).filter((x) => x.id !== orig.id && !used.has(x.id) && x.level <= Math.max(2, orig.level || 2) && x.kcs.some((k) => orig.kcs.includes(k)) && x.class !== 'code' && x.class !== 'judged');
  return like.find((x) => !E.exposure.has(x.id)) || orig;
}

const writes = (x) => x.class === 'code' || isWritten(x);
// The order of a practice: never more than two questions of one kind in a row while another kind is left, and the
// writing tasks spread between the reading ones (not all at the end). Order is otherwise kept.
export function mixRows(rows, of = (r) => r.it) {
  const reading = rows.filter((r) => !writes(of(r)));
  const writing = rows.filter((r) => writes(of(r)));
  const out = [];
  while (reading.length) {
    const last = out.slice(-2).map((r) => of(r).kind);
    const i = last.length === 2 && last[0] === last[1] ? reading.findIndex((r) => of(r).kind !== last[0]) : 0;
    out.push(...reading.splice(Math.max(0, i), 1));
  }
  const n = out.length;
  writing.forEach((w, k) => out.splice(Math.round(((k + 1) * n) / (writing.length + 1)) + k, 0, w));
  return out;
}

export function reviewItem(pool, kc, mode, E, chosen = new Set()) {
  const want = mode === 'quiz' ? 'mcq' : 'predict';
  const cands = pool.filter((x) => (x.use === 'set' || x.use === 'exit') && x.kcs.includes(kc) && !chosen.has(x.id) && x.class !== 'judged' && x.class !== 'code' && x.class !== 'parts');
  const by = (cls) => cands.filter((x) => x.class === cls).sort((a, b) => (E.items[a.id]?.lastDay ?? -Infinity) - (E.items[b.id]?.lastDay ?? -Infinity) || (a.id < b.id ? -1 : 1));
  return by(want)[0] || by(want === 'mcq' ? 'predict' : 'mcq')[0] || null;
}

export function reviewSession(model, E, items, kcs) {
  const out = [];
  const chosen = new Set();
  for (const kc of kcs) {
    const t = model.order.find((x) => model.info[x]?.kcs.includes(kc));
    if (!t) continue;
    const it = reviewItem(items[t] || [], kc, model.info[t].mode, E, chosen);
    if (it) { chosen.add(it.id); out.push({ kc, topic: t, item: it }); } else out.push({ kc, topic: t, item: null });
  }
  return out;
}

export function freezeHalfway({ id, created, unit, topics, model, E, items, seed }) {
  const r = rng(String(seed));
  const chosen = new Set();
  const per = [];
  for (const t of topics) per.push(shuffle(practicePool(items, t).filter((x) => x.level >= 2 && x.level <= 3 && !E.exposure.has(x.id)), r));
  const picked = [];
  // one code task takes the place of one question, near the end
  const [task] = shuffle(topics, r).flatMap((t) => codeTasks(items, t, E, { max: 1 }).map((x) => ({ it: x, topic: t, reason: 'write or repair code' })));
  const target = Math.min(7, Math.max(5, topics.length * 2)) - (task ? 1 : 0);
  for (let round = 0; picked.length < target && round < 8; round++) for (let i = 0; i < topics.length && picked.length < target; i++) {
    const it = per[i].find((x) => !chosen.has(x.id));
    if (it) { chosen.add(it.id); picked.push({ it, topic: topics[i], reason: `L${it.level} on ${topics[i]}` }); }
  }
  const allKcs = new Set(topics.flatMap((t) => model.info[t].kcs));
  const integ = !picked.length ? null : topics.flatMap((t) => practicePool(items, t)).filter((x) => !chosen.has(x.id) && !E.exposure.has(x.id) && x.level >= 3 && (x.kcs.filter((k) => allKcs.has(k)).length >= 2 || x.kind === 'passage'))[0]
    || topics.flatMap((t) => practicePool(items, t)).find((x) => !chosen.has(x.id) && !E.exposure.has(x.id) && x.level >= 3);
  if (integ) picked.push({ it: integ, topic: integ.topic, reason: 'integration item' });
  if (task) picked.push(task);
  // nothing unseen left: unseen ones of any level, then ones answered before (never right first, the oldest first), so
  // that a mixed practice the learner is sent to always has something to mix
  if (!picked.length) {
    const rank = (x) => (!E.exposure.has(x.id) ? 0 : E.items[x.id]?.everCorrect ? 2 : 1);
    const old = topics.map((t) => shuffle(practicePool(items, t), r).sort((a, b) => rank(a) - rank(b) || (E.items[a.id]?.lastDay ?? -1) - (E.items[b.id]?.lastDay ?? -1)));
    const max = Math.min(7, Math.max(5, topics.length * 2));
    for (let round = 0; picked.length < max && round < max; round++) for (let i = 0; i < topics.length && picked.length < max; i++) {
      const it = old[i][round];
      if (it) picked.push({ it, topic: topics[i], reason: `asked before, on ${topics[i]}` });
    }
  }
  const codeMin = task ? codeMinutes(task.it) : 0;
  const order = mixRows(picked);
  return {
    id, created, scope: { mode: 'unit', topics: topics.map((t) => ({ id: t, version: model.info[t].version || 1, kcs: model.info[t].kcs, c_t: picked.filter((p) => p.topic === t && !isCodeTask(p.it)).length })) }, minutes: HALFWAY_MIN + codeMin, seed,
    items: order.map((x) => ({ item: x.it.id, version: x.it.version, hash: itemHash(x.it), slot: 'halfway', reason: x.reason })), rule: DONE_RULE, pending_coverage: [], rungs_at_start: Object.fromEntries(topics.map((t) => [t, E.topics[t]?.ladder?.rung ?? 2])), status: 'open',
  };
}

export function forge({ topics, level = 'same', type = 'surprise', count = 5, model, E, items, seed }) {
  const r = rng(String(seed));
  const out = [];
  for (const t of topics) {
    const rung = E.topics[t]?.ladder?.rung ?? 2;
    const want = level === 'harder' ? [rung + 1] : level === 'mix' ? [rung - 1, rung, rung + 1] : [rung];
    const seenKinds = new Set([...E.exposure].map((id) => (items[t] || []).find((x) => x.id === id)?.kind).filter(Boolean));
    let pool = (items[t] || []).filter((x) => x.use === 'set' && !E.exposure.has(x.id) && want.includes(x.level) && x.class !== 'judged');
    if (type === 'surprise') { const fresh = pool.filter((x) => !seenKinds.has(x.kind)); if (fresh.length) pool = fresh; }
    else pool = pool.filter((x) => x.kind === type);
    out.push(...shuffle(pool, r).map((it) => ({ it, topic: t })));
  }
  let code = 0;
  const picked = out.filter((x) => !isCodeTask(x.it) || ++code === 1).slice(0, count);
  if (!picked.length) return { items: [], queued: true, text: 'No unseen items at this level; queued. Generation runs when your agent is connected (/adhy-work); until then Forge serves only unseen stock.' };
  return { items: picked.map((x) => ({ item: x.it.id, topic: x.topic, level: x.it.level, kind: x.it.kind })), queued: picked.length < count, text: picked.length < count ? `${picked.length} unseen item${picked.length > 1 ? 's' : ''} served from stock; ${count - picked.length} more queued for generation` : `${picked.length} unseen items from stock` };
}

export function matchStudied(text, model) {
  const words = (s) => (String(s).toLowerCase().match(/[a-z0-9@+#.-]{3,}/g) || []).filter((w) => !STOP.has(w));
  const tw = new Set(words(text).map((w) => w.slice(0, 6)));
  const scored = model.order.map((id) => {
    const info = model.info[id];
    const hay = [info.title, ...(info.kcStatements || [])].join(' ');
    const ws = [...new Set(words(hay).map((w) => w.slice(0, 6)))];
    const hit = ws.filter((w) => tw.has(w)).length;
    return { id, score: hit / Math.max(3, Math.min(ws.length, 8)), hit };
  }).filter((x) => x.hit >= 2 || (x.hit >= 1 && x.score >= 0.3)).sort((a, b) => b.score - a.score || model.info[a.id].order - model.info[b.id].order);
  return scored.slice(0, 6).map((x) => x.id);
}
const STOP = new Set(['the', 'and', 'for', 'with', 'what', 'how', 'why', 'that', 'this', 'from', 'into', 'about', 'today', 'studied', 'watched', 'video', 'read', 'some', 'also', 'then', 'they', 'their', 'your', 'when', 'which', 'are', 'was', 'were', 'one', 'two']);
