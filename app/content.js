import { setGlossary } from './lib.js';

export async function loadContent() {
  const roadmap = await getJson('topics/roadmap.json');
  const schema = await getJson('topic-schema.json').catch(() => null);
  const topics = {};
  const files = roadmap.sections.flatMap((s) => s.nodes).filter((n) => n.file);
  const loaded = await Promise.all(files.map((n) => getJson(`topics/${n.file}`).then((t) => [n, t]).catch((e) => [n, { __error: String(e) }])));
  const loadErrors = [];
  for (const [n, t] of loaded) {
    if (t.__error) { loadErrors.push({ file: n.file, error: t.__error }); continue; }
    topics[t.id] = t;
  }
  const c = { roadmap, topics, schema, loadErrors, q: {}, kc: {}, mc: {}, beats: {}, glossary: [] };
  for (const t of Object.values(topics)) index(c, t);
  setGlossary(c.glossary);
  return c;
}

async function getJson(path) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

function addQ(c, q, where) {
  c.q[q.id] = { ...q, ...where };
}

function index(c, t) {
  for (const k of t.kcs || []) c.kc[k.id] = { ...k, topic: t.id };
  for (const m of t.misconceptions || []) c.mc[m.id] = { ...m, topic: t.id };
  for (const g of t.glossary || []) c.glossary.push(g);
  for (const [layer, L] of Object.entries(t.layers || {})) {
    L.beats.forEach((b, bi) => {
      c.beats[b.id] = { topic: t.id, layer, index: bi, beat: b };
      for (const bl of b.blocks) {
        if (bl.type === 'check' || bl.type === 'predict') addQ(c, bl.question, { topic: t.id, layer, beat: b.id, src: bl.type });
      }
    });
    for (const q of L.checkpoint.questions) addQ(c, q, { topic: t.id, layer, src: 'checkpoint' });
  }
  for (const q of t.dpp_bank || []) addQ(c, q, { topic: t.id, src: 'dpp' });
  for (const q of t.proof_pool || []) addQ(c, q, { topic: t.id, src: 'proof' });
  for (const d of t.anticipated_doubts || []) addQ(c, d.bridge.verify, { topic: t.id, src: 'bridge', beat: d.beat });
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

export function topicStats(t) {
  const L = Object.values(t.layers || {});
  const blocks = L.flatMap((l) => l.beats.flatMap((b) => b.blocks));
  const count = (type) => blocks.filter((b) => b.type === type).length;
  return {
    beats: L.reduce((a, l) => a + l.beats.length, 0),
    checks: count('check') + L.reduce((a, l) => a + l.checkpoint.questions.length, 0),
    predicts: count('predict'),
    visuals: count('visual'),
    worked: count('worked_example'),
    exercises: t.hands_on?.exercises.length || 0,
    interview: t.interview?.questions.length || 0,
    cases: t.real_world?.case_studies.length || 0,
    failureModes: t.real_world?.failure_modes.length || 0,
    dpp: t.dpp_bank?.length || 0,
    proof: t.proof_pool?.length || 0,
    doubts: t.anticipated_doubts?.length || 0,
    kcs: t.kcs?.length || 0,
  };
}

export const AUTHORING_MINIMUMS = [
  { key: 'beats', min: 12, label: 'Beats across the three explanation layers (≥ 4 per layer)' },
  { key: 'predicts', min: 3, label: 'Predict-first questions' },
  { key: 'checks', min: 20, label: 'Checks incl. checkpoints' },
  { key: 'visuals', min: 5, label: 'Interactive visuals with tasks' },
  { key: 'worked', min: 4, label: 'Worked examples' },
  { key: 'exercises', min: 5, label: 'Hands-on exercises across the fading ladder' },
  { key: 'interview', min: 6, label: 'Interview questions, all four tiers' },
  { key: 'cases', min: 3, label: 'Case studies with a decision point' },
  { key: 'failureModes', min: 5, label: 'Failure modes' },
  { key: 'dpp', min: 24, label: 'DPP bank items' },
  { key: 'proof', min: 10, label: 'Proof-pool items (sets 1 + 2)' },
  { key: 'doubts', min: 10, label: 'Anticipated doubts with bridges' },
];
