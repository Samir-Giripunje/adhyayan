import { createValidator, SCHEMA_NAMES } from './core/lint.js';
import { withLocalSections } from './core/sections.js';

const getJson = async (path, optional = false) => {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) { if (optional) return null; throw new Error(`${path}: HTTP ${r.status}`); }
  return r.json();
};

let index = null;
export const forgetCourseIndex = () => { index = null; };
// courses/index.json, plus the sections listed in the optional courses/index.local.json (kept on this computer only).
const courseIndex = async () => (index ||= withLocalSections((await getJson('courses/index.json', true)) || { courses: [] }, await getJson('courses/index.local.json', true).catch(() => null)));

export async function courseIds() {
  return (await courseIndex()).courses;
}

const migrated = async (id) => ((await courseIndex()).migrated || []).includes(id);

export async function loadBuildRun(id) {
  return (await migrated(id)) ? null : getJson(`courses/${id}/runs/architect-1.json`, true);
}

export async function loadCourseBundle(id) {
  const dir = `courses/${id}`;
  const course = await getJson(`${dir}/course.json`);
  const unitIds = course.stages.flatMap((s) => s.units);
  const [coursePass, sources, candidates, intent, profiles, migration] = await Promise.all([
    getJson(`${dir}/course-pass.json`), getJson(`${dir}/sources.json`), getJson(`${dir}/candidates.json`, true), getJson(`${dir}/intent.json`, true),
    getJson('framework/profiles.json'), (await migrated(id)) ? getJson(`${dir}/migrations/1.json`) : null]);
  const architect = await Promise.all(course.stages.map((s) => getJson(`${dir}/architect/${s.id}.json`)));
  const units = Object.fromEntries((await Promise.all(unitIds.map((u) => getJson(`${dir}/units/${u}.json`, true)))).filter(Boolean).map((u) => [u.id, u]));
  const topics = {}, items = {}, sealed = {};
  await Promise.all(Object.keys(course.placements).map(async (t) => {
    const base = `atlas/topics/${t}`;
    const topic = await getJson(`${base}/topic.json`, true);
    if (!topic) return;
    topics[t] = topic;
    items[t] = (await getJson(`${base}/items.json`, true)) || [];
    const [A, B] = await Promise.all([getJson(`${base}/sealed/A.json`), getJson(`${base}/sealed/B.json`)]);
    if (A.length || B.length) sealed[t] = { A, B };
  }));
  return { course, coursePass, sources, candidates, intent, profiles, architect, units, topics, items, sealed, migrations: migration ? [migration] : [], anchors: migration ? migration.anchors.map((a) => a.new) : [] };
}

let validate = null;
export async function browserValidator() {
  if (validate) return validate;
  const Ajv = window.ajv2020?.default || window.ajv2020;
  const schemas = Object.fromEntries(await Promise.all(SCHEMA_NAMES.map(async (n) => [n, await getJson(`schemas/${n}.json`)])));
  validate = createValidator(Ajv, schemas, await getJson('topic-schema.json'));
  return validate;
}

export async function loadCourses() {
  const ids = await courseIds();
  const [profiles, visualSamples, admission] = await Promise.all([getJson('framework/profiles.json'), getJson('framework/visual-samples.json', true), getJson('framework/admission.json', true)]);
  const courses = {};
  const topics = {}, items = {};
  await Promise.all(ids.map(async (id) => {
    const dir = `courses/${id}`;
    const course = await getJson(`${dir}/course.json`);
    const unitIds = course.stages.flatMap((s) => s.units);
    const [sketch, coursePass, migration, architect, units, forecast] = await Promise.all([
      getJson(`${dir}/sketch.json`, true), getJson(`${dir}/course-pass.json`, true), (await migrated(id)) ? getJson(`${dir}/migrations/1.json`) : null,
      Promise.all(course.stages.map((s) => getJson(`${dir}/architect/${s.id}.json`, true))),
      Promise.all(unitIds.map((u) => getJson(`${dir}/units/${u}.json`, true))),
      ((await courseIndex()).forecast || []).includes(id) ? getJson(`${dir}/forecast.json`, true) : null,
    ]);
    const labs = Object.fromEntries((await Promise.all(units.filter((u) => u && u.status !== 'stub' && u.lab).map(async (u) => [u.id, await getJson(`${dir}/units/${u.id}.lab.json`, true)]))).filter(([, l]) => l));
    const idx = await courseIndex();
    const [diffs, findings] = await Promise.all([
      Promise.all((sketch?.diffs || []).map((_, i) => getJson(`${dir}/diffs/${i + 1}.json`, true))),
      idx.findings?.[id] ? getJson(`${dir}/findings/${idx.findings[id]}.json`, true) : null,
    ]);
    const sections = (await Promise.all((idx.sections?.[id] || []).map((sid) => getJson(`${dir}/sections/${sid}.json`, true)))).filter(Boolean);
    const practice = (idx.practice || []).includes(id) ? await getJson(`${dir}/practice.json`, true) : null;
    // After an update from a course file: where lesson patches on vanished blocks moved to (bridge/install.mjs).
    const reanchor = (idx.reanchor || []).includes(id) ? await getJson(`${dir}/reanchor.json`, true) : null;
    courses[id] = { course, sketch, coursePass, migration, forecast, diffs: diffs.filter(Boolean), findings, architect: architect.filter(Boolean), units: Object.fromEntries(units.filter(Boolean).map((u) => [u.id, u])), labs, sections, practice, reanchor };
    await Promise.all(Object.keys(course.placements).map(async (t) => {
      if (topics[t]) return;
      const topic = await getJson(`atlas/topics/${t}/topic.json`, true);
      if (!topic) return;
      topics[t] = topic;
      items[t] = topic.status === 'stub' ? [] : (await getJson(`atlas/topics/${t}/items.json`, true)) || [];
    }));
  }));
  const placement = {};
  const pools = (await courseIndex()).probe_pools || {};
  await Promise.all(Object.values(pools).flat().map(async (t) => { placement[t] = (await getJson(`atlas/topics/${t}/placement.json`, true)) || []; }));
  const catalogue = (await getJson('courses/catalogue.json', true))?.sketches || [];
  const sheets = await Promise.all(((await getJson('sheets/index.json', true))?.sheets || []).map((id) => getJson(`sheets/${id}.json`)));
  const queue = await getJson('desk/queue.json', true);
  return { ids, courses, atlas: { topics, items, placement }, profiles, visualSamples, admission, catalogue, sheets, queue };
}
