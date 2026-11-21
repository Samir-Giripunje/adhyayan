import { join } from 'node:path';
import { at, readJson, writeJson, sha256, loadCourseBundle, code } from '../node.mjs';
import { compile } from '../../app/core/compile.js';
import { courseShape, components, closedForm, recallProjection, GATE_CELLS } from '../../app/core/closedform.js';
import { lint } from '../../app/core/lint.js';
import ml from './ml.mjs';
import dsa from './dsa.mjs';

const SIZE = { u: ['micro', 1], s2: ['standard', 2], s3: ['standard', 3], b: ['big', 4] };
const MODE = { q: 'quiz', p: 'prediction', c: 'code' };
const TIER = { m: 'must', r: 'recommended', o: 'optional' };
const LENS = { m: [0.9, 'Core to the chosen route'], r: [0.6, 'Strengthens the route; worth the time'], o: [0.3, 'Enrichment beyond the route'] };
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const term = (prefix, id) => id.replace(`${prefix}-`, '').replace(/-/g, ' ');

const KC_TEMPLATES = [
  (t) => `State what ${t} is and when it applies`,
  (t, code) => (code ? `Implement ${t} and test it on edge cases` : `Work ${t} by hand on a small example`),
  (t) => `Choose ${t} correctly and justify the choice`,
  (t) => `Recognise where ${t} fails and what to use instead`,
];
const IDEA_TEMPLATES = [
  (t) => `Work a small ${t} example by hand`, (t) => `Predict the result of ${t} on a tricky input`, (t) => `Find the bug in a broken ${t} attempt`,
  (t) => `Explain ${t} to a teammate in three sentences`, (t) => `Apply ${t} to the unit bench`, (t) => `Build an edge case that breaks a naive use of ${t}`,
];

export const CLOSED_FORM_ROWS = {
  embeddings: [{ D: 60, days: 4, s: 0.40 }, { D: 60, days: 4, s: 0.30 }, { D: 120, days: 4, s: 0.40 }],
  ml: [{ D: 90, days: 4, s: 0.40 }, { D: 90, days: 4, s: 0.30 }, { D: 120, days: 4, s: 0.40 }, { D: 180, days: 4, s: 0.40 }],
  dsa: [{ D: 90, days: 5, s: 0.40 }, { D: 90, days: 5, s: 0.30 }, { D: 120, days: 5, s: 0.40 }],
};

function expand(src) {
  const flat = [];
  for (const st of src.stages) for (const u of st.units) u.topics.forEach((row, j) => {
    const [id, title, tier, size, mode, min, extra = {}] = row;
    flat.push({ id, title, tier, size, mode, min, extra, unit: u, stage: st, label: `${u.n}.${j + 1}`, j });
  });
  const byLabel = Object.fromEntries(flat.map((t) => [t.label, t]));
  const byId = Object.fromEntries(flat.map((t) => [t.id, t]));
  const musts = (n) => flat.filter((t) => t.unit.n === n && t.tier === 'm');
  const resolve = (ref) => (typeof ref === 'number' ? musts(ref).at(-1) : byLabel[ref]);
  for (const t of flat) {
    let req;
    if (t.extra.req) req = t.extra.req.map((l) => byLabel[l]);
    else {
      const prev = flat.filter((x) => x.unit === t.unit && x.j < t.j && x.tier === 'm').at(-1);
      req = prev ? [prev] : [];
      if (t.tier === 'm' && musts(t.unit.n)[0] === t) req.push(...(t.unit.after || []).map(resolve));
    }
    t.requires = req;
  }
  return { flat, byId };
}

