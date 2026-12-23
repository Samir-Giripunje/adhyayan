import { planModel } from '../../app/core/model.js';
import { emptyEvidence, topicInfo } from '../../app/core/evidence.js';
import { atDay } from '../../app/core/cal.js';
import { DAY_MS } from '../../app/core/util.js';
import { freshLadder } from '../../app/core/ladder.js';

const EXIT = { micro: 2, standard: 3, big: 4 };

export function synthTopic({ id, size = 'standard', n = 2, min = 19, mode = 'quiz', status = 'stocked', confusable = [] }) {
  const exit = EXIT[size];
  const kcs = Array.from({ length: n }, (_, i) => ({ id: `${id}-k${i + 1}`, version: 1, statement: `${id} idea ${i + 1}` }));
  const body = min - exit;
  const per = Array.from({ length: n }, (_, i) => Math.floor(body / n) + (i < body % n ? 1 : 0));
  const parts = size === 'big'
    ? [{ id: `${id}-p1`, beats: kcs.slice(0, 2).map((k, i) => ({ id: `${id}-b${i + 1}`, title: k.statement, kcs: [k.id], est_minutes: per[i], blocks: [] })) }, { id: `${id}-p2`, beats: kcs.slice(2).map((k, i) => ({ id: `${id}-b${i + 3}`, title: k.statement, kcs: [k.id], est_minutes: per[i + 2], blocks: [] })) }]
    : [{ id: `${id}-p1`, beats: kcs.map((k, i) => ({ id: `${id}-b${i + 1}`, title: k.statement, kcs: [k.id], est_minutes: per[i], blocks: [] })) }];
  return { id, version: 1, title: `Topic ${id}`, size, est_min: min, kcs, mode, mode_hint: mode, parts, exit_ticket: Array.from({ length: exit }, (_, i) => `${id}/exit-${i + 1}`), status, requires: [], confusable_with: confusable };
}

export function synthCourse({ D = 60, days = ['mon', 'tue', 'thu', 'sat'], R, s = 0.4, slot, archetype = 'concept', small = false, units, depth = 'working', target = 'job', mocks = 'none' }) {
  const placements = {};
  const topics = {};
  const route = [];
  let order = 0;
  const unitIds = units.map((u) => u.id);
  for (const u of units) for (const t of u.topics) {
    topics[t.id] = synthTopic(t);
    const tier = t.tier || 'must';
    placements[t.id] = { topic_version: 1, tier, unit: u.id, order: ++order, status: 'planned', badges: [], why: { rule: 'outcome-closure', sources: [] } };
    if (tier === 'must' || (depth !== 'survey' && tier === 'recommended') || depth === 'deep') route.push(t.id);
  }
  const course = {
    id: 'synth', title: 'Synthetic course', archetype, goal: { target, depth, level: 'new' },
    budget: { daily_min: D, days, review_min: R ?? Math.max(15, Math.floor(0.25 * D + 0.5)), test_share: s, weekly_slot: slot || days[days.length - 1] },
    committed_route: { version: 1, topics: route }, placements,
    stages: (units[0].stage ? [...new Set(units.map((u) => u.stage))] : ['st1']).map((sid, i, all) => ({ id: sid, title: `Stage ${sid}`, units: units.filter((u) => (u.stage || 'st1') === sid).map((u) => u.id), exam: all.length > 1 && i < all.length - 1 ? 'stage@1' : null, provisional: false })),
    cadence: { recall_thresholds: [10, 15, 20, 30], recall_repeat: 30, small_course: small, mocks, interview_rounds: false },
  };
  const unitFiles = Object.fromEntries(units.map((u) => [u.id, { id: u.id, title: u.title || `Unit ${u.id}`, halfway_after: u.halfway_after ?? null, topics: u.topics.map((t) => ({ id: t.id })) }]));
  for (const u of units) if (u.halfway_after === undefined) delete unitFiles[u.id].halfway_after;
  const model = planModel({ course, units: unitFiles, topics });
  return { course, topics, model, unitIds };
}

const T = (E, id) => (E.topics[id] ||= { id, beats: new Set(), parts: new Set(), lessonDay: null, studiedDay: null, exitSlots: {}, exitPassedDay: null, exitAttempted: false, setFirst: [], missed: {}, setKcs: new Set(), setsBeforePracticed: 0, setDays: [], practicedDay: null, practicedAssisted: false, codePracticeDay: null, proof: { concept: null, code: null }, labPassedDay: null, retained: { concept: null, code: null }, fullProofDay: null, firstProofDay: null, failed: [], lastFailDay: null, claim: null, ladder: freshLadder(), redeemable: new Set(), seenItems: new Set(), retainedFails: [] });

