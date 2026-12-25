#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { existsSync, readdirSync } from 'node:fs';
import { at, code, readJson, writeJson, sha256, readCompileInputs, validator } from './node.mjs';
import { lint, blocking } from '../app/core/lint.js';
import { migrateStrata } from '../app/core/migrate.js';
import { compile } from '../app/core/compile.js';
import { diffsFromFindings, authorFixList } from '../app/core/diffs.js';
import { intentFor, courseIdFor } from '../app/core/intake.js';
import { parsePastedList, linkOnlyViolations, mergeSheets } from '../app/core/sheets.js';
import { architect, fetchText, outputValidator, architectVendor } from './architect.mjs';
import { makeAgent, probe } from './agent.mjs';
import { checkTopicDir, loadTopicDir } from './stock-check.mjs';
import { jobCmd, stockCmd, workerCmd, gapCmd, generateCmd, effortFlags } from './jobcli.mjs';
import { changeCmd } from './change.mjs';
import { sectionCmd } from './sections.mjs';
import { tryitCmd } from './tryit.mjs';
import { courseReport } from './validate.mjs';
import { packCmd } from './pack.mjs';
import { publishCmd } from './publish.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name, dflt) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : dflt; };
const has = (name) => rest.includes(`--${name}`);

function validate() {
  const courseId = flag('course', 'embeddings-semantic-search');
  const phases = flag('phase', 'S,U,T').split(',');
  const { schema, results, schemaErrors, blockers, kept, stocked, g1, g1Failures, assetFailures, diagramFailures, kinds, notes } = courseReport(courseId, phases);
  if (has('json')) {
    console.log(JSON.stringify({ course: courseId, schema, lints: results, blocking: blockers.length, pictures: assetFailures, diagrams: diagramFailures }, null, 2));
  } else {
    console.log(`adhy validate · ${courseId} · phases ${phases.join(', ')}`);
    console.log(`schema: ${schema.length - schemaErrors.length}/${schema.length} files valid`);
    for (const s of schemaErrors) console.log(`  ✗ ${s.path} (${s.schema})\n${s.errors.slice(0, 8).map((e) => `      ${e}`).join('\n')}`);
    for (const r of results) {
      const mark = { pass: '✓', warn: '!', fail: '✗', pending: '·' }[r.result];
      console.log(`  ${mark} ${r.id.padEnd(3)} ${r.phase} ${r.result.padEnd(7)} ${r.detail}`);
      for (const f of r.failures.slice(0, 5)) console.log(`        ${f.target}: ${f.message}`);
    }
    if (g1.length) {
      console.log(`  G1 stock and lesson rows (§7.6, §5.1): ${stocked.length} stocked topic(s), ${g1.length - stocked.length} drafted flow lesson(s); ${g1.length - new Set(g1Failures.map((f) => f.split(' ')[0])).size} of ${g1.length} pass every row · ${kinds.length} kinds: ${kinds.join(', ')}`);
      for (const f of g1Failures.slice(0, 20)) console.log(`        ✗ ${f}`);
    }
    for (const f of assetFailures.slice(0, 20)) console.log(`  ✗ ${f}`);
    for (const f of diagramFailures) console.log(`  ✗ ${f}`);
    for (const n of notes) console.log(`  note · ${n}`);
    console.log(`blocking lints: ${blockers.length} · schema errors: ${schemaErrors.length}${g1.length ? ` · G1 failures: ${g1Failures.length}` : ''}${assetFailures.length ? ` · picture problems: ${assetFailures.length}` : ''}${diagramFailures.length ? ` · diagram problems: ${diagramFailures.length}` : ''}${kept.length ? ` · kept by the build (recorded in runs/architect-1.json): ${kept.map((r) => r.id).join(', ')}` : ''}`);
  }
  process.exitCode = blockers.length || schemaErrors.length || g1Failures.length || assetFailures.length || diagramFailures.length ? 1 : 0;
}

