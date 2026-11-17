import { readFileSync, existsSync } from 'node:fs';
import { planModel } from '../app/core/model.js';
import { makeWalker, courseComplete } from '../app/core/walk.js';
import { atDay, dayIndex, dayOfDate, isStudyDay, nextStudyDay, weekdaySet } from '../app/core/cal.js';
import { planDay, sittings } from '../app/core/planner.js';
import { retrievability } from '../app/core/fsrs.js';
import { cardDueDay } from '../app/core/evidence.js';
import { practicePool } from '../app/core/assemble.js';
import { papersFor } from '../app/core/obligations.js';
import { closedForm, components, courseShape } from '../app/core/closedform.js';
import { mulberry, ASSUME } from './engine.mjs';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
export const MONDAY = dayOfDate('2026-11-23');
export const GATE_DAYS = ['mon', 'tue', 'thu', 'sat'];
const EXIT = { micro: 2, standard: 3, big: 4 };
const HOUR = 9;

export function draftTopic(t, status = 'stocked') {
  const exit = EXIT[t.size];
  const body = t.est_min - exit;
  const per = t.kcs.map((_, i) => Math.floor(body / t.kcs.length) + (i < body % t.kcs.length ? 1 : 0));
  const beats = t.kcs.map((k, i) => ({ id: `${t.id}-b${i + 1}`, title: k.statement, kcs: [k.id], est_minutes: per[i], blocks: [] }));
  const parts = t.size === 'big' ? [{ id: `${t.id}-p1`, beats: beats.slice(0, 2) }, { id: `${t.id}-p2`, beats: beats.slice(2) }] : [{ id: `${t.id}-p1`, beats }];
  return { ...t, version: 1, kcs: t.kcs.map((k) => ({ version: 1, ...k })), mode: t.mode_hint, status, parts, exit_ticket: Array.from({ length: exit }, (_, i) => `${t.id}/exit-${i + 1}`), confusable_with: t.confusable_with || [], requires: (t.requires || []).map((r) => r.topic || r) };
}

export function loadGolden(id) {
  const course = readJson(`tests/golden/${id}/course.json`);
  const coursePass = readJson(`tests/golden/${id}/course-pass.json`);
  const passes = course.stages.map((s) => readJson(`tests/golden/${id}/architect/${s.id}.json`));
  const expect = readJson(`tests/golden/${id}/expect.json`);
  const stubs = Object.fromEntries(passes.flatMap((p) => p.topics).map((t) => [t.id, t]));
  const foundation = new Set(coursePass.stages.filter((s) => s.foundation).map((s) => s.id));
  return { id, course, coursePass, passes, expect, stubs, foundation, comps: components(courseShape(course, passes, coursePass)) };
}

export function loadCourseDir(id) {
  const course = readJson(`courses/${id}/course.json`);
  const coursePass = existsSync(new URL(`courses/${id}/course-pass.json`, ROOT)) ? readJson(`courses/${id}/course-pass.json`) : { stages: [] };
  const stubs = {};
  for (const t of Object.keys(course.placements)) {
    const tp = readJson(`atlas/topics/${t}/topic.json`);
    stubs[t] = { id: tp.id, title: tp.title, size: tp.size, est_min: tp.est_min, mode_hint: tp.mode_hint || tp.mode, kcs: tp.kcs.map((k) => ({ id: k.id, statement: k.statement })), requires: tp.requires || [], confusable_with: tp.confusable_with || [] };
  }
  const passes = course.stages.map((s) => ({ topics: course.stages.length ? Object.values(stubs).filter((t) => s.units.includes(course.placements[t.id].unit)).map((t) => ({ ...t, requires: (t.requires || []).map((r) => ({ topic: r })) })) : [] }));
  const foundation = new Set((coursePass.stages || []).filter((s) => s.foundation).map((s) => s.id));
  return { id, course, coursePass, passes, expect: null, stubs, foundation, comps: components(courseShape(course, passes, coursePass)) };
}

