import { LIVE } from './jobs.js';

export const PRIORITY = { forge: 0, probe: 1, kcfix: 1, outline: 1, next: 1, restock: 1, transfer: 2, forms: 3, unit: 4, nextUnit: 5, optional: 6 };
export const STAGED_KINDS = new Set(['probe', 'stock', 'forms', 'transfer', 'forge', 'restock', 'patch']);
export const MAX_REVIEWS = 3;
export const GENERATE_KINDS = new Set(['outline', 'kcfix', 'lesson', 'stock', 'forms', 'solve', 'patch']);
const NEXT_STUDY_TOPICS = 2;

const targetOf = (spec) => spec.topic || spec.unit || spec.course || '';

export function jobIndex(jobs) {
  const live = new Map(), blocked = new Map(), staged = new Map();
  for (const j of jobs) {
    const key = `${j.spec.kind}:${targetOf(j.spec)}`;
    if (j.state.state === 'validating' && STAGED_KINDS.has(j.spec.kind)) staged.set(key, j);
    else if (LIVE.has(j.state.state)) live.set(key, j);
    if (j.state.state === 'blocked') blocked.set(key, j);
  }
  const has = (kind, target) => live.has(`${kind}:${target}`) || blocked.has(`${kind}:${target}`) || staged.has(`${kind}:${target}`);
  return { live, blocked, staged, has, jobs };
}

export function currentUnit(course, signal = {}) {
  const proven = new Set(signal.proven || []);
  const route = new Set(course.committed_route.topics);
  const units = course.stages.flatMap((s) => s.units);
  const topicsOf = (u) => Object.entries(course.placements).filter(([, p]) => p.unit === u).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
  const cur = units.find((u) => topicsOf(u).some((t) => route.has(t) && !proven.has(t))) || units[0];
  return { current: cur, next: units[units.indexOf(cur) + 1] || null, topicsOf, route };
}

export function topicPipeline(t, { atlas, idx, priority, forms = true, verify = true }) {
  const topic = atlas.topics[t];
  if (!topic) return [];
  const out = [];
  const want = (kind, reason, p = priority) => { if (!idx.has(kind, t)) out.push({ kind, topic: t, priority: p, reason }); };
  if ((atlas.fixes || []).some((f) => f.topic === t && !f.applied)) { want('kcfix', 'a critic KC wording fix reaches the author before the lesson is written'); return out; }
  if (topic.status === 'stub') { want('lesson', 'stub → drafted: the lesson'); return out; }
  if (topic.status === 'stocked') return out;
  const items = atlas.items[t] || [];
  const sealed = atlas.sealed[t] || {};
  const hasStock = items.some((x) => x.use === 'set') || idx.staged.has(`stock:${t}`);
  const hasForms = (sealed.A || []).length > 0 || idx.staged.has(`forms:${t}`);
  if (!hasStock) want('stock', 'drafted: practice stock (L1–L3) and the exit ticket');
  if (forms && !hasForms && hasStock) want('forms', 'unit-test forms A and B, sealed ≥ 1 day before the earliest test', Math.min(priority, PRIORITY.forms));
  if (!verify) return out;
  const v = atlas.verify[t] || {};
  const sha = atlas.sha?.[t] || {};
  const lessonLive = idx.live.has(`lesson:${t}`);
  const exitIn = (topic.exit_ticket || []).length > 0 && items.some((x) => x.use === 'exit');
  if (exitIn && !lessonLive && !(v.novice && v.novice.lesson === sha.lesson)) want('novice', 'G4 novice simulation: prerequisite KCs + lesson + exit ticket');
  const busy = ['lesson', 'stock', 'forms', 'patch', 'solve', 'novice'].some((k) => idx.live.has(`${k}:${t}`) || idx.staged.has(`${k}:${t}`));
  if (!busy && exitIn && (sealed.A || []).length && !(v.review && v.review.content === sha.content) && (v.rounds?.review || 0) < MAX_REVIEWS) want('review', 'G4 critic (other vendor): claims, pedagogy and keys');
  return out;
}

export function solveRequests(idx, formsNow = new Set()) {
  const groups = {};
  for (const j of idx.staged.values()) (groups[j.spec.topic || j.spec.course] ||= []).push(j);
  const out = [];
  for (const [target, all] of Object.entries(groups)) {
    if (idx.live.has(`solve:${target}`) || idx.blocked.has(`solve:${target}`) || idx.live.has(`patch:${target}`)) continue;
    const patches = all.filter((j) => j.spec.kind === 'patch');
    const list = patches.length ? patches : all;
    const formsInFlight = (idx.live.has(`forms:${target}`) || formsNow.has(target)) && list.some((j) => j.spec.kind === 'stock');
    if (formsInFlight) continue;
    const isTopic = list.some((j) => j.spec.topic === target);
    out.push({ kind: 'solve', ...(isTopic ? { topic: target } : {}), course: list[0].spec.course, priority: Math.min(...list.map((j) => j.spec.priority)), parents: list.map((j) => j.spec.id), reason: `G3 blind solve of staged ${[...new Set(list.map((j) => j.spec.kind))].join(', ')} items` });
  }
  return out;
}

