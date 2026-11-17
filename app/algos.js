export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const norm = (a) => Math.sqrt(dot(a, a));
export const cosine = (a, b) => { const n = norm(a) * norm(b); return n ? dot(a, b) / n : 0; };
export const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }

export function blobs(n, seed, centers, spread = 0.07) {
  const r = mulberry(seed);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const c = centers[i % centers.length];
    pts.push([Math.min(0.98, Math.max(0.02, c[0] + gauss(r) * spread * (c[2] || 1))), Math.min(0.98, Math.max(0.02, c[1] + gauss(r) * spread * (c[2] || 1)))]);
  }
  return pts;
}

export function kmeans(points, k, seed, iters = 10) {
  const r = mulberry(seed);
  const idx = new Set();
  while (idx.size < k) idx.add(Math.floor(r() * points.length));
  let cents = [...idx].map((i) => points[i].slice());
  let assign = new Array(points.length).fill(0);
  for (let it = 0; it < iters; it++) {
    assign = points.map((p) => nearestIndex(p, cents));
    const sums = cents.map(() => [0, 0, 0]);
    points.forEach((p, i) => { const s = sums[assign[i]]; s[0] += p[0]; s[1] += p[1]; s[2]++; });
    cents = sums.map((s, j) => (s[2] ? [s[0] / s[2], s[1] / s[2]] : cents[j]));
  }
  assign = points.map((p) => nearestIndex(p, cents));
  return { centroids: cents, assign };
}

export function nearestIndex(p, list) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < list.length; i++) { const d = dist2(p, list[i]); if (d < bd) { bd = d; best = i; } }
  return best;
}

export function bruteTopK(q, points, k) {
  return points.map((p, i) => [i, dist2(q, p)]).sort((a, b) => a[1] - b[1]).slice(0, k).map((x) => x[0]);
}

export function ivfSearch(q, points, km, nprobe, k = 10) {
  const order = km.centroids.map((c, j) => [j, dist2(q, c)]).sort((a, b) => a[1] - b[1]).slice(0, nprobe).map((x) => x[0]);
  const probed = new Set(order);
  const scanned = [];
  points.forEach((p, i) => { if (probed.has(km.assign[i])) scanned.push(i); });
  const found = scanned.map((i) => [i, dist2(q, points[i])]).sort((a, b) => a[1] - b[1]).slice(0, k).map((x) => x[0]);
  const truth = bruteTopK(q, points, k);
  const tset = new Set(truth);
  const recall = found.filter((i) => tset.has(i)).length / Math.min(k, points.length);
  return { probed, scannedCount: scanned.length, found, truth, recall, missedTrueNN: found[0] !== truth[0] };
}

export function buildHnsw(points, { M = 4, seed = 7, maxLevel = 2 } = {}) {
  const r = mulberry(seed);
  const mL = 1 / Math.log(Math.max(2, M + 1));
  const level = points.map(() => Math.min(maxLevel, Math.floor(-Math.log(r() + 1e-12) * mL)));
  const layers = [];
  for (let l = 0; l <= maxLevel; l++) {
    const members = points.map((_, i) => i).filter((i) => level[i] >= l);
    const m = l === 0 ? M : Math.max(2, M - 1);
    const adj = new Map(members.map((i) => [i, new Set()]));
    for (const i of members) {
      const near = members.filter((j) => j !== i).map((j) => [j, dist2(points[i], points[j])]).sort((a, b) => a[1] - b[1]).slice(0, m);
      for (const [j] of near) { adj.get(i).add(j); adj.get(j).add(i); }
    }
    layers.push({ members, adj });
  }
  let top = maxLevel;
  while (top > 0 && layers[top].members.length === 0) top--;
  const entry = layers[top].members[0];
  return { points, level, layers, top, entry };
}

export function hnswTrace(g, q, ef) {
  const P = g.points;
  const d = (i) => dist2(q, P[i]);
  const steps = [];
  let dc = 0;
  let cur = g.entry;
  dc++;
  const visitedAll = new Set([cur]);
  for (let l = g.top; l >= 1; l--) {
    let moved = true;
    while (moved) {
      moved = false;
      const nbrs = [...g.layers[l].adj.get(cur)];
      dc += nbrs.length;
      nbrs.forEach((x) => visitedAll.add(x));
      let best = cur, bd = d(cur);
      for (const n of nbrs) { const dn = d(n); if (dn < bd) { bd = dn; best = n; } }
      steps.push({ layer: l, cur, nbrs, next: best, moved: best !== cur, dc, beam: [best] });
      if (best !== cur) { cur = best; moved = true; }
    }
    steps.push({ layer: l, cur, nbrs: [], next: cur, descend: true, dc, beam: [cur] });
  }
  const visited = new Set([cur]);
  let C = [cur], W = [cur];
  const sortW = () => W.sort((a, b) => d(a) - d(b));
  while (C.length) {
    C.sort((a, b) => d(a) - d(b));
    const c = C.shift();
    sortW();
    if (d(c) > d(W[W.length - 1]) && W.length >= ef) break;
    const nbrs = [...g.layers[0].adj.get(c)].filter((x) => !visited.has(x));
    for (const e of nbrs) {
      visited.add(e); visitedAll.add(e); dc++;
      sortW();
      if (W.length < ef || d(e) < d(W[W.length - 1])) {
        C.push(e); W.push(e); sortW();
        if (W.length > ef) W.pop();
      }
    }
    steps.push({ layer: 0, cur: c, nbrs, beam: W.slice(), dc });
  }
  sortW();
  const result = W[0];
  const truth = bruteTopK(q, P, 1)[0];
  return { steps, result, truth, found: result === truth, dc, visited: visitedAll };
}

export function chunkWords(words, size, overlap) {
  const ov = Math.min(overlap, size - 1);
  const chunks = [];
  for (let s = 0; s < words.length; s += size - ov) {
    chunks.push([s, Math.min(words.length, s + size) - 1]);
    if (s + size >= words.length) break;
  }
  return chunks;
}

export function rrf(lists, k) {
  const scores = {};
  for (const list of lists) list.forEach((id, i) => { scores[id] = (scores[id] || 0) + 1 / (k + i + 1); });
  return Object.keys(scores).sort((a, b) => scores[b] - scores[a] || a.localeCompare(b)).map((id) => [id, scores[id]]);
}

export const HNSW_CENTERS = [[0.2, 0.25, 1], [0.75, 0.2, 0.8], [0.5, 0.55, 1.4], [0.2, 0.8, 0.9], [0.82, 0.78, 1.1]];
export const IVF_CENTERS = [[0.2, 0.2, 1.2], [0.75, 0.25, 1], [0.45, 0.5, 1.5], [0.2, 0.75, 1], [0.8, 0.75, 1.2], [0.55, 0.85, 0.8]];
