
export function roadmapNodes(roadmap) {
  return roadmap.sections.flatMap((s) => s.nodes);
}

export function topicFiles(roadmap) {
  return roadmapNodes(roadmap).filter((n) => n.file);
}

export function primaryTopicId(roadmap, topics) {
  const nodes = roadmapNodes(roadmap).filter((n) => topics[n.id]);
  const full = nodes.find((n) => topics[n.id].status !== 'stub');
  return (full || nodes[0])?.id || null;
}

export function adaptStrata({ roadmap, topics, schema = null, loadErrors = [] }) {
  const c = { roadmap, topics, schema, loadErrors, q: {}, kc: {}, mc: {}, beats: {}, glossary: [], primary: primaryTopicId(roadmap, topics) };
  for (const t of Object.values(topics)) indexTopic(c, t);
  return c;
}

function addQ(c, q, where) {
  c.q[q.id] = { ...q, ...where };
}

function indexTopic(c, t) {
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
