import { join } from 'node:path';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { at, readJson, writeJson, sha256, validator, loadSchemas } from './node.mjs';
import { bundle } from './agent.mjs';
import { classify } from './runner.mjs';
import { intentFor, courseIdFor } from '../app/core/intake.js';
import { parseRoadmap, parseMarkdownToc, normaliseCandidates, citationErrors, sourceDigest, sliceSources, sliceCandidates, looksHtml, htmlToMarkdown, sourceQuality, spliceSections } from '../app/core/scout.js';
import { compile } from '../app/core/compile.js';
import { lint, blocking, LINTS } from '../app/core/lint.js';

const today = () => new Date().toISOString().slice(0, 10);

export const ARCHITECT_VENDORS = {
  claude: null,
  codex: "the architect's course and stage schemas have optional fields, and Codex's strict output schema rejects them (checked with codex-cli 0.170.0)",
};

export function architectVendor(picked) {
  const want = ARCHITECT_VENDORS[picked] === undefined ? 'claude' : picked;
  const why = ARCHITECT_VENDORS[want];
  return why ? { vendor: 'claude', picked: want, fallback: why } : { vendor: want, picked: want, fallback: null };
}
const lower = (s) => s.trim().toLowerCase();

export function jobSchemas(schemas = loadSchemas()) {
  const b = (s) => bundle(s, schemas);
  const ref = (name, def) => b({ $ref: `${name}.json#/$defs/${def}` });
  const str = { type: 'string', minLength: 1 };
  return {
    propose: { type: 'object', properties: { reading: str, roadmap: { type: 'string' }, urls: { type: 'array', maxItems: 4, items: { type: 'object', properties: { id: ref('defs', 'Id'), kind: { enum: ['docs', 'toc', 'syllabus', 'sheet'] }, authority: { enum: ['official', 'secondary'] }, ref: str, why: str }, required: ['id', 'kind', 'authority', 'ref', 'why'], additionalProperties: false } } }, required: ['reading', 'roadmap', 'urls'], additionalProperties: false },
    map: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { id: str, title: str, aliases: { type: 'array', items: { type: 'string' } }, refs: { type: 'array', items: { type: 'object', properties: { source: str, section: str, entry: str }, required: ['source', 'section', 'entry'], additionalProperties: false } } }, required: ['id', 'title', 'aliases', 'refs'], additionalProperties: false } } }, required: ['items'], additionalProperties: false },
    course: { type: 'object', properties: { course_pass: b(schemas['course-pass']), fork: { anyOf: [{ type: 'null' }, { type: 'object', properties: { question: str, chosen: ref('defs', 'Id'), cards: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'object', properties: { id: ref('defs', 'Id'), label: str, stages: { type: 'array', minItems: 1, items: { type: 'string' } }, effort_h: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' } } }, required: ['id', 'label', 'stages', 'effort_h'], additionalProperties: false } } }, required: ['question', 'chosen', 'cards'], additionalProperties: false }] } }, required: ['course_pass', 'fork'], additionalProperties: false },
    stage: b(schemas.architect),
    critic: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, severity: { type: 'string', enum: ['blocking', 'warn'] }, rule: { type: 'string' }, target: { type: 'string' }, claim: { type: 'string' }, evidence_source: { type: 'string' }, evidence_quote: { type: 'string' }, fix: { type: 'string' } }, required: ['id', 'severity', 'rule', 'target', 'claim', 'evidence_source', 'evidence_quote', 'fix'], additionalProperties: false } } }, required: ['items'], additionalProperties: false },
  };
}

export function outputValidator() {
  const v = validator();
  return (job, out) => {
    if (job.mode === 'course') return [...v('course-pass', out.course_pass), ...(out.fork && !out.fork.cards.some((c) => c.id === out.fork.chosen) ? ['/fork/chosen is not a card id'] : [])];
    if (job.mode === 'stage' || job.mode === 'repair') return v('architect', out);
    return [];
  };
}