const STREAM_BLOCK = [
  ...Array(3).fill(['micro', 1, 9]), ...Array(9).fill(['standard', 2, 20]), ...Array(6).fill(['standard', 3, 26]), ...Array(2).fill(['big', 4, 36]),
];
function streamBlock(rnd) {
  const sizes = STREAM_BLOCK.map((x) => [x, rnd()]).sort((a, b) => a[1] - b[1]).map(([x]) => x);
  const multi = sizes.map((x, i) => (x[1] > 1 ? i : null)).filter((i) => i != null);
  const code = new Set([multi[Math.floor(multi.length / 4)], multi[Math.floor((3 * multi.length) / 4)]]);
  let q = 0;
  return sizes.map((x, i) => [...x, code.has(i) ? 'code' : q++ % 9 < 4 ? 'quiz' : 'prediction']);
}

export function streamCourse({ units = 110, perStage = 4 } = {}) {
  const rnd = mulberry(20261117);
  const placements = {}, stubs = {}, route = [];
  const stages = [];
  let order = 0;
  let block = [];
  for (let u = 0; u < units; u++) {
    const uid = `st-u${u + 1}-s${u + 1}`;
    const si = Math.floor(u / perStage);
    if (!stages[si]) stages[si] = { id: `st-p${si + 1}`, title: `Stream stage ${si + 1}`, outcome: ['o1'], units: [], exam: 'stage@1', provisional: false };
    stages[si].units.push(uid);
    let prev = null;
    for (let i = 0; i < 6; i++) {
      if (!block.length) block = streamBlock(rnd);
      const [size, n, min, mode] = block.shift();
      const id = `st-${u + 1}-${i + 1}`;
      stubs[id] = { id, title: `Stream topic ${u + 1}.${i + 1}`, size, est_min: min, mode_hint: mode, kcs: Array.from({ length: n }, (_, k) => ({ id: `${id}-k${k + 1}`, statement: `${id} idea ${k + 1}` })), requires: prev ? [{ topic: prev, reason: 'chain' }] : [], confusable_with: [] };
      placements[id] = { topic_version: 1, tier: 'must', why: { rule: 'outcome-closure', outcome: 'o1', sources: [] }, unit: uid, order: ++order, status: 'planned', badges: [] };
      route.push(id);
      prev = id;
    }
  }
  stages[stages.length - 1].exam = null;
  const course = {
    id: 'stream', title: 'Reference stream (52 weeks of 6-topic units)', archetype: 'field', scope_class: 'field',
    goal: { text: 'reference stream', target: 'job', level: 'new', depth: 'working' },
    budget: { daily_min: 120, days: GATE_DAYS, review_min: 30, test_share: 0.4, weekly_slot: 'sat' },
    committed_route: { version: 1, topics: route, from: { depth: 'working', picks: {}, kept_threads: [], diffs: [] } },
    placements, stages, cadence: { recall_thresholds: [10, 15, 20, 30], recall_repeat: 30, small_course: false, mocks: 'none', interview_rounds: false },
  };
  return { id: 'stream', course, coursePass: { stages: [] }, passes: [{ topics: Object.values(stubs) }], expect: null, stubs, foundation: new Set(), comps: null, stream: true };
}

const MCQ_KINDS = ['single', 'multi', 'match', 'order'];
const PRED_KINDS = ['numeric', 'predict_output', 'trace', 'complexity'];
function gItem(topic, id, cls, kcs, level, use, form, i = 0) {
  const kind = cls === 'code' ? 'code' : cls === 'mcq' ? MCQ_KINDS[i % 4] : PRED_KINDS[i % 4];
  return { id: `${topic}/${id}`, version: 1, family: `${topic}-${id}`, kind, class: cls, scaffold: 'independent', level, topic, kcs, use, origin: 'static', seal: ['test', 'transfer', 'lab-check'].includes(use) ? 'sealed' : 'public', ...(form ? { form } : {}), est_seconds: cls === 'code' ? 900 : cls === 'predict' ? 75 : 60, prompt_md: id, options: cls === 'mcq' ? [{ id: 'a', md: 'a', correct: true, why_md: '' }, { id: 'b', md: 'b', correct: false, why_md: '' }] : undefined, hints: ['', ''], solution_md: '', provenance: { origin: 'static' } };
}

