import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MEM_DEFAULT, MEM_GRID, FAULTS } from '../../app/core/demo-pictures.js';
import { layoutGraph, layoutSequence, layoutChart, layoutMemory, layoutDiagram, layoutBoxes, boxesOverlap, wrapText, approxMeasure, niceTicks, resolveAnnotation, endsApart } from '../../app/core/diagram-layout.js';

const chain = (n, label = (i) => `Step ${i}`) => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, label: label(i) })), edges: Array.from({ length: n - 1 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}`, label: 'next' })) });
const noOverlap = (L) => { const b = layoutBoxes(L); for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) assert.ok(!boxesOverlap(b[i], b[j], -1), `${b[i].name} overlaps ${b[j].name}`); };

test('wrapText balances two lines and keeps short labels whole', () => {
  assert.deepEqual(wrapText('Cache', 100, { size: 14 }), ['Cache']);
  assert.deepEqual(wrapText("Wikipedia's authoritative server", 150, { size: 14, weight: 600 }), ["Wikipedia's", 'authoritative server']);
  assert.ok(approxMeasure('mmm', { size: 14 }) > approxMeasure('iii', { size: 14 }));
  assert.equal(approxMeasure('abcd', { size: 10, mono: true }), 24);
});

test('a chain lays out left to right in layer order, and turns top to bottom when it would not fit', () => {
  const L = layoutGraph(chain(3), { width: 680 });
  assert.equal(L.orient, 'LR');
  const xs = L.nodes.map((n) => n.x);
  assert.deepEqual([...xs].sort((a, b) => a - b), xs, 'left to right in order');
  assert.ok(L.nodes.every((n) => n.y === L.nodes[0].y), 'a chain is one straight row');
  noOverlap(L);
  const P = layoutGraph(chain(4, (i) => `A rather long step ${i}`), { width: 358 });
  assert.equal(P.orient, 'TB');
  assert.ok(P.width <= 358, `${P.width} px wide on a phone`);
  noOverlap(P);
  assert.equal(layoutGraph({ ...chain(3), direction: 'TB' }, { width: 900 }).orient, 'TB', 'the author can ask for top to bottom');
});

test('crossings are minimised: a fan keeps its children in the order that avoids crossing', () => {
  // a → x, a → y; b → y: with x above y, nothing crosses only if b's edge does not cut across a's
  const spec = { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'y', label: 'Y' }, { id: 'x', label: 'X' }], edges: [{ from: 'a', to: 'x' }, { from: 'b', to: 'y' }, { from: 'a', to: 'y' }] };
  const L = layoutGraph(spec, { width: 680 });
  const y = Object.fromEntries(L.nodes.map((n) => [n.id, n.y]));
  assert.equal(Math.sign(y.a - y.b), Math.sign(y.x - y.y), 'parents and children keep the same vertical order');
});

test('a request / response pair draws two parallel arrows with their labels on either side', () => {
  const L = layoutGraph({ nodes: [{ id: 'a', label: 'Client' }, { id: 'b', label: 'Server' }], edges: [{ from: 'a', to: 'b', label: 'request' }, { from: 'b', to: 'a', label: 'response' }] }, { width: 680 });
  assert.equal(L.edges.length, 2);
  const [req, res] = L.edges;
  assert.ok(req.label.y < res.label.y, 'request label above, response label below');
  assert.ok(req.head && res.head);
  noOverlap(L);
});

test('architecture zones wrap their members and nothing else', () => {
  const L = layoutGraph({ nodes: [{ id: 'u', type: 'user', label: 'Users' }, { id: 'a', type: 'server', label: 'App' }, { id: 'd', type: 'db', label: 'Database' }], edges: [{ from: 'u', to: 'a' }, { from: 'a', to: 'd' }], zones: [{ label: 'Region A', nodes: ['a', 'd'] }] }, { kind: 'architecture', width: 680 });
  const z = L.groups[0];
  for (const n of L.nodes) {
    const inside = n.x >= z.x && n.x + n.w <= z.x + z.w && n.y >= z.y && n.y + n.h <= z.y + z.h;
    assert.equal(inside, z.nodes.includes(n.id), n.id);
  }
});

test('a sequence: lanes in order, messages down the page, a reply is open-headed, compact on a phone', () => {
  const spec = { participants: [{ id: 'c', label: 'Client' }, { id: 's', label: 'Server' }, { id: 'd', label: 'Database' }], messages: [{ from: 'c', to: 's', label: 'GET /' }, { from: 's', to: 'd', label: 'query' }, { from: 'd', to: 's', kind: 'reply', label: 'rows' }, { from: 's', kind: 'note', label: 'caches it' }, { from: 's', to: 'c', kind: 'reply', label: '200 OK' }], frames: [{ kind: 'loop', label: 'each page', from: 2, to: 3 }] };
  const L = layoutSequence(spec, { width: 680 });
  assert.deepEqual(L.participants.map((p) => p.id), ['c', 's', 'd']);
  assert.ok(L.participants[0].x < L.participants[1].x && L.participants[1].x < L.participants[2].x);
  const ys = L.messages.map((m) => m.y ?? m.box.y);
  assert.deepEqual([...ys].sort((a, b) => a - b), ys, 'time runs down the page');
  assert.equal(new Set(L.participants.map((p) => p.box.h)).size, 1, 'the heads share one height');
  assert.equal(L.frames.length, 1);
  const f = L.frames[0], inner = L.messages.slice(1, 3);
  assert.ok(inner.every((m) => m.y > f.y && m.y < f.y + f.h), 'the frame wraps its messages');
  assert.ok(L.width <= 680);
  const P = layoutSequence(spec, { width: 358 });
  assert.equal(P.compact, true);
  assert.ok(P.width <= 358, `${P.width}`);
  noOverlap(P);
});

test('a chart: nice ticks, scales inside the plot, annotations kept off the lines', () => {
  assert.deepEqual(niceTicks(0, 50, 5), [0, 10, 20, 30, 40, 50]);
  assert.deepEqual(niceTicks(0, 1, 5), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  const spec = { type: 'line', x: { label: 'Load', unit: 'req/s', min: 0, max: 500 }, y: { label: 'In flight', unit: 'req', min: 0, max: 50 }, series: [{ label: 'slow', points: [[0, 0], [500, 50]] }, { label: 'fast', points: [[0, 0], [500, 25]] }], annotations: [{ x: 200, y: 10, label: 'here' }] };
  const L = layoutChart(spec, { width: 640 });
  const p = L.plot;
  for (const s of L.series) for (const q of s.points) assert.ok(q.x >= p.x - 0.5 && q.x <= p.x + p.w + 0.5 && q.y >= p.y - 0.5 && q.y <= p.y + p.h + 0.5);
  assert.equal(L.yTicks[0].label, '0');
  assert.equal(L.xTitle, 'Load (req/s)');
  const a = L.annotations[0], f = L.series[1].points;
  assert.ok(Math.abs(a.x - (f[0].x + (f[1].x - f[0].x) * 0.4)) < 0.5, 'the marked point sits on the line');
  const box = { x: a.label.bx, y: a.label.y, w: a.label.w, h: a.label.h };
  for (const s of L.series) for (let k = 0; k <= 50; k++) { const X = s.points[0].x + (s.points[1].x - s.points[0].x) * k / 50, Y = s.points[0].y + (s.points[1].y - s.points[0].y) * k / 50; assert.ok(!(X > box.x && X < box.x + box.w && Y > box.y && Y < box.y + box.h), `the label sits on ${s.label}`); }
  const bars = layoutChart({ type: 'bar', x: { label: 'k', categories: ['1', '2'] }, y: { label: 's', unit: 'x', min: 0, max: 1 }, series: [{ label: 'a', values: [0.5, 1] }] }, { width: 400 });
  assert.equal(bars.series[0].bars.length, 2);
  assert.ok(bars.series[0].bars[1].h > bars.series[0].bars[0].h);
});

test('memory: objects keep one place across steps, and each step marks what changed', () => {
  const spec = { steps: [
    { label: 'one', frames: [{ name: 'global', vars: [{ name: 'a', ref: 'l' }] }], objects: [{ id: 'l', type: 'list', label: 'list' }] },
    { label: 'two', frames: [{ name: 'global', vars: [{ name: 'a', ref: 'l' }, { name: 'b', ref: 'l' }] }, { name: 'f()', vars: [{ name: 'x', value: '1' }] }], objects: [{ id: 'l', type: 'list', label: 'list' }, { id: 'fn', type: 'function', label: 'f' }] },
  ] };
  const L = layoutMemory(spec, { width: 680 });
  const at = (k, id) => L.steps[k].objects.find((o) => o.id === id);
  assert.deepEqual([at(0, 'l').x, at(0, 'l').y], [at(1, 'l').x, at(1, 'l').y], 'the list does not move');
  assert.deepEqual(L.steps[0].changed, [], 'nothing is new on the first step');
  assert.ok(L.steps[1].changed.includes('v:global.b') && L.steps[1].changed.includes('f:f()') && L.steps[1].changed.includes('o:fn'));
  assert.ok(!L.steps[1].changed.includes('v:global.a'), 'an unchanged variable is not lit');
  assert.equal(L.steps[1].arrows.length, 2);
  assert.ok(L.steps.every((s) => s.bottom <= L.height + 1), 'one height fits every step');
});

test('memory: a call frame that ends is drawn as a ghost for one step, then gone; an object is as wide as its widest version', () => {
  const L = layoutMemory(MEM_DEFAULT.spec, { width: 680 });
  const ghosts = L.steps.map((s) => s.ghosts.map((g) => g.id));
  assert.deepEqual(ghosts, [[], [], [], ['c1'], [], [], ['c2']]);
  const g = L.steps[3].ghosts[0];
  assert.ok(g.ghost && L.steps[3].changed.includes(g.key), 'the ghost is lit as a change');
  assert.ok(L.steps[3].frames.every((f) => f.y + f.h <= g.y), 'the ghost sits below the live frames');
  // the default list keeps one box: wide enough for ['printer jam', 'late delivery'] from step 1 on
  const d = (k) => L.steps[k].objects.find((o) => o.id === 'd');
  assert.equal(d(0).w, d(6).w);
  assert.ok(d(0).w >= approxMeasure("['printer jam', 'late delivery']", { mono: true, size: 12 }));
  // a list whose value changes is lit on that step
  assert.ok(L.steps[2].changed.includes('o:d') && !L.steps[1].changed.includes('o:d'));
  // the function object holds an arrow to its default list
  assert.deepEqual(L.steps[0].arrows.map((a) => [a.from, a.to]), [['v:global.add_note', 'o:fn'], ['of:fn.default notes', 'o:d']]);
});

test('memory: a second-column object sits level with the slots that point at it', () => {
  // [[0]*3]*3: one outer list, three slots, three arrows to the same row
  const last = layoutMemory(MEM_GRID.spec, { width: 680 }).steps.at(-1);
  const outer = last.objects.find((o) => o.id === 'o'), row = last.objects.find((o) => o.id === 'r');
  assert.deepEqual(last.arrows.filter((a) => a.to === 'o:r').map((a) => a.from), ['of:o.0', 'of:o.1', 'of:o.2']);
  assert.ok(row.x > outer.x, 'the row is in the second column');
  const mid = row.y + row.h / 2, slots = outer.y + outer.h / 2;
  assert.ok(Math.abs(mid - slots) < 24, `the row (centre ${mid}) sits level with the slots (centre ${slots}), not at the top`);
});

test('a sequence with faults: a strip between messages for each place, on a lifeline or across a cut link', () => {
  const L = layoutSequence(FAULTS.spec, { width: 680 });
  const plain = layoutSequence({ ...FAULTS.spec, faults: undefined }, { width: 680 });
  assert.ok(L.height > plain.height, 'room is made for the fault marks');
  assert.deepEqual(L.faults.map((f) => f.id), FAULTS.spec.faults.points.map((p) => p.id));
  const byId = Object.fromEntries(L.faults.map((f) => [f.id, f]));
  const msg = (n) => L.messages[n - 1];
  // after message 4 and before message 5
  assert.ok(byId['a-before-send'].y > msg(4).y && byId['a-before-send'].y < msg(5).y);
  assert.ok(byId['q-before-store'].y > msg(1).y && byId['q-before-store'].y < msg(2).y);
  // a cut link spans its two lanes
  const cut = byId['ack-lost'];
  assert.ok(cut.x2 > cut.x1 && cut.x > cut.x1 && cut.x < cut.x2);
  assert.equal(plain.faults.length, 0);
});

test('layoutDiagram dispatches every kind and refuses an unknown one', () => {
  assert.equal(layoutDiagram({ kind: 'flow', spec: chain(2) }).kind, 'flow');
  assert.equal(layoutDiagram({ kind: 'image', spec: { width: 10, height: 5 } }).width, 10);
  assert.equal(layoutDiagram({ kind: 'traceback', spec: {} }).kind, 'traceback');
  assert.throws(() => layoutDiagram({ kind: 'doodle', spec: {} }), /unknown diagram kind/);
});

test('item 2: a chart annotation can name a data point; the app reads its value and shows "name: value"', () => {
  const spec = { type: 'line', x: { label: 'Load', unit: 'req/s', min: 0, max: 500 }, y: { label: 'Latency', unit: 'ms', min: 0, max: 200 },
    series: [{ label: 'p50', points: [[0, 10], [250, 20], [500, 40]] }, { label: 'p99', points: [[0, 30], [250, 90], [500, 180]] }] };
  const r = (a) => resolveAnnotation(spec, a);
  assert.deepEqual(r({ series: 'p99', x: 'end', label: 'p99 at peak' }), { x: 500, y: 180, label: 'p99 at peak: 180 ms', derived: true });
  assert.equal(r({ series: 0, x: 'start' }).label, '10 ms', 'no label: the value alone');
  assert.equal(r({ series: 'p50', x: 250 }).y, 20);
  assert.deepEqual(r({ x: 200, y: 10, label: 'here' }), { x: 200, y: 10, label: 'here', derived: false }, 'the old spot form is unchanged');
  assert.match(r({ x: 'end' }).error, /needs series \(the chart has 2\)/);
  assert.match(r({ series: 'p95', x: 'end' }).error, /names series "p95", which is not one of: p50, p99/);
  assert.match(r({ series: 'p99', x: 100 }).error, /has no data point at x = 100 in series p99/);
  assert.match(r({ series: 'p99', x: 100, y: 5 }).error, /both series and y/);
  const L = layoutChart({ ...spec, annotations: [{ series: 'p99', x: 'end', label: 'p99' }, { series: 'p50', x: 'end' }, { series: 'zz', x: 'end' }] }, { width: 640 });
  assert.equal(L.annotations.length, 2, 'an annotation that does not resolve is not drawn');
  assert.deepEqual(L.annotations.map((a) => a.label.lines.join(' ')), ['p99: 180 ms', '40 ms']);
  // a point sits on the line at its data value
  const p99 = L.series[1].points[2];
  assert.ok(Math.abs(L.annotations[0].x - p99.x) < 0.2 && Math.abs(L.annotations[0].y - p99.y) < 0.2);
  // bars: a category by name or number
  const bars = { type: 'bar', x: { label: 'k', categories: ['one', 'two', 'three'] }, y: { label: 's', unit: 'GB', min: 0, max: 10 }, series: [{ label: 'a', values: [2, 5, 9] }] };
  assert.equal(resolveAnnotation(bars, { x: 'two', label: 'mid' }).label, 'mid: 5 GB');
  assert.equal(resolveAnnotation(bars, { x: 'end' }).y, 9);
  assert.equal(resolveAnnotation(bars, { x: 1 }).y, 5);
});

test('a picture of few boxes with a pane to itself stands taller and larger; one of many boxes, and one in the words, stay as they were', async () => {
  const { layoutGraph, scaleIn, TALL } = await import('../../app/core/diagram-layout.js');
  const spec = { nodes: [{ id: 'a', type: 'client', label: 'Browser' }, { id: 'b', type: 'cdn', label: 'Edge site' }, { id: 'c', type: 'server', label: 'Origin' }], edges: [{ from: 'a', to: 'b', label: 'asks for a cover' }, { from: 'b', to: 'c', label: "fetches what's missing" }] };
  const room = { w: 712, h: 540 };
  const small = layoutGraph(spec, { kind: 'architecture' }), large = layoutGraph(spec, { kind: 'architecture', room });
  assert.ok(!small.tall && large.tall && scaleIn(large, room) > scaleIn(small, room) * 1.04);
  assert.ok(large.nodes[0].h > TALL.tile + TALL.top && large.width * scaleIn(large, room) <= room.w);
  const boxes = layoutBoxes(large);
  boxes.forEach((x, i) => boxes.slice(i + 1).forEach((y) => assert.ok(!boxesOverlap(x, y), `${x.name} and ${y.name}`)));
  assert.ok(!layoutGraph(chain(7), { room }).tall);
});

test('the words on two arrows never cover each other: the boxes stand further apart', () => {
  const spec = { direction: 'TB', nodes: [['b', 'Browser'], ['s', 'App servers'], ['n', 'Copies near viewers'], ['r', 'Records store: 1 KB each, hot ones in memory'], ['c', 'Clip store: 45 TB, only the last day']].map(([id, label]) => ({ id, label })),
    edges: [['b', 's', 'post, view: 4,950/s peak'], ['s', 'r', 'write or read one record'], ['s', 'c', 'new clips: 3.6 Gbps'], ['b', 'n', 'fetch clips: 115 Gbps'], ['n', 'c', 'fetch missing clips']].map(([from, to, label]) => ({ from, to, label })) };
  const words = layoutGraph(spec, { width: 460 }).edges.map((e) => e.label);
  for (const [i, a] of words.entries()) for (const b of words.slice(i + 1)) assert.ok(!boxesOverlap(a, b), `${a.lines} / ${b.lines}`);
});

test('a picture too tall for its pane is drawn closer together before anything of it is cut off', () => {
  const spec = { direction: 'TB', nodes: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ id, label: `Step ${id}` })), edges: ['ab', 'bc', 'cd', 'de', 'ef', 'fg'].map((e) => ({ from: e[0], to: e[1] })) };
  const usual = layoutGraph(spec, {});
  const room = { w: 700, h: usual.height - 60 };
  const snug = layoutGraph(spec, { room, width: 680 });
  assert.ok(snug.height <= room.h && snug.width <= room.w, `${snug.width}×${snug.height} in ${room.w}×${room.h}`);
  assert.equal(layoutGraph(spec, { room: { w: 700, h: 2000 }, width: 680 }).height, usual.height, 'with room enough nothing changes');
});

test('a sequence too wide for its pane takes the smaller type before it is shrunk', () => {
  const participants = ['Fan browser', 'Edge proxy', 'App server', 'Payment service', 'NAT gateway', 'Payment company'].map((label, i) => ({ id: `p${i}`, label, sub: '10.0.0.12' }));
  const spec = { participants, messages: [{ from: 'p0', to: 'p5', label: 'charge' }] };
  const L = layoutSequence(spec, { width: 680, room: { w: 700, h: 500 } });
  assert.equal(L.compact, true);
});

test('a bar\'s note stands over its own bar, clear of every bar and note; long category names wrap', () => {
  const spec = { type: 'bar', x: { label: 'ratio', categories: ['no cache at all', 'half the reads served from it', 'nine in ten', 'all but one in a hundred'] }, y: { label: 'queries', unit: 'q' },
    series: [{ label: 'never ask', values: [300, 300, 300, 300] }, { label: 'misses', values: [1700, 860, 170, 17] }],
    annotations: [0, 1, 2, 3].map((x) => ({ series: 'misses', x, label: `${[1700, 860, 170, 17][x]} q` })) };
  const L = layoutChart(spec, { width: 640 });
  const bars = L.series.flatMap((s) => s.bars);
  const boxes = L.annotations.map((a) => ({ x: a.label.bx, y: a.label.y, w: a.label.w, h: a.label.h }));
  assert.equal(boxes.length, 4);
  boxes.forEach((b, i) => {
    assert.ok(!bars.some((r) => boxesOverlap(b, r)), `note ${i} is over a bar`);
    assert.ok(!boxes.some((o, j) => j !== i && boxesOverlap(b, o)), `note ${i} is over a note`);
  });
  assert.ok(L.xTicks.some((t) => t.lines.length > 1), 'a long name takes two lines');
});

test('names at the ends of lines stand beside their own line, or the legend names the lines', () => {
  assert.deepEqual(endsApart([50, 100], 0, 200), [50, 100], 'apart already: each at its line');
  assert.deepEqual(endsApart([100, 104], 0, 200), [94, 110], 'close: spread about their middle');
  assert.equal(endsApart([100, 100, 100, 100], 0, 200), null, 'four that end together cannot');
  assert.equal(endsApart([200, 200], 0, 200), null, 'nor two on the floor of the drawing');
  const series = (ends) => ({ type: 'line', x: { label: 'm' }, y: { label: 'n' }, series: ends.map((e, i) => ({ label: `s${i}`, points: [[0, 100], [60, e]] })) });
  const named = layoutChart(series([80, 20]), { width: 640 });
  assert.equal(named.named, true);
  assert.ok(named.series.every((s) => Math.abs(s.end.y - s.last.y) <= 10));
  const piled = layoutChart(series([0, 0, 0, 0]), { width: 640 });
  assert.equal(piled.named, false);
  assert.ok(piled.series.every((s) => !s.end), 'no name at any end');
  assert.ok(piled.plot.w > named.plot.w, 'and the drawing has their room');
});
