// Consistent hashing on a ring, for the hash ring widget (app/visuals.js) and its gate (app/core/vstate.js).
// Positions are the author's (a key's or server's hash, already reduced to 0 ≤ pos < size), so the lesson shows the
// same ring every time. A key belongs to the first server at or after its position, going round clockwise.
// Adding or removing a server moves only the keys in the arc it takes over or gives up; the widget compares a layout
// with the ring it started from, and (optionally) with "hash mod N", where most keys move.
//
// A server stands at one place (`pos`) or at several (`points`); all of them come and go with it. With `copies`, a key
// is kept on the next that many different servers clockwise.

const POINTS_EACH = 24, POINTS_ALL = 80;

// Every point of these servers, in ring order: [{ id, pos }].
export const ringPoints = (servers) => servers.flatMap((s) => (s.points || [s.pos]).map((pos) => ({ id: s.id, pos })))
  .sort((a, b) => a.pos - b.pos || String(a.id).localeCompare(String(b.id)));

// The points met going clockwise from a position, the one standing on it first.
function walk(servers, pos) {
  const pts = ringPoints(servers);
  const at = pts.findIndex((p) => p.pos >= pos);
  return at <= 0 ? pts : [...pts.slice(at), ...pts.slice(0, at)];
}

export const ringOwner = (servers, pos) => walk(servers, pos)[0]?.id ?? null;

// The piece of the ring that ends at each point (from just after the point before it): [{ id, from, to }], to > from.
export function ringArcs(servers, size) {
  const pts = ringPoints(servers);
  return pts.map((p, i) => {
    const prev = pts[(i || pts.length) - 1].pos;
    return { id: p.id, from: prev < p.pos ? prev : prev - size, to: p.pos };
  });
}

// Each server's share of the ring by length, 0 to 1.
export function ringShares(servers, size) {
  const out = Object.fromEntries(servers.map((s) => [s.id, 0]));
  for (const a of ringArcs(servers, size)) out[a.id] += (a.to - a.from) / size;
  return out;
}

// Where a key is kept: the first `n` different servers clockwise, and the points passed over on the way because their
// server already had it.
export function ringCopies(servers, pos, n) {
  const chosen = [], skipped = [];
  for (const p of walk(servers, pos)) {
    if (chosen.length >= n) break;
    (chosen.some((c) => c.id === p.id) ? skipped : chosen).push(p);
  }
  return { chosen, skipped };
}

// Hash mod N over the active servers in the author's order: key → servers[pos mod N].
export const modOwner = (servers, pos) => (servers.length ? servers[pos % servers.length].id : null);

export function ringParams(params = {}) {
  const size = params.size ?? 360;
  if (!Number.isInteger(size) || size < 8) throw new Error('size must be a whole number of positions, 8 or more');
  const servers = params.servers || [];
  const keys = params.keys || [];
  const spare = params.spare || [];
  const all = [...servers, ...spare];
  const ids = all.map((s) => s.id);
  const dup = ids.find((x, i) => ids.indexOf(x) !== i);
  if (dup) throw new Error(`server ${dup} is listed twice`);
  if (servers.length < 1) throw new Error('the ring starts with no servers');
  if (all.length > 8) throw new Error(`${all.length} servers (at most 8, spare ones included)`);
  if (keys.length < 2 || keys.length > 24) throw new Error(`${keys.length} keys (2 to 24)`);
  const inside = (p) => Number.isInteger(p) && p >= 0 && p < size;
  for (const s of all) {
    if (s.points == null) continue;
    if (s.pos != null) throw new Error(`${s.id} has both pos and points; give one`);
    if (!Array.isArray(s.points) || !s.points.length) throw new Error(`${s.id}: points must be a list of positions`);
    if (s.points.length > POINTS_EACH) throw new Error(`${s.id} has ${s.points.length} points (at most ${POINTS_EACH})`);
    const bad = s.points.find((p) => !inside(p));
    if (bad !== undefined) throw new Error(`${s.id} has a point at ${bad}, outside 0 to ${size - 1}`);
  }
  for (const x of [...all.filter((s) => s.points == null), ...keys]) if (!inside(x.pos)) throw new Error(`${x.id} sits at ${x.pos}, outside 0 to ${size - 1}`);
  const kid = keys.map((k) => k.id);
  const kd = kid.find((x, i) => kid.indexOf(x) !== i);
  if (kd) throw new Error(`key ${kd} is listed twice`);
  const at = ringPoints(all).map((p) => p.pos);
  if (at.length > POINTS_ALL) throw new Error(`${at.length} points on the ring (at most ${POINTS_ALL})`);
  if (at.some((p, i) => at.indexOf(p) !== i)) throw new Error('two servers share a position');
  const copies = params.copies ?? null;
  if (copies !== null && !(Number.isInteger(copies) && copies >= 2 && copies <= all.length)) throw new Error(`copies is ${copies}: a whole number from 2 to the number of servers (${all.length})`);
  return { size, servers, keys, spare, all, copies, mod: params.compare_mod === true, many: all.some((s) => s.points != null) };
}

