#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { at, readJson, writeJson, sha256, loadCourseBundle, schemaChecks, readCompileInputs, validator } from './node.mjs';
import { lint, blocking } from '../app/core/lint.js';
import { migrateStrata } from '../app/core/migrate.js';
import { compile } from '../app/core/compile.js';

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name, dflt) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : dflt; };
const has = (name) => rest.includes(`--${name}`);

function validate() {
  const courseId = flag('course', 'embeddings-semantic-search');
  const phases = flag('phase', 'S,U,T').split(',');
  const bundle = loadCourseBundle(courseId);
  const schema = schemaChecks(bundle);
  const results = lint(bundle, { phases });
  const blockers = blocking(results);
  const schemaErrors = schema.filter((s) => s.errors.length);
  if (has('json')) {
    console.log(JSON.stringify({ course: courseId, schema, lints: results, blocking: blockers.length }, null, 2));
  } else {
    console.log(`adhy validate · ${courseId} · phases ${phases.join(', ')}`);
    console.log(`schema: ${schema.length - schemaErrors.length}/${schema.length} files valid`);
    for (const s of schemaErrors) console.log(`  ✗ ${s.path} (${s.schema})\n${s.errors.slice(0, 8).map((e) => `      ${e}`).join('\n')}`);
    for (const r of results) {
      const mark = { pass: '✓', warn: '!', fail: '✗', pending: '·' }[r.result];
      console.log(`  ${mark} ${r.id.padEnd(3)} ${r.phase} ${r.result.padEnd(7)} ${r.detail}`);
      for (const f of r.failures.slice(0, 5)) console.log(`        ${f.target}: ${f.message}`);
    }
    console.log(`blocking lints: ${blockers.length} · schema errors: ${schemaErrors.length}`);
  }
  process.exitCode = blockers.length || schemaErrors.length ? 1 : 0;
}

function migrateStrataCmd() {
  const from = flag('from', 'topics/embeddings.json');
  const mapPath = flag('map', 'tools/migrate/embeddings.map.json');
  const raw = readFileSync(at(from));
  const strata = JSON.parse(raw);
  const map = readJson(at(mapPath));
  const hashes = Object.fromEntries(map.course.sources.map((s) => [s.id, s.kind === 'pack' ? sha256(raw) : sha256(JSON.stringify({ ref: s.ref, sections: s.sections }))]));
  const out = migrateStrata(strata, map, { profiles: readJson(at('framework', 'profiles.json')), hashes });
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
  if (has('units')) for (const u of Object.values(out.units)) if (!existsSync(join(unitDir, `${u.id}.json`))) writeJson(join(unitDir, `${u.id}.json`), u);
  const tiers = out.sketch.tiers;
  console.log(`adhy compile · ${out.course.id}: ${out.course.stages.length} stages, ${Object.keys(out.units).length} units, ${Object.keys(out.course.placements).length} topics (${tiers.must} must / ${tiers.recommended} recommended / ${tiers.optional} optional), route ${out.course.committed_route.topics.length}`);
  console.log(`forecast (estimate): ${out.sketch.forecast.median_weeks} weeks, ${out.sketch.forecast.binding} binds`);
  for (const r of results) console.log(`  ${{ pass: '✓', warn: '!', fail: '✗' }[r.result]} ${r.id.padEnd(3)} ${r.detail}`);
  process.exitCode = blocking(results).length ? 1 : 0;
}

const COMMANDS = { validate, 'migrate-strata': migrateStrataCmd, compile: compileCmd };
if (!COMMANDS[cmd]) {
  console.log('usage: node tools/adhy.mjs <validate [--course id] [--phase S,U,T] [--json] | migrate-strata [--from file] [--map file] | compile [dir] [--course id] [--units]>');
  process.exitCode = cmd ? 1 : 0;
} else COMMANDS[cmd]();
