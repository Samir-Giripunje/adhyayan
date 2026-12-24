import { practicePool } from './assemble.js';
import { contractItems, addCounts, unitPapers } from './contracts.js';
import { isV2, isFlow, V2_MINUTES, exitMinutes, readingMinutes } from './lesson.js';
import { isScreens, screenShaped, SCREEN_TOPIC, SITTING_MINUTES, sittingMinutes, formatAdvice } from './screens.js';
import { sectionSchema } from '../kinds/index.js';
import { unitNumbers } from './util.js';

import { projectIssues, unitIssues } from './stock.js';

export const SCHEMA_BASE = 'https://adhyayan.local/schemas/';
export const SCHEMA_NAMES = ['defs', 'course', 'architect', 'unit', 'topic', 'item', 'items', 'blueprint', 'set', 'event', 'analysis', 'sheet', 'job', 'admission',
  'migration', 'intent', 'sources', 'candidates', 'course-pass', 'sketch', 'findings', 'diff', 'progress', 'visual-fallback', 'expect', 'forecast', 'profiles',
  'archetype', 'lab', 'change', 'section', 'practice', 'pack', 'pack-index', 'catalog', 'build-state'];

export const LINTS = {
  L1: ['S', 'block', '`requires` is acyclic'],
  L2: ['S', 'block', 'every must topic is reachable'],
  L3: ['S', 'block', 'pick-one groups are well formed'],
  L4: ['U', 'block', 'bench and capstone cover ≥ 60% of must topics'],
  L5: ['S', 'block', '≥ 6 distinct problem ideas per topic'],
  L6: ['S', 'block', 'term-first-use'],
  L7: ['T', 'block', 'every route KC has a worked example, practice and a contract pool'],
  L8: ['T', 'block', 'predict-class items carry a derivation'],
  L9: ['S', 'block', '≤ 30 topics per stage, ≤ 150 committed per course'],
  L10: ['S', 'block', 'topic size, minutes and code mode'],
  L11: ['S', 'block', 'unit 3–8 topics and ≤ 25 KCs'],
  L12: ['S', 'block', 'stage 1–6 units'],
  L13: ['S', 'block', 'must topics trace to outcomes'],
  L14: ['S', 'block', 'generated-only topics capped; unsourced must topics are marked as recorded gaps'],
  L15: ['S', 'block', 'every tier and edge has a why'],
  L16: ['U', 'block', 'two disjoint unit-test forms satisfy every contract'],
  L17: ['S', 'block', 'single-child levels collapse'],
  L18: ['T', 'block', 'bridge anchors reference existing block ids'],
  L19: ['S', 'warn', 'est_min within ±25% of its size norm (v1 lessons, v2 answer-first lessons, or a written flow lesson\'s reading time plus its exit ticket)'],
  L20: ['S', 'warn', '≥ 2 independent sources (3 for field scope)'],
  L21: ['S', 'block', 'every claimed route topic has an audit slot'],
  L22: ['U', 'warn', 'full-contract unit paper ≤ 60 planned minutes'],
  L23: ['T', 'block', 'every item kind has a registered renderer'],
  L24: ['S', 'warn', `each sitting of a screen lesson stays under about ${SITTING_MINUTES} minutes; its screens and sittings are within its format's usual range (warnings only: content is never cut to fit)`],
  L25: ['S', 'block', 'every placed topic has an entry in a stage plan (architect/)'],
  L26: ['U', 'block', 'a project\'s files and terminal can be opened, each of its commands can be put there, and a unit file\'s fields are drawn by its page'],
};

export function createValidator(Ajv, schemas, strataSchema) {
  const ajv = new Ajv({ allErrors: true, strict: false });
  if (strataSchema) ajv.addSchema(strataSchema);
  for (const [n, s] of Object.entries(schemas)) ajv.addSchema(n === 'section' ? sectionSchema(s) : s);
  return (name, data) => {
    const v = ajv.getSchema(`${SCHEMA_BASE}${name}.json`);
    if (!v) throw new Error(`unknown schema ${name}`);
    return v(data) ? [] : v.errors.map((e) => `${e.instancePath || '/'} ${e.message}${e.params?.allowedValues ? ` ${JSON.stringify(e.params.allowedValues)}` : ''}`);
  };
}