export function stockPlan({ course, units = {}, atlas, jobs = [], signal = {}, probeSet = [], scope }) {
  if (!signal.adopted) return [];
  const idx = jobIndex(jobs);
  const out = [];
  const add = (r) => { if ((!scope || scope(r)) && !out.some((x) => x.kind === r.kind && (x.topic || x.unit || x.course) === (r.topic || r.unit || r.course))) out.push(r); };
  const { current, next, topicsOf, route } = currentUnit(course, signal);
  const pendingFix = (t) => (atlas.fixes || []).some((f) => f.topic === t && !f.applied);

  for (const f of atlas.fixes || []) if (!f.applied && !idx.has('kcfix', f.topic)) add({ kind: 'kcfix', topic: f.topic, priority: PRIORITY.kcfix, reason: 'a critic KC wording fix reaches the author before any content is written for it' });
  if (signal.level !== 'new' && probeSet.length && probeSet.some((t) => !(atlas.placement[t] || []).length) && !idx.has('probe', course.id)) {
    if (!probeSet.some(pendingFix)) add({ kind: 'probe', course: course.id, priority: PRIORITY.probe, topics: probeSet, reason: 'at adoption, first: the probe pool (2 L2 items for each probed topic)' });
  }
  for (const r of signal.forge || []) if (!idx.has('forge', r.topic)) add({ kind: 'forge', topic: r.topic, priority: PRIORITY.forge, request: r, reason: `Forge: ${r.count} more at ${r.level}${r.kinds?.length ? ` (${r.kinds.join(', ')})` : ''}, requested by the learner` });

  const unitJobs = (u, p, sectionsP) => {
    const unit = units[u];
    if (!unit || unit.status === 'stub') { if (!idx.has('outline', u)) add({ kind: 'outline', unit: u, course: course.id, priority: p, reason: 'unit outline: bench, concept map, capstone' }); return false; }
    if (sectionsP != null && unit.status !== 'stocked') {
      if (!unit.lab?.exercises?.length && !idx.has('lab', u)) add({ kind: 'lab', unit: u, course: course.id, priority: sectionsP, reason: 'the unit Lab: worked → faded → scratch → debug → build' });
      if (!(unit.interview?.length || unit.cases?.length) && !idx.has('sections', u)) add({ kind: 'sections', unit: u, course: course.id, priority: sectionsP, reason: 'Interview and Field sections for the target' });
    }
    return true;
  };

  const unitOrder = course.stages.flatMap((s) => s.units);
  const requested = [...new Set(signal.requested || [])].filter((t) => course.placements[t])
    .sort((a, b) => unitOrder.indexOf(course.placements[a].unit) - unitOrder.indexOf(course.placements[b].unit) || course.placements[a].order - course.placements[b].order);
  for (const t of requested) if (unitJobs(course.placements[t].unit, PRIORITY.next, null)) topicPipeline(t, { atlas, idx, priority: PRIORITY.next, forms: route.has(t), verify: false }).forEach(add);

  const curTopics = topicsOf(current);
  const curRoute = curTopics.filter((t) => route.has(t));
  if (unitJobs(current, PRIORITY.outline, PRIORITY.unit)) {
    curRoute.filter((t) => atlas.topics[t]?.status !== 'stocked').forEach((t, i) => topicPipeline(t, { atlas, idx, priority: i < NEXT_STUDY_TOPICS ? PRIORITY.next : PRIORITY.unit }).forEach(add));
    curTopics.filter((t) => !route.has(t)).forEach((t) => topicPipeline(t, { atlas, idx, priority: PRIORITY.optional }).forEach(add));
  }

  for (const t of signal.practiced || []) {
    const unseen = signal.unseen?.[t];
    const ct = atlas.topics[t]?.size === 'micro' ? 3 : 4;
    if (unseen != null && unseen < ct && !idx.has('restock', t)) add({ kind: 'restock', topic: t, priority: PRIORITY.restock, reason: `one set ahead: ${unseen} unseen pre-built item(s) < the next set's ${ct}` });
  }
  for (const t of signal.proven || []) if (!(atlas.sealed[t]?.transfer || []).length && !idx.has('transfer', t)) add({ kind: 'transfer', topic: t, priority: PRIORITY.transfer, reason: 'first proven: its Retained contract (transfer pool)' });
  for (const f of signal.patches || []) if (!idx.has('patch', f.topic)) add({ kind: 'patch', topic: f.topic, priority: PRIORITY.restock, items: f.items, reason: `G7: first-attempt pass rate ${Math.round(f.rate * 100)}% is outside 60–85%` });

  const practiced = new Set(signal.practiced || []);
  if (next && curRoute.length && curRoute.filter((t) => practiced.has(t)).length / curRoute.length >= 0.5) {
    if (unitJobs(next, PRIORITY.nextUnit, null)) topicsOf(next).filter((t) => route.has(t)).forEach((t) => topicPipeline(t, { atlas, idx, priority: PRIORITY.nextUnit, forms: false }).forEach(add));
  }
  solveRequests(idx, new Set(out.filter((r) => r.kind === 'forms').map((r) => r.topic))).forEach(add);
  return out.sort((a, b) => a.priority - b.priority);
}

export function unitComplete(unit, atlas) {
  return unit.topics.every((t) => atlas.topics[t.id]?.status === 'stocked') && unit.lab?.exercises?.length > 0 && (unit.interview?.length > 0 || unit.cases?.length > 0);
}