function migrateStrataCmd() {
  const from = flag('from', 'topics/embeddings.json');
  const mapPath = flag('map', 'tools/migrate/embeddings.map.json');
  const raw = readFileSync(code(from));
  const strata = JSON.parse(raw);
  const map = readJson(code(mapPath));
  const hashes = Object.fromEntries(map.course.sources.map((s) => [s.id, s.kind === 'pack' ? sha256(raw) : sha256(JSON.stringify({ ref: s.ref, sections: s.sections }))]));
  const out = migrateStrata(strata, map, { profiles: readJson(code('framework', 'profiles.json')), hashes });
  const cdir = at('courses', out.course.id);
  writeJson(join(cdir, 'intent.json'), out.inputs.intent);
  writeJson(join(cdir, 'course-pass.json'), out.inputs.coursePass);
  for (const a of out.inputs.architect) writeJson(join(cdir, 'architect', `${a.stage.id}.json`), a);
  writeJson(join(cdir, 'sources.json'), out.inputs.sources);
  writeJson(join(cdir, 'candidates.json'), out.inputs.candidates);
  writeJson(join(cdir, 'course.json'), out.course);
  writeJson(join(cdir, 'sketch.json'), out.sketch);
  for (const u of Object.values(out.units)) writeJson(join(cdir, 'units', `${u.id}.json`), u);
  for (const [id, lab] of Object.entries(out.labs)) writeJson(join(cdir, 'units', `${id}.lab.json`), lab);
  writeJson(join(cdir, 'migrations', '1.json'), out.migration);
  for (const t of Object.values(out.topics)) {
    const tdir = at('atlas', 'topics', t.id);
    writeJson(join(tdir, 'topic.json'), t);
    writeJson(join(tdir, 'items.json'), out.items[t.id] || []);
    for (const form of ['A', 'B']) writeJson(join(tdir, 'sealed', `${form}.json`), out.sealed[t.id]?.[form] || []);
  }
  const kcs = Object.values(out.topics).reduce((a, t) => a + t.kcs.length, 0);
  console.log(`migrate-strata · ${strata.id}@strata → ${out.course.id}: ${Object.keys(out.topics).length} topics, ${kcs} KCs, ${Object.keys(out.units).length} units, ${out.migration.anchors.length} anchors, ${out.migration.keys.length} key maps`);
  console.log(`review list (items whose prompts may target a new KC): ${out.review.length}`);
  for (const r of out.review) console.log(`  ${r.item} → ${r.kc}`);
}

function compileCmd() {
  const dir = at(rest.find((x) => !x.startsWith('--')) || join('courses', flag('course', 'embeddings-semantic-search')));
  const inputs = readCompileInputs(dir);
  const out = compile(inputs);
  // The catalogue summary is written by hand, not compiled: keep it.
  const before = existsSync(join(dir, 'course.json')) ? readJson(join(dir, 'course.json')) : null;
  if (before?.summary) out.course.summary = before.summary;
  const unitDir = join(dir, 'units');
  const written = out.course.stages.flatMap((s) => s.units).filter((u) => existsSync(join(unitDir, `${u}.json`)) && readJson(join(unitDir, `${u}.json`)).status !== 'stub');
  out.course.resolution.written = written;
  const results = lint({ course: out.course, architect: inputs.architect }, { phases: ['S'] });
  out.sketch.lints = results.filter((r) => r.result !== 'pass').flatMap((r) => r.failures.map((f) => ({ id: r.id, level: r.level, target: f.target })));
  const v = validator();
  const errors = [...v('course', out.course), ...v('sketch', out.sketch)];
  if (errors.length) throw new Error(`compiled output fails its schema:\n${errors.join('\n')}`);
  writeJson(join(dir, 'course.json'), out.course);
  writeJson(join(dir, 'sketch.json'), out.sketch);
  if (has('units')) for (const u of Object.values(out.units)) if (!existsSync(join(unitDir, `${u.id}.json`)) || readJson(join(unitDir, `${u.id}.json`)).status === 'stub') writeJson(join(unitDir, `${u.id}.json`), u);
  const tiers = out.sketch.tiers;
  console.log(`adhy compile · ${out.course.id}: ${out.course.stages.length} stages, ${Object.keys(out.units).length} units, ${Object.keys(out.course.placements).length} topics (${tiers.must} must / ${tiers.recommended} recommended / ${tiers.optional} optional), route ${out.course.committed_route.topics.length}`);
  console.log(`forecast (estimate): ${out.sketch.forecast.median_weeks} weeks, ${out.sketch.forecast.binding} binds`);
  for (const r of results) console.log(`  ${{ pass: '✓', warn: '!', fail: '✗' }[r.result]} ${r.id.padEnd(3)} ${r.detail}`);
  process.exitCode = blocking(results).length ? 1 : 0;
}

