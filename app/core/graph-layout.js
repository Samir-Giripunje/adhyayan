// Where a small graph stands in the room it is given (the graph tool, app/views/desk/graph.js). Pure;
// tests/core/graph-layout.test.js. The lesson says where its nodes are (x and y, any scale); they are spread over the
// whole room. A node is a box with its name in it, so an arrow that stops at the box can never touch a name, and one that
// would cross another box bends round it. Every search here is a fixed list of tries: nothing goes on until it fits.
export const NODE_H = 48;
export const NAME_PX = 15;                // the size of a name (css: .d-walk .d-walk-name)
const NAME_ROOM = 34, LEAST_W = 64;
const HEAD = 12;                          // an arrowhead's length
const GAP = 4;                            // between an arrow and the box it leaves or reaches
const SPREAD = 26;                        // how far two arrows between the same two nodes bow apart
const BENDS = [0, 1, -1, 2, -2, 3, -3, 4, -4].map((k) => k * 30);
const PUSHES = 40;                        // rounds of pushing two boxes apart

const approx = (s) => String(s).length * NAME_PX * 0.58;
const span = (list) => [Math.min(...list), Math.max(...list)];

// boxes that lie on one another are pushed apart, a fixed number of times
function apart(at, W, H) {
  for (let round = 0; round < PUSHES; round++) {
    let moved = false;
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        const a = at[i], b = at[j];
        const ox = (a.w + b.w) / 2 + 28 - Math.abs(a.x - b.x), oy = NODE_H + 20 - Math.abs(a.y - b.y);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const sideways = ox / (a.w + b.w) < oy / NODE_H;
        const by = (sideways ? ox : oy) / 2 + 0.5;
        const sign = (sideways ? a.x - b.x : a.y - b.y) <= 0 ? -1 : 1;
        for (const [n, s] of [[a, sign], [b, -sign]]) {
          if (sideways) n.x = Math.max(n.w / 2 + 4, Math.min(W - n.w / 2 - 4, n.x + s * by));
          else n.y = Math.max(NODE_H / 2 + 4, Math.min(H - NODE_H / 2 - 4, n.y + s * by));
        }
      }
    }
    if (!moved) return;
  }
}