const SIZE_RULE = { micro: { kcs: [1, 1], min: [5, 12] }, standard: { kcs: [2, 3], min: [V2_MINUTES.standard[0], 30] }, big: { kcs: [4, 4], min: [V2_MINUTES.big[0], 40] } };
// A screen lesson (or a stub that names its format) has no minute cap, and a big one may hold up to six KCs: minutes and
// words do not decide what it teaches. Sittings split a long one (L24 warns on a long sitting).
const SCREEN_SIZE_RULE = { micro: { kcs: [1, 1], min: [5, Infinity] }, standard: { kcs: [2, 3], min: [V2_MINUTES.standard[0], Infinity] }, big: { kcs: SCREEN_TOPIC.big_kcs, min: [V2_MINUTES.big[0], Infinity] } };
const V2_NORM = { 1: 6, 2: 8, 3: 10, 4: 14 };
const lower = (s) => s.trim().toLowerCase();

export function courseModel(bundle) {
  const { course } = bundle;
  const topics = {};
  for (const pass of bundle.architect || []) {
    for (const t of pass.topics) topics[t.id] = { ...t, stage: pass.stage.id, requiresWhy: t.requires, requires: t.requires.map((r) => r.topic), mode: t.mode_hint };
  }
  for (const [id, t] of Object.entries(bundle.topics || {})) {
    topics[id] = { ...(topics[id] || {}), ...t, requiresWhy: topics[id]?.requiresWhy || t.requires.map((r) => ({ topic: r, reason: '' })), requires: t.requires, mode: t.mode || t.mode_hint, stage: topics[id]?.stage };
  }
  const order = Object.entries(course.placements).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
  const unitOrder = course.stages.flatMap((s) => s.units);
  const stageOfUnit = Object.fromEntries(course.stages.flatMap((s) => s.units.map((u) => [u, s.id])));
  const unitTopics = Object.fromEntries(unitOrder.map((u) => [u, order.filter((id) => course.placements[id].unit === u)]));
  const route = new Set(course.committed_route.topics);
  const label = {};
  const unitNo = unitNumbers(course);
  unitOrder.forEach((u) => { unitTopics[u].forEach((id, j) => { label[id] = `${unitNo[u]}.${j + 1}`; }); });
  const closure = (id, seen = new Set()) => {
    for (const r of topics[id]?.requires || []) if (!seen.has(r)) { seen.add(r); closure(r, seen); }
    return seen;
  };
  return { course, topics, order, unitOrder, unitTopics, unitNo, stageOfUnit, route, label, closure, stages: course.stages };
}

function row(id, failures, detail, extra = {}) {
  const [phase, level, rule] = LINTS[id];
  const result = failures.length ? (level === 'warn' ? 'warn' : 'fail') : 'pass';
  return { id, phase, level, rule, result, detail, failures, ...extra };
}
const pending = (id, detail) => ({ ...row(id, [], detail), result: 'pending' });

function findCycle(topics) {
  const state = {};
  const stack = [];
  const visit = (id) => {
    state[id] = 1; stack.push(id);
    for (const r of topics[id]?.requires || []) {
      if (!topics[r]) continue;
      if (state[r] === 1) return [...stack.slice(stack.indexOf(r)), r];
      if (!state[r]) { const c = visit(r); if (c) return c; }
    }
    state[id] = 2; stack.pop();
    return null;
  };
  for (const id of Object.keys(topics)) if (!state[id]) { const c = visit(id); if (c) return c; }
  return null;
}

// A lesson course.json places that no stage plan holds: the pages that plan from the stage files (home) fail on it. A
// written topic file does not stand in for the entry.
function unplanned(m, bundle) {
  const planned = new Set((bundle.architect || []).flatMap((p) => p.topics.map((t) => t.id)));
  return m.order.filter((id) => !planned.has(id));
}

