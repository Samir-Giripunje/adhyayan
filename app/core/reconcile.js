import { kahnOrder } from './compile.js';

const lower = (s) => String(s).trim().toLowerCase();
const words = (s) => lower(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const STOP = new Set(['the', 'a', 'an', 'and', 'of', 'to', 'in', 'for', 'with', 'vs', 'on', 'your', 'how', 'what', 'why', 'when']);

export function stem(w) {
  let s = w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
  if (s.length > 3 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}

export const termKey = (s) => words(s).map(stem).join(' ');
export const titleKey = (s) => words(s).filter((w) => !STOP.has(w)).map(stem).join(' ');
const tokens = (s, prefix) => new Set(words(s).filter((w) => w !== prefix && !STOP.has(w)).map(stem));

export function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return (2 * n) / (a.size + b.size);
}

export function citable(sources) {
  const keys = new Set();
  const byEntry = new Map();
  const byTitle = new Map();
  const sections = new Map();
  const push = (m, k, v) => m.set(k, [...(m.get(k) || []), v]);
  for (const src of sources.entries) {
    for (const sec of src.sections) {
      sections.set(`${src.id}|${sec.id}`, sec);
      for (const e of sec.entries) {
        keys.add(`${src.id}|${e.id}`);
        keys.add(`${src.id}|${sec.id}/${e.id}`);
        push(byEntry, `${src.id}|${e.id}`, `${sec.id}/${e.id}`);
        push(byTitle, `${src.id}|${titleKey(e.title)}`, `${sec.id}/${e.id}`);
      }
    }
  }
  const kind = Object.fromEntries(sources.entries.map((s) => [s.id, s.kind]));
  const valid = (c) => c.source in kind && (kind[c.source] === 'model-prior' || keys.has(`${c.source}|${c.entry}`));
  const fix = (c) => {
    if (!(c.source in kind) || kind[c.source] === 'model-prior') return null;
    const parts = String(c.entry).split('/');
    const ent = parts.at(-1);
    const one = (list) => (list && new Set(list).size === 1 ? list[0] : null);
    const hit = one(byEntry.get(`${c.source}|${ent}`)) || one(byTitle.get(`${c.source}|${titleKey(ent.replace(/[-_]+/g, ' '))}`));
    if (hit) return hit;
    const sec = parts.length > 1 ? sections.get(`${c.source}|${parts[0]}`) : null;
    return sec && keys.has(`${c.source}|${sec.id}/${sec.id}`) ? `${sec.id}/${sec.id}` : null;
  };
  return { valid, fix };
}

function courseOrder(passes) {
  return passes.flatMap((p) => {
    try { return kahnOrder(p); } catch { return p.topics.map((t) => t.id); }
  });
}

function kcOverlap(a, b) {
  const sets = (t) => t.kcs.map((k) => tokens(k.statement));
  const sb = sets(b);
  return sets(a).some((x) => sb.some((y) => similarity(x, y) >= 0.6));
}

function mergeInto(kept, dup) {
  const has = (list, key, x) => list.some((y) => key(y) === key(x));
  for (const s of dup.serves) if (!has(kept.serves, (y) => y.outcome, s)) kept.serves.push(s);
  for (const t of dup.introduces) if (!has(kept.introduces, lower, t)) kept.introduces.push(t);
  for (const c of dup.sources) if (!has(kept.sources, (y) => `${y.source}|${y.entry}`, c)) kept.sources.push(c);
  for (const k of ['suggests', 'confusable_with']) for (const id of dup[k]) if (!kept[k].includes(id)) kept[k].push(id);
}

export function stagePlan(coursePass, plan = []) {
  const byStage = Object.fromEntries((plan || []).map((s) => [s.stage, s]));
  return coursePass.stages.map((s) => ({ stage: s.id, topics: (byStage[s.id]?.topics || []).map(({ id, title }) => ({ id, title })) }));
}

export function planErrors(coursePass, plan = []) {
  const stages = new Set(coursePass.stages.map((s) => s.id));
  const prefix = coursePass.course.unit_prefix;
  const seen = new Set();
  const errors = [];
  for (const s of plan || []) {
    if (!stages.has(s.stage)) errors.push(`/plan: stage ${s.stage} is not a stage of the course pass`);
    for (const t of s.topics || []) {
      if (!t.id.startsWith(`${prefix}-`)) errors.push(`/plan/${s.stage}: topic id ${t.id} must start with "${prefix}-"`);
      if (seen.has(t.id)) errors.push(`/plan/${s.stage}: topic id ${t.id} is planned twice`);
      seen.add(t.id);
    }
  }
  for (const id of stages) if (!(plan || []).some((s) => s.stage === id)) errors.push(`/plan: stage ${id} has no planned topics`);
  return errors;
}

export function reconcile(input, { plan = [], sources = null, prefix = null, coursePass = null } = {}) {
  const passes = structuredClone(input);
  const changes = [];
  const note = (kind, detail) => changes.push({ kind, ...detail });
  const rename = new Map();
  const follow = (id) => { let x = id; for (let n = 0; rename.has(x) && rename.get(x) !== x && n < 20; n++) x = rename.get(x); return x; };

  if (prefix) for (const p of passes) for (const t of p.topics) if (!t.id.startsWith(`${prefix}-`)) {
    const to = `${prefix}-${t.id}`;
    note('prefix', { stage: p.stage.id, from: t.id, to });
    rename.set(t.id, to);
    t.id = to;
  }

  const firstById = new Map(), firstByTitle = new Map();
  const taken = new Set(passes.flatMap((p) => p.topics.map((t) => t.id)));
  for (const p of passes) {
    const keep = [];
    for (const t of p.topics) {
      const key = titleKey(t.title);
      const byId = firstById.get(t.id);
      const byTitle = key && firstByTitle.get(key);
      const first = byId && (titleKey(byId.topic.title) === key || kcOverlap(byId.topic, t)) ? byId : byTitle && kcOverlap(byTitle.topic, t) ? byTitle : null;
      if (first) {
        mergeInto(first.topic, t);
        if (t.id !== first.topic.id) rename.set(t.id, first.topic.id);
        note('duplicate', { stage: p.stage.id, topic: t.id, kept: first.topic.id, kept_in: first.stage });
        continue;
      }
      if (byId) {
        let n = 2;
        while (taken.has(`${t.id}-${n}`)) n++;
        const to = `${t.id}-${n}`;
        note('id-clash', { stage: p.stage.id, from: t.id, to, other: byId.stage });
        for (const u of p.topics) u.requires = u.requires.map((r) => (r.topic === t.id ? { ...r, topic: to } : r));
        t.id = to;
        taken.add(to);
      }
      firstById.set(t.id, { topic: t, stage: p.stage.id });
      if (key && !firstByTitle.has(key)) firstByTitle.set(key, { topic: t, stage: p.stage.id });
      keep.push(t);
    }
    p.topics = keep;
  }

  const kcSeen = new Set();
  for (const p of passes) for (const t of p.topics) for (const k of t.kcs) {
    if (!kcSeen.has(k.id)) { kcSeen.add(k.id); continue; }
    let n = 2;
    while (kcSeen.has(`${k.id}-${n}`)) n++;
    note('kc-id', { stage: p.stage.id, topic: t.id, from: k.id, to: `${k.id}-${n}` });
    k.id = `${k.id}-${n}`;
    kcSeen.add(k.id);
  }

  const all = passes.flatMap((p) => p.topics.map((t) => ({ t, stage: p.stage.id, idTokens: tokens(t.id, prefix), titleTokens: tokens(t.title) })));
  const ids = new Set(all.map((x) => x.t.id));
  const planned = new Map((plan || []).flatMap((s) => (s.topics || []).map((x) => [x.id, { ...x, stage: s.stage }])));
  const resolve = (ref, self) => {
    const r = follow(ref);
    if (ids.has(r)) return r;
    const pre = prefix && !r.startsWith(`${prefix}-`) ? follow(`${prefix}-${r}`) : null;
    if (pre && ids.has(pre)) return pre;
    const want = planned.get(r) || (pre && planned.get(pre));
    const pool = all.filter((x) => x.t.id !== self);
    if (want) {
      const exact = pool.filter((x) => titleKey(x.t.title) === titleKey(want.title));
      const inStage = exact.filter((x) => x.stage === want.stage);
      if (inStage.length === 1) return inStage[0].t.id;
      if (exact.length === 1) return exact[0].t.id;
    }
    const q = new Set([...tokens(r, prefix), ...(want ? tokens(want.title) : [])]);
    const scored = pool.map((x) => ({ id: x.t.id, s: Math.max(similarity(q, x.idTokens), similarity(q, x.titleTokens)) + (want && x.stage === want.stage ? 0.05 : 0) })).sort((a, b) => b.s - a.s);
    const [best, second] = scored;
    return best && best.s >= 0.6 && (!second || best.s - second.s >= 0.1) ? best.id : null;
  };

  for (const { t, stage } of all) {
    const reqs = [];
    for (const r of t.requires) {
      const to = resolve(r.topic, t.id);
      if (to === t.id || (to && reqs.some((x) => x.topic === to))) { note('requires-dropped', { stage, topic: t.id, requires: r.topic, why: to === t.id ? 'points at itself' : 'duplicate edge' }); continue; }
      if (to && to !== r.topic) note('requires', { stage, topic: t.id, from: r.topic, to });
      reqs.push(to ? { ...r, topic: to } : r);
    }
    t.requires = reqs;
    for (const k of ['suggests', 'confusable_with']) {
      const out = [];
      for (const ref of t[k]) {
        const to = resolve(ref, t.id);
        if (!to || to === t.id) { note('link-dropped', { stage, topic: t.id, field: k, ref }); continue; }
        if (to !== ref) note('link', { stage, topic: t.id, field: k, from: ref, to });
        if (!out.includes(to)) out.push(to);
      }
      t[k] = out;
    }
  }
  for (const p of passes) for (const g of Object.values(p.groups || {})) {
    g.of = [...new Set(g.of.map(follow))];
    g.default = follow(g.default);
  }

  if (sources) {
    const cite = citable(sources);
    for (const { t, stage } of all) {
      const out = [];
      for (const c of t.sources) {
        if (cite.valid(c)) { out.push(c); continue; }
        const fixed = cite.fix(c);
        if (fixed) { note('citation', { stage, topic: t.id, from: `${c.source}/${c.entry}`, to: `${c.source}/${fixed}` }); out.push({ ...c, entry: fixed }); continue; }
        out.push(c);
      }
      const good = out.filter(cite.valid);
      if (good.length && good.length < out.length) {
        for (const c of out.filter((x) => !cite.valid(x))) note('citation-dropped', { stage, topic: t.id, citation: `${c.source}/${c.entry}`, kept: good.length });
        t.sources = good;
      } else t.sources = out;
    }
  }

  const topicById = new Map(all.map((x) => [x.t.id, x]));
  const providesOf = (p) => (coursePass?.stages.find((s) => s.id === p.stage.id)?.provides || p.stage.provides || []);
  const respell = (from, to) => {
    for (const { t } of all) for (const k of ['introduces', 'uses']) t[k] = [...new Set(t[k].map((x) => (termKey(x) === termKey(from) && x !== to ? to : x)))];
  };
  for (const p of passes) {
    const introduced = new Set(p.topics.flatMap((t) => t.introduces.map(lower)));
    for (const term of providesOf(p)) {
      if (introduced.has(lower(term))) continue;
      const variant = p.topics.flatMap((t) => t.introduces).find((x) => termKey(x) === termKey(term));
      if (!variant) continue;
      note('term-spelling', { stage: p.stage.id, from: variant, to: term });
      respell(variant, term);
    }
  }

  const known = new Set(passes.flatMap((p) => p.stage.assumes.map(lower)));
  const spelling = new Map(passes.flatMap((p) => p.stage.assumes.map((a) => [termKey(a), a])));
  const order = courseOrder(passes);
  order.forEach((id, i) => {
    const x = topicById.get(id);
    if (!x) return;
    const t = x.t;
    const uses = [];
    for (const u of t.uses) {
      if (known.has(lower(u))) { uses.push(u); continue; }
      const same = spelling.get(termKey(u));
      if (same) { note('term-spelling', { stage: x.stage, topic: id, from: u, to: same }); uses.push(same); continue; }
      const later = order.slice(i + 1).map((y) => topicById.get(y)).find((y) => y?.t.introduces.some((v) => termKey(v) === termKey(u)));
      if (later) {
        const term = later.t.introduces.find((v) => termKey(v) === termKey(u));
        note('term-order', { stage: x.stage, topic: id, term, introduced_by: later.t.id });
        if (!t.introduces.some((v) => lower(v) === lower(term))) t.introduces.push(term);
        continue;
      }
      uses.push(u);
    }
    t.uses = [...new Set(uses)].filter((u) => !t.introduces.some((v) => lower(v) === lower(u)));
    for (const v of t.introduces) { known.add(lower(v)); if (!spelling.has(termKey(v))) spelling.set(termKey(v), v); }
  });

  return { passes, changes };
}

export function stageCycle(pass) {
  const here = new Map(pass.topics.map((t) => [t.id, t]));
  const state = new Map();
  const stack = [];
  const visit = (id) => {
    state.set(id, 1);
    stack.push(id);
    for (const r of here.get(id).requires) {
      if (!here.has(r.topic)) continue;
      if (state.get(r.topic) === 1) return [...stack.slice(stack.indexOf(r.topic)), r.topic];
      if (!state.get(r.topic)) { const c = visit(r.topic); if (c) return c; }
    }
    state.set(id, 2);
    stack.pop();
    return null;
  };
  for (const id of here.keys()) if (!state.get(id)) { const c = visit(id); if (c) return c; }
  return null;
}

export function applyPatch(pass, { topics = [], remove = [] }) {
  const drop = new Set(remove);
  const list = pass.topics.filter((t) => !drop.has(t.id));
  for (const t of topics) {
    const i = list.findIndex((x) => x.id === t.id);
    if (i >= 0) { list[i] = t; continue; }
    const last = list.map((x) => x.section).lastIndexOf(t.section);
    list.splice(last >= 0 ? last + 1 : list.length, 0, t);
  }
  return { ...pass, topics: list };
}

const STRUCTURAL = new Set(['L9', 'L11', 'L12', 'L17']);

export function patchScope(items, pass) {
  const topicIds = new Set(pass.topics.map((t) => t.id));
  const ownerOfKc = new Map(pass.topics.flatMap((t) => t.kcs.map((k) => [k.id, t.id])));
  const named = new Set();
  let whole = false;
  const structural = [];
  for (const it of items) {
    if (STRUCTURAL.has(it.id) || STRUCTURAL.has(it.rule)) { structural.push(it); continue; }
    for (const id of it.topics || []) if (topicIds.has(id)) named.add(id);
    const base = String(it.target).split(':')[0];
    if (topicIds.has(base)) named.add(base);
    else if (ownerOfKc.has(base)) named.add(ownerOfKc.get(base));
    else if (!(it.topics || []).some((id) => topicIds.has(id))) whole = true;
  }
  return { full: structural.length > 0, structural, named, editable: whole ? topicIds : named, whole };
}