async function architectMeasure() {
  const { measureStageInputs, jobSchemas, stageContext } = await import('./architect.mjs');
  const { skillText, promptFor } = await import('./agent.mjs');
  const id = flag('course', 'system-design');
  const dir = at('courses', id);
  const run = readJson(join(dir, 'runs', 'architect-1.json'));
  const rows = measureStageInputs(dir, { skill: skillText('adhy-architect'), schema: jobSchemas().stage, promptFor });
  const single = rows.map((r) => ({ ...r, call: run.calls.find((c) => c.job === `stage-${r.stage}`) })).filter((r) => r.call?.usage?.input <= 2);
  const k = single.reduce((a, r) => a + r.call.usage.input + r.call.usage.cache_read + r.call.usage.cache_write, 0) / single.reduce((a, r) => a + r.full, 0);
  const out = { course: id, calibration: { tokens_per_char: +k.toFixed(4), from: single.map((r) => `stage-${r.stage}`) }, stages: rows.map((r) => ({ stage: r.stage, chars_full: r.full, chars_sliced: r.sliced, tokens_full_est: Math.round(r.full * k), tokens_sliced_est: Math.round(r.sliced * k), measured_step3: (({ input, cache_read, cache_write }) => input + cache_read + cache_write)(run.calls.find((c) => c.job === `stage-${r.stage}`).usage) })) };
  out.total = { tokens_full_est: out.stages.reduce((a, r) => a + r.tokens_full_est, 0), tokens_sliced_est: out.stages.reduce((a, r) => a + r.tokens_sliced_est, 0) };
  out.total.reduction = +(1 - out.total.tokens_sliced_est / out.total.tokens_full_est).toFixed(3);
  if (flag('stage-only')) {
    const stage = readJson(join(dir, 'course-pass.json')).stages.find((x) => x.id === flag('stage-only'));
    const cp = readJson(join(dir, 'course-pass.json'));
    const passes = cp.stages.map((x) => readJson(join(dir, 'architect', `${x.id}.json`)));
    const i = cp.stages.indexOf(stage);
    const agent = makeAgent({ vendor: 'claude', validate: outputValidator(), log: (m) => console.log(m) });
    const input = { ...stageContext({ intent: readJson(join(dir, 'intent.json')), coursePass: cp, sources: readJson(join(dir, 'sources.json')), candidates: readJson(join(dir, 'candidates.json')) }, stage, { slice: true }), stage, earlier: passes.slice(0, i).flatMap((p) => p.topics.map((t) => ({ id: t.id, title: t.title, introduces: t.introduces }))) };
    const pass = await agent.run({ id: `i13-${stage.id}`, skill: 'adhy-architect', mode: 'stage', schema: jobSchemas().stage, input });
    const c = agent.calls.at(-1);
    if (flag('out')) writeJson(join(flag('out'), `${stage.id}.json`), pass);
    out.confirm = { stage: stage.id, model: c.model, usage: c.usage, input_tokens: c.usage.input + c.usage.cache_read + c.usage.cache_write, predicted: out.stages.find((r) => r.stage === stage.id).tokens_sliced_est, step3_full: out.stages.find((r) => r.stage === stage.id).measured_step3, topics: pass.topics.length, minutes: Math.round(c.ms / 600) / 100 };
  }
  if (flag('write')) writeJson(at(flag('write')), out);
  console.log(JSON.stringify(out, null, 1));
}