export function seed(model, spec = {}, E = emptyEvidence()) {
  for (const [id, s] of Object.entries(spec.topics || {})) {
    const info = model.info[id];
    const tp = T(E, id);
    if (s.kept != null) tp.claim = { day: s.kept, audit: 'kept', auditDay: s.kept };
    if (s.claim != null) tp.claim = { day: s.claim, audit: null };
    if (s.lesson != null || s.studied != null || s.practiced != null) {
      tp.lessonDay = s.lesson ?? s.studied ?? s.practiced;
      if (s.studied != null || s.practiced != null) { info.beats.forEach((b) => tp.beats.add(b.id)); info.parts.forEach((p) => tp.parts.add(p)); tp.exitAttempted = true; tp.studiedDay = s.studied ?? s.practiced; info.kcs.forEach((k) => tp.setKcs.add(k)); tp.setDays.push(s.studied ?? s.practiced); }
    }
    if (s.practiced != null) { tp.practicedDay = s.practiced; tp.exitPassedDay = s.practiced; for (let i = 1; i <= info.exitSlots; i++) tp.exitSlots[i] = { correct: true, items: [] }; }
    if (s.proof != null) { tp.proof.concept = s.proof; tp.firstProofDay = s.proof; if (info.mode !== 'code') tp.fullProofDay = s.proof; }
    if (s.code != null) { tp.proof.code = s.code; tp.fullProofDay = s.code; }
    if (s.retained != null) tp.retained.concept = s.retained;
  }
  for (const [kc, c] of Object.entries(spec.cards || {})) E.kcs[kc] = { card: card(c.due, c.interval ?? 3), probed: c.probed ?? null, rated: [] };
  for (const [d, x] of Object.entries(spec.days || {})) E.days[d] = { day: +d, studied: x.studied ?? true, studiedMin: x.studiedMin ?? x.D_day ?? 0, testMin: x.testMin ?? 0, handsOnMin: x.handsOnMin ?? 0, D_day: x.D_day ?? model.budget.D, plan: x.plan ?? null, plans: 0, sittings: [], keepGoing: [], reviewMore: x.reviewMore || [], budget: x.budget ?? null, closed: true, deferredMin: x.deferredMin ?? 0, admittedKcs: 0, reviewMin: 0 };
  for (const p of spec.papers || []) E.papers[p.attempt] = { voided: new Set(), graded: {}, flags: [], reviewPass: {}, causes: {}, assisted: false, analysisDone: false, ...p };
  return E;
}

export function card(dueDay, interval = 3) {
  const due = atDay(dueDay);
  return { state: 2, stability: Math.max(1, interval), difficulty: 5, reps: 2, lapses: 0, scheduled_days: interval, due, last_review: due - interval * DAY_MS };
}

export const dueCards = (kcs, day, interval = 3) => Object.fromEntries(kcs.map((k) => [k, { due: day, interval }]));

const KIND = { mcq: 'single', predict: 'numeric', code: 'code' };
function synthItem(topic, id, cls, kcs, level, use, form) {
  return {
    id: `${topic}/${id}`, version: 1, family: `${topic}-${id}`, kind: KIND[cls], class: cls, scaffold: 'independent', level, topic, kcs, use, origin: 'static',
    seal: ['test', 'transfer', 'lab-check'].includes(use) ? 'sealed' : 'public', ...(form ? { form } : {}), est_seconds: cls === 'code' ? 900 : cls === 'predict' ? 75 : 60,
    prompt_md: `${topic} ${id}`, ...(cls === 'mcq' ? { options: [{ id: 'a', md: 'yes', correct: true, why_md: 'ok' }, { id: 'b', md: 'no', why_md: 'no' }, { id: 'c', md: 'maybe', why_md: 'no' }] } : { answer: { value: 1, tolerance: 0 } }),
    hints: ['h2', 'h3'], solution_md: 's', provenance: { origin: 'static' },
  };
}

export function synthStock(model) {
  const items = {}, sealed = {};
  for (const [id, info] of Object.entries(model.info)) {
    const cls = info.mode === 'quiz' ? 'mcq' : 'predict';
    const k = (i) => [info.kcs[i % info.n]];
    const pub = [];
    info.exit.forEach((x, i) => pub.push({ ...synthItem(id, `exit-${i + 1}`, cls, k(i), i ? 2 : 1, 'exit'), id: x }));
    for (let i = 0; i < 18; i++) pub.push(synthItem(id, `s${i}`, i % 2 ? 'predict' : 'mcq', k(i), 1 + (i % 3), 'set'));
    if (info.mode === 'code') pub.push(synthItem(id, 'code-1', 'code', info.kcs, 2, 'set'));
    const contract = (form) => (info.mode === 'quiz' ? Array.from({ length: 2 * info.n }, (_, i) => synthItem(id, `${form}${i}`, 'mcq', k(i), 2, 'test', form)) : Array.from({ length: info.n + 1 }, (_, i) => synthItem(id, `${form}${i}`, 'predict', k(i), 2, 'test', form)));
    const A = contract('A'), B = contract('B');
    if (info.mode === 'code') { A.push(synthItem(id, 'lab-a', 'code', info.kcs, 3, 'lab-check', 'A')); B.push(synthItem(id, 'lab-b', 'code', info.kcs, 3, 'lab-check', 'B')); }
    const transfer = (info.mode === 'quiz' ? Array.from({ length: 4 * info.n }, (_, i) => synthItem(id, `t${i}`, 'mcq', k(i), 3, 'transfer')) : Array.from({ length: 2 * (info.n + 1) }, (_, i) => synthItem(id, `t${i}`, 'predict', k(i), 3, 'transfer')));
    if (info.mode === 'code') transfer.push(synthItem(id, 't-code', 'code', info.kcs, 4, 'transfer'));
    items[id] = pub;
    sealed[id] = { A, B, transfer };
    info.forms = { transfer: transfer.filter((x) => x.class !== 'code').length, transferCode: transfer.filter((x) => x.class === 'code').length, labCheck: [...A, ...B].filter((x) => x.use === 'lab-check').length };
  }
  return { items, sealed };
}
