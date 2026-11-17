import { roundHalfUp } from './util.js';
import { courseShape, components, closedForm } from './closedform.js';

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const BADGE = { 'roadmap.sh': 'roadmap.sh', syllabus: 'syllabus', toc: 'book', sheet: 'sheet', docs: 'docs' };
const r4 = (x) => Math.round(x * 1e4) / 1e4;

export function kahnOrder(pass) {
  const rank = Object.fromEntries(pass.sections.map((s) => [s.id, s.rank]));
  const index = Object.fromEntries(pass.topics.map((t, i) => [t.id, i]));
  const key = (id) => [rank[pass.topics[index[id]].section], index[id], id];
  const cmp = (a, b) => { const ka = key(a), kb = key(b); return ka[0] - kb[0] || ka[1] - kb[1] || (ka[2] < kb[2] ? -1 : ka[2] > kb[2] ? 1 : 0); };
  const indeg = Object.fromEntries(pass.topics.map((t) => [t.id, 0]));
  const out = Object.fromEntries(pass.topics.map((t) => [t.id, []]));
  for (const t of pass.topics) for (const r of t.requires) if (r.topic in indeg) { indeg[t.id]++; out[r.topic].push(t.id); }
  const ready = pass.topics.map((t) => t.id).filter((id) => indeg[id] === 0);
  const order = [];
  while (ready.length) {
    ready.sort(cmp);
    const id = ready.shift();
    order.push(id);
    for (const n of out[id]) if (--indeg[n] === 0) ready.push(n);
  }
  if (order.length !== pass.topics.length) throw new Error(`requires cycle in stage ${pass.stage.id}`);
  return order;
}

export function sectionRuns(pass, order) {
  const sectionOf = Object.fromEntries(pass.topics.map((t) => [t.id, t.section]));
  const runs = [];
  for (const id of order) {
    const last = runs[runs.length - 1];
    if (last && last.section === sectionOf[id]) last.topics.push(id);
    else runs.push({ section: sectionOf[id], topics: [id] });
  }
  return runs;
}

const lexLess = (a, b) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i];
  return a.length < b.length;
};

export function splitRun(topics, kcsOf) {
  const n = topics.length;
  const pre = [0];
  for (const t of topics) pre.push(pre[pre.length - 1] + kcsOf(t));
  const best = new Array(n + 1).fill(null);
  best[0] = { cost: 0, cuts: [] };
  for (let i = 3; i <= n; i++) {
    for (let j = Math.max(0, i - 8); j <= i - 3; j++) {
      if (!best[j] || pre[i] - pre[j] > 25) continue;
      const cost = best[j].cost + (i - j - 6) ** 2;
      const cuts = j ? [...best[j].cuts, j] : [];
      if (!best[i] || cost < best[i].cost || (cost === best[i].cost && lexLess(cuts, best[i].cuts))) best[i] = { cost, cuts };
    }
  }
  if (!best[n]) return [topics];
  const bounds = [0, ...best[n].cuts, n];
  return bounds.slice(1).map((end, k) => topics.slice(bounds[k], end));
}

export function mergeShortRuns(runs) {
  const out = runs.map((r) => ({ section: r.section, topics: [...r.topics] }));
  for (let i = out.findIndex((r) => r.topics.length < 3); i >= 0 && out.length > 1; i = out.findIndex((r) => r.topics.length < 3)) {
    const left = out[i - 1], right = out[i + 1];
    const into = !left ? i + 1 : !right ? i - 1 : left.topics.length <= right.topics.length ? i - 1 : i + 1;
    if (into < i) out[into].topics.push(...out[i].topics); else out[into].topics.unshift(...out[i].topics);
    out.splice(i, 1);
  }
  return out;
}

export function segment(runs, kcsOf) {
  return mergeShortRuns(runs).flatMap((r) => {
    const kcs = r.topics.reduce((a, t) => a + kcsOf(t), 0);
    const parts = r.topics.length > 8 || kcs > 25 ? splitRun(r.topics, kcsOf) : [r.topics];
    return parts.map((topics) => ({ section: r.section, topics }));
  });
}