async function architectCmd() {
  if (has('measure')) return architectMeasure();
  const goal = flag('goal');
  if (!goal) throw new Error('architect needs --goal "<goal>"');
  const criticVendor = flag('critic', 'auto');
  const log = (m) => console.log(m);
  const days = flag('days')?.split(',');
  const num = (x) => (x == null ? undefined : Number(x));
  const overrides = { level: flag('level'), target: flag('target'), depth: flag('depth'), daily_min: num(flag('daily')), days };
  if (has('dry-run')) { console.log(JSON.stringify({ goal, id: flag('id') || courseIdFor(goal), intent: intentFor(goal, overrides) }, null, 2)); return; }
  const v = architectVendor(flag('vendor', 'claude'));
  const efforts = effortFlags(flag);
  const cacheDir = at('desk', 'cache', flag('id') || courseIdFor(goal));
  const fresh = has('fresh');
  log(`architect · author on ${v.vendor}${v.fallback ? ` (picked ${v.picked}: ${v.fallback})` : ''}`);
  const p = await probe(v.vendor);
  if (!p.ok) {
    console.log(`Background generation unavailable for ${v.vendor}: ${p.reason}`);
    console.log('Headless refused: open Claude Code in desk/ and run the adhy-scout, adhy-architect and adhy-critic skills interactively.');
    process.exitCode = 2;
    return;
  }
  log(`probe · ${v.vendor} headless ok (${p.model})`);
  let critic = null;
  if (criticVendor !== 'none') {
    const want = criticVendor === 'auto' ? 'codex' : criticVendor;
    const cp = want === 'codex' ? await probe('codex') : { ok: true };
    const vendor = cp.ok ? want : 'claude';
    log(`probe · critic on ${vendor}${cp.ok ? '' : ` (codex unavailable: ${cp.reason?.slice(0, 120)})`}`);
    critic = makeAgent({ vendor, validate: outputValidator(), log, effort: efforts[vendor], cacheDir, fresh });
  }
  const out = flag('out');
  const r = await architect({
    goal, courseId: flag('id'), outDir: out ? at(out) : undefined, writeAtlas: !out, roadmap: flag('roadmap'),
    overrides, fresh,
    agent: makeAgent({ vendor: v.vendor, validate: outputValidator(), log, model: flag('model'), effort: efforts[v.vendor], cacheDir, fresh }), critic, fetchText, log,
    maxLintRounds: num(flag('lint-rounds')) ?? 2, maxCriticRounds: num(flag('critic-rounds')) ?? 2, parallel: num(flag('parallel')) ?? 4,
  });
  const rep = r.report;
  console.log(rep.shape ? `\nadhy architect · ${rep.course}: ${rep.shape.stages} stages, ${rep.shape.units} units, ${rep.shape.topics} topics (${rep.shape.tiers.must}/${rep.shape.tiers.recommended}/${rep.shape.tiers.optional}), route ${rep.shape.route}, scope ${rep.shape.scope}` : `\nadhy architect · ${rep.course}: no course could be compiled`);
  for (const l of rep.lints) console.log(`  ${{ pass: '✓', warn: '!', fail: '✗' }[l.result]} ${l.id.padEnd(3)} ${l.detail}`);
  console.log(`tokens: in ${rep.tokens.input} + cache read ${rep.tokens.cache_read} + cache write ${rep.tokens.cache_write}, out ${rep.tokens.output} · ${rep.minutes} min · ${rep.calls.length} calls`);
  console.log(`timeline (min): ${Object.entries(rep.timeline).map(([k, v]) => `${k.replace(/_/g, ' ')} ${(v / 60).toFixed(1)}`).join(' · ')}${rep.reconciled.length ? ` · reconciled ${rep.reconciled.length} item(s) without a model call` : ''}${rep.critic_error ? ` · last critic round: ${rep.critic_error.slice(0, 120)}` : ''}`);
  if (rep.gap) { console.log(`GAP (${rep.gap.kind}):`); for (const g of rep.gap.failures || rep.gap.findings) console.log(`  ${g.id} ${g.target}: ${g.message || g.claim}`); }
  const acc = rep.accepted;
  if (acc?.generated_only.length) console.log(`KEPT (no source): ${acc.generated_only.length} must topic(s) written from general knowledge, marked generated-only: ${acc.generated_only.join(', ')}`);
  if (acc?.lints.length) { console.log(`KEPT (lints): ${acc.lints.length} item(s) left after the repair rounds:`); for (const g of acc.lints.slice(0, 20)) console.log(`  ${g.id} ${g.target}: ${g.message}`); }
  if (acc?.dropped_requires.length) console.log(`KEPT (links): dropped ${acc.dropped_requires.length} prerequisite link(s) to missing topics`);
  if (rep.schema_errors.length) console.log(`schema errors:\n  ${rep.schema_errors.join('\n  ')}`);
  console.log(`outcome: ${rep.outcome}`);
  process.exitCode = rep.outcome === 'failed' || rep.gap ? 1 : 0;
}

