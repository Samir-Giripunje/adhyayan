const STOP = new Set('the a an is are of to in and or why what how does do i my it this that for on with be not can you me we vs'.split(' '));
export const words = (s) => s.toLowerCase().match(/[a-z0-9@.-]+/g)?.filter((w) => !STOP.has(w) && w.length > 1) || [];

export function matchDoubt(text, c, topic) {
  if (!topic?.anticipated_doubts) return null;
  const t = `${text} ${c.selection || ''}`.toLowerCase();
  const tw = new Set(words(t));
  let best = null, bestS = 0;
  for (const d of topic.anticipated_doubts) {
    let s = 0;
    for (const m of d.match) if (t.includes(m)) s += 2 + m.length / 12;
    s += words(d.question).filter((w) => tw.has(w)).length * 0.6;
    if (d.beat === c.beat) s += 0.8;
    if (s > bestS) { bestS = s; best = d; }
  }
  return bestS >= 2 ? best : null;
}

const ITEM_FIELDS = ['item', 'itemText', 'answer', 'key', 'options'];
export function buildContext(ctx, { checkOpen = false } = {}) {
  if (checkOpen) {
    if (ITEM_FIELDS.some((f) => ctx[f] != null && ctx[f] !== '')) throw new Error('context isolation: an open check never sends item data to the tutor');
    return { section: 'test in progress', isolated: true };
  }
  const out = {};
  for (const [k, v] of Object.entries(ctx)) if (v != null && v !== '' && k !== 'check') out[k] = v;
  return out;
}

export const flagReasons = ['unclear', 'wrong', 'broken', 'other'];