function requiresGraph(passes) {
  const topics = Object.fromEntries(passes.flatMap((p) => p.topics.map((t) => [t.id, t])));
  const closure = (id, seen = new Set()) => {
    for (const r of topics[id]?.requires || []) if (!seen.has(r.topic)) { seen.add(r.topic); closure(r.topic, seen); }
    return seen;
  };
  const requiredBy = Object.fromEntries(Object.keys(topics).map((id) => [id, new Set()]));
  for (const id of Object.keys(topics)) for (const r of closure(id)) requiredBy[r]?.add(id);
  return { topics, closure, requiredBy };
}

function pathTo(graph, from, to) {
  const prev = { [from]: null };
  const queue = [from];
  while (queue.length) {
    const id = queue.shift();
    if (id === to) break;
    for (const r of graph.topics[id]?.requires || []) if (!(r.topic in prev)) { prev[r.topic] = id; queue.push(r.topic); }
  }
  const path = [];
  for (let id = prev[to]; id; id = prev[id]) path.unshift(id);
  return path;
}

export function citedSpine(topicSources, roadmaps) {
  let best = 0;
  for (const { source, entry } of topicSources) {
    const src = roadmaps.find((r) => r.id === source);
    if (!src) continue;
    const [sec, ent] = entry.includes('/') ? entry.split('/') : [null, entry];
    const hit = src.sections.filter((x) => !sec || x.id === sec).flatMap((x) => x.entries).find((e) => e.id === ent);
    if (hit?.edge_kind === 'solid') return 1;
    if (hit) best = 0.4;
  }
  return best;
}

export function assignTiers(passes, { outcomes, groups, sources, candidates, roadmaps = [] }) {
  const graph = requiresGraph(passes);
  const ordered = passes.flatMap((p) => p.topics.map((t) => t.id));
  const realKinds = new Set(sources.filter((s) => s.kind !== 'model-prior').map((s) => s.id));
  const nReal = realKinds.size;
  const spine = Object.fromEntries((candidates?.items || []).map((c) => [c.id, c.spine]));
  const adopted = new Set(outcomes.map((o) => o.id));
  const servers = ordered.filter((id) => graph.topics[id].serves.some((s) => adopted.has(s.outcome)));
  const must = new Set(servers);
  for (const s of servers) for (const r of graph.closure(s)) must.add(r);
  const defaults = new Set(Object.values(groups).map((g) => g.default));
  const nonDefault = new Set(Object.values(groups).flatMap((g) => g.of.filter((x) => x !== g.default)));
  const out = {};
  for (const id of ordered) {
    const t = graph.topics[id];
    const srcIds = [...new Set(t.sources.map((s) => s.source))];
    const real = srcIds.filter((s) => realKinds.has(s));
    const generatedOnly = real.length === 0;
    if (must.has(id)) {
      const direct = t.serves.find((s) => adopted.has(s.outcome));
      let why;
      if (direct) why = { rule: 'outcome-closure', outcome: direct.outcome, sources: srcIds };
      else {
        const server = servers.find((s) => graph.closure(s).has(id));
        why = { rule: 'outcome-closure', outcome: graph.topics[server].serves.find((s) => adopted.has(s.outcome)).outcome, via: pathTo(graph, server, id), sources: srcIds };
      }
      out[id] = { tier: 'must', why, generatedOnly };
      continue;
    }
    const terms = { spine: spine[id] ?? citedSpine(t.sources, roadmaps), support: r4(real.length / Math.max(3, nReal)), fanout: r4(Math.min(1, graph.requiredBy[id].size / 10)), lens: t.lens.score, lens_reason: t.lens.reason };
    const score = 0.30 * terms.spine + 0.25 * (real.length / Math.max(3, nReal)) + 0.25 * Math.min(1, graph.requiredBy[id].size / 10) + 0.20 * terms.lens;
    const why = { rule: 'score', score: r4(score), terms, sources: srcIds };
    if (generatedOnly) out[id] = { tier: 'optional', why: { ...why, rule: 'llm-only-cap' }, generatedOnly };
    else if (defaults.has(id)) out[id] = { tier: 'recommended', why: { ...why, rule: 'pick-default' }, generatedOnly };
    else if (!nonDefault.has(id) && score >= 0.40) out[id] = { tier: 'recommended', why, generatedOnly };
    else out[id] = { tier: 'optional', why, generatedOnly };
  }
  return out;
}

