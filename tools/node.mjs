import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { createValidator, SCHEMA_NAMES } from '../app/core/lint.js';
import { canonicalJson } from '../app/core/compile.js';
import { withLocalSections } from '../app/core/sections.js';
import { adhyHome, contentSource } from '../bridge/paths.mjs';

export const CODE_ROOT = fileURLToPath(new URL('../', import.meta.url));
// The content folder (courses/, atlas/, sheets/, desk/): ADHY_ROOT (what the bridge passes), else `--root <dir>` or
// `--library` (the installed app's library, <ADHY_HOME or ~/Adhyayan>/library) on the command line, else the order in
// bridge/paths.mjs (ADHY_CONTENT, the test fixtures under node --test, the ../adhyayan-courses checkout, the library).
// framework/ is engine configuration and is always read from the code folder (`code(...)`).
const argAfter = (k) => { const i = process.argv.indexOf(k); return i > 1 ? process.argv[i + 1] : null; };
const override = process.env.ADHY_ROOT || argAfter('--root') || (process.argv.includes('--library') ? join(adhyHome(), 'library') : null);
export const ROOT = override ? resolve(override) : contentSource({ code: CODE_ROOT }).root;
export const at = (...p) => join(ROOT, ...p);
export const code = (...p) => join(CODE_ROOT, ...p);
export const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
export const sha256 = (x) => createHash('sha256').update(x).digest('hex');

export function writeJson(p, data) {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, canonicalJson(data));
}

export function loadSchemas() {
  return Object.fromEntries(SCHEMA_NAMES.map((n) => [n, readJson(code('schemas', `${n}.json`))]));
}

let cached = null;
export function validator() {
  cached ||= createValidator(Ajv2020, loadSchemas(), readJson(code('topic-schema.json')));
  return cached;
}

// One diagram block against topic-schema.json#/$defs/block_diagram (the diagram gate's schema step).
let diagramV = null;
export function diagramValidator() {
  if (!diagramV) {
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    const strata = readJson(code('topic-schema.json'));
    ajv.addSchema(strata);
    const v = ajv.getSchema(`${strata.$id}#/$defs/block_diagram`);
    diagramV = (block) => (v(block) ? [] : v.errors.map((e) => `${e.instancePath || '/'} ${e.message}${e.params?.allowedValues ? ` ${JSON.stringify(e.params.allowedValues)}` : ''}`));
  }
  return diagramV;
}

const list = (dir, test) => (existsSync(dir) ? readdirSync(dir).filter(test).sort() : []);

export function readCompileInputs(dir) {
  const coursePass = readJson(join(dir, 'course-pass.json'));
  return {
    intent: readJson(join(dir, 'intent.json')),
    coursePass,
    architect: coursePass.stages.map((s) => readJson(join(dir, 'architect', `${s.id}.json`))),
    sources: readJson(join(dir, 'sources.json')),
    candidates: existsSync(join(dir, 'candidates.json')) ? readJson(join(dir, 'candidates.json')) : null,
    forecast: existsSync(join(dir, 'forecast.json')) ? readJson(join(dir, 'forecast.json')) : null,
  };
}

// courses/index.json, with the sections of the optional, gitignored courses/index.local.json added (`local: false`
// leaves them out: what a course file or the catalogue gets, see bridge/pack.mjs).
export const LOCAL_INDEX = 'index.local.json';
export function readCourseIndex({ root = ROOT, local = true } = {}) {
  const read = (name) => (existsSync(join(root, 'courses', name)) ? readJson(join(root, 'courses', name)) : null);
  const main = read('index.json') || { courses: [] };
  return local ? withLocalSections(main, read(LOCAL_INDEX)) : main;
}