const phaseS = {
  L25(m, b) {
    const gaps = unplanned(m, b);
    return row('L25', gaps.map((id) => ({ target: id, message: 'is in course.json and in no architect/ stage file' })), gaps.length ? `${gaps.length} topic(s) without a stage-plan entry` : `${m.order.length} planned`);
  },
  L1(m) {
    const cycle = findCycle(m.topics);
    return row('L1', cycle ? [{ target: cycle[0], message: `cycle ${cycle.join(' → ')}` }] : [], cycle ? `cycle ${cycle.join(' → ')}` : 'acyclic');
  },
  L2(m, b) {
    const foundations = new Set((b.architect || []).flatMap((p) => p.stage.assumes.map(lower)));
    const f = [];
    for (const id of m.order) {
      if (m.course.placements[id].tier !== 'must') continue;
      for (const r of m.topics[id]?.requires || []) {
        if (!m.course.placements[r] && !foundations.has(lower(r))) f.push({ target: id, message: `requires ${r}, which is not placed, claimed or a foundation` });
      }
    }
    return row('L2', f, f.length ? `${f.length} unreachable` : 'all must topics reachable');
  },
  L3(m) {
    const f = [];
    for (const [g, grp] of Object.entries(m.course.groups || {})) {
      if (!grp.of.length) f.push({ target: g, message: 'empty group' });
      if (grp.pick > grp.of.length) f.push({ target: g, message: 'pick exceeds members' });
      if (!grp.of.includes(grp.default)) f.push({ target: g, message: 'default is not a member' });
      for (const t of grp.of) if (!m.course.placements[t]) f.push({ target: g, message: `member ${t} is not placed` });
    }
    return row('L3', f, `${Object.keys(m.course.groups || {}).length} group(s)`);
  },
  L5(m) {
    const f = m.order.filter((id) => new Set((m.topics[id]?.problem_ideas || []).map(lower)).size < 6).map((id) => ({ target: id, message: 'fewer than 6 distinct problem ideas' }));
    return row('L5', f, f.length ? `${f.length} topic(s) short` : 'pass');
  },
  L6(m, b) {
    const known = new Set((b.architect || []).flatMap((p) => p.stage.assumes.map(lower)));
    const f = [];
    for (const id of m.order) {
      const t = m.topics[id] || {};
      const rewinds = (t.parts || []).flatMap((p) => p.beats.flatMap((bt) => bt.blocks.map((x) => x.block))).filter((x) => x.type === 'rewind').map((x) => lower(`${x.title} ${x.prereq || ''}`));
      for (const u of t.uses || []) if (!known.has(lower(u)) && !rewinds.some((r) => r.includes(lower(u)))) f.push({ target: id, message: `uses "${u}" before it is introduced` });
      for (const i of t.introduces || []) known.add(lower(i));
    }
    return row('L6', f, f.length ? `${f.length} term(s) used early` : 'pass');
  },
  L9(m) {
    const counts = m.stages.map((s) => ({ id: s.id, n: s.units.reduce((a, u) => a + m.unitTopics[u].length, 0) }));
    const max = counts.reduce((a, c) => (c.n > a.n ? c : a), { n: 0 });
    const committed = m.route.size;
    const f = [...counts.filter((c) => c.n > 30).map((c) => ({ target: c.id, message: `${c.n} topics > 30` })), ...(committed > 150 ? [{ target: m.course.id, message: `${committed} committed > 150` }] : [])];
    return row('L9', f, `max ${max.n} (${max.id}), ${committed} ≤ 150`);
  },
  L10(m) {
    const f = [];
    let max = 0;
    for (const id of m.order) {
      const t = m.topics[id];
      const n = t.kcs.length;
      max = Math.max(max, t.est_min);
      const screen = screenShaped(t);
      const rule = (screen ? SCREEN_SIZE_RULE : SIZE_RULE)[t.size];
      if (!screen && t.est_min > 40) f.push({ target: id, message: `${t.est_min} min > 40` });
      if (n < 1 || n > (screen ? SCREEN_TOPIC.kcs_max : 4)) f.push({ target: id, message: `${n} KCs` });
      if (!rule || n < rule.kcs[0] || n > rule.kcs[1] || t.est_min < rule.min[0] || t.est_min > rule.min[1]) f.push({ target: id, message: `size ${t.size} does not match ${n} KCs and ${t.est_min} min` });
      if ((t.mode_hint || t.mode) === 'code' && t.size === 'micro') f.push({ target: id, message: 'code mode on a micro topic' });
    }
    return row('L10', f, `max ${max} min`);
  },
  L11(m) {
    const small = m.order.length <= 2;
    const f = [];
    const tops = [], kcs = [];
    for (const u of m.unitOrder) {
      const ids = m.unitTopics[u];
      const k = ids.reduce((a, id) => a + m.topics[id].kcs.length, 0);
      tops.push(ids.length); kcs.push(k);
      if (!small && (ids.length < 3 || ids.length > 8)) f.push({ target: u, message: `${ids.length} topics` });
      if (k > 25) f.push({ target: u, message: `${k} KCs > 25` });
    }
    return row('L11', f, `${tops.join('/')} topics, ${kcs.join('/')} KCs`);
  },
  L12(m) {
    const f = m.stages.filter((s) => s.units.length < 1 || s.units.length > 6).map((s) => ({ target: s.id, message: `${s.units.length} units` }));
    return row('L12', f, m.stages.map((s) => s.units.length).join('/') + ' units');
  },
  L13(m) {
    const must = m.order.filter((id) => m.course.placements[id].tier === 'must');
    const serves = (id) => (m.topics[id]?.serves || []).map((s) => s.outcome);
    const byOutcome = Object.fromEntries(m.course.outcomes.map((o) => [o.id, []]));
    const f = [];
    for (const id of must) {
      const direct = serves(id).filter((o) => byOutcome[o]);
      if (direct.length) { for (const o of direct) byOutcome[o].push({ id }); continue; }
      const seen = new Set();
      for (const s of must) {
        if (!m.closure(s).has(id)) continue;
        for (const o of serves(s)) if (byOutcome[o] && !seen.has(o)) { seen.add(o); byOutcome[o].push({ id, via: s }); }
      }
      if (!seen.size) f.push({ target: id, message: 'traces to no outcome' });
    }
    for (const [o, list] of Object.entries(byOutcome)) if (!list.length) f.push({ target: o, message: 'no must topic' });
    const pos = Object.fromEntries(m.order.map((id, i) => [id, i]));
    const detail = Object.entries(byOutcome).map(([o, list]) => `${o} ← ${list.sort((a, b) => pos[a.id] - pos[b.id]).map((x) => (x.via ? `${m.label[x.id]} (via ${m.label[x.via]})` : m.label[x.id])).join(', ')}`).join('; ');
    return row('L13', f, detail);
  },
  L14(m) {
    const kinds = Object.fromEntries(m.course.sources.map((s) => [s.id, s.kind]));
    const f = [];
    let generated = 0, gaps = 0;
    for (const id of m.order) {
      const real = (m.topics[id]?.sources || []).filter((s) => kinds[s.source] && kinds[s.source] !== 'model-prior');
      if (real.length) continue;
      const p = m.course.placements[id];
      const marked = p.badges.includes('generated-only');
      if (p.tier === 'must') { gaps++; if (!p.sourcing_gap || !marked) f.push({ target: id, message: 'sourcing_gap: must topic without a source is not marked generated-only' }); }
      else { generated++; if (p.tier !== 'optional' || !marked) f.push({ target: id, message: 'generated-only topic must be optional and badged' }); }
    }
    const parts = [gaps && `${gaps} must generated-only (sourcing gap recorded)`, generated && `${generated} generated-only, optional and badged`].filter(Boolean);
    return row('L14', f, parts.length ? parts.join('; ') : 'none generated-only');
  },
  L15(m) {
    const ok = { must: ['outcome-closure', 'learner'], recommended: ['score', 'pick-default', 'learner'], optional: ['score', 'llm-only-cap', 'learner'] };
    const f = [];
    for (const id of m.order) {
      const p = m.course.placements[id];
      if (!p.why?.rule || !ok[p.tier].includes(p.why.rule)) f.push({ target: id, message: `tier ${p.tier} lacks a matching why` });
      for (const r of m.topics[id]?.requiresWhy || []) if (!r.reason?.trim()) f.push({ target: id, message: `edge to ${r.topic} has no reason` });
    }
    return row('L15', f, f.length ? `${f.length} missing` : 'pass');
  },
  L17(m) {
    const f = [];
    const collapsed = [];
    for (const s of m.stages) {
      if (s.units.length === 1 || m.stages.length === 1) {
        collapsed.push(s.id);
        if (s.exam !== null) f.push({ target: s.id, message: 'single-child level is not collapsed' });
      }
    }
    return row('L17', f, collapsed.length ? `collapsed: ${collapsed.join(', ')}` : 'none');
  },
  L19(m) {
    const f = [];
    for (const id of m.order) {
      const t = m.topics[id];
      // a written flow lesson also has its own norm: its reading time (words, pictures, turns) plus the exit ticket
      const flow = isFlow(t) || isScreens(t) ? readingMinutes(t) + exitMinutes(t) : null;
      const norms = [10 * t.kcs.length, V2_NORM[t.kcs.length], flow].filter(Boolean);
      if (norms.every((norm) => Math.abs(t.est_min - norm) > 0.25 * norm)) f.push({ target: id, message: `${t.est_min} min vs norm ${10 * t.kcs.length} (v1)${V2_NORM[t.kcs.length] ? ` or ${V2_NORM[t.kcs.length]} (v2)` : ''}${flow ? ` or ${flow} (flow: ${readingMinutes(t)} min to read + ${exitMinutes(t)} min exit ticket)` : ''}` });
    }
    return row('L19', f, f.length ? `${f.length} outside ±25%` : 'pass');
  },
  L20(m) {
    const n = new Set(m.course.sources.filter((s) => s.kind !== 'model-prior').map((s) => s.id)).size;
    const need = m.course.scope_class === 'field' ? 3 : 2;
    return row('L20', n < need ? [{ target: m.course.id, message: `${n} independent sources < ${need}` }] : [], `${n} sources`);
  },
  L21(m) {
    const claimed = m.order.filter((id) => m.route.has(id) && m.course.placements[id].status === 'claimed');
    const f = [];
    if (claimed.length && !m.course.budget.days.includes(m.course.budget.weekly_slot)) f.push({ target: m.course.id, message: 'weekly slot is not a study day' });
    for (const id of claimed) if (!m.course.overrides.some((o) => o.op === 'claim' && o.topic === id && o.at)) f.push({ target: id, message: 'claim has no dated override, so no audit slot' });
    return row('L21', f, claimed.length ? `${claimed.length} claim(s)` : 'no claims');
  },
  L24(m) {
    const f = [];
    let n = 0;
    for (const id of m.order) {
      const t = m.topics[id];
      if (!isScreens(t)) continue;
      n++;
      for (const x of sittingMinutes(t)) if (x.min > SITTING_MINUTES) f.push({ target: id, message: `sitting ${x.n}${x.title ? ` (${x.title})` : ''} reads about ${x.min} min (${x.screens} screens), over ${SITTING_MINUTES}: add a sitting break` });
      for (const message of formatAdvice(t)) f.push({ target: id, message });
    }
    return row('L24', f, n ? `${n} screen lesson(s)${f.length ? `, ${f.length} long sitting(s)` : ''}` : 'no screen lessons');
  },
};

