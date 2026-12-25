// The chart a program draws of its own run. A given file of the lesson hands it over (AUTHORING.md, "A chart of the
// run"): sys.adhy_chart(spec), with the spec of a `chart` diagram plus its title and alt. The app's two Pythons send it
// with the end of a run that went to its end; this is what the page and tools/stock-check.mjs do with it. Pure.
import { resolveAnnotation } from './diagram-layout.js';
import { chartIssues } from './chart-parts.js';

// A given chart holds 24 points a line. A run may hand over far more: it is thinned before it is drawn (thin, below).
export const RUN_LIMITS = { chars: 200000, series: 4, points: 2000, annotations: 8, title: 60, alt: 400, categories: 12, drawn: 120 };
export const HOOK = 'adhy_chart';

// Does a given file of this cell or item draw? Then the desk keeps a place for the chart before it comes.
export const drawsCharts = (x) => Array.isArray(x?.given) && x.given.some((g) => typeof g?.code === 'string' && g.code.includes(HOOK));

const isText = (x, max) => typeof x === 'string' && x.trim() !== '' && x.length <= max;
const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const only = (x, keys, where) => { const k = Object.keys(x).find((n) => !keys.includes(n)); return k ? `${where} has an unknown key "${k}"` : null; };

function axisProblem(a, name) {
  if (!isObject(a) || !isText(a.label, 60)) return `${name} needs a label`;
  if (a.unit != null && !isText(a.unit, 24)) return `${name}.unit is a short text`;
  for (const k of ['min', 'max']) if (a[k] != null && !Number.isFinite(a[k])) return `${name}.${k} is a number`;
  if (a.categories != null && !(Array.isArray(a.categories) && a.categories.length >= 1 && a.categories.length <= RUN_LIMITS.categories && a.categories.every((c) => isText(c, 30)))) return `${name}.categories is 1 to ${RUN_LIMITS.categories} short names`;
  return only(a, ['label', 'unit', 'min', 'max', 'categories'], name);
}

function problemOf(c) {
  if (!isObject(c)) return 'the chart is a dict';
  const extra = only(c, ['type', 'title', 'alt', 'x', 'y', 'series', 'annotations', 'markers'], 'the chart');
  if (extra) return extra;
  if (!['line', 'area', 'bar'].includes(c.type)) return 'type is "line", "area" or "bar"';
  if (!isText(c.alt, RUN_LIMITS.alt)) return `alt is one or two sentences that say what the chart shows (at most ${RUN_LIMITS.alt} characters)`;
  if (c.title != null && !isText(c.title, RUN_LIMITS.title)) return `title is at most ${RUN_LIMITS.title} characters`;
  const axis = axisProblem(c.x, 'x') || axisProblem(c.y, 'y');
  if (axis) return axis;
  if (!c.y.unit) return 'the y axis has no unit: say what the numbers count';
  if (!c.x.categories && !c.x.unit) return 'the x axis has no unit';
  if (!Array.isArray(c.series) || !c.series.length || c.series.length > RUN_LIMITS.series) return `series is a list of 1 to ${RUN_LIMITS.series}`;
  for (const [i, s] of c.series.entries()) {
    const at = `series ${i + 1}`;
    if (!isObject(s) || !isText(s.label, 60)) return `${at} needs a label`;
    const bad = only(s, ['label', 'points', 'values'], at);
    if (bad) return bad;
    const data = s.points ?? s.values;
    if (!Array.isArray(data) || !data.length || (s.points && s.values)) return `${at} needs points or values`;
    if (data.length > RUN_LIMITS.points) return `${at} has ${data.length.toLocaleString('en-US')} points (at most ${RUN_LIMITS.points.toLocaleString('en-US')}): hand over one in every few, keeping the lowest and the highest of each stretch`;
    if (s.points ? !data.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) : !data.every(Number.isFinite)) return `${at} has a value that is not a number`;
    if (c.x.categories && s.values && s.values.length !== c.x.categories.length) return `${at} has ${s.values.length} values for ${c.x.categories.length} categories`;
    if (c.type === 'bar' && !(s.values && c.x.categories)) return `${at}: a bar chart takes values per category`;
  }
  if (new Set(c.series.map((s) => s.label)).size !== c.series.length) return 'two series have the same label';
  const marks = c.annotations ?? [];
  if (!Array.isArray(marks) || marks.length > RUN_LIMITS.annotations) return `annotations is a list of at most ${RUN_LIMITS.annotations}`;
  for (const [i, a] of marks.entries()) {
    const at = `annotation ${i + 1}`;
    if (!isObject(a)) return `${at} is a dict`;
    const bad = only(a, ['x', 'y', 'series', 'label'], at);
    if (bad) return bad;
    if (a.label != null && !isText(a.label, 80)) return `${at}: label is at most 80 characters`;
    const r = resolveAnnotation(c, a);
    if (r.error) return `${at} ${r.error}`;
    if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) return `${at} needs x and y, or series and x`;
    if (!r.derived && !a.label) return `${at} marks a spot and needs a label`;
  }
  if (c.markers != null) { const bad = chartIssues({ ...c, annotations: [] }, { points: RUN_LIMITS.points }).find((m) => m.startsWith('marker')); if (bad) return bad; }
  return null;
}