function stub(src, t) {
  const [size, n] = SIZE[t.size];
  const mode = MODE[t.mode];
  const route = t.tier !== 'o';
  const name = lc(t.title);
  const kcs = (t.extra.kcs || Array.from({ length: n }, (_, i) => KC_TEMPLATES[i](name, mode === 'code'))).map((statement, i) => ({ id: `${t.id}-k${i + 1}`, statement }));
  if (kcs.length !== n) throw new Error(`${t.id}: ${kcs.length} KCs for size ${t.size}`);
  const unitIdeas = t.unit.ideas;
  const ideas = t.extra.ideas || (unitIdeas ? Array.from({ length: 6 }, (_, k) => unitIdeas[(t.j + k) % unitIdeas.length]) : IDEA_TEMPLATES.map((f) => f(name)));
  const generated = src.generatedOnly.includes(t.id);
  const outcome = t.tier === 'm' ? t.unit.serves : null;
  return {
    id: t.id, title: t.title, size, est_min: t.min ?? src.minutes[route ? 'route' : 'optional'][t.size], section: t.unit.section, mode_hint: mode, kcs,
    serves: outcome ? [{ outcome, reason: `${t.title} is part of ${src.outcomes.find((o) => o.id === outcome).text.toLowerCase()}` }] : [],
    requires: t.requires.map((r) => ({ topic: r.id, reason: `${t.title} builds on ${lc(r.title)}` })),
    suggests: [], confusable_with: [], introduces: [term(src.prefix, t.id)], uses: t.requires.map((r) => term(src.prefix, r.id)),
    sources: generated ? [] : src.sourcesFor[t.tier].map((s) => ({ source: s, entry: t.label })),
    problem_ideas: ideas, depth_threads: [], lens: { score: LENS[t.tier][0], reason: LENS[t.tier][1] },
  };
}

function inputsFor(src) {
  const { flat } = expand(src);
  const architect = src.stages.map((st) => ({
    stage: { id: st.id, title: st.title, outcome: st.outcome, assumes: st.assumes, provides: st.units.map((u) => u.title), ...(st.split_of ? { split_of: st.split_of } : {}) },
    sections: st.units.map((u, i) => ({ id: u.section, title: u.title, rank: i + 1, source_ref: { source: src.sources[0].id, section: u.title } })),
    topics: flat.filter((t) => t.stage === st).map((t) => stub(src, t)),
    groups: Object.fromEntries(Object.entries(src.groups).filter(([, g]) => g.of.every((m) => flat.find((t) => t.id === m).stage === st))),
  }));
  const coursePass = {
    course: src.course, outcomes: src.outcomes, exclusions: src.exclusions,
    stages: src.stages.map((st) => ({ id: st.id, title: st.title, outcome: st.outcome, assumes: st.assumes, provides: st.units.map((u) => u.title), topic_estimate: st.estimate,
      ...(st.foundation ? { foundation: true } : {}), ...(st.split_of ? { split_of: st.split_of, boundary_reason: st.boundary_reason } : {}) })),
  };
  const sources = { entries: src.sources.map((s) => {
    const sections = src.stages.flatMap((st) => st.units).map((u) => ({ id: u.section, title: u.title, order: u.n,
      entries: flat.filter((t) => t.unit === u && src.sourcesFor[t.tier].includes(s.id) && !src.generatedOnly.includes(t.id)).map((t) => ({ id: t.id, title: t.title })) })).filter((x) => x.entries.length);
    return { id: s.id, kind: s.kind, ref: s.ref, fetched: s.fetched, sha256: sha256(JSON.stringify({ ref: s.ref, sections })), sections };
  }) };
  const candidates = { items: flat.map((t) => ({ id: t.id, title: t.title, aliases: [], spine: t.tier === 'o' || src.generatedOnly.includes(t.id) ? 0 : 1,
    refs: src.generatedOnly.includes(t.id) ? [] : src.sourcesFor[t.tier].map((s) => ({ source: s, section: t.unit.title, entry: t.label })) })) };
  return { intent: src.intent, coursePass, architect, sources, candidates };
}

function expectFrom(src, compiled, inputs) {
  const { flat } = expand(src);
  const unpicked = new Set(Object.values(src.groups).flatMap((g) => g.of.filter((x) => x !== g.default)));
  const inRoute = (t) => t.tier !== 'o' && !unpicked.has(t.id);
  const kcsN = (t) => SIZE[t.size][1];
  const units = src.stages.flatMap((st) => st.units.map((u) => {
    const ts = flat.filter((t) => t.unit === u);
    const route = ts.filter(inRoute);
    return { id: `${src.prefix}-u${u.n}-${u.section}`, topics: ts.map((t) => t.id), route_topics: route.length, kcs: ts.reduce((a, t) => a + kcsN(t), 0),
      halfway_after: route.length >= 3 ? route[Math.ceil(route.length / 2) - 1].id : null };
  }));
  const stages = src.stages.map((st) => {
    const ts = flat.filter((t) => t.stage === st);
    return { id: st.id, units: st.units.map((u) => `${src.prefix}-u${u.n}-${u.section}`), must: ts.filter((t) => t.tier === 'm').length,
      recommended: ts.filter((t) => t.tier === 'r').length, optional: ts.filter((t) => t.tier === 'o').length, route_kcs: ts.filter(inRoute).reduce((a, t) => a + kcsN(t), 0) };
  });
  const modes = { code: { topics: 0, kcs: 0 }, prediction: { topics: 0, kcs: 0 }, quiz: { topics: 0, kcs: 0 } };
  for (const t of flat.filter(inRoute)) { modes[MODE[t.mode]].topics++; modes[MODE[t.mode]].kcs += kcsN(t); }
  return { order: flat.map((t) => t.id), units, stages, modes, ...derived(compiled, inputs, src.case) };
}