export function stagePrechecks(passes, coursePass, sources, prefix) {
  const failures = [];
  const seenTopic = new Map(), seenKc = new Map();
  const known = new Set();
  passes.forEach((pass) => {
    const stage = coursePass.stages.find((s) => s.id === pass.stage.id);
    const introduced = new Set(pass.topics.flatMap((t) => t.introduces.map(lower)));
    const f = (target, message) => failures.push({ stage: pass.stage.id, id: 'P', target, message });
    for (const t of pass.topics) {
      if (!t.id.startsWith(`${prefix}-`)) f(t.id, `topic id must start with "${prefix}-"`);
      if (seenTopic.has(t.id)) f(t.id, `duplicate topic id (also in ${seenTopic.get(t.id)})`); else seenTopic.set(t.id, pass.stage.id);
      for (const k of t.kcs) { if (seenKc.has(k.id)) f(t.id, `duplicate KC id ${k.id} (also in ${seenKc.get(k.id)})`); else seenKc.set(k.id, t.id); }
    }
    const here = new Set(pass.topics.map((t) => t.id));
    for (const t of pass.topics) for (const r of t.requires) if (!here.has(r.topic) && !known.has(r.topic)) f(t.id, `requires ${r.topic}, which is neither in this stage nor an earlier one`);
    for (const p of stage?.provides || []) if (!introduced.has(lower(p))) f(pass.stage.id, `provides "${p}" but no topic introduces it`);
    for (const e of citationErrors(pass, sources)) f(e.target, e.message);
    for (const id of here) known.add(id);
  });
  return failures;
}

export function routeFailures(results, course, passes, { gaps = true } = {}) {
  const stageOfTopic = Object.fromEntries(passes.flatMap((p) => p.topics.map((t) => [t.id, p.stage.id])));
  const stageOfKc = Object.fromEntries(passes.flatMap((p) => p.topics.flatMap((t) => t.kcs.map((k) => [k.id, p.stage.id]))));
  const stageOfUnit = Object.fromEntries(course.stages.flatMap((s) => s.units.map((u) => [u, s.id])));
  const stages = new Set(passes.map((p) => p.stage.id));
  const stagesOfOutcome = (o) => passes.filter((p) => p.stage.outcome.includes(o)).map((p) => p.stage.id);
  const out = [];
  for (const r of blocking(results)) for (const f of r.failures) {
    const base = String(f.target).split(':')[0];
    const stage = stageOfTopic[base] || stageOfKc[base] || stageOfUnit[base] || (stages.has(base) ? base : null);
    const targets = stage ? [stage] : stagesOfOutcome(base);
    for (const s of targets.length ? targets : [null]) out.push({ stage: s, id: r.id, rule: LINTS[r.id][2], target: f.target, message: f.message });
  }
  if (gaps) for (const id of sourcingGaps(course)) out.push({ stage: stageOfTopic[id], id: 'L14', rule: LINTS.L14[2], target: id, message: 'sourcing_gap: must topic without a source', sourcing: true });
  return out;
}

export const sourcingGaps = (course) => Object.entries(course.placements).filter(([, p]) => p.sourcing_gap).map(([id]) => id);

export const hardFailure = (f) => f.id === 'L1' || (f.id === 'P' && /^duplicate (topic|KC) id/.test(f.message));

export function dropDangling(passes) {
  const ids = new Set(passes.flatMap((p) => p.topics.map((t) => t.id)));
  const dropped = [];
  for (const p of passes) for (const t of p.topics) {
    const gone = t.requires.filter((r) => !ids.has(r.topic));
    if (!gone.length) continue;
    dropped.push(...gone.map((r) => ({ topic: t.id, requires: r.topic })));
    t.requires = t.requires.filter((r) => ids.has(r.topic));
  }
  return dropped;
}

export function atlasStub(t) {
  return {
    schema: 'adhy.topic/2', id: t.id, version: 1, title: t.title, size: t.size, est_min: t.est_min,
    kcs: t.kcs.map((k) => ({ id: k.id, version: 1, statement: k.statement })), mode_hint: t.mode_hint,
    requires: t.requires.map((r) => r.topic), suggests: t.suggests, confusable_with: t.confusable_with,
    introduces: t.introduces, uses: t.uses, problem_ideas: t.problem_ideas, sources: t.sources, status: 'stub',
  };
}