function integrate() {
  const profiles = readJson(code('framework', 'profiles.json'));
  const withSeconds = (x) => ({ ...x, est_seconds: Math.round(profiles.kinds[x.kind].minutes * 60), ...(x.parts ? { parts: x.parts.map(withSeconds) } : {}) });
  let bad = 0;
  for (const dir of rest.filter((x) => !x.startsWith('--'))) {
    const out = join(at(dir), 'out');
    const r = checkTopicDir(out);
    if (!r.ok) { console.log(`✗ ${dir}: stock-check fails; not integrated`); bad++; continue; }
    const { topic, items, sealed, heldOut } = loadTopicDir(out);
    const tdir = at('atlas', 'topics', topic.id);
    writeJson(join(tdir, 'topic.json'), topic);
    writeJson(join(tdir, 'items.json'), items.map(withSeconds));
    for (const [f, list] of Object.entries(sealed)) writeJson(join(tdir, 'sealed', `${f}.json`), list.map(withSeconds));
    if (Object.keys(heldOut).length) writeJson(join(tdir, 'held-out.json'), heldOut);
    const n = items.length + Object.values(sealed).flat().length;
    console.log(`✓ ${topic.id}: ${topic.status}, ${n} items (${r.python.ran} derivation/test runs reproduce)`);
  }
  process.exitCode = bad ? 1 : 0;
}

async function forecastCmd() {
  const [{ makePool, inlinePool }, { forecast }, { loadGolden, loadCourseDir }, { gateForecast }] = await Promise.all([import('../sim/pool.mjs'), import('../sim/forecast.mjs'), import('../sim/harness.mjs'), import('../app/core/compile.js')]);
  const admission = readJson(code('framework', 'admission.json'));
  const goldens = flag('golden') === 'all' ? ['embeddings', 'ml', 'dsa'] : flag('golden') ? flag('golden').split(',') : [];
  const index = readJson(at('courses', 'index.json'));
  const courses = flag('course') === 'all' ? index.courses : flag('course') ? flag('course').split(',') : [];
  if (!goldens.length && !courses.length) throw new Error('adhy forecast needs --golden <case|all> or --course <id|all>');
  const pool = has('inline') ? await inlinePool() : makePool();
  const seeds = +flag('seeds', 101);
  const v = validator();
  try {
    for (const [kind, id] of [...goldens.map((g) => ['golden', g]), ...courses.map((c) => ['course', c])]) {
      const src = kind === 'golden' ? loadGolden(id) : loadCourseDir(id);
      const t0 = Date.now();
      const f = await forecast({ srcKey: kind === 'golden' ? id : `course:${id}`, src, budget: src.course.budget, admission, pool, seeds });
      const errors = v('forecast', f);
      if (errors.length) throw new Error(`forecast for ${id} fails its schema:\n${errors.join('\n')}`);
      const dir = kind === 'golden' ? code('tests', 'golden', id) : at('courses', id);
      writeJson(join(dir, 'forecast.json'), f);
      if (kind === 'golden') writeJson(join(dir, 'sketch.json'), compile(readCompileInputs(dir)).sketch);
      else { const sk = readJson(join(dir, 'sketch.json')); sk.forecast = gateForecast(src.course, f) || sk.forecast; writeJson(join(dir, 'sketch.json'), sk); }
      if (flag('grid')) {
        const grid = [];
        for (const D of flag('grid').split(',').map(Number)) {
          const g = D === f.D ? f : await forecast({ srcKey: kind === 'golden' ? id : `course:${id}`, src, budget: { ...src.course.budget, daily_min: D, review_min: Math.max(15, Math.round(0.25 * D)) }, admission, pool, seeds });
          const ge = v('forecast', g);
          if (ge.length) throw new Error(`grid forecast ${id} @ ${D} fails its schema:\n${ge.join('\n')}`);
          grid.push(g);
          console.log(`  grid ${id} @ ${D} min: ${g.weeks} weeks (p90 ${g.p90_weeks}), binding: ${g.binding}, month 1 ${g.pace.month1}, sustained ${g.pace.sustained}`);
        }
        writeJson(join(dir, 'forecast-grid.json'), { forecasts: grid });
      }
      console.log(`adhy forecast · ${id}: ${f.weeks} weeks (p90 ${f.p90_weeks}) at ${f.D} × ${f.days}, s ${f.s}, K ${f.K}; binding: ${f.binding}; month 1 ${f.pace.month1} topics/study day, sustained ${f.pace.sustained}; tests ${f.tests} of ${f.total} min; closed form ${f.closed_form_weeks}; ${f.completed} seeds completed · ${((Date.now() - t0) / 1000).toFixed(1)} s · model estimate`);
    }
  } finally { await pool.close(); }
  if (courses.length) {
    const next = { ...index, forecast: [...new Set([...(index.forecast || []), ...courses])] };
    writeJson(at('courses', 'index.json'), next);
  }
}