function derived(compiled, inputs, name) {
  const shape = courseShape(compiled.course, inputs.architect, inputs.coursePass);
  const comps = components(shape);
  const seen = new Set();
  const rows = [...GATE_CELLS, ...CLOSED_FORM_ROWS[name]].filter((r) => { const k = `${r.D}/${r.days}/${r.s}`; return !seen.has(k) && seen.add(k); })
    .sort((a, b) => a.days - b.days || a.D - b.D || b.s - a.s);
  const lints = lint({ course: compiled.course, architect: inputs.architect }, { phases: ['S'] }).map((r) => ({ id: r.id, result: r.result, detail: r.detail }));
  return {
    closed_form: rows.map((r) => { const c = closedForm(comps, r); return { D: r.D, days: r.days, s: r.s, weeks: c.weeks, binding: c.binding }; }),
    recall_projection: recallProjection(shape),
    lints,
  };
}

function embeddingsCase() {
  const b = loadCourseBundle('embeddings-semantic-search');
  const map = readJson(code('tools', 'migrate', 'embeddings.map.json'));
  const inputs = { intent: b.intent, coursePass: b.coursePass, architect: b.architect, sources: b.sources, candidates: b.candidates };
  const compiled = compile(inputs);
  const pass = b.architect[0];
  const tier = Object.fromEntries(map.topics.map((t) => [t.id, t.tier]));
  const units = map.units.map((u) => {
    const ts = pass.topics.filter((t) => t.section === u.section);
    const route = ts.filter((t) => tier[t.id] !== 'optional');
    return { id: u.id, topics: ts.map((t) => t.id), route_topics: route.length, kcs: ts.reduce((a, t) => a + t.kcs.length, 0), halfway_after: route.length >= 3 ? route[Math.ceil(route.length / 2) - 1].id : null };
  });
  const count = (t) => pass.topics.filter((x) => tier[x.id] === t).length;
  const route = pass.topics.filter((t) => tier[t.id] !== 'optional');
  const modes = { code: { topics: 0, kcs: 0 }, prediction: { topics: 0, kcs: 0 }, quiz: { topics: 0, kcs: 0 } };
  for (const t of route) { modes[t.mode_hint].topics++; modes[t.mode_hint].kcs += t.kcs.length; }
  const expect = { order: pass.topics.map((t) => t.id), units, stages: [{ id: pass.stage.id, units: map.units.map((u) => u.id), must: count('must'), recommended: count('recommended'), optional: count('optional'), route_kcs: route.reduce((a, t) => a + t.kcs.length, 0) }],
    modes, ...derived(compiled, inputs, 'embeddings') };
  return { inputs, compiled, expect };
}

export function writeCase(name) {
  const dir = code('tests', 'golden', name);
  let inputs, compiled, expect;
  if (name === 'embeddings') ({ inputs, compiled, expect } = embeddingsCase());
  else {
    const src = { ml, dsa }[name];
    inputs = inputsFor(src);
    compiled = compile(inputs);
    expect = expectFrom(src, compiled, inputs);
  }
  writeJson(join(dir, 'intent.json'), inputs.intent);
  writeJson(join(dir, 'course-pass.json'), inputs.coursePass);
  for (const a of inputs.architect) writeJson(join(dir, 'architect', `${a.stage.id}.json`), a);
  writeJson(join(dir, 'sources.json'), inputs.sources);
  writeJson(join(dir, 'candidates.json'), inputs.candidates);
  writeJson(join(dir, 'expect.json'), expect);
  return { dir, compiled };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const name of process.argv.slice(2).length ? process.argv.slice(2) : ['embeddings', 'ml', 'dsa']) {
    const { dir } = writeCase(name);
    console.log(`authored ${dir}`);
  }
}
