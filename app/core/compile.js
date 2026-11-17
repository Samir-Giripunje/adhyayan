import { roundHalfUp } from './util.js';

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

export function segment(runs) {
  return runs.map((r) => ({ section: r.section, topics: r.topics }));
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

export function assignTiers(passes, { outcomes, groups, sources, candidates }) {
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
    const terms = { spine: spine[id] ?? 0, support: r4(real.length / Math.max(3, nReal)), fanout: r4(Math.min(1, graph.requiredBy[id].size / 10)), lens: t.lens.score, lens_reason: t.lens.reason };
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

export function compile({ intent, coursePass, architect, sources, candidates }) {
  const meta = coursePass.course;
  const chips = intent.chips;
  const srcList = sources.entries.map((s) => ({ id: s.id, kind: s.kind, ref: s.ref, fetched: s.fetched, hash: s.sha256 }));
  const groups = Object.assign({}, ...architect.map((p) => p.groups));
  const tiers = assignTiers(architect, { outcomes: coursePass.outcomes, groups, sources: srcList, candidates });
  const kinds = Object.fromEntries(srcList.map((s) => [s.id, s.kind]));

  const order = [];
  const stages = [];
  const units = {};
  const placements = {};
  let unitNo = meta.first_unit ?? 1;
  for (const pass of architect) {
    const passOrder = kahnOrder(pass);
    const sectionTitle = Object.fromEntries(pass.sections.map((s) => [s.id, s.title]));
    const cut = segment(sectionRuns(pass, passOrder));
    const seen = {};
    const unitIds = cut.map((u) => {
      seen[u.section] = (seen[u.section] || 0) + 1;
      const n = cut.filter((x) => x.section === u.section).length;
      const id = `${meta.unit_prefix}-u${unitNo++}-${u.section}${n > 1 ? `-${seen[u.section]}` : ''}`;
      units[id] = { schema: 'adhy.unit/1', id, title: n > 1 ? `${sectionTitle[u.section]} (${seen[u.section]})` : sectionTitle[u.section],
        topics: u.topics.map((t, i) => ({ id: t, tier: tiers[t].tier, order: i + 1 })), status: 'stub' };
      for (const t of u.topics) { order.push(t); placements[t] = { unit: id }; }
      return id;
    });
    const cp = coursePass.stages.find((s) => s.id === pass.stage.id);
    stages.push({ id: pass.stage.id, title: pass.stage.title, outcome: pass.stage.outcome, units: unitIds, ...(cp?.split_of || pass.stage.split_of ? { split_of: cp?.split_of || pass.stage.split_of } : {}) });
  }

  const topicById = Object.fromEntries(architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
  const route = routeFor(chips.depth, order, tiers, groups);
  const scope = scopeClass(route.length);
  order.forEach((id, i) => {
    const t = topicById[id];
    const tier = tiers[id];
    const badges = [...new Set(t.sources.map((s) => BADGE[kinds[s.source]]).filter(Boolean))];
    if (tier.generatedOnly && tier.tier !== 'must') badges.push('generated-only');
    placements[id] = { topic_version: 1, tier: tier.tier, why: tier.why, unit: placements[id].unit, order: i + 1, status: 'planned', badges, ...(tier.generatedOnly && tier.tier === 'must' ? { sourcing_gap: true } : {}) };
  });

  const finalStage = stages.length - 1;
  for (const [i, s] of stages.entries()) {
    s.exam = s.units.length === 1 || i === finalStage ? null : 'stage@1';
    if (chips.target === 'interview' && scope === 'field' && i > 0) s.interview_round = { minutes: 32, blueprint: 'interview@1' };
    s.provisional = i > 0;
  }
  const ordered = (s) => ({ id: s.id, title: s.title, outcome: s.outcome, units: s.units, exam: s.exam, ...(s.interview_round ? { interview_round: s.interview_round } : {}), provisional: s.provisional, ...(s.split_of ? { split_of: s.split_of } : {}) });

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
    stages: stages.map(ordered),
    placements,
    groups,
    cadence: { recall_thresholds: [10, 15, 20, 30], recall_repeat: 30, small_course: route.length <= 12, mocks: mocksFor(chips.target, scope), interview_rounds: chips.target === 'interview' },
    resolution: { units_cut_for: [stages[0].id], written: [] },
    overrides: [],
  };
  return { course, units };
}

export function canonicalJson(x) {
  return `${JSON.stringify(x, null, 2)}\n`;
}