// `local: false`: only the sections courses/index.json lists (pack export and publish validate what they share).
export function loadCourseBundle(courseId, { local = true } = {}) {
  const dir = at('courses', courseId);
  const course = readJson(join(dir, 'course.json'));
  const units = {}, labs = {};
  for (const f of list(join(dir, 'units'), (x) => x.endsWith('.json'))) {
    const data = readJson(join(dir, 'units', f));
    if (f.endsWith('.lab.json')) labs[f.replace('.lab.json', '')] = data; else units[data.id] = data;
  }
  const topics = {}, items = {}, sealed = {};
  for (const id of Object.keys(course.placements)) {
    const tdir = at('atlas', 'topics', id);
    if (!existsSync(join(tdir, 'topic.json'))) continue;
    topics[id] = readJson(join(tdir, 'topic.json'));
    if (existsSync(join(tdir, 'items.json'))) items[id] = readJson(join(tdir, 'items.json'));
    const forms = Object.fromEntries(list(join(tdir, 'sealed'), (x) => x.endsWith('.json')).map((f) => [f.replace('.json', ''), readJson(join(tdir, 'sealed', f))]));
    if (Object.values(forms).some((x) => x.length)) sealed[id] = forms;
  }
  const migrations = list(join(dir, 'migrations'), (x) => x.endsWith('.json')).map((f) => readJson(join(dir, 'migrations', f)));
  const indexed = readCourseIndex({ local }).sections?.[courseId] || [];
  const sections = indexed.filter((s) => existsSync(join(dir, 'sections', `${s}.json`))).map((s) => readJson(join(dir, 'sections', `${s}.json`)));
  return {
    dir, course, units, labs, topics, items, sealed, migrations, sections,
    architect: readJson(join(dir, 'course-pass.json')).stages.map((s) => readJson(join(dir, 'architect', `${s.id}.json`))),
    coursePass: readJson(join(dir, 'course-pass.json')),
    intent: existsSync(join(dir, 'intent.json')) ? readJson(join(dir, 'intent.json')) : null,
    sources: readJson(join(dir, 'sources.json')),
    candidates: existsSync(join(dir, 'candidates.json')) ? readJson(join(dir, 'candidates.json')) : null,
    sketch: existsSync(join(dir, 'sketch.json')) ? readJson(join(dir, 'sketch.json')) : null,
    profiles: readJson(code('framework', 'profiles.json')),
    anchors: migrations.flatMap((m) => m.anchors.map((a) => a.new)),
  };
}

export function schemaChecks(b) {
  const checks = [
    ['course', 'course.json', b.course], ['course-pass', 'course-pass.json', b.coursePass], ['sources', 'sources.json', b.sources],
    ...(b.intent ? [['intent', 'intent.json', b.intent]] : []), ...(b.sketch ? [['sketch', 'sketch.json', b.sketch]] : []), ...(b.candidates ? [['candidates', 'candidates.json', b.candidates]] : []),
    ...b.architect.map((a) => ['architect', `architect/${a.stage.id}.json`, a]),
    ...Object.values(b.units).map((u) => ['unit', `units/${u.id}.json`, u]),
    ...Object.entries(b.labs).map(([id, l]) => ['lab', `units/${id}.lab.json`, l]),
    ...b.migrations.map((m, i) => ['migration', `migrations/${i + 1}.json`, m]),
    ...Object.values(b.topics).map((t) => ['topic', `atlas/topics/${t.id}/topic.json`, t]),
    ...Object.entries(b.items).map(([id, x]) => ['items', `atlas/topics/${id}/items.json`, x]),
    ...Object.entries(b.sealed).flatMap(([id, forms]) => Object.entries(forms).map(([f, x]) => ['items', `atlas/topics/${id}/sealed/${f}.json`, x])),
    ...(b.sections || []).map((x) => ['section', `sections/${x.id}.json`, x]),
    ['profiles', 'framework/profiles.json', b.profiles],
  ];
  const v = validator();
  return checks.map(([schema, path, data]) => ({ schema, path, errors: v(schema, data) }));
}