export function gateStock(model, { forms = 8, labForms = 24 } = {}) {
  const items = {}, sealed = {};
  for (const [id, info] of Object.entries(model.info)) {
    const contractCls = info.mode === 'quiz' ? 'mcq' : 'predict';
    const pub = info.exit.map((x, i) => ({ ...gItem(id, `exit-${i + 1}`, contractCls, [info.kcs[i % info.n]], i ? 2 : 1, 'exit', null, i), id: x }));
    let j = 0;
    for (const kc of info.kcs) for (let L = 1; L <= 4; L++) for (let r = 0; r < (L <= 2 ? 8 : 4); r++, j++) pub.push(gItem(id, `s${j}`, r % 2 ? 'predict' : 'mcq', [kc], L, 'set', null, j));
    for (let L = 3; L <= 4 && info.n >= 2; L++) for (let r = 0; r < 3; r++, j++) pub.push(gItem(id, `s${j}`, 'mcq', info.kcs.slice(0, 2), L, 'set', null, j));
    if (info.mode === 'code') for (let r = 0; r < 3; r++) pub.push(gItem(id, `code-${r + 1}`, 'code', info.kcs, 2, 'set'));
    const contract = (tag) => (contractCls === 'mcq' ? info.kcs.flatMap((k, a) => [0, 1].map((b) => gItem(id, `${tag}-${a}-${b}`, 'mcq', [k], 2, 'test', tag[0], a + b))) : [...info.kcs, info.kcs[0]].map((k, a) => gItem(id, `${tag}-${a}`, 'predict', [k], 2, 'test', tag[0], a)));
    const A = [...contract('A0')], B = [];
    for (let f = 0; f < forms; f++) B.push(...contract(`B${f}`));
    if (info.mode === 'code') { A.push(gItem(id, 'lab-A', 'code', info.kcs, 3, 'lab-check', 'A')); for (let f = 0; f < labForms; f++) B.push(gItem(id, `lab-B${f}`, 'code', info.kcs, 3, 'lab-check', 'B')); }
    const transfer = [];
    for (let f = 0; f < forms; f++) transfer.push(...contract(`T${f}`).map((x) => ({ ...x, use: 'transfer', form: undefined, level: 3 })));
    if (info.mode === 'code') for (let f = 0; f < forms; f++) transfer.push(gItem(id, `t-code-${f}`, 'code', info.kcs, 4, 'transfer'));
    items[id] = pub;
    sealed[id] = { A, B, transfer };
    info.forms = { transfer: transfer.filter((x) => x.class !== 'code').length, transferCode: transfer.filter((x) => x.class === 'code').length, labCheck: [...A, ...B].filter((x) => x.use === 'lab-check').length, retests: forms };
  }
  return { items, sealed };
}

export const rClass = (D, R) => (R === 15 ? '15' : '25%');
export const rMinutes = (D, cls) => (cls === '15' ? 15 : Math.max(15, Math.floor(0.25 * D + 0.5)));

export function cellModel(src, { D, R, s, days = GATE_DAYS }) {
  const course = { ...src.course, budget: { ...src.course.budget, daily_min: D, days, review_min: R, test_share: s, weekly_slot: days[days.length - 1] } };
  const topics = Object.fromEntries(Object.entries(src.stubs).map(([id, t]) => [id, draftTopic(t)]));
  const model = planModel({ course, topics });
  const stock = gateStock(model);
  return { model, ...stock };
}

export function closedFormA(src, D, s, days = 4) {
  const hit = src.expect?.closed_form?.find((c) => c.D === D && c.days === days && Math.abs(c.s - s) < 1e-9);
  if (hit) return hit.weeks;
  return src.comps ? closedForm(src.comps, { D, days, s }).weeks : null;
}

function stageDone(model, E, stage) {
  return stage.units.every((u) => !model.units[u].route.length || papersFor(E, `unit:${u}`).some((p) => p.status === 'done'));
}

const sampledEntries = (id, minutes) => Array.from({ length: Math.round((minutes * 0.85) / 1.7) }, (_, i) => ({ id: `${id}-${i}`, qualification: 'sampled', kcs: [], minutes: 1.7 }));

