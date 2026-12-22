// A written answer (class "judged": a design, an estimate with reasons, a decision) that the learner checks for
// themself. Nothing here marks anything: the learner ticks the points they said, and the result only decides whether
// the task comes back in a later practice. It never moves the level, the mastery figure or the "Practiced" score.
export const isWritten = (x) => x.class === 'judged';
export const writtenMinutes = (x) => Math.max(1, Math.round((x.est_seconds || 240) / 60));
export const pointsOf = (item) => item.rubric?.criteria || [];

// The points an author marked above the rest (weight 2 or more). An item whose points all weigh 1 marks none.
export const essentialPoints = (item) => pointsOf(item).filter((c) => c.weight > 1);

// done: it need not come back. It comes back if the learner was stuck, missed a marked point, or ticked nothing. An item
// that marks no point counts them all as essential once more than half are missed.
export function selfCheck(item, ticked, stuck = false) {
  const said = new Set(ticked);
  const missed = pointsOf(item).filter((c) => !said.has(c.id));
  const marked = essentialPoints(item);
  const lost = marked.length ? marked.some((c) => !said.has(c.id)) : missed.length * 2 > pointsOf(item).length;
  return { missed, done: !stuck && !lost && missed.length < pointsOf(item).length };
}

// The good answer as written, without the "A model answer:" label in front (and the quotes the label opens).
export function goodAnswer(item) {
  const md = String(item.solution_md || '').trim();
  const m = /^(?:a )?model answer:\s*/i.exec(md);
  if (!m) return md;
  const rest = md.slice(m[0].length);
  const q = rest[0];
  return (q === '"' || q === "'") && rest.length > 2 && rest.endsWith(q) ? rest.slice(1, -1) : rest;
}

// The one written task for a set on a topic, or null: not done, not in an open set, not tried today; unseen ones first.
export function writtenTask(items, topic, E, { kcs = null, day = null } = {}) {
  const want = kcs ? new Set(kcs) : null;
  const open = new Set(Object.values(E.sets || {}).filter((s) => s.status === 'open').flatMap((s) => s.manifest.items.map((r) => r.item)));
  const tried = (x) => E.written?.[x.id];
  const cands = (items[topic] || []).filter((x) => x.use === 'set' && isWritten(x) && !open.has(x.id)
    && (!want || x.kcs.every((k) => want.has(k))) && !tried(x)?.done && !(day != null && tried(x)?.day >= day));
  return cands.sort((a, b) => (tried(a) ? 1 : 0) - (tried(b) ? 1 : 0) || a.level - b.level || (a.id < b.id ? -1 : 1))[0] || null;
}