function unitContractTopics(m, u) {
  return m.unitTopics[u].filter((id) => m.route.has(id)).map((id) => ({ id, mode: m.topics[id].mode, kcs: m.topics[id].kcs.length }));
}

const phaseU = {
  L4(m, b, units) {
    const f = [];
    const pcts = [];
    for (const u of units) {
      const unit = b.units[u];
      const must = m.unitTopics[u].filter((id) => m.course.placements[id].tier === 'must');
      const covered = must.filter((id) => unit.capstone?.uses.includes(id)).length;
      const pct = must.length ? Math.round((100 * covered) / must.length) : 100;
      pcts.push(pct);
      if (!unit.bench) f.push({ target: u, message: 'no bench' });
      if (!unit.capstone || pct < 60) f.push({ target: u, message: `capstone covers ${pct}% of must topics` });
    }
    const detail = pcts.every((p) => p === pcts[0]) ? `${pcts[0]}% × ${pcts.length}` : pcts.map((p) => `${p}%`).join(', ');
    return row('L4', f, detail);
  },
  L26(m, b, units) {
    return row('L26', units.flatMap((u) => [...projectIssues(b.units[u].capstone), ...unitIssues(b.units[u])].map((message) => ({ target: u, message }))));
  },
  L16(m, b, units) {
    const stocked = units.filter((u) => b.units[u].status === 'stocked');
    if (!stocked.length) return pending('L16', 'once stocked');
    const f = [];
    for (const u of stocked) {
      for (const t of unitContractTopics(m, u)) {
        const forms = b.sealed?.[t.id] || {};
        const need = contractItems(t.mode, t.kcs);
        const ids = { A: new Set((forms.A || []).map((x) => x.id)), B: new Set((forms.B || []).map((x) => x.id)) };
        for (const form of ['A', 'B']) {
          const items = (forms[form] || []).filter((x) => x.use === 'test');
          const mcq = items.filter((x) => x.class === 'mcq').length;
          const predict = items.filter((x) => x.class === 'predict');
          const kcsCovered = new Set(items.flatMap((x) => x.kcs));
          const kcsOk = m.topics[t.id].kcs.every((k) => kcsCovered.has(k.id));
          if (mcq < need.mcq || predict.length < need.predict || !kcsOk) f.push({ target: `${t.id}:${form}`, message: 'form does not hold the full contract' });
        }
        if ([...ids.A].some((x) => ids.B.has(x))) f.push({ target: t.id, message: 'forms A and B share an item' });
      }
    }
    return row('L16', f, `${stocked.length} stocked unit(s)`);
  },
  L22(m, b, units) {
    const archetype = m.course.archetype;
    const papers = units.map((u) => ({ u, papers: unitPapers(unitContractTopics(m, u), archetype) }));
    const f = papers.flatMap(({ u, papers: ps }) => ps.filter((p) => p.minutes > 60).map((p) => ({ target: u, message: `${p.part} paper ${p.minutes} min > 60` })));
    return row('L22', f, papers.flatMap((x) => x.papers.map((p) => p.minutes)).join(', '));
  },
};