async function diffsCmd() {
  const id = flag('course', 'system-design');
  const dir = at('courses', id);
  const n = flag('findings') || readdirSync(join(dir, 'findings')).map((f) => parseInt(f, 10)).filter(Number.isFinite).sort((a, b) => b - a)[0];
  const findings = readJson(join(dir, 'findings', `${n}.json`));
  const course = readJson(join(dir, 'course.json'));
  const created = flag('created', new Date().toISOString().slice(0, 10));
  const out = diffsFromFindings(readCompileInputs(dir), findings, { created, version: course.committed_route.version, prefix: `${id}-critic` });
  const v = validator();
  out.learner.forEach((d, i) => {
    const errors = v('diff', d.diff);
    if (errors.length) throw new Error(`diff ${d.diff.id} fails its schema:\n${errors.join('\n')}`);
    writeJson(join(dir, 'diffs', `${i + 1}.json`), d.diff);
  });
  const sk = readJson(join(dir, 'sketch.json'));
  sk.diffs = out.learner.map((d) => d.diff.id);
  writeJson(join(dir, 'sketch.json'), sk);
  const index = readJson(at('courses', 'index.json'));
  writeJson(at('courses', 'index.json'), { ...index, findings: { ...(index.findings || {}), [id]: +n } });
  const owners = Object.fromEntries(Object.keys(course.placements).flatMap((t) => (existsSync(at('atlas', 'topics', t, 'topic.json')) ? readJson(at('atlas', 'topics', t, 'topic.json')).kcs.map((k) => [k.id, t]) : [])));
  const fixPath = join(dir, 'author-fixes.json');
  const prev = existsSync(fixPath) ? readJson(fixPath).fixes : [];
  const fixes = authorFixList(out.author, owners).map((f) => prev.find((p) => p.finding === f.finding && p.kc === f.kc) || f);
  writeJson(fixPath, { schema: 'adhy.author-fixes/1', findings: `findings/${n}.json`, fixes });
  console.log(`  author fixes → ${fixes.length} KC(s) in ${new Set(fixes.map((f) => f.topic)).size} topic(s): ${fixes.map((f) => `${f.kc} (${f.finding})`).join(', ')}`);
  console.log(`adhy diffs · ${id} · findings/${n}.json: ${out.learner.length} learner diffs (accept/reject in the sketch), ${out.author.length} KC fixes for adhy-author, ${out.architect.length} for the architect`);
  for (const d of out.learner) console.log(`  ${d.diff.id}: ${d.diff.changes.map((c) => (c.op === 'retier' ? `${c.topic} ${c.from} → ${c.to}` : `${c.topic} ${Object.keys(c.from)[0]} ${Object.values(c.from)[0]} → ${Object.keys(c.to)[0]}`)).join('; ')} · route ${d.route_delta >= 0 ? '+' : ''}${d.route_delta} · ${d.diff.forecast_delta_weeks} weeks (estimate)`);
}