// The ring with these servers on (ids), compared with the starting ring.
export function ringState(P, on) {
  const active = P.all.filter((s) => on.includes(s.id));
  const start = P.servers;
  const owners = Object.fromEntries(P.keys.map((k) => [k.id, ringOwner(active, k.pos)]));
  const before = Object.fromEntries(P.keys.map((k) => [k.id, ringOwner(start, k.pos)]));
  const moved = P.keys.filter((k) => owners[k.id] !== before[k.id]).map((k) => k.id);
  const modMoved = P.keys.filter((k) => modOwner(active, k.pos) !== modOwner(start, k.pos)).map((k) => k.id);
  const load = Object.fromEntries(active.map((s) => [s.id, P.keys.filter((k) => owners[k.id] === s.id).length]));
  const shares = ringShares(active, P.size), was = ringShares(start, P.size);
  return { active, owners, before, moved, modMoved, load, shares, was };
}

// What the widget reports to its tasks: how many servers are on, how many keys moved (and as a % of all keys), the
// same under hash mod N, the busiest server's key count, added / removed against the start, the largest share of the
// ring in percent (`busiest`) and the key the learner has chosen ('' before).
export const percent = (share) => Math.round(share * 100);
export function ringVars(P, on, chosen = '') {
  const s = ringState(P, on);
  const startIds = P.servers.map((x) => x.id);
  return {
    servers: s.active.length,
    moved: s.moved.length,
    moved_pct: Math.round((s.moved.length / P.keys.length) * 100),
    mod_moved: s.modMoved.length,
    max_load: Math.max(0, ...Object.values(s.load)),
    added: on.filter((id) => !startIds.includes(id)).length,
    removed: startIds.filter((id) => !on.includes(id)).length,
    busiest: Math.max(0, ...Object.values(s.shares).map(percent)),
    chosen_key: chosen,
  };
}

// Every set of servers the learner can reach: any of the starting ones off, any spare ones on, at least one on.
export function ringLayouts(P) {
  const ids = P.all.map((s) => s.id);
  const out = [];
  for (let m = 1; m < 1 << ids.length; m++) out.push(ids.filter((_, i) => m & (1 << i)));
  return out;
}

// The ring as words, for a reader without the picture (the tutor, a reviewer). Empty for a plain ring of one point each.
export function ringWords(params) {
  let P;
  try { P = ringParams(params); } catch { return ''; }
  if (!P.many && !P.copies) return '';
  const label = (id) => P.all.find((s) => s.id === id)?.label || id;
  const shares = ringShares(P.servers, P.size);
  const out = [`At the start the shares of the ring are ${P.servers.map((s) => `${label(s.id)} ${percent(shares[s.id])}%`).join(', ')}.`];
  if (P.many) out.push(`Points on the ring: ${P.all.map((s) => `${label(s.id)} ${(s.points || [s.pos]).length}`).join(', ')}.`);
  if (P.copies) {
    out.push(`Each key is kept on the next ${P.copies} different servers clockwise: ${P.keys.map((k) => `${k.label || k.id} on ${ringCopies(P.servers, k.pos, P.copies).chosen.map((c) => label(c.id)).join(', ')}`).join('; ')}.`);
  }
  return out.join(' ');
}
