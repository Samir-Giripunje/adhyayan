// Consistent hashing on a ring, for the hash ring widget (app/visuals.js) and its gate (app/core/vstate.js).
// Positions are the author's (a key's or server's hash, already reduced to 0 ≤ pos < size), so the lesson shows the
// same ring every time. A key belongs to the first server at or after its position, going round clockwise.
// Adding or removing a server moves only the keys in the arc it takes over or gives up; the widget compares a layout
// with the ring it started from, and (optionally) with "hash mod N", where most keys move.

export function ringOwner(servers, pos) {
  if (!servers.length) return null;
  const sorted = [...servers].sort((a, b) => a.pos - b.pos || String(a.id).localeCompare(String(b.id)));
  return (sorted.find((s) => s.pos >= pos) || sorted[0]).id;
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
  for (const x of [...all, ...keys]) if (!Number.isInteger(x.pos) || x.pos < 0 || x.pos >= size) throw new Error(`${x.id} sits at ${x.pos}, outside 0 to ${size - 1}`);
  const kid = keys.map((k) => k.id);
  const kd = kid.find((x, i) => kid.indexOf(x) !== i);
  if (kd) throw new Error(`key ${kd} is listed twice`);
  const at = all.map((s) => s.pos);
  if (at.some((p, i) => at.indexOf(p) !== i)) throw new Error('two servers share a position');
  return { size, servers, keys, spare, all, mod: params.compare_mod === true };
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
  return { active, owners, before, moved, modMoved, load };
}

// What the widget reports to its tasks: how many servers are on, how many keys moved (and as a % of all keys), the
// same under hash mod N, the busiest server's key count, and added / removed against the start.
export function ringVars(P, on) {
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
  };
}

// Every set of servers the learner can reach: any of the starting ones off, any spare ones on, at least one on.
export function ringLayouts(P) {
  const ids = P.all.map((s) => s.id);
  const out = [];
  for (let m = 1; m < 1 << ids.length; m++) out.push(ids.filter((_, i) => m & (1 << i)));
  return out;
}