function sheetCmd() {
  if (rest[0] !== 'import' || !rest[1]) throw new Error('usage: adhy sheet import <file.csv|file.txt|file.json> --list <id> [--title "…"] [--version v]');
  const file = rest[1];
  const list = flag('list') || basename(file).replace(/\.[^.]+$/, '');
  const text = readFileSync(file, 'utf8');
  const index0 = existsSync(at('sheets', 'index.json')) ? readJson(at('sheets', 'index.json')) : { sheets: [] };
  const known = mergeSheets(index0.sheets.map((x) => readJson(at('sheets', `${x}.json`))));
  const incoming = file.endsWith('.json') ? JSON.parse(text) : parsePastedList(text, { list, version: flag('version', '1'), title: flag('title', list), source: `file:${basename(file)}`, known });
  const bad = linkOnlyViolations(incoming);
  if (bad.length) throw new Error(`refused (link-only policy):\n  ${bad.join('\n  ')}`);
  const path = at('sheets', `${incoming.id}.json`);
  const prev = existsSync(path) ? readJson(path) : null;
  const sheet = prev ? { ...prev, version: incoming.version, fetched: incoming.fetched, categories: [...new Set([...prev.categories, ...incoming.categories])], problems: mergeSheets([prev, incoming]).filter((r) => r.lists.some((m) => m.id === incoming.id)).map((r) => ({ ...r, lists: r.lists.filter((m) => m.id === incoming.id) })) } : incoming;
  const errors = validator()('sheet', sheet);
  if (errors.length) throw new Error(`sheet fails its schema:\n${errors.join('\n')}`);
  writeJson(path, sheet);
  const index = existsSync(at('sheets', 'index.json')) ? readJson(at('sheets', 'index.json')) : { sheets: [] };
  if (!index.sheets.includes(sheet.id)) writeJson(at('sheets', 'index.json'), { sheets: [...index.sheets, sheet.id] });
  const others = index.sheets.filter((x) => x !== sheet.id).map((x) => readJson(at('sheets', `${x}.json`)));
  const shared = sheet.problems.filter((p) => others.some((o) => o.problems.some((q) => q.key === p.key))).length;
  console.log(`adhy sheet import · ${sheet.id}: ${sheet.problems.length} problems (link-only), ${shared} already in other lists: they merge by key into one record each`);
}

const COMMANDS = { pack: () => packCmd(rest, flag, has), publish: () => publishCmd(rest, flag, has), generate: () => generateCmd(rest, flag, has), change: () => changeCmd(rest, flag), section: () => sectionCmd(rest, flag), tryit: () => tryitCmd(rest, flag), gap: () => gapCmd(rest, flag), job: () => jobCmd(rest, flag, has), stock: () => stockCmd(rest, flag, has), worker: () => workerCmd(rest, flag, has), sheet: sheetCmd, diffs: diffsCmd, validate, integrate, 'migrate-strata': migrateStrataCmd, compile: compileCmd, architect: architectCmd, forecast: forecastCmd };
if (!COMMANDS[cmd]) {
  console.log('usage: node tools/adhy.mjs <pack export --course id [--out file] | pack import <file|url> [--sha256 hex] [--force] [--dry-run] | pack index <dir> [--base-url url] | pack list | pack remove --course id  (content folder: --root dir, --library, or ADHY_ROOT) | change propose --course id --request req.json [--vendor claude|codex] [--model m] [--effort e] | change apply|cancel --course id --id n | job next|done|run|list|show|add | generate --course id --topics a,b [--retry] | tryit fits|plan|check --course id [--fits f.json] [--profile p --why …] [--dry-run] [--section id] | stock --course id [--adopted] [--level l] [--scope u,probe,kcfix] [--dry-run] | worker [on|off|status|verify] [--course id] [--scope …] [--max-jobs n] [--port 8766] [--watch] [--requested] [--claude-model m] [--claude-effort low|medium|high|xhigh|max] [--codex-effort low|…|ultra] | validate [--course id] [--phase S,U,T] [--json] | migrate-strata [--from file] [--map file] | compile [dir] [--course id] [--units] | architect --goal "<goal>" [--id id] [--out dir] [--vendor claude|codex] [--critic auto|codex|claude|none] [--fresh] [--claude-effort …] [--codex-effort …] [--level|--target|--depth|--daily|--days a,b] | forecast --golden <case|all> | --course <id|all> [--seeds 101] [--grid 60,90,120,180] [--inline]>');
  process.exitCode = cmd ? 1 : 0;
} else Promise.resolve(COMMANDS[cmd]()).catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