export function mockSchedule(src, model) {
  const c = src.course;
  const mockMin = c.goal.target === 'interview' ? 60 : 90;
  const nonFoundation = c.stages.filter((s) => !src.foundation.has(s.id));
  const plan = [];
  if (c.cadence.mocks === 'end+every-2-stages') nonFoundation.forEach((s, i) => { if ((i + 1) % 2 === 0 || i === nonFoundation.length - 1) plan.push({ id: `mock:${s.id}`, after: [s.id], minutes: mockMin }); });
  if (c.cadence.mocks === 'end' && nonFoundation.length) plan.push({ id: 'mock:end', after: [nonFoundation[nonFoundation.length - 1].id], minutes: mockMin });
  for (const s of c.stages) if (s.interview_round && !src.foundation.has(s.id)) plan.push({ id: `interview:${s.id}`, after: [s.id], minutes: s.interview_round.minutes });
  return plan;
}

function updateExtras(extra, schedule, model, E, d, study) {
  for (const m of schedule) {
    if (extra.some((o) => o.id === m.id)) continue;
    const stages = model.stages.filter((s) => m.after.includes(s.id));
    if (!stages.every((s) => stageDone(model, E, s))) continue;
    const due = nextStudyDay(d - 1, study, { strict: false }) ?? d;
    extra.push({ id: m.id, obligation: m.id, kind: 'mock', blueprint: 'mock@1', cls: 'room', dueDay: due, since: due, entries: sampledEntries(m.id, m.minutes), why: m.id.startsWith('interview') ? 'interview round after the stage' : 'mock in the target pattern' });
  }
}