// What Python handed over (text) → { chart } ready to draw, or { problem }: one plain sentence for the author. A text
// that begins with "!" is Python's own word that the spec could not be written down.
export function readChart(text) {
  if (typeof text !== 'string') return { problem: 'no chart' };
  if (text.startsWith('!')) return { problem: `the chart could not be read: ${text.slice(1)}` };
  if (text.length > RUN_LIMITS.chars) return { problem: `the chart is ${text.length.toLocaleString('en-US')} characters (at most ${RUN_LIMITS.chars.toLocaleString('en-US')}): hand over fewer points` };
  let c;
  try { c = JSON.parse(text); } catch { return { problem: 'the chart could not be read' }; }
  const problem = problemOf(c);
  return problem ? { problem } : { chart: c };
}

export const pointsOf = (s) => s.points || (s.values || []).map((v, i) => [i, v]);

// At most about four points in each of `buckets` stretches of x: the first, the lowest, the highest and the last one.
// So a sharp drop or a spike that lasts one point stays, where it was.
export function thin(points, buckets = RUN_LIMITS.drawn) {
  if (points.length <= buckets * 2) return points;
  const lo = points[0][0];
  const wide = (points[points.length - 1][0] - lo) / buckets || 1;
  const out = [];
  for (let i = 0; i < points.length;) {
    const k = Math.min(buckets - 1, Math.floor((points[i][0] - lo) / wide));
    let j = i, min = i, max = i;
    for (; j < points.length && Math.min(buckets - 1, Math.floor((points[j][0] - lo) / wide)) === k; j++) {
      if (points[j][1] < points[min][1]) min = j;
      if (points[j][1] > points[max][1]) max = j;
    }
    for (const n of [...new Set([i, min, max, j - 1])].sort((a, b) => a - b)) out.push(points[n]);
    i = j;
  }
  return out;
}

// The chart as it is drawn: long lines thinned, and each mark given its spot from all the points, so that thinning
// never takes a marked point away from under its words.
export function drawn(chart) {
  return {
    ...chart,
    annotations: (chart.annotations || []).map((a) => { const r = resolveAnnotation(chart, a); return { x: r.x, y: r.y, label: r.label }; }),
    series: chart.series.map((s) => (s.points && s.points.length > RUN_LIMITS.drawn * 2 ? { label: s.label, points: thin(s.points) } : s)),
  };
}

const axesOf = (c) => JSON.stringify([c.type, c.x.label, c.x.unit, c.x.categories, c.y.label, c.y.unit]);
export const sameAxes = (a, b) => !!a && !!b && axesOf(a) === axesOf(b);
export const sameRun = (a, b) => !!a && !!b && JSON.stringify(a.series) === JSON.stringify(b.series);

// The last chart of each cell, and the one before it, while the app is open. run: anything that is one object per run.
const kept = new Map();
export function remember(key, run, chart) {
  const last = kept.get(key);
  if (last?.run === run) return last;
  const entry = { run, chart, before: sameAxes(last?.chart, chart) ? last.chart : null };
  kept.set(key, entry);
  return entry;
}
export const lastChart = (key) => kept.get(key)?.chart || null;