function blocksOf(topic) {
  return (topic.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => ({ ...x, beat: b }))));
}

const phaseT = {
  L7(m, b, topics) {
    const f = [];
    for (const id of topics) {
      const t = b.topics[id];
      const practice = practicePool(b.items, id, { includeCode: true });
      const sealed = [...(b.sealed?.[id]?.A || []), ...(b.sealed?.[id]?.B || [])];
      for (const k of t.kcs) {
        // a flow lesson's one beat holds every KC; it needs a concrete case (an example or worked step) to count
        const worked = isFlow(t) ? (t.flow || []).some((s) => ['example', 'worked'].includes(s.kind)) && blocksOf(t).some((x) => x.beat.kcs.includes(k.id))
          : isV2(t) || isScreens(t) ? blocksOf(t).some((x) => x.beat.kcs.includes(k.id)) : blocksOf(t).some((x) => x.block.type === 'worked_example' && x.beat.kcs.includes(k.id));
        if (!worked) f.push({ target: `${id}:${k.id}`, message: 'no worked example' });
        if (!practice.some((x) => x.kcs.includes(k.id))) f.push({ target: `${id}:${k.id}`, message: 'no practice item' });
        if (!sealed.some((x) => x.kcs.includes(k.id))) f.push({ target: `${id}:${k.id}`, message: 'no sealed contract item' });
      }
    }
    return row('L7', f, `${topics.length} stocked topic(s)`);
  },
  L8(m, b, topics) {
    const need = new Set(['numeric', 'predict_output', 'trace', 'estimate']);
    const f = [];
    for (const id of topics) for (const x of [...(b.items?.[id] || []), ...(b.sealed?.[id]?.A || []), ...(b.sealed?.[id]?.B || [])]) {
      if (need.has(x.kind) && !x.derivation?.code) f.push({ target: x.id, message: `${x.kind} item without a derivation` });
    }
    return row('L8', f, 'presence; reproduction is gate G2');
  },
  L18(m, b, topics) {
    const f = [];
    const ids = new Set(Object.values(b.topics).flatMap((t) => blocksOf(t).map((x) => x.id)));
    // A lesson rewritten as a flow lesson has new block ids on purpose: an anchor to one of its old-shape ids
    // (blk-<topic>-NN, or the first flow ids blk-<topic>-f-NN) is re-anchored when the lesson is read (the "id vanished"
    // path). Any other missing anchor is reported.
    let moved = 0;
    const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const a of b.anchors || []) {
      if (!topics.includes(a.topic) || ids.has(a.block)) continue;
      if (isFlow(b.topics[a.topic] || {}) && new RegExp(`^blk-${esc(a.topic)}-(?:f-)?[0-9]{2,}$`).test(a.block)) moved++;
      else f.push({ target: a.block, message: `anchor on ${a.topic} references a missing block` });
    }
    return row('L18', f, `${(b.anchors || []).length} anchor(s)${moved ? `; ${moved} on rewritten flow lessons re-anchor when read` : ''}`);
  },
  L23(m, b, topics) {
    const kinds = b.profiles?.kinds || {};
    const f = [];
    for (const id of topics) for (const x of [...(b.items?.[id] || []), ...(b.sealed?.[id]?.A || []), ...(b.sealed?.[id]?.B || [])]) {
      if (!kinds[x.kind]?.renderer) f.push({ target: x.id, message: `kind ${x.kind} has no registered renderer` });
    }
    return row('L23', f, `${Object.keys(kinds).length} kinds registered`);
  },
};