export function makeLearner({ rnd, sittingsN = 1, getE }) {
  const pick = (ps) => { const x = rnd(); let s = 0; for (let i = 0; i < ps.length; i++) { s += ps[i]; if (x < s) return i; } return ps.length - 1; };
  const Q = ASSUME.quiz;
  const confOf = () => ['sure', 'think', 'guess'][pick(Q.slice(0, 3).map((x) => x / (Q[0] + Q[1] + Q[2])))];
  const firstTry = () => { const i = pick(Q); return i === 3 ? { correct: false, confidence: 'think' } : { correct: true, confidence: ['sure', 'think', 'guess'][i] }; };
  const exitTries = new Map(), setDraws = new Map(), setsSeen = new Map(), paperDraws = new Map();
  const recallOf = (kcs, day) => {
    const E = getE();
    const now = atDay(day, HOUR);
    const rs = (kcs || []).map((k) => E.kcs[k]?.card).filter(Boolean).map((c) => retrievability(c, now));
    return rs.length ? rs.reduce((a, x) => a + x, 0) / rs.length : 0.85;
  };
  const byRecall = (kcs, day) => (rnd() < recallOf(kcs, day) ? { correct: true, confidence: 'think' } : { correct: false, confidence: 'think' });

  function setAnswer({ item, topic, ref, slot, day, kcs }) {
    if (slot !== 'current') {
      const E = getE();
      const due = (kcs || item.kcs).some((k) => { const c = E.kcs[k]?.card; return c && cardDueDay(c) <= day; });
      return due ? byRecall(kcs || item.kcs, day) : firstTry();
    }
    const key = `${ref}|${topic}`;
    let s = setDraws.get(key);
    if (!s) {
      const E = getE();
      const c = (E.sets[ref]?.manifest.items || []).filter((x) => x.slot === 'current' && x.item.startsWith(`${topic}/`)).length || 1;
      const n = setsSeen.get(topic) || 0;
      setsSeen.set(topic, n + 1);
      const pass = n >= 1 || rnd() < 0.85;
      s = { pass, i: 0, w: pass ? 0 : Math.max(1, c - (Math.ceil(0.7 * c - 1e-9) - 1)) };
      setDraws.set(key, s);
    }
    const i = s.i++;
    return i < s.w ? { correct: false, confidence: 'think' } : { correct: true, confidence: confOf() };
  }

  function paperAnswer({ item, topic, attempt, kind, day }) {
    const E = getE();
    const p = E.papers[attempt];
    const entry = p?.manifest.topics.find((t) => t.id === topic);
    const q = entry?.qualification;
    if (!['concept', 'retained', 'code'].includes(q)) return byRecall(item.kcs, day);
    const key = `${attempt}|${topic}`;
    let s = paperDraws.get(key);
    if (!s) {
      const pr = q === 'concept' ? ASSUME.checkpointPass[kind === 'retest' ? 1 : 0] : q === 'retained' ? ASSUME.retainedPass : ASSUME.code[0] + ASSUME.code[1];
      const pass = rnd() < pr;
      s = { pass, i: 0, w: pass ? 0 : entry.items.length <= 2 ? 1 : 2 };
      paperDraws.set(key, s);
    }
    const i = s.i++;
    return i < s.w ? { correct: false, confidence: 'think' } : { correct: true, confidence: rnd() < Q[0] / (Q[0] + Q[1]) ? 'sure' : 'think' };
  }

  function answer(a) {
    switch (a.ctx) {
      case 'exit': {
        const key = `${a.topic}|${a.slot}`;
        const n = exitTries.get(key) || 0;
        exitTries.set(key, n + 1);
        if (!n) return firstTry();
        return rnd() < ASSUME.retryCorrect ? { correct: true, confidence: confOf() } : { correct: false, confidence: 'think' };
      }
      case 'set': return setAnswer(a);
      case 'halfway': return firstTry();
      case 'review': return byRecall(a.kcs || a.item.kcs, a.day);
      case 'paper': return paperAnswer(a);
      case 'lab': { const i = pick(ASSUME.code); return i === 3 ? { correct: false } : { correct: true, assisted: i === 2, confidence: 'think' }; }
      default: return firstTry();
    }
  }

  const normal = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  function execute(plan, day) {
    let list;
    let skipped = false;
    if (sittingsN === 2) {
      const half = Math.floor(plan.D_day / 2);
      const ss = sittings(plan, [half, plan.D_day - half]);
      skipped = rnd() < 0.15;
      list = (skipped ? ss.slice(0, 1) : ss).flatMap((s) => s.items);
    } else list = plan.items.slice();
    const run = list.map((it) => ({ it, min: it.kind === 'learn' ? it.min * Math.exp(0.25 * normal()) : it.kind === 'paper' ? it.min * (0.8 + 0.2 * rnd()) : it.min }));
    let total = run.reduce((a, x) => a + x.min, 0);
    for (let i = run.length - 1; i >= 0 && total > plan.D_day + 1e-9; i--) {
      const x = run[i];
      if (x.it.kind === 'debrief' || ['review', 'paper', 'analysis', 'revision'].includes(x.it.kind)) continue;
      const over = total - plan.D_day;
      if (x.it.kind === 'hands-on' && x.min - over >= 1) { x.min = Math.floor(x.min - over); total = run.reduce((a, y) => a + y.min, 0); continue; }
      total -= x.min;
      run.splice(i, 1);
      if (x.it.kind === 'learn') for (const y of run) if (y.it.kind === 'set') { y.it = { ...y.it, topics: y.it.topics.filter((t) => t.id !== x.it.topic) }; }
    }
    const out = run.filter((x) => x.it.kind !== 'set' || x.it.topics.length);
    out.actualMin = out.reduce((a, x) => a + x.min, 0);
    out.skippedSitting = skipped;
    return out;
  }

  return { answer, reviewPass: () => rnd() < ASSUME.retryCorrect, execute };
}

const BIND = { time: 'time', 'first-topic': 'time', 'guard-floor': 'time', ceiling: 'ceiling', forecast: 'reviews' };
export function bindClass(plan, share, s) {
  if (BIND[plan.binding]) return BIND[plan.binding];
  if (plan.binding === 'guard') return share > s + 1e-9 ? 'tests' : 'guard';
  if (plan.binding === 'closed') {
    if (plan.deferredMin > 0) return 'reviews';
    if (plan.items.some((x) => x.kind === 'paper' && !x.short)) return 'tests';
    if (plan.notes.some((n) => n.kind === 'debt')) return 'tests';
    return 'none';
  }
  return 'none';
}