export function routeFor(depth, order, tiers, groups) {
  const allowed = { survey: ['must'], working: ['must', 'recommended'], deep: ['must', 'recommended', 'optional'] }[depth];
  const unpicked = new Set(Object.values(groups).flatMap((g) => g.of.filter((x) => x !== g.default)));
  return order.filter((id) => allowed.includes(tiers[id].tier) && !unpicked.has(id));
}

export const scopeClass = (n) => (n <= 8 ? 'topic' : n <= 30 ? 'chapter' : 'field');

function mocksFor(target, scope) {
  if (scope !== 'field' || target === 'project' || target === 'curious') return 'none';
  return target === 'job' ? 'end' : 'end+every-2-stages';
}

export function compile({ intent, coursePass, architect, sources, candidates, forecast = null }) {
  const meta = coursePass.course;
  const chips = intent.chips;
  const srcList = sources.entries.map((s) => ({ id: s.id, kind: s.kind, ref: s.ref, fetched: s.fetched, hash: s.sha256 }));
  const kinds = Object.fromEntries(srcList.map((s) => [s.id, s.kind]));
  const groups = Object.assign({}, ...architect.map((p) => p.groups));
  const tiers = assignTiers(architect, { outcomes: coursePass.outcomes, groups, sources: srcList, candidates, roadmaps: sources.entries.filter((s) => s.kind === 'roadmap.sh') });
  const topicById = Object.fromEntries(architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
  const kcsOf = (id) => topicById[id].kcs.length;
  const passOrders = architect.map((pass) => kahnOrder(pass));
  const order = passOrders.flat();
  const route = routeFor(chips.depth, order, tiers, groups);
  const inRoute = new Set(route);
  const scope = scopeClass(route.length);
  const foundation = new Set(coursePass.stages.filter((s) => s.foundation).map((s) => s.id));

  const stages = [];
  const units = {};
  const unitOf = {};
  let unitNo = meta.first_unit ?? 1;
  architect.forEach((pass, pi) => {
    const sectionTitle = Object.fromEntries(pass.sections.map((s) => [s.id, s.title]));
    const cut = order.length <= 2 ? [{ section: pass.sections[0].id, topics: passOrders[pi] }] : segment(sectionRuns(pass, passOrders[pi]), kcsOf);
    const unitIds = cut.map((u) => {
      const same = cut.filter((x) => x.section === u.section);
      const k = same.indexOf(u) + 1;
      const id = `${meta.unit_prefix}-u${unitNo++}-${u.section}${same.length > 1 ? `-${k}` : ''}`;
      const routeN = u.topics.filter((t) => inRoute.has(t)).length;
      units[id] = { schema: 'adhy.unit/1', id, title: same.length > 1 ? `${sectionTitle[u.section]} (${k})` : sectionTitle[u.section],
        topics: u.topics.map((t, i) => ({ id: t, tier: tiers[t].tier, order: i + 1 })), halfway_after: routeN >= 3 ? Math.ceil(routeN / 2) : null, status: 'stub' };
      for (const t of u.topics) unitOf[t] = id;
      return id;
    });
    const cp = coursePass.stages.find((s) => s.id === pass.stage.id);
    const splitOf = cp?.split_of || pass.stage.split_of;
    stages.push({ id: pass.stage.id, title: pass.stage.title, outcome: pass.stage.outcome, units: unitIds, ...(splitOf ? { split_of: splitOf } : {}) });
  });

  const placements = {};
  order.forEach((id, i) => {
    const t = topicById[id];
    const tier = tiers[id];
    const badges = [...new Set(t.sources.map((s) => BADGE[kinds[s.source]]).filter(Boolean))];
    if (tier.generatedOnly && tier.tier !== 'must') badges.push('generated-only');
    placements[id] = { topic_version: 1, tier: tier.tier, why: tier.why, unit: unitOf[id], order: i + 1, status: 'planned', badges, ...(tier.generatedOnly && tier.tier === 'must' ? { sourcing_gap: true } : {}) };
  });

  const last = stages.length - 1;
  const stageList = stages.map((s, i) => ({
    id: s.id, title: s.title, outcome: s.outcome, units: s.units,
    exam: s.units.length === 1 || i === last ? null : 'stage@1',
    ...(chips.target === 'interview' && scope === 'field' && !foundation.has(s.id) ? { interview_round: { minutes: 32, blueprint: 'interview@1' } } : {}),
    provisional: i > 0,
    ...(s.split_of ? { split_of: s.split_of } : {}),
  }));

  const studyDays = WEEK.filter((d) => chips.days.includes(d));
  const course = {
    schema: 'adhy.course/1', id: meta.id, version: 1, title: meta.title, archetype: meta.archetype, scope_class: scope,
    goal: { text: intent.goal_text, target: chips.target, level: chips.level, depth: chips.depth,
      ...(intent.fork?.chosen ? { fork: { question: intent.fork.question, chosen: intent.fork.chosen, cards: intent.fork.cards.map((c) => ({ id: c.id, label: c.label, stages: c.stages })) } } : {}) },
    budget: { daily_min: chips.daily_min, days: studyDays, review_min: chips.review_min ?? Math.max(15, roundHalfUp(0.25 * chips.daily_min)), test_share: chips.test_share ?? 0.40,
      weekly_slot: studyDays[studyDays.length - 1], ...(chips.deadline ? { deadline: chips.deadline } : {}) },
    outcomes: coursePass.outcomes, exclusions: coursePass.exclusions,
    committed_route: { version: 1, topics: route, from: { depth: chips.depth, picks: Object.fromEntries(Object.entries(groups).map(([g, v]) => [g, v.default])), kept_threads: [], diffs: [] } },
    completion: { rule: 'full-proof-or-kept', final: 'final-test' },
    sources: srcList,
    stages: stageList,
    placements,
    groups,
    cadence: { recall_thresholds: [10, 15, 20, 30], recall_repeat: 30, small_course: route.length <= 12, mocks: mocksFor(chips.target, scope), interview_rounds: chips.target === 'interview' },
    resolution: { units_cut_for: [stageList[0].id], written: [] },
    overrides: [],
  };
  return { course, units, sketch: sketchFor(course, units, architect, coursePass, forecast) };
}

export function gateForecast(course, forecast) {
  if (!forecast || forecast.source !== 'gate') return null;
  const b = course.budget;
  if (forecast.D !== b.daily_min || forecast.days !== b.days.length || forecast.s > b.test_share + 1e-9) return null;
  return { source: 'gate', median_weeks: forecast.weeks, p90_weeks: forecast.p90_weeks, binding: forecast.binding, by_month: forecast.by_month };
}

export function sketchFor(course, units, architect, coursePass, forecast = null) {
  const tiers = { must: 0, recommended: 0, optional: 0, dropped: 0 };
  for (const p of Object.values(course.placements)) tiers[p.tier]++;
  const est = closedForm(components(courseShape(course, architect, coursePass)), { D: course.budget.daily_min, days: course.budget.days.length, s: course.budget.test_share });
  return {
    course: course.id, outcomes: course.outcomes,
    stages: course.stages.map((s) => ({ id: s.id, title: s.title, provisional: s.provisional, units: s.units.map((u) => ({ id: u, title: units[u].title, topics: units[u].topics.length })) })),
    tiers, out_of_scope: course.exclusions.map((e) => ({ title: e.text, why: e.why })),
    sources: course.sources.map((s) => ({ id: s.id, badge: BADGE[s.kind] || s.kind })),
    forecast: gateForecast(course, forecast) || { source: 'estimate', median_weeks: est.weeks, p90_weeks: Math.round(est.weeks * 1.3 * 100) / 100, binding: est.binding, by_month: [] },
    diffs: [], lints: [],
  };
}

export function canonicalJson(x) {
  return `${JSON.stringify(x, null, 2)}\n`;
}
