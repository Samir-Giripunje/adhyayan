import { compile } from './compile.js';
import { closedForm, components, courseShape } from './closedform.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const ARROW = /([a-z0-9]+(?:-[a-z0-9]+)+)\s*→\s*([a-z0-9]+(?:-[a-z0-9]+)+)/g;

export function classifyFinding(f, topicIds) {
  const ids = (s) => (s.match(/[a-z0-9]+(?:-[a-z0-9]+)+/g) || []).filter((x) => topicIds.has(x));
  const serves = /serves link to (o\d+)/i.exec(f.fix);
  if (serves) return { kind: 'learner', ops: ids(f.fix).map((topic) => ({ op: 'unserve', topic, outcome: serves[1] })) };
  if (/to suggests/i.test(f.fix)) {
    const ops = [...f.fix.matchAll(ARROW)].filter(([, a, b]) => topicIds.has(a) && topicIds.has(b)).map(([, topic, to]) => ({ op: 'soften', topic, to }));
    const add = /requires edge from ([a-z0-9-]+) to ([a-z0-9-]+)/i.exec(f.fix);
    if (add && topicIds.has(add[1]) && topicIds.has(add[2])) ops.push({ op: 'require', topic: add[1], to: add[2] });
    if (ops.length) return { kind: 'learner', ops };
  }
  if (/^kc-/.test(f.target) || /\bKC\b|statement|State:|Replace (it|the)/.test(f.fix)) return { kind: 'author', ops: [] };
  return { kind: 'architect', ops: [] };
}

function applyOps(passes, ops) {
  const out = clone(passes);
  const byId = Object.fromEntries(out.flatMap((p) => p.topics.map((t) => [t.id, t])));
  for (const o of ops) {
    const t = byId[o.topic];
    if (o.op === 'unserve') t.serves = t.serves.filter((s) => s.outcome !== o.outcome);
    if (o.op === 'soften') { t.requires = t.requires.filter((r) => r.topic !== o.to); if (!t.suggests.includes(o.to)) t.suggests.push(o.to); }
    if (o.op === 'require' && !t.requires.some((r) => r.topic === o.to)) { t.requires.push({ topic: o.to, reason: 'critic: a direct prerequisite' }); t.suggests = t.suggests.filter((x) => x !== o.to); }
  }
  return out;
}

const weeksOf = (course, passes, coursePass) => closedForm(components(courseShape(course, passes, coursePass)), { D: course.budget.daily_min, days: course.budget.days.length, s: course.budget.test_share }).weeks;

export function diffsFromFindings(inputs, findings, { created, version = 1, prefix = 'critic' } = {}) {
  const base = compile(inputs).course;
  const topicIds = new Set(Object.keys(base.placements));
  const stubs = Object.fromEntries(inputs.architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
  const baseWeeks = weeksOf(base, inputs.architect, inputs.coursePass);
  const learner = [], author = [], architect = [];
  for (const f of findings.items) {
    const c = classifyFinding(f, topicIds);
    if (c.kind === 'author') { author.push({ finding: f.id, severity: f.severity, target: f.target, claim: f.claim, fix: f.fix }); continue; }
    if (c.kind === 'architect') { architect.push({ finding: f.id, severity: f.severity, target: f.target, claim: f.claim, fix: f.fix }); continue; }
    const passes = applyOps(inputs.architect, c.ops);
    const next = compile({ ...inputs, architect: passes }).course;
    const route0 = new Set(base.committed_route.topics), route1 = new Set(next.committed_route.topics);
    const changes = [];
    for (const id of Object.keys(base.placements)) {
      const a = base.placements[id].tier, b = next.placements[id]?.tier;
      if (a === b) continue;
      const delta = (route1.has(id) ? stubs[id].est_min : 0) - (route0.has(id) ? stubs[id].est_min : 0);
      changes.push({ op: 'retier', topic: id, from: a, to: b, minutes_delta: delta, why: `${f.claim} (critic ${f.id}: ${f.fix})` });
    }
    for (const o of c.ops.filter((x) => x.op !== 'unserve')) changes.push({ op: 'edge', topic: o.topic, from: o.op === 'soften' ? { requires: o.to } : { suggests: o.to }, to: o.op === 'soften' ? { suggests: o.to } : { requires: o.to }, minutes_delta: 0, why: `${f.claim} (critic ${f.id})` });
    if (!changes.length) changes.push({ op: 'retier', topic: c.ops[0].topic, from: base.placements[c.ops[0].topic].tier, to: base.placements[c.ops[0].topic].tier, minutes_delta: 0, why: `No tier changes: ${c.ops[0].topic} stays ${base.placements[c.ops[0].topic].tier} through another outcome or a requires-closure (critic ${f.id})` });
    learner.push({
      diff: { id: `${prefix}-${f.id}`, origin: 'critic', created, status: 'proposed', changes, route_version_after: version + 1, forecast_delta_weeks: Math.round((weeksOf(next, passes, inputs.coursePass) - baseWeeks) * 100) / 100 },
      finding: f.id, severity: f.severity, ops: c.ops, route_delta: next.committed_route.topics.length - base.committed_route.topics.length,
    });
  }
  return { learner, author, architect, base: { route: base.committed_route.topics.length, weeks: baseWeeks } };
}

export function applyAcceptedDiffs(course, diffs, statuses) {
  const accepted = diffs.filter((d) => statuses[d.id] === 'accepted');
  if (!accepted.length) return course;
  const out = clone(course);
  const depth = out.goal.depth;
  const inRoute = (tier) => tier === 'must' || (tier === 'recommended' && depth !== 'survey') || depth === 'deep';
  for (const d of accepted) for (const ch of d.changes) {
    if (ch.op !== 'retier' || !out.placements[ch.topic]) continue;
    out.placements[ch.topic] = { ...out.placements[ch.topic], tier: ch.to, why: { ...out.placements[ch.topic].why, rule: 'learner' } };
  }
  const order = Object.entries(out.placements).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
  out.committed_route = { ...out.committed_route, version: out.committed_route.version + 1, topics: order.filter((id) => inRoute(out.placements[id].tier) && out.placements[id].status !== 'skipped'), from: { ...out.committed_route.from, diffs: [...out.committed_route.from.diffs, ...accepted.map((d) => d.id)] } };
  return out;
}

export function withDepth(course, depth) {
  if (!depth || depth === course.goal.depth) return course;
  const out = clone(course);
  out.goal.depth = depth;
  const order = Object.entries(out.placements).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
  const inRoute = (tier) => tier === 'must' || (tier === 'recommended' && depth !== 'survey') || depth === 'deep';
  out.committed_route = { ...out.committed_route, version: out.committed_route.version + 1, topics: order.filter((id) => inRoute(out.placements[id].tier) && out.placements[id].status !== 'skipped'), from: { ...out.committed_route.from, depth } };
  return out;
}

export function authorFixList(author, kcOwners) {
  const kcs = Object.keys(kcOwners).sort((a, b) => b.length - a.length);
  const out = [];
  for (const f of author) {
    let rest = f.target;
    const hits = [];
    for (const k of kcs) if (rest.includes(k)) { hits.push(k); rest = rest.replace(k, ''); }
    for (const kc of hits.length ? hits : []) out.push({ finding: f.finding, severity: f.severity, topic: kcOwners[kc], kc, claim: f.claim, fix: f.fix, applied: false });
  }
  return out;
}
