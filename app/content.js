import { setGlossary } from './lib.js';
import { adaptStrata, topicFiles } from './core/legacy.js';

export async function loadContent() {
  const roadmap = await getJson('topics/roadmap.json');
  const schema = await getJson('topic-schema.json').catch(() => null);
  const topics = {};
  const loaded = await Promise.all(topicFiles(roadmap).map((n) => getJson(`topics/${n.file}`).then((t) => [n, t]).catch((e) => [n, { __error: String(e) }])));
  const loadErrors = [];
  for (const [n, t] of loaded) {
    if (t.__error) { loadErrors.push({ file: n.file, error: t.__error }); continue; }
    topics[t.id] = t;
  }
  const c = adaptStrata({ roadmap, topics, schema, loadErrors });
  setGlossary(c.glossary);
  return c;
}

async function getJson(path) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

let ajvValidators = null;
export function validators(content) {
  if (ajvValidators) return ajvValidators;
  const Ajv = window.ajv2020?.default || window.ajv2020;
  if (!Ajv || !content.schema) return null;
  const ajv = new Ajv({ allErrors: true, strict: false });
  ajv.addSchema(content.schema);
  const id = content.schema.$id;
  ajvValidators = { topic: ajv.getSchema(id), block: ajv.getSchema(`${id}#/$defs/block`), bridge: ajv.getSchema(`${id}#/$defs/block_bridge`) };
  return ajvValidators;
}
