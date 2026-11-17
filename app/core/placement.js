export const PLACEMENT = { maxItems: 16, maxSeconds: 720, perTopic: 2, maxTopics: 8 };

export function topicDepths(model) {
  const depth = {};
  const visit = (id, seen = new Set()) => {
    if (depth[id] != null) return depth[id];
    if (seen.has(id)) return 0;
    seen.add(id);
    const req = (model.info[id]?.requires || []).filter((r) => model.info[r]);
    depth[id] = req.length ? 1 + Math.max(...req.map((r) => visit(r, seen))) : 0;
    return depth[id];
  };
  for (const id of model.order) visit(id);
  return depth;
}

const isMust = (model, id) => model.info[id]?.tier === 'must' && model.route.has(id);

export function probeSet(model, { limit = PLACEMENT.maxTopics } = {}) {
  const depth = topicDepths(model);
  const out = [];
  for (const st of model.stages) {
    if (out.length >= limit) break;
    const must = st.units.flatMap((u) => model.units[u].topics).filter((id) => isMust(model, id));
    if (!must.length) continue;
    const byDepth = must.slice().sort((a, b) => depth[a] - depth[b] || model.info[a].order - model.info[b].order);
    const median = byDepth[Math.floor((byDepth.length - 1) / 2)];
    const parent = (model.info[median].requires || []).filter((r) => isMust(model, r)).sort((a, b) => depth[b] - depth[a] || model.info[b].order - model.info[a].order)[0];
    for (const [topic, role] of [[median, 'median'], [parent, 'parent']]) {
      if (!topic || out.length >= limit || out.some((x) => x.topic === topic)) continue;
      out.push({ topic, stage: st.id, role, depth: depth[topic] });
    }
  }
  return out;
}

export function ancestors(model, id) {
  const out = new Set();
  const walk = (t) => { for (const r of model.info[t]?.requires || []) if (model.info[r] && !out.has(r)) { out.add(r); walk(r); } };
  walk(id);
  return [...out].filter((t) => model.route.has(t));
}

export function probeItems(items, topic, exposure = new Set(), n = PLACEMENT.perTopic) {
  const pool = (items[topic] || []).filter((x) => !exposure.has(x.id) && !['code', 'judged'].includes(x.class));
  const placement = pool.filter((x) => x.use === 'placement');
  const l2 = pool.filter((x) => x.use === 'set' && x.level === 2 && x.origin !== 'generated');
  const chosen = [...placement, ...l2].slice(0, n);
  return chosen.length === n ? chosen : null;
}

const passed = (e) => !e.pending && e.answers.length >= PLACEMENT.perTopic && e.answers.every((a) => a.correct && !a.assisted && a.confidence !== 'guess');

export function placementState(probes, log, { maxItems = PLACEMENT.maxItems, maxSeconds = PLACEMENT.maxSeconds } = {}) {
  const results = {};
  const pending = [];
  const byTopic = Object.fromEntries(log.map((r) => [r.topic, r]));
  const items = log.reduce((a, r) => a + r.answers.length, 0);
  const seconds = log.reduce((a, r) => a + r.answers.reduce((s, x) => s + (x.seconds || 0), 0), 0);
  const stopped = items >= maxItems || seconds >= maxSeconds;
  const stages = [...new Set(probes.map((p) => p.stage))];
  let next = null;
  for (const st of stages) {
    const median = probes.find((p) => p.stage === st && p.role === 'median')?.topic;
    const parent = probes.find((p) => p.stage === st && p.role === 'parent')?.topic;
    const m = byTopic[median];
    if (!m) { next = median; break; }
    if (m.pending) pending.push(median);
    else if (passed(m)) { results[median] = 'claimed'; continue; }
    if (!parent) { if (!m.pending) results[median] = 'gap'; continue; }
    const p = byTopic[parent];
    if (!p) { next = parent; break; }
    if (p.pending) { pending.push(parent); if (!m.pending) results[median] = 'gap'; continue; }
    if (passed(p)) { results[parent] = 'claimed'; if (!m.pending) results[median] = 'frontier'; } else { results[parent] = 'gap'; if (!m.pending) results[median] = 'gap'; }
  }
  if (stopped) next = null;
  return { next, results, pending, items, seconds, stopped, done: next == null };
}

export function placementClaims(model, results) {
  const claimed = new Set();
  for (const [t, r] of Object.entries(results)) if (r === 'claimed') { claimed.add(t); for (const a of ancestors(model, t)) claimed.add(a); }
  return model.order.filter((id) => claimed.has(id));
}

export function placementEvents(model, results) {
  const claims = placementClaims(model, results);
  const out = claims.map((topic) => ({ topic, result: 'claimed' }));
  for (const [topic, r] of Object.entries(results)) if (r !== 'claimed' && !claims.includes(topic)) out.push({ topic, result: r });
  return out;
}

export function walkPlacement(model, items, answer, opts = {}) {
  const probes = probeSet(model);
  const log = [];
  const served = [];
  for (let guard = 0; guard < 32; guard++) {
    const s = placementState(probes, log, opts);
    if (s.done) return { probes, log, served, ...s, events: placementEvents(model, s.results) };
    const its = probeItems(items, s.next, new Set(served));
    if (!its) { log.push({ topic: s.next, answers: [], pending: true }); continue; }
    served.push(...its.map((x) => x.id));
    log.push({ topic: s.next, answers: its.map((it) => ({ item: it.id, ...answer(it) })) });
  }
  throw new Error('placement walk did not terminate');
}
