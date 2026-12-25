// Whether a flow or architecture drawing can be read: every arrow shows a piece of its line before and after its words
// and a whole head, and no line passes behind words or a box that is not its own. Pure; tests/core/arrow-clear.test.js.
// The layout (core/diagram-layout.js) puts each label where this finds nothing; the gate says where nowhere would do.
export const CLEAR = 10;        // px of line seen on each side of a label
export const STUB = 14;         // an arrow shorter than this is only its head
const STEPS = 48;               // samples along each curve of a path

// the path of an arrow ("M x,y C …") as points [x, y, how far along]
export function along(d) {
  const n = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const out = [[n[0], n[1], 0]];
  let [x0, y0] = n;
  for (let i = 2; i + 5 < n.length; i += 6) {
    const [a, b, c, e, x1, y1] = n.slice(i, i + 6);
    for (let k = 1; k <= STEPS; k++) {
      const t = k / STEPS, u = 1 - t;
      const x = u * u * u * x0 + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * x1;
      const y = u * u * u * y0 + 3 * u * u * t * b + 3 * u * t * t * e + t * t * t * y1;
      const p = out[out.length - 1];
      out.push([x, y, p[2] + Math.hypot(x - p[0], y - p[1])]);
    }
    [x0, y0] = [x1, y1];
  }
  return out;
}
export const at = (pts, f) => { const l = pts[pts.length - 1][2] * f; return pts.find((p) => p[2] >= l) || pts[pts.length - 1]; };
const within = (p, r, pad = 0) => p[0] > r.x - pad && p[0] < r.x + r.w + pad && p[1] > r.y - pad && p[1] < r.y + r.h + pad;
const over = (a, b, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
const boxOf = (points) => { const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };

// What is wrong with one label where it stands. edges: [{ pts, heads, label }] · i: whose label · walls: boxes it may not cover
export function labelFaults(edges, i, label, walls) {
  const out = [];
  const e = edges[i];
  const inside = e.pts.filter((p) => within(p, label));
  if (inside.length && (inside[0][2] < CLEAR || e.pts[e.pts.length - 1][2] - inside[inside.length - 1][2] < CLEAR)) out.push('hides its own line');
  if (walls.some((w) => over(label, w, 2))) out.push('its words lie on a box');
  edges.forEach((o, j) => {
    if (o.heads.some((h) => over(label, h, 1))) out.push(j === i ? 'its words cover its head' : `its words cover the head of arrow ${j + 1}`);
    if (j === i) return;
    if (o.pts.some((p) => within(p, label, 2))) out.push(`arrow ${j + 1} runs behind its words`);
    if (o.label && over(label, o.label, 2)) out.push(`its words lie on those of arrow ${j + 1}`);
  });
  return out;
}

// A laid-out flow or architecture drawing -> [{ i, what }], empty when every arrow reads.
export function arrowFaults(L) {
  const edges = L.edges.map((e) => ({ pts: along(e.d), heads: [e.head, e.tail].filter(Boolean).map(boxOf), label: e.label }));
  const titles = L.groups.map((g) => ({ x: g.x + 8, y: g.y + 4, w: 7 * String(g.label || '').length + 8, h: 16 }));
  const walls = [...L.nodes, ...titles];
  return edges.flatMap((e, i) => {
    const out = [];
    if (e.pts[e.pts.length - 1][2] < STUB) out.push('is too short to be seen');
    if (e.label) out.push(...labelFaults(edges, i, e.label, walls));
    const own = [L.edges[i].from, L.edges[i].to];
    if (L.nodes.some((n) => !own.includes(n.id) && e.pts.some((p) => within(p, n, -2)))) out.push('runs behind a box that is not its own');
    return out.map((what) => ({ i, from: L.edges[i].from, to: L.edges[i].to, what }));
  });
}