export function lint(bundle, { phases = ['S', 'U', 'T'] } = {}) {
  const m = courseModel(bundle);
  const out = [];
  // a topic with neither an entry nor a file is unknown to every other lint: say that, and only that
  if (unplanned(m, bundle).some((id) => !m.topics[id]?.kcs)) return [phaseS.L25(m, bundle)];
  if (phases.includes('S')) for (const fn of Object.values(phaseS)) out.push(fn(m, bundle));
  if (phases.includes('U')) {
    const units = m.unitOrder.filter((u) => bundle.units?.[u] && bundle.units[u].status !== 'stub');
    for (const [id, fn] of Object.entries(phaseU)) out.push(units.length ? fn(m, bundle, units) : pending(id, 'no active units'));
  }
  if (phases.includes('T')) {
    const stocked = Object.values(bundle.topics || {}).filter((t) => t.status === 'stocked').map((t) => t.id);
    for (const [id, fn] of Object.entries(phaseT)) out.push(stocked.length ? fn(m, bundle, stocked) : pending(id, 'no stocked topics'));
  }
  return out.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

export const blocking = (results) => results.filter((r) => r.level === 'block' && r.result === 'fail');

export function splitKept(results, accepted) {
  const keys = new Set((accepted?.lints || []).map((f) => `${f.id}|${f.target}`));
  const isKept = (r) => r.failures.length > 0 && r.failures.every((f) => keys.has(`${r.id}|${f.target}`));
  const blockers = blocking(results);
  return { open: blockers.filter((r) => !isKept(r)), kept: blockers.filter(isKept) };
}

export function routeAggregates(bundle) {
  const m = courseModel(bundle);
  const modes = { code: { topics: 0, kcs: 0 }, prediction: { topics: 0, kcs: 0 }, quiz: { topics: 0, kcs: 0 } };
  for (const id of m.route) { const t = m.topics[id]; modes[t.mode].topics++; modes[t.mode].kcs += t.kcs.length; }
  const counts = addCounts(...[...m.route].map((id) => contractItems(m.topics[id].mode, m.topics[id].kcs.length)));
  return { modes, contractItems: counts, model: m };
}
