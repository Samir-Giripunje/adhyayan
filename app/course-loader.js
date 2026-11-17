import { createValidator, SCHEMA_NAMES } from './core/lint.js';

const getJson = async (path, optional = false) => {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) { if (optional) return null; throw new Error(`${path}: HTTP ${r.status}`); }
  return r.json();
};

let index = null;
const courseIndex = async () => (index ||= (await getJson('courses/index.json', true)) || { courses: [] });

export async function courseIds() {
  return (await courseIndex()).courses;
}

const migrated = async (id) => ((await courseIndex()).migrated || []).includes(id);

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