function shareAt(E, d) {
  let test = 0, denom = 0;
  for (let x = d - 13; x <= d; x++) { const y = E.days[x]; if (!y) continue; test += y.testMin; if (y.studied) denom += y.D_day ?? 0; }
  return denom ? test / denom : 0;
}

export function runSeed(src, cellBuilt, cell, seed, { weeks = null, stopAfterComplete = 28, breakDays = 0, monotone = false, xpWeeks = 0, inspect = null, attendP = 0.95 } = {}) {
  const { model, items, sealed } = cellBuilt;
  const rnd = mulberry(seed * 7919 + 101);
  const study = model.budget.study;
  const start = MONDAY + Math.floor(rnd() * 7);
  const A = weeks ?? (cell.A || closedFormA(src, cell.D, cell.s, cell.days?.length ?? 4) || 52);
  const horizon = start + Math.ceil(3 * A * 7);
  const breakStart = breakDays ? start + 7 * 9 + Math.floor(rnd() * 7 * 31) : null;
  let E = null;
  const extra = [];
  const schedule = src.stream ? [] : mockSchedule(src, model);
  const learner = makeLearner({ rnd, sittingsN: cell.sittings || 1, getE: () => E });
  const admission = cell.K ? { k_by_D: [60, 120, 180].flatMap((D) => ['15', '25%'].map((R) => ({ D, R, s: cell.s, k: cell.K }))) } : null;
  const w = makeWalker({ model, items, sealed, admission, extra, learner: { answer: learner.answer, reviewPass: learner.reviewPass, execute: (plan, day) => checkAndExecute(plan, day) }, dev: `g${seed}` });
  E = w.E;
  if (inspect) inspect.w = w;
  const route = model.order.filter((id) => model.route.has(id));
  const out = {
    seed, start, complete: null, days: [], g6: { dueMissed: 0, proofBeforePracticed: 0, retainedEarly: 0, doublePay: 0, overBudget: 0, monotone: 0, sittings: 0, stall10: 0, closed3: 0 },
    unitWaits: [], roomWaits: [], xp: [], mins: {},
  };
  let today = null;
  function checkAndExecute(plan, day) {
    const held = new Set(plan.held.map((h) => h.kc));
    const reviewed = new Set(plan.items.filter((x) => x.kind === 'review').flatMap((x) => x.kcs));
    const deferred = new Set(plan.deferred);
    const exempt = new Set(plan.items.filter((x) => x.kind === 'paper').flatMap((x) => x.part.flatMap((e) => (['concept', 'retained', 'code'].includes(e.qualification) ? e.kcs || [] : []))));
    for (const [kc, k] of Object.entries(E.kcs)) {
      if (!k.card || cardDueDay(k.card) > day || k.probed === day) continue;
      if (!held.has(kc) && !reviewed.has(kc) && !deferred.has(kc) && !exempt.has(kc)) out.g6.dueMissed++;
    }
    if (plan.total > plan.D_day + 1e-9) out.g6.overBudget++;
    if (monotone && today.studyIdx % 7 === 3) {
      const stock = (t) => practicePool(items, t).filter((x) => !E.exposure.has(x.id)).length;
      const p60 = planDay({ model, E, day, D_day: 60, admission, extra, stock }), p120 = planDay({ model, E, day, D_day: 120, admission, extra, stock });
      const papers = (p) => p.items.filter((x) => x.kind === 'paper').map((x) => x.ref).sort().join(',');
      if (!p60.admitted.every((t) => p120.admitted.includes(t))) {
        if (papers(p60) === papers(p120)) { out.g6.monotone++; (out.monoWhy ||= []).push({ day, a60: p60.admitted, a120: p120.admitted }); } else out.monotonePaper = (out.monotonePaper || 0) + 1;
      }
      out.monotoneChecks = (out.monotoneChecks || 0) + 1;
      const ss = sittings(plan, [Math.floor(plan.D_day / 2), plan.D_day - Math.floor(plan.D_day / 2)]);
      const inS = new Set(ss.flatMap((s) => s.items.filter((x) => x.kind === 'learn').map((x) => x.topic)));
      if (!plan.items.filter((x) => x.kind === 'learn').every((x) => inS.has(x.topic))) out.g6.sittings++;
    }
    const run = learner.execute(plan, day);
    today.actual = run.actualMin;
    if (completeDay == null) for (const { it, min } of run) { const k = it.kind === 'paper' ? `paper:${it.ob.kind}` : it.kind; out.mins[k] = (out.mins[k] || 0) + (it.kind === 'hands-on' ? min : it.min); }
    if (run.actualMin > plan.D_day + 1e-6) out.g6.overBudget++;
    return run;
  }

  const deferSince = new Map();
  let studyIdx = 0, noProgress = 0, closedRun = 0, completeDay = null;
  const unitReadySeen = {}, roomSeen = {}, budgetSince = {};
  let prevCounts = { admitted: 0, proof: 0, retained: 0 };
  const counts = () => {
    let admitted = 0, proof = 0, retained = 0;
    for (const id of route) { const tp = E.topics[id]; if (!tp) continue; if (tp.lessonDay != null) admitted++; proof += (tp.proof.concept != null) + (tp.proof.code != null) + (tp.labPassedDay != null) + (tp.claim?.audit === 'kept'); retained += (tp.retained.concept != null) + (tp.retained.code != null); }
    return { admitted, proof, retained };
  };
  let end = weeks ? start + weeks * 7 - 1 : horizon;
  for (let d = start; d <= end; d++) {
    if (!weeks) updateExtras(extra, schedule, model, E, d, study);
    if (!isStudyDay(d, study)) { w.studyDay(d, { skip: true }); continue; }
    const inBreak = breakStart != null && d >= breakStart && d < breakStart + breakDays;
    const attend = !inBreak && rnd() < attendP;
    today = { studyIdx, actual: 0 };
    inspect?.before?.(d, w, admission, extra);
    const plan = w.studyDay(d, { skip: !attend });
    if (!plan) continue;
    if (inspect) inspect.last = plan;
    studyIdx++;
    for (const kc of [...deferSince.keys()]) if (!plan.deferred.includes(kc)) deferSince.delete(kc);
    for (const kc of plan.deferred) if (!deferSince.has(kc)) deferSince.set(kc, studyIdx);
    const age = plan.deferred.length ? Math.max(...plan.deferred.map((kc) => studyIdx - deferSince.get(kc) + 1)) : 0;
    const share = shareAt(E, d);
    const bc = bindClass(plan, share, cell.s);
    const reviewMin = plan.items.filter((x) => x.kind === 'review').reduce((a, x) => a + x.min, 0);
    const c = counts();
    const finalPart = plan.items.some((x) => x.kind === 'paper' && (x.ob.kind === 'final' || x.ob.obligation === 'final'));
    const progressed = finalPart || c.admitted > prevCounts.admitted || c.proof > prevCounts.proof || c.retained > prevCounts.retained;
    const routeLeft = completeDay == null && route.some((id) => E.topics[id]?.fullProofDay == null && E.topics[id]?.claim?.audit !== 'kept');
    noProgress = progressed || !routeLeft ? 0 : noProgress + 1;
    if (noProgress >= 10) { out.g6.stall10++; (out.stallWhy ||= []).push(`${d - start} ${plan.binding} ${plan.items.map((x) => `${x.kind}:${x.min}`).join(',')} ${plan.notes.map((x) => x.text).join(' / ').slice(0, 200)}`); }
    const unadmitted = route.some((id) => E.topics[id]?.lessonDay == null);
    const paperDue = plan.obligations.some((o) => o.dueDay <= d);
    const closedUnexplained = completeDay == null && plan.admitted.length === 0 && ['closed', 'guard'].includes(plan.binding) && unadmitted && plan.deferredMin === 0 && !paperDue && !plan.notes.some((n) => n.kind === 'debt' || n.kind === 'queued') && !plan.welcomeBack && !(plan.binding === 'guard' && share > cell.s + 1e-9) && !plan.items.some((x) => ['learn', 'set', 'lab-practice', 'halfway', 'repair', 'paper'].includes(x.kind));
    closedRun = closedUnexplained ? closedRun + 1 : 0;
    if (closedRun >= 3) { out.g6.closed3++; (out.closedWhy ||= []).push(`${d - start} ${plan.binding} [${plan.items.map((x) => `${x.kind}:${x.ref}:${x.min}`).join(', ')}] ${plan.notes.map((x) => x.text).join(' / ').slice(0, 160)}`); }
    prevCounts = c;
    for (const o of plan.obligations) {
      if (o.kind === 'unit' && unitReadySeen[o.id] == null) unitReadySeen[o.id] = { idx: studyIdx, day: d };
    }
    for (const n of plan.notes) if (n.kind === 'test-waits' && /waits for the test budget/.test(n.text)) { const w0 = d - (budgetSince[n.ref] ??= d) + 1; if (w0 > (out.budgetWait || 0)) { out.budgetWait = w0; out.budgetWho = `${n.ref} ${n.text}`; } }
    const satPapers = plan.items.filter((x) => x.kind === 'paper');
    for (const p of satPapers) {
      if (p.ob.kind === 'unit' && unitReadySeen[p.ref] && !unitReadySeen[p.ref].done) { out.unitWaits.push(studyIdx - unitReadySeen[p.ref].idx); unitReadySeen[p.ref].done = true; }
      if (p.ob.cls === 'room' && !p.ob.attempt && !roomSeen[`${p.ref}#sat`]) { out.roomWaits.push([d - (p.ob.since ?? p.ob.dueDay), p.ob.kind]); roomSeen[`${p.ref}#sat`] = true; }
    }
    const day = E.days[d];
    out.days.push([d - start, plan.deferredMin > 0 ? 1 : 0, age, Math.round((reviewMin + plan.deferredMin) * 10) / 10, Math.round(share * 1000) / 1000, bc, plan.admitted.length, Math.round(reviewMin * 10) / 10, day?.testMin || 0, day?.handsOnMin || 0, day?.studiedMin || 0, plan.binding === 'guard-floor' || plan.items.some((x) => /guard floor/.test(x.why || '')) ? 1 : 0, plan.items.some((x) => x.kind === 'paper' && /proof path/.test(x.why || '')) ? 1 : 0, completeDay == null ? 1 : 0]);
    if (completeDay == null && !weeks && courseComplete(model, E)) {
      completeDay = d;
      out.complete = d - start;
      end = Math.min(end, d + stopAfterComplete);
    }
  }
  const keys = E.ledger.map((l) => l.key);
  out.g6.doublePay = keys.length - new Set(keys).size;
  for (const id of route) {
    const tp = E.topics[id];
    if (!tp) continue;
    for (const q of ['concept', 'code']) {
      if (tp.proof[q] != null && tp.practicedDay != null && tp.proof[q] <= tp.practicedDay) out.g6.proofBeforePracticed++;
      if (tp.retained[q] != null && (tp.proof[q] == null || tp.retained[q] - tp.proof[q] < 7)) out.g6.retainedEarly++;
    }
  }
  const fin = completeDay;
  out.g5 = { eligible: 0, retained: 0 };
  if (fin != null) for (const id of route) {
    const tp = E.topics[id];
    if (tp?.firstProofDay != null && tp.firstProofDay <= fin - 21) { out.g5.eligible++; if (tp.retained.concept != null || tp.retained.code != null) out.g5.retained++; }
  }
  out.retainedShare = route.length ? route.filter((id) => E.topics[id]?.retained.concept != null || E.topics[id]?.retained.code != null).length / route.length : 0;
  if (xpWeeks) {
    const wk = new Array(xpWeeks).fill(0);
    for (const l of E.ledger) { const i = Math.floor((dayIndex(l.t) - start) / 7); if (i >= 0 && i < xpWeeks) wk[i] += l.xp; }
    out.xp = wk;
  }
  out.topicsAdmitted = route.filter((id) => E.topics[id]?.lessonDay != null).map((id) => E.topics[id].lessonDay - start);
  return out;
}