export function criticInput({ intent, coursePass, passes, course, results }) {
  return {
    intent: { goal: intent.goal_text, chips: intent.chips, fork: intent.fork },
    outcomes: coursePass.outcomes, exclusions: coursePass.exclusions,
    stages: passes.map((p) => ({
      id: p.stage.id, title: p.stage.title, assumes: p.stage.assumes, provides: p.stage.provides,
      topics: p.topics.map((t) => ({ id: t.id, title: t.title, size: t.size, est_min: t.est_min, mode: t.mode_hint, section: t.section, tier: course.placements[t.id]?.tier,
        kcs: t.kcs.map((k) => `${k.id}: ${k.statement}`), serves: t.serves.map((s) => `${s.outcome}: ${s.reason}`), requires: t.requires.map((r) => `${r.topic}: ${r.reason}`),
        introduces: t.introduces, uses: t.uses })),
    })),
    lints: results.filter((r) => r.result !== 'pass').map((r) => ({ id: r.id, result: r.result, detail: r.detail })),
  };
}

export function stageContext({ intent, coursePass, sources, candidates }, stage, { slice = true } = {}) {
  const src = slice ? sliceSources(sources, stage, coursePass) : sources;
  const cand = slice ? sliceCandidates(candidates, src, stage) : candidates;
  return { intent, course_pass: coursePass, sources: sourceDigest(src, { maxEntries: 60 }), candidates: compactCandidates(cand), ...(slice ? { sources_note: 'Sources and candidates are sliced to this stage (I13): the sections and candidates whose titles match the stage title and what it provides. Cite only what is listed here.' } : {}) };
}

export async function limit(n, tasks) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => { while (i < tasks.length) { const k = i++; out[k] = await tasks[k](); } }));
  return out;
}

export function compactCandidates(candidates) {
  return candidates.items.map((c) => ({ id: c.id, title: c.title, spine: c.spine, refs: c.refs.map((r) => `${r.source}:${r.section}/${r.entry}`) }));
}

const DOC = /\.(md|markdown|rst|txt)$/i;

export function sameSiteDoc(href, base) {
  try {
    const u = new URL(href, base), b = new URL(base);
    return /^https?:$/.test(u.protocol) && u.host === b.host && DOC.test(u.pathname) ? `${u.origin}${u.pathname}` : null;
  } catch { return null; }
}

