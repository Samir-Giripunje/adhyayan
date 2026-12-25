// What a search by squares finds round you, and what it misses, for the near-cells tool (app/visuals.js), its gate
// (app/core/vstate.js) and the words the tutor and the reviewers read (nearWords).
// The map is width × height km, x to the right and y up. A place or the dot on a line between two squares belongs to
// the upper or right one. Squares of one size are counted from the lower left corner; "split crowded squares" is a
// quadtree over the whole map: a square with more than `capacity` places splits into four, never below 250 m.
// "The squares around" are, with one size, the block of squares that reaches as far as the circle (part of it may lie
// off the map: it is still counted as asked), and with the split every leaf the circle touches.

export const MIN_SIDE = 0.25;       // km: the smallest leaf of the split
export const MAX_PLACES = 600;
export const CONTROLS = ['around', 'size', 'split'];
export const EDGE = 0.02;           // km: how close to the edge the dot may go
const EPS = 1e-9;

export const sideText = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${+km.toFixed(2)} km`);
export const distText = (km) => (Math.round(km * 1000) < 1000 ? `${Math.round(km * 1000)} m` : `${+km.toFixed(2)} km`);

const pair = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

export function nearParams(params = {}) {
  const width = params.width ?? 8, height = params.height ?? 8, radius = params.radius ?? 1;
  for (const [k, v] of [['width', width], ['height', height], ['radius', radius]]) if (!(Number.isFinite(v) && v > 0)) throw new Error(`${k} must be a number of km above 0`);
  const sizes = params.sizes ?? [0.25, 0.5, 1, 2, 4];
  if (!Array.isArray(sizes) || !sizes.length || sizes.length > 6 || sizes.some((s, i) => !(Number.isFinite(s) && s >= MIN_SIDE && s > (i ? sizes[i - 1] : 0)))) throw new Error(`sizes must be 1 to 6 square sides in km, smallest first, none under ${MIN_SIDE}`);
  const size = params.size ?? (sizes.includes(1) ? 1 : sizes[0]);
  if (!sizes.includes(size)) throw new Error(`size ${size} is not one of sizes (${sizes.join(', ')})`);
  const capacity = params.capacity ?? 12;
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error('capacity must be a whole number of places, 1 or more');
  for (const k of ['around', 'split']) if (params[k] != null && typeof params[k] !== 'boolean') throw new Error(`${k} must be true or false`);
  const listed = params.controls ?? [];
  if (!Array.isArray(listed)) throw new Error(`controls must be a list of: ${CONTROLS.join(', ')}`);
  // (a control may be { id, opens: "answered" }: it sleeps until the screen's question is answered)
  const controls = listed.map((c) => c?.id ?? c);
  if (listed.some((c) => c?.opens != null && c.opens !== 'answered')) throw new Error('opens can only be "answered"');
  const waits = Object.fromEntries(listed.filter((c) => c?.opens).map((c) => [c.id, c]));
  const unknown = controls.find((c) => !CONTROLS.includes(c));
  if (unknown !== undefined) throw new Error(`"${unknown}" is not a control of this map (${CONTROLS.join(', ')})`);
  const onMap = ([x, y]) => x >= 0 && x <= width && y >= 0 && y <= height;
  const places = params.places;
  if (!Array.isArray(places) || !places.length) throw new Error('places must be a list of [x, y] pairs in km');
  if (places.length > MAX_PLACES) throw new Error(`${places.length} places (at most ${MAX_PLACES})`);
  const bad = places.findIndex((p) => !pair(p) || !onMap(p));
  if (bad >= 0) throw new Error(`place ${bad + 1} (${JSON.stringify(places[bad])}) is not on the ${width} × ${height} km map`);
  const start = params.start ?? [width / 2, height / 2];
  if (!pair(start) || !onMap(start)) throw new Error(`start ${JSON.stringify(start)} is not on the ${width} × ${height} km map`);
  const P = { width, height, radius, sizes, size, capacity, around: params.around === true, split: params.split === true, controls, waits, places };
  P.start = clampDot(P, start);
  P.leaves = leaves(P);
  return P;
}

const round = (v) => Math.round(v * 1000) / 1000;
export const clampDot = (P, [x, y]) => [round(Math.min(Math.max(x, EDGE), P.width - EDGE)), round(Math.min(Math.max(y, EDGE), P.height - EDGE))];

// The square of one size that holds (x, y): [column, row] from the lower left.
export function cellOf(P, size, [x, y]) {
  const at = (v, max) => Math.min(Math.floor(v / size + EPS), Math.ceil(max / size - EPS) - 1);
  return [at(x, P.width), at(y, P.height)];
}

function leaves(P) {
  const out = [];
  const walk = (x0, y0, x1, y1, inside) => {
    const w = (x1 - x0) / 2, h = (y1 - y0) / 2;
    if (inside.length <= P.capacity || Math.min(w, h) < MIN_SIDE - EPS) { out.push({ x0, y0, x1, y1, n: inside.length }); return; }
    const mx = x0 + w, my = y0 + h;
    for (const [a, b, c, d, right, up] of [[x0, y0, mx, my, false, false], [mx, y0, x1, my, true, false], [x0, my, mx, y1, false, true], [mx, my, x1, y1, true, true]]) {
      walk(a, b, c, d, inside.filter(([x, y]) => (x >= mx) === right && (y >= my) === up));
    }
  };
  walk(0, 0, P.width, P.height, P.places);
  return out;
}

export const leafAt = (P, [x, y]) => P.leaves.find((l) => x >= l.x0 && y >= l.y0 && (x < l.x1 || l.x1 >= P.width) && (y < l.y1 || l.y1 >= P.height));
export const touches = (leaf, [x, y], r) => Math.hypot(Math.max(leaf.x0 - x, 0, x - leaf.x1), Math.max(leaf.y0 - y, 0, y - leaf.y1)) <= r + EPS;

// How the map stands: the asked squares (those on the map, to shade), each place's state, the nearest place of all and
// the nearest one you are given.
//   given: asked and inside the circle · missed: inside, not asked · far: asked, outside · out: neither
export function nearState(P, { at, around, split, size }) {
  let rects, count, has, own;
  if (split) {
    const mine = leafAt(P, at);
    const asked = around ? P.leaves.filter((l) => touches(l, at, P.radius)) : [mine];
    const set = new Set(asked);
    rects = asked; count = asked.length; own = Math.min(mine.x1 - mine.x0, mine.y1 - mine.y0);
    has = (p) => set.has(leafAt(P, p));
  } else {
    const k = around ? Math.ceil(P.radius / size - EPS) : 0;
    const [cx, cy] = cellOf(P, size, at);
    rects = [];
    for (let i = cx - k; i <= cx + k; i++) for (let j = cy - k; j <= cy + k; j++) {
      if (i < 0 || j < 0 || i * size >= P.width - EPS || j * size >= P.height - EPS) continue;
      rects.push({ x0: i * size, y0: j * size, x1: Math.min((i + 1) * size, P.width), y1: Math.min((j + 1) * size, P.height) });
    }
    count = (2 * k + 1) ** 2; own = size;
    has = (p) => { const [i, j] = cellOf(P, size, p); return Math.abs(i - cx) <= k && Math.abs(j - cy) <= k; };
  }
  let looked = 0, near = 0, found = 0, nearest = null, given = null;
  const states = P.places.map((p, i) => {
    const d = Math.hypot(p[0] - at[0], p[1] - at[1]);
    const asked = has(p), inside = d <= P.radius + EPS;
    if (asked) looked++;
    if (inside) near++;
    if (asked && inside) { found++; if (!given || d < given.d) given = { i, d }; }
    if (!nearest || d < nearest.d) nearest = { i, d, asked, inside };
    return asked ? (inside ? 'given' : 'far') : inside ? 'missed' : 'out';
  });
  // two places at the same distance: the one you are given speaks for both
  if (given && given.d <= nearest.d + EPS) nearest = { ...given, asked: true, inside: true };
  return { rects, cells: count, own, states, looked, near, found, nearest, given };
}

// What the tool reports to its tasks. s: the settings, with sizesTried (how many sizes shown so far) and moved.
export function nearVars(P, s, st = nearState(P, s)) {
  return {
    around: s.around ? 1 : 0, split: s.split ? 1 : 0, size: s.size, cells_asked: st.cells, looked: st.looked, near: st.near, found: st.found,
    missed: st.near - st.found, nearest_lost: st.nearest.asked ? 0 : 1, own_side: round(st.own), sizes_tried: s.sizesTried ?? 1, moved: s.moved ? 1 : 0,
  };
}

// The start, and every setting a learner can reach: the dot on a 250 m grid, every size offered, both values of each
// switch offered. (The dot moves in steps of 100 m by keyboard and freely by pointer.)
export function nearReach(P) {
  const has = (c) => P.controls.includes(c);
  const axis = (max) => { const out = [EDGE]; for (let v = 0.25; v < max - EPS; v += 0.25) out.push(round(v)); out.push(round(max - EDGE)); return out; };
  const dots = [[P.start, false], [P.start, true]];
  for (const x of axis(P.width)) for (const y of axis(P.height)) dots.push([[x, y], true]);
  const out = [];
  for (const split of has('split') ? [false, true] : [P.split]) {
    for (const size of has('size') && !split ? P.sizes : [P.size]) {
      for (const around of has('around') ? [false, true] : [P.around]) {
        for (const [at, moved] of dots) {
          const v = nearVars(P, { at, around, split, size, moved });
          const tried = has('size') ? P.sizes.length : 1;
          for (let n = 1; n <= tried; n++) if (n > 1 || size === P.size || split) out.push(n === 1 ? v : { ...v, sizes_tried: n });
        }
      }
    }
  }
  return out;
}

export const nearStart = (P) => nearVars(P, { at: P.start, around: P.around, split: P.split, size: P.size, moved: false });

// The tool in words, for a reader who cannot see it: the tutor, a reviewer.
export function nearWords(params) {
  let P;
  try { P = nearParams(params); } catch { return ''; }
  const v = nearStart(P);
  const st = nearState(P, { at: P.start, around: P.around, split: P.split, size: P.size });
  const can = P.controls.map((c) => ({ around: 'switch on the squares around', size: `choose the side of a square (${P.sizes.map(sideText).join(', ')})`, split: 'split crowded squares' })[c]);
  return [
    `A ${P.width} × ${P.height} km map with ${P.places.length} places. The learner drags a dot with a ${sideText(P.radius)} circle round it${can.length ? `, and can ${can.join(', ')}` : ''}.`,
    `At the start the dot is at ${P.start[0]} km across and ${P.start[1]} km up${P.split ? ', with crowded squares split' : `, with ${sideText(P.size)} squares`}, asking ${P.around ? 'its square and those around' : 'only its own square'}: ${v.cells_asked} asked, ${v.looked} places looked at, ${v.found} of ${v.near} places within ${sideText(P.radius)} given; the nearest of all is ${distText(st.nearest.d)} away and ${v.nearest_lost ? 'missed' : 'given'}.`,
  ].join(' ');
}