const point = (a, c, b, t) => ({ x: (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * c.x + t * t * b.x, y: (1 - t) * (1 - t) * a.y + 2 * t * (1 - t) * c.y + t * t * b.y });
const inside = (p, n, by) => Math.abs(p.x - n.x) <= n.w / 2 + by && Math.abs(p.y - n.y) <= NODE_H / 2 + by;

// where the curve leaves the box it starts in (or, from the far end, the one it ends in)
function edgeOf(a, c, b, n, by, from, to) {
  let inT = from, outT = to;
  for (let i = 0; i < 24; i++) {
    const mid = (inT + outT) / 2;
    if (inside(point(a, c, b, mid), n, by)) inT = mid; else outT = mid;
  }
  return outT;
}

// the part of a quadratic curve between t0 and t1, again as one: its start, control point and end
function cut(a, c, b, t0, t1) {
  const p0 = point(a, c, b, t0), p1 = point(a, c, b, t1);
  const d = { x: (1 - t0) * (c.x - a.x) + t0 * (b.x - c.x), y: (1 - t0) * (c.y - a.y) + t0 * (b.y - c.y) };
  return [p0, { x: p0.x + d.x * (t1 - t0), y: p0.y + d.y * (t1 - t0) }, p1];
}

const at1 = (n) => +n.toFixed(1);

// nodes: [{ id, label, x, y }] · edges: [[from, to]] · room { w, h } · measure(name) -> px
// -> { w, h, nodes: [{ id, label, x, y, w, h }], edges: [{ from, to, d, head }] } (from and to are places in `nodes`)
export function layoutGraph({ nodes = [], edges = [], directed = false }, { w, h, measure = approx } = {}) {
  const W = Math.round(Math.max(320, w || 0));
  const H = Math.round(Math.max(240, Math.min(h || 0, W * 0.78)));
  const sizes = nodes.map((n) => Math.max(LEAST_W, Math.ceil(measure(n.label)) + NAME_ROOM));
  const widest = Math.max(LEAST_W, ...sizes);
  const xs = span(nodes.map((n) => +n.x || 0)), ys = span(nodes.map((n) => +n.y || 0));
  const padX = widest / 2 + 16, padY = NODE_H / 2 + 22;
  const place = (v, [lo, hi], a, b) => (hi > lo ? a + ((v - lo) / (hi - lo)) * (b - a) : (a + b) / 2);
  const at = nodes.map((n, i) => ({ id: n.id, label: n.label, w: sizes[i], h: NODE_H, x: place(+n.x || 0, xs, padX, W - padX), y: place(+n.y || 0, ys, padY, H - padY) }));
  apart(at, W, H);
  const where = new Map(at.map((n, i) => [n.id, i]));
  const list = edges.map(([a, b]) => [where.get(a), where.get(b)]).filter(([a, b]) => a != null && b != null && a !== b);
  const seen = new Map();
  const drawn = list.map(([i, j]) => {
    const A = at[i], B = at[j];
    const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const n = { x: -(B.y - A.y) / len, y: (B.x - A.x) / len }; // across the way from i to j
    const pair = i < j ? `${i}.${j}` : `${j}.${i}`;
    const nth = seen.get(pair) || 0;
    seen.set(pair, nth + 1);
    const two = list.filter(([a, b]) => (a === i && b === j) || (a === j && b === i)).length > 1;
    // two between the same two bow to their own side: seen from its start, each to the same hand
    const lean = two ? (list.some(([a, b]) => a === j && b === i) ? SPREAD * (1 + Math.floor(nth / 2)) : SPREAD * (nth % 2 ? -1 : 1)) : 0;
    const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    const others = at.filter((_, k) => k !== i && k !== j);
    const tries = BENDS.map((bend) => {
      const o = lean + bend;
      const c = { x: mid.x + n.x * o * 2, y: mid.y + n.y * o * 2 };
      let hits = 0;
      for (let s = 1; s < 40; s++) { const p = point(A, c, B, s / 40); if (others.some((m) => inside(p, m, 9)) || p.x < 3 || p.x > W - 3 || p.y < 3 || p.y > H - 3) hits++; }
      return { c, hits, o };
    });
    const best = tries.find((t) => !t.hits) || tries.reduce((m, t) => (t.hits < m.hits ? t : m));
    const c = best.c;
    const t0 = edgeOf(A, c, B, A, GAP, 0, 0.9);
    const t1 = edgeOf(A, c, B, B, GAP, 1, 0.1);
    let [p0, q, p1] = cut(A, c, B, t0, Math.max(t0, t1));
    let head = '';
    if (directed) {
      const d = Math.hypot(p1.x - q.x, p1.y - q.y) || 1;
      const u = { x: (p1.x - q.x) / d, y: (p1.y - q.y) / d };
      const base = { x: p1.x - u.x * HEAD, y: p1.y - u.y * HEAD };
      head = [[p1.x, p1.y], [base.x - u.y * 6.5, base.y + u.x * 6.5], [base.x + u.y * 6.5, base.y - u.x * 6.5]].map((p) => p.map(at1).join(',')).join(' ');
      p1 = { x: p1.x - u.x * (HEAD - 2), y: p1.y - u.y * (HEAD - 2) }; // the line ends under the head
    }
    return { from: i, to: j, head, d: `M${at1(p0.x)} ${at1(p0.y)}Q${at1(q.x)} ${at1(q.y)} ${at1(p1.x)} ${at1(p1.y)}` };
  });
  return { w: W, h: H, nodes: at, edges: drawn };
}

// The walk: who can be gone to from where he stands (-1: anywhere, he has not begun).
export function nextFrom(L, at, directed) {
  if (at < 0) return new Set(L.nodes.map((_, i) => i));
  return new Set(L.edges.flatMap((e) => (e.from === at ? [e.to] : !directed && e.to === at ? [e.from] : [])));
}
// walk: the places he has stood on, in order. A step along an arrow goes on with it; any other starts it anew there.
export function walkOn(L, walk, to, directed) {
  const at = walk.length ? walk[walk.length - 1] : -1;
  if (to === at) return walk;
  return at >= 0 && nextFrom(L, at, directed).has(to) ? [...walk, to] : [to];
}
// whether the walk has gone along this edge
export const walked = (walk, e, directed) => walk.some((n, k) => k > 0 && ((walk[k - 1] === e.from && n === e.to) || (!directed && walk[k - 1] === e.to && n === e.from)));