export async function readSource(ref, fetchText, { follow = 12, followBelow = 10 } = {}) {
  if (!/^https?:\/\//.test(String(ref || ''))) return { ok: false, status: 'not a web address', ref };
  const r = await fetchText(ref);
  if (!r.ok) return { ok: false, status: r.status, ref };
  let text = r.text, used = ref, via = null;
  if (looksHtml(text)) {
    const twin = /\.html?$/i.test(new URL(ref).pathname) ? ref.replace(/\.html?(?=$|[?#])/i, '.md') : null;
    const t = twin && await fetchText(twin);
    if (t?.ok && !looksHtml(t.text)) { text = t.text; used = twin; via = 'markdown'; } else { text = htmlToMarkdown(text); via = 'html'; }
  }
  const parsed = parseMarkdownToc(text);
  const docs = [...new Map(parsed.links.map((l) => [sameSiteDoc(l.href, used), l]).filter(([u]) => u && u !== used)).entries()];
  const pages = parsed.sections.length < followBelow ? (await limit(4, docs.slice(0, follow).map(([url, l]) => async () => {
    const x = await fetchText(url);
    if (!x.ok || looksHtml(x.text)) return null;
    const p = parseMarkdownToc(x.text);
    return p.sections.length ? { after: l.section, url, text: x.text, sections: p.sections, dropped: p.dropped } : null;
  }))).filter(Boolean) : [];
  const sections = pages.length ? spliceSections(parsed.sections, pages) : parsed.sections;
  const dropped = [...parsed.dropped, ...pages.flatMap((p) => p.dropped)];
  return { ok: true, status: r.status, ref: used, via, followed: pages.map((p) => p.url), sha256: sha256([text, ...pages.map((p) => p.text)].join('\n')), sections, dropped, quality: sourceQuality({ sections, dropped }) };
}

export async function scout({ goal, intent, courseId, agent, fetchText, log, roadmap: roadmapSlug, rounds: maxRounds = 2 }) {
  const entries = [];
  const fetchedAt = today();
  const fetchLog = [];
  let roadmap = null;
  const tryRoadmap = async (s) => {
    const r = await fetchText(`https://roadmap.sh/${s}.json`);
    if (!r.ok) { log(`  roadmap.sh/${s}.json: ${r.status}`); return false; }
    let parsed = null;
    try { parsed = parseRoadmap(JSON.parse(r.text)); } catch { /* not a roadmap */ }
    if (!parsed?.sections.length) { log(`  roadmap.sh/${s}.json: not a roadmap`); return false; }
    entries.push({ id: `roadmap-${s}`, kind: 'roadmap.sh', ref: `https://roadmap.sh/${s}`, fetched: fetchedAt, sha256: sha256(r.text), sections: parsed.sections });
    roadmap = { id: `roadmap-${s}`, title: parsed.title, sections: parsed.sections.map((x) => x.title) };
    log(`  roadmap.sh/${s}.json: ${parsed.sections.length} sections, ${parsed.sections.reduce((a, x) => a + x.entries.length, 0)} entries`);
    return true;
  };
  for (const s of [...new Set([roadmapSlug, courseId].filter(Boolean))]) if (await tryRoadmap(s)) break;
  let reading = null;
  for (let round = 1; round <= maxRounds; round++) {
    const retry = round > 1 ? { kept: entries.map(({ id, kind, ref }) => ({ id, kind, ref })), rejected: fetchLog.filter((f) => !f.kept).map(({ ref, reason }) => ({ ref, reason })) } : {};
    const proposed = await agent.run({ id: round === 1 ? 'scout-propose' : `scout-propose-${round}`, skill: 'adhy-scout', mode: 'propose', schema: jobSchemas().propose, input: { goal, intent: intent.chips, roadmap, ...retry } });
    if (!reading && proposed.reading) { reading = proposed.reading; log(`  reading: ${reading}`); }
    const slug = String(proposed.roadmap || '').trim().replace(/^https?:\/\/roadmap\.sh\//, '').replace(/\.json$/, '');
    if (!roadmap && /^[a-z0-9-]+$/.test(slug) && !fetchLog.some((f) => f.ref === `https://roadmap.sh/${slug}`)) {
      if (!(await tryRoadmap(slug))) fetchLog.push({ id: `roadmap-${slug}`, ref: `https://roadmap.sh/${slug}`, kept: false, reason: 'no roadmap.sh roadmap', round });
    }
    for (const u of proposed.urls || []) {
      if (entries.some((e) => e.id === u.id || e.ref === u.ref) || fetchLog.some((f) => f.ref === u.ref)) continue;
      const src = await readSource(u.ref, fetchText);
      const kept = src.ok && src.quality.ok;
      const reason = kept ? null : src.ok ? src.quality.reason : `fetch failed (${src.status})`;
      fetchLog.push({ id: u.id, ref: u.ref, ...(src.ok && src.ref !== u.ref ? { read: src.ref } : {}), status: src.status, authority: u.authority || null, sections: src.sections?.length || 0, entries: src.quality?.entries || 0, followed: src.followed?.length || 0, dropped: src.dropped || [], kept, reason, why: u.why, round });
      log(`  ${u.ref}: ${src.status}${kept ? `, ${src.sections.length} sections, ${src.quality.entries} entries${src.followed.length ? ` (+${src.followed.length} linked pages)` : ''}${src.dropped.length ? `, ${src.dropped.length} junk section(s) skipped` : ''}` : ` (rejected: ${reason})`}`);
      if (kept) entries.push({ id: u.id, kind: u.kind, ref: src.ref, fetched: fetchedAt, sha256: src.sha256, sections: src.sections });
    }
    const authoritative = entries.some((e) => e.kind === 'roadmap.sh') || fetchLog.some((f) => f.kept && f.authority === 'official');
    if (entries.length >= 2 && authoritative) break;
    if (round < maxRounds) log(`  ${entries.length} usable source(s)${authoritative ? '' : ', none official'}: asking for more`);
  }
  if (!entries.length) entries.push({ id: 'model-prior', kind: 'model-prior', ref: 'model knowledge (no source could be fetched)', fetched: fetchedAt, sha256: sha256('model-prior'), sections: [] });
  const sources = { entries };
  const mapped = await agent.run({ id: 'scout-map', skill: 'adhy-scout', mode: 'map', schema: jobSchemas().map, input: { goal, ...(reading ? { reading } : {}), intent: intent.chips, sources: sourceDigest(sources, { maxEntries: 60 }) } });
  const { items, errors } = normaliseCandidates(mapped.items, sources);
  return { sources, candidates: { items }, reading, report: { reading, roadmap: roadmap?.id || null, proposed: fetchLog, dropped_refs: errors } };
}

const paused = (agent, critic) => [...agent.calls, ...(critic?.calls || [])].some((c) => c.error && ['quota', 'auth'].includes(classify(c.error).kind));

export async function architect(opts) {
  const { agent, critic, log = () => {} } = opts;
  try {
    const r = await planCourse(opts);
    if (r.report.outcome === 'failed') forget(agent, critic, log);
    return r;
  } catch (e) {
    if (!paused(agent, critic)) forget(agent, critic, log);
    throw e;
  }
}

function forget(agent, critic, log) {
  const n = (agent.forget?.() || 0) + (critic?.forget?.() || 0);
  if (n) log(`cache · dropped ${n} saved output(s) from this failed attempt, so trying again makes fresh calls`);
}

export function pruneStale(dir, { id, keep, passes, units, findings }, { atlas = true } = {}) {
  const removed = { topics: [], units: [], stages: [], findings: [] };
  const idx = at('courses', 'index.json');
  const listed = existsSync(idx) ? readJson(idx).courses : [];
  if (listed.includes(id)) return removed;
  const prev = existsSync(join(dir, 'course.json')) ? readJson(join(dir, 'course.json')) : null;
  const rm = (p) => rmSync(p, { recursive: true, force: true });
  if (atlas && prev?.placements) {
    const others = new Set();
    for (const c of listed) {
      const f = at('courses', c, 'course.json');
      if (existsSync(f)) for (const t of Object.keys(readJson(f).placements)) others.add(t);
    }
    for (const t of Object.keys(prev.placements)) {
      const f = at('atlas', 'topics', t, 'topic.json');
      if (keep.has(t) || others.has(t) || !existsSync(f) || readJson(f).status !== 'stub') continue;
      rm(at('atlas', 'topics', t));
      removed.topics.push(t);
    }
  }
  const sweep = (sub, keep, list) => {
    if (!existsSync(join(dir, sub))) return;
    for (const f of readdirSync(join(dir, sub))) if (f.endsWith('.json') && !keep.has(f)) { rm(join(dir, sub, f)); list.push(f); }
  };
  sweep('units', new Set(Object.keys(units).map((u) => `${u}.json`)), removed.units);
  sweep('architect', new Set(passes.map((p) => `${p.stage.id}.json`)), removed.stages);
  sweep('findings', new Set(findings.map((_, i) => `${i + 1}.json`)), removed.findings);
  return removed;
}

async function planCourse({ goal, overrides = {}, courseId: forcedId, outDir, agent, critic, fetchText, log = () => {}, maxLintRounds = 2, maxCriticRounds = 2, roadmap, writeAtlas = true, slice = true, parallel = 4, fresh = false }) {
  const t0 = Date.now();
  const intent = intentFor(goal, overrides);
  const guessId = forcedId || courseIdFor(goal);
  log(`architect · "${goal}" → ${guessId} (${JSON.stringify(intent.chips)})`);
  log(`  effort: author ${agent.vendor} ${agent.effort || 'model default'}${critic ? ` · critic ${critic.vendor} ${critic.effort || 'model default'}` : ''}${fresh ? ' · fresh attempt (saved outputs not reused)' : ''}`);
  log('1 scout');
  const sc = await scout({ goal, intent, courseId: guessId, agent, fetchText, log, roadmap });
  const { sources, candidates, reading } = sc;
  log(`  ${sources.entries.length} sources, ${candidates.items.length} candidates`);

  log('2 course pass');
  const digest = sourceDigest(sources, { maxEntries: 0 }).map((s) => ({ id: s.id, kind: s.kind, ref: s.ref, sections: s.sections.map((x) => x.title) }));
  const cp = await agent.run({ id: 'course-pass', skill: 'adhy-architect', mode: 'course', schema: jobSchemas().course, input: { intent, ...(reading ? { reading } : {}), sources: digest, candidates: candidates.items.map((c) => ({ id: c.id, title: c.title, spine: c.spine })) } });
  const coursePass = cp.course_pass;
  if (forcedId) coursePass.course.id = forcedId;
  if (cp.fork) intent.fork = cp.fork;
  const prefix = coursePass.course.unit_prefix;
  log(`  ${coursePass.course.title} (${coursePass.course.archetype}), ${coursePass.stages.length} stages: ${coursePass.stages.map((s) => `${s.id} ~${s.topic_estimate}`).join(', ')}${cp.fork ? ` · fork: ${cp.fork.chosen}` : ''}`);

  log('3 stage passes');
  const ctxOf = (stage) => stageContext({ intent, coursePass, sources, candidates }, stage, { slice });
  const passes = [];
  const earlierOf = (i) => passes.slice(0, i).flatMap((p) => p.topics.map((t) => ({ id: t.id, title: t.title, introduces: t.introduces })));
  for (const [i, stage] of coursePass.stages.entries()) {
    passes.push(await agent.run({ id: `stage-${stage.id}`, skill: 'adhy-architect', mode: 'stage', schema: jobSchemas().stage, input: { ...ctxOf(stage), stage, earlier: earlierOf(i) } }));
  }

  const rounds = [];
  const findingsFiles = [];
  let course, sketch, units, results, pre, gap = null, latest = [];
  const kept = new Set();
  const keyOf = (f) => `${f.id}|${f.target}|${f.message || ''}`;
  const dangling = [];
  const build = () => {
    let out;
    try { out = compile({ intent, coursePass, architect: passes, sources, candidates }); } catch (e) {
      const cyc = /requires cycle in stage (\S+)/.exec(e.message);
      if (!cyc) throw e;
      course = null; sketch = null; units = {}; results = []; pre = [];
      latest = [{ stage: cyc[1], id: 'L1', rule: LINTS.L1[2], target: cyc[1], message: e.message }];
      return latest.filter((f) => !kept.has(keyOf(f)));
    }
    ({ course, sketch, units } = out);
    results = lint({ course, architect: passes }, { phases: ['S'] });
    sketch.lints = results.filter((r) => r.result !== 'pass').flatMap((r) => r.failures.map((f) => ({ id: r.id, level: r.level, target: f.target })));
    pre = stagePrechecks(passes, coursePass, sources, prefix);
    latest = [...pre, ...routeFailures(results, course, passes)];
    return latest.filter((f) => !kept.has(keyOf(f)));
  };
  const repair = async (byStage, label) => {
    const earlier = Object.fromEntries(passes.map((_, i) => [i, earlierOf(i)]));
    const tasks = Object.entries(byStage).map(([stageId, list]) => async () => {
      const i = passes.findIndex((p) => p.stage.id === stageId);
      if (i < 0) return;
      const stage = coursePass.stages.find((s) => s.id === stageId);
      log(`  repair ${stageId}: ${list.length} item(s) (${label})`);
      const out = await agent.run({ id: `repair-${stageId}-${rounds.length}`, skill: 'adhy-architect', mode: 'repair', schema: jobSchemas().stage,
        input: { ...ctxOf(stage), stage, earlier: earlier[i], previous: passes[i], failures: list.filter((x) => x.message).map(({ id, target, message }) => ({ lint: id, target, message })), findings: list.filter((x) => x.claim).map(({ severity, target, claim, fix }) => ({ severity, target, claim, fix })) } });
      passes[i] = out;
    });
    await limit(parallel, tasks);
  };
  const group = (list) => list.reduce((a, x) => { if (x.stage) (a[x.stage] ||= []).push(x); return a; }, {});

  let lintRounds = 0, criticRounds = 0;
  for (;;) {
    let failures = build();
    rounds.push({ kind: 'compile', blocking: failures.length, lints: results.filter((r) => r.result !== 'pass').map((r) => `${r.id} ${r.result}`) });
    log(`4 compile: ${failures.length} to fix (${failures.map((f) => `${f.id}:${f.target}`).slice(0, 8).join(', ')}${failures.length > 8 ? ', …' : ''})`);
    if (failures.length) {
      if (lintRounds < maxLintRounds) {
        lintRounds++;
        await repair(group(failures), `lint round ${lintRounds}`);
        continue;
      }
      const d = dropDangling(passes);
      if (d.length) {
        dangling.push(...d);
        log(`  dropped ${d.length} prerequisite link(s) to topics that do not exist: ${d.map((x) => `${x.topic} → ${x.requires}`).slice(0, 6).join(', ')}`);
        failures = build();
      }
      const hard = failures.filter(hardFailure);
      if (hard.length) { gap = { kind: 'lints', failures: hard }; break; }
      for (const f of failures) kept.add(keyOf(f));
      rounds.push({ kind: 'kept', items: failures.length, sourcing: failures.filter((f) => f.sourcing).length });
      log(`  kept ${failures.length} item(s) after ${lintRounds} repair round(s): ${failures.filter((f) => f.sourcing).length} must topic(s) without a source become generated-only; the rest are recorded in the run file`);
    }
    if (!critic || criticRounds >= maxCriticRounds) break;
    log(`5 critic (${critic.vendor})`);
    const raw = await critic.run({ id: `critic-${criticRounds + 1}`, skill: 'adhy-critic', mode: 'review', schema: jobSchemas().critic, input: criticInput({ intent, coursePass, passes, course, results }) });
    criticRounds++;
    const artifact = JSON.stringify(passes);
    const findings = {
      artifact: { path: `courses/${coursePass.course.id}/architect`, sha256: sha256(artifact) },
      reviewer: { role: 'adhy-critic', vendor: critic.vendor },
      items: raw.items.map((x, i) => ({ id: /^[a-z0-9][a-z0-9-]*$/.test(x.id) ? x.id : `f${i + 1}`, severity: x.severity, ...(/^L\d+$/.test(x.rule) ? { rule: x.rule } : {}), target: x.target.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'course', claim: x.claim, ...(x.evidence_source && x.evidence_quote ? { evidence: { source: x.evidence_source.toLowerCase().replace(/[^a-z0-9-]+/g, '-'), quote: x.evidence_quote } } : {}), fix: x.fix })),
    };
    findingsFiles.push(findings);
    const blockers = findings.items.filter((x) => x.severity === 'blocking');
    rounds.push({ kind: 'critic', blocking: blockers.length, warn: findings.items.length - blockers.length });
    log(`  critic: ${blockers.length} blocking, ${findings.items.length - blockers.length} warn`);
    if (!blockers.length) break;
    if (criticRounds >= maxCriticRounds) { gap = { kind: 'critic', findings: blockers }; break; }
    const stageOfTopic = Object.fromEntries(passes.flatMap((p) => [[p.stage.id, p.stage.id], ...p.topics.flatMap((t) => [[t.id, p.stage.id], ...t.kcs.map((k) => [k.id, p.stage.id])])]));
    const routed = blockers.map((b) => ({ ...b, stage: stageOfTopic[b.target] || null }));
    if (!routed.some((r) => r.stage)) { gap = { kind: 'critic', findings: blockers }; break; }
    lintRounds = 0;
    await repair(group(routed), `critic round ${criticRounds}`);
  }
  if (!gap && (!course || !Object.keys(course.placements).length || !course.committed_route.topics.length)) gap = { kind: 'empty', failures: [{ id: 'course', target: coursePass.course.id, message: 'the plan has no topics' }] };

  const id = coursePass.course.id;
  const dir = outDir || at('courses', id);
  const v = validator();
  const schemaErrors = [...v('intent', intent), ...v('course-pass', coursePass), ...v('sources', sources), ...v('candidates', candidates), ...passes.flatMap((p) => v('architect', p)), ...(course ? [...v('course', course), ...v('sketch', sketch)] : [])];
  const outcome = (gap && gap.kind !== 'critic') || schemaErrors.length ? 'failed' : 'ready';
  const accepted = gap?.kind === 'lints' || gap?.kind === 'empty' ? null : {
    generated_only: latest.filter((f) => f.sourcing).map((f) => f.target),
    lints: latest.filter((f) => !f.sourcing).map(({ stage, id: lintId, target, message }) => ({ stage, id: lintId, target, message })),
    dropped_requires: dangling,
  };
  const pruned = outDir ? null : pruneStale(dir, { id, keep: new Set(outcome === 'ready' ? Object.keys(course.placements) : []), passes, units, findings: findingsFiles }, { atlas: writeAtlas });
  if (!course) rmSync(join(dir, 'course.json'), { force: true });
  writeJson(join(dir, 'intent.json'), intent);
  writeJson(join(dir, 'sources.json'), sources);
  writeJson(join(dir, 'candidates.json'), candidates);
  writeJson(join(dir, 'course-pass.json'), coursePass);
  for (const p of passes) writeJson(join(dir, 'architect', `${p.stage.id}.json`), p);
  if (course) { writeJson(join(dir, 'course.json'), course); writeJson(join(dir, 'sketch.json'), sketch); }
  for (const u of Object.values(units)) writeJson(join(dir, 'units', `${u.id}.json`), u);
  findingsFiles.forEach((f, i) => writeJson(join(dir, 'findings', `${i + 1}.json`), f));
  if (writeAtlas && outcome === 'ready') {
    for (const p of passes) for (const t of p.topics) {
      const tdir = at('atlas', 'topics', t.id);
      if (existsSync(join(tdir, 'topic.json')) && readJson(join(tdir, 'topic.json')).status !== 'stub') throw new Error(`atlas topic ${t.id} already exists with content`);
      writeJson(join(tdir, 'topic.json'), atlasStub(t));
      writeJson(join(tdir, 'items.json'), []);
      for (const f of ['A', 'B']) writeJson(join(tdir, 'sealed', `${f}.json`), []);
    }
    const idx = at('courses', 'index.json');
    const list = existsSync(idx) ? readJson(idx) : { courses: [] };
    if (!list.courses.includes(id) && !outDir) { list.courses.push(id); writeJson(idx, list); }
  }
  const tokens = agent.calls.concat(critic?.calls || []).reduce((a, c) => { if (c.usage) for (const k of Object.keys(a)) a[k] += c.usage[k] || 0; return a; }, { input: 0, cache_read: 0, cache_write: 0, output: 0 });
  const report = {
    goal, course: id, started: new Date(t0).toISOString(), minutes: Math.round((Date.now() - t0) / 600) / 100,
    agent: agent.vendor, critic: critic?.vendor || null, effort: { author: agent.effort || null, critic: critic?.effort || null }, fresh,
    outcome, scout: sc.report, rounds, gap, accepted, pruned, schema_errors: schemaErrors,
    shape: course ? { stages: course.stages.length, units: Object.keys(units).length, topics: Object.keys(course.placements).length, route: course.committed_route.topics.length, tiers: sketch.tiers, scope: course.scope_class } : null,
    lints: results.map((r) => ({ id: r.id, result: r.result, detail: r.detail })),
    tokens, calls: [...agent.calls, ...(critic?.calls || [])],
  };
  writeJson(join(dir, 'runs', 'architect-1.json'), report);
  return { course, sketch, units, passes, coursePass, intent, sources, candidates, results, report, dir };
}

export async function fetchText(url) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'adhyayan-scout/0.1' }, signal: AbortSignal.timeout(20000) });
    return { ok: r.ok, status: r.status, text: r.ok ? await r.text() : '' };
  } catch (e) {
    return { ok: false, status: String(e.message || e).slice(0, 80), text: '' };
  }
}

export function readSkeleton(dir) {
  return JSON.parse(readFileSync(join(dir, 'runs', 'architect-1.json'), 'utf8'));
}

export function measureStageInputs(dir, { skill, schema, promptFor }) {
  const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const intent = read('intent.json'), coursePass = read('course-pass.json'), sources = read('sources.json'), candidates = read('candidates.json');
  const passes = coursePass.stages.map((s) => read(join('architect', `${s.id}.json`)));
  const earlierOf = (i) => passes.slice(0, i).flatMap((p) => p.topics.map((t) => ({ id: t.id, title: t.title, introduces: t.introduces })));
  return coursePass.stages.map((stage, i) => {
    const size = (slice) => skill.length + JSON.stringify(schema).length + promptFor({ mode: 'stage', input: { ...stageContext({ intent, coursePass, sources, candidates }, stage, { slice }), stage, earlier: earlierOf(i) } }).length;
    return { stage: stage.id, full: size(false), sliced: size(true) };
  });
}
