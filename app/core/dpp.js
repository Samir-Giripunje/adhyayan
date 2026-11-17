import { rng, shuffle, DAY_MS } from './util.js';
import { dueKcs } from './rules.js';

export function generateDpp(day, d, content, t) {
  const r = rng(`dpp:${day}`);
  const focusId = d.lastTopic && content.topics[d.lastTopic] && content.topics[d.lastTopic].status !== 'stub' ? d.lastTopic : content.primary;
  const focus = content.topics[focusId];
  const visited = d.visitedLayers[focusId] || new Set();
  const seen = d.seen[focusId] || new Set();
  const reachedLayer = (l) => l === 'basics' || visited.has(l) || (focus.layers?.[l]?.beats || []).some((b) => seen.has(b.id));
  const recent = (qid) => { const s = d.q[qid]; return s && s.lastCorrect && t - s.t < 3 * DAY_MS; };
  const used = new Set();
  const take = (pool, n, pred) => {
    const out = [];
    for (const q of shuffle(pool.filter((x) => pred(x) && !used.has(x.id)), r)) { if (out.length >= n) break; out.push(q); used.add(q.id); }
    return out;
  };
  const bank = (focus.dpp_bank || []).filter((q) => reachedLayer(q.layer || 'basics'));
  const fresh = bank.filter((q) => !recent(q.id));
  const pool = fresh.length >= 7 ? fresh : bank;
  const items = [];
  const push = (qs, section, extra = {}) => qs.forEach((q) => items.push({ qid: q.id, section, topic: q.topic || focusId, ...extra }));
  push(take(pool, 2, (q) => q.difficulty === 1), 'A');
  if (items.length < 2) push(take(pool, 2 - items.length, (q) => q.difficulty <= 2), 'A');
  push(take(pool, 4, (q) => q.difficulty === 2 || q.difficulty === 3), 'B');
  const due = dueKcs(d, t);
  const allBanks = Object.values(content.topics).flatMap((tp) => (tp.dpp_bank || []).map((q) => ({ ...q, topic: tp.id })));
  let review = 0;
  for (const k of due) {
    if (review >= 3) break;
    const [q] = take(allBanks, 1, (x) => x.kcs.includes(k.id));
    if (q) { items.push({ qid: q.id, section: 'C', topic: q.topic, review: true, reason: `${k.id.replace('kc-', '')}: recall ≈ ${Math.round(k.R * 100)}%` }); review++; }
  }
  const bridges = Object.values(d.bridges).filter((b) => b.verified && t - (b.verifiedT || 0) > DAY_MS && b.status === 'live');
  for (const b of bridges.slice(0, 1)) if (review < 3) { items.push({ qid: b.block.verify.id, bridge: b.block.id, section: 'C', topic: b.block.anchor.topic, review: true, reason: 'from your bridge: re-check the doubt you resolved' }); review++; }
  if (review === 0) {
    const prereq = Object.values(content.topics).filter((tp) => tp.status === 'stub').flatMap((tp) => (tp.dpp_bank || []).map((q) => ({ ...q, topic: tp.id })));
    for (const q of take(prereq, 2, () => true)) items.push({ qid: q.id, section: 'C', topic: q.topic, review: true, reason: 'prerequisite refresher (nothing due yet)' });
  }
  let [ch] = take(pool, 1, (q) => q.difficulty === 4);
  if (!ch) [ch] = take(bank, 1, (q) => q.difficulty >= 3);
  if (ch) push([ch], 'D');
  return { items, focus: focusId };
}
