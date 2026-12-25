// The chart of a lesson (kind "chart" of a diagram): pure geometry and the words about it. app/core/diagram-layout.js hands
// layoutChart its specs, app/core/diagram.js asks chartIssues and chartWords, app/views/chart-marks.js draws what comes out.
//
// Beside line, area and bar, a bar or line may carry: markers (a limit, a dashed line with its name), stacked bars with a
// whole (total, rest), a log scale (scale: "log", times said in the unit that suits each), bars lying down (lying) and a
// series of how it was before (before: true, pale, beside today's).
import { wrapText, approxMeasure } from './diagram-layout.js';

const r1 = (x) => Math.round(x * 10) / 10;
const pt = (x, y) => ({ x, y });
const hit = (a, b, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

// the letters of a chart (app/css/charts.css says the same sizes)
const NAME = { size: 12, mono: true };                 // tick and category names
const VAL = { size: 13, weight: 600 };               // the number on a bar
const NOTE = { size: 12, weight: 500 };                // a marked point, a line's name, a limit's name
const LINE = 15;

export const MARKERS = 4;

// ── numbers ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function niceTicks(lo, hi, want = 5) {
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / Math.max(1, want);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) || 10 * p;
  const start = Math.floor(lo / step + 1e-9) * step, end = Math.ceil(hi / step - 1e-9) * step;
  const out = [];
  for (let v = start; v <= end + step * 1e-6; v += step) out.push(+v.toFixed(10));
  return out;
}
export const fmtNum = (v) => {
  const a = Math.abs(v);
  if (a >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${+(v / 1e3).toFixed(1)}K`;
  return Number.isInteger(v) ? v.toLocaleString('en-US') : String(+v.toFixed(3));
};
// The number on a bar is the lesson's own figure, not a rounding of it.
const exact = (v) => (Math.abs(v) < 1e6 ? v.toLocaleString('en-US', { maximumFractionDigits: 3 }) : fmtNum(v));

const NS = { ns: 1, 'µs': 1e3, us: 1e3, ms: 1e6, s: 1e9 };
// A time on a log scale is said in the unit that suits it: 150 µs, 0.5 ms, 20 ms.
function timeSay(v, unit) {
  const ns = v * NS[unit];
  const [name, per] = [['s', 1e9], ['ms', 1e6], ['µs', 1e3]].find(([, p]) => ns >= p / 2) || ['ns', 1];
  return `${+(ns / per).toPrecision(3)} ${name}`;
}
export const isLog = (spec) => spec?.scale === 'log';
const timed = (spec) => isLog(spec) && Object.hasOwn(NS, spec.y?.unit || '');
// How a value of this chart is written at a mark (short: the unit is in the axis title, but for % and times).
export const saying = (spec) => (v) => (timed(spec) ? timeSay(v, spec.y.unit) : `${exact(v)}${spec.y?.unit === '%' ? '%' : ''}`);
const tickSay = (spec, top = 0) => (v) => (timed(spec) ? timeSay(v, spec.y.unit) : top >= 1e4 && Math.abs(v) >= 1e3 && Math.abs(v) < 1e6 ? `${+(v / 1e3).toFixed(1)}K` : fmtNum(v));

// ── a marked point ──────────────────────────────────────────────────────────────────────────────────────────────────
// A chart annotation marks a point. Written with `x` and `y` it marks that spot with its `label`. Written with `series` (a series'
// label, or its number from 0) and `x` (a data x, "start", "end", or a category name or number) and no `y`, it names a data point:
// the app reads the y from the series and the label shows the name and the value ("p99: 120 ms", or just the value when there is
// no label). Returns { x (a chart x: the category number for a category axis), y, label, derived } or { error }.
export function resolveAnnotation(spec, a) {
  if (!a) return { error: 'is empty' };
  if (a.y != null) return a.series != null ? { error: 'gives both series and y: leave y out to mark a data point, or leave series out to mark a spot' } : { x: a.x, y: a.y, label: a.label, derived: false };
  const series = spec.series || [];
  if (a.series == null && series.length !== 1) return { error: `needs series (the chart has ${series.length}): the one whose point it marks` };
  const se = a.series == null ? series[0] : typeof a.series === 'number' ? series[a.series] : series.find((q) => q.label === a.series);
  if (!se) return { error: `names series ${JSON.stringify(a.series)}, which is not one of: ${series.map((q) => q.label).join(', ')}` };
  const raw = se.points || (se.values || []).map((v, i) => [i, v]);
  if (!raw.length) return { error: `series ${se.label} has no data` };
  const cats = spec.x?.categories;
  let at;
  if (a.x === 'end') at = raw[raw.length - 1];
  else if (a.x === 'start') at = raw[0];
  else if (cats && typeof a.x === 'string') { const i = cats.map(String).indexOf(a.x); at = i < 0 ? undefined : raw.find((q) => q[0] === i); }
  else at = raw.find((q) => Math.abs(q[0] - Number(a.x)) < 1e-9);
  if (!at) return { error: `has no data point at x = ${JSON.stringify(a.x)} in series ${se.label}: use "start", "end"${cats ? ', a category name' : ', or an x value the series has'}` };
  const u = spec.y?.unit ? ` ${spec.y.unit}` : '';
  const value = timed(spec) ? timeSay(at[1], spec.y.unit) : `${fmtNum(at[1])}${u}`;
  return { x: at[0], y: at[1], label: a.label ? `${a.label}: ${value}` : value, derived: true };
}

// ── names kept apart ────────────────────────────────────────────────────────────────────────────────────────────────
// Names of height h at wished centres y stand between `top` and `bottom` without touching, each as near its wish as the
// others allow. Returns the centres in the order given.
export function spread(items, top, bottom) {
  const order = items.map((it, i) => ({ ...it, i })).sort((a, b) => a.y - b.y);
  const off = [0];
  for (let k = 1; k < order.length; k++) off[k] = off[k - 1] + (order[k - 1].h + order[k].h) / 2;
  const groups = [];
  order.forEach((it, k) => {
    groups.push({ from: k, n: 1, sum: it.y - off[k] });
    // a group that would run into the one before it joins it: its place is the mean of what each would like
    for (;;) {
      const b = groups.at(-1), a = groups.at(-2);
      if (!a || a.sum / a.n <= b.sum / b.n) break;
      groups.splice(-2, 2, { from: a.from, n: a.n + b.n, sum: a.sum + b.sum });
    }
  });
  const out = [];
  const last = order.length - 1;
  for (const g of groups) for (let k = g.from; k < g.from + g.n; k++) out[order[k].i] = Math.max(top + off[k], Math.min(bottom - (off[last] - off[k]), g.sum / g.n + off[k]));
  return out;
}
// Where names 16 apart can stand, each as near its own line's end as the others allow; null when one of them would have to
// leave its line by more than END_OFF.
const END_GAP = 16, END_OFF = 10;
export function endsApart(ys, top, bottom) {
  const out = spread(ys.map((y) => ({ y, h: END_GAP })), top, bottom);
  return out.every((y, i) => Math.abs(y - ys[i]) <= END_OFF) ? out : null;
}

// ── the parts of a spec ─────────────────────────────────────────────────────────────────────────────────────────────
const valuesOf = (s) => s.points || (s.values || []).map((v, i) => [i, v]);
const isBefore = (s) => !!s.before;
// Each pale series with the one it was before: the first before with the first other, and so on.
function pairs(series) {
  const now = series.filter((s) => !isBefore(s)), was = series.filter(isBefore);
  return new Map(was.map((w, i) => [w, now[i]]));
}
const sumAt = (series, i) => series.reduce((n, s) => n + (s.values?.[i] ?? 0), 0);
// How many bars stand in the drawing (few of them are drawn larger: app/views/diagram.js).
export function chartZoom(spec) {
  if (spec?.type !== 'bar') return 1;
  const n = (spec.x?.categories?.length || 0) * (spec.stacked ? 1 : spec.series?.length || 1);
  return n <= 6 ? 1.3 : n <= 9 ? 1.12 : 1;
}

// ── what is wrong with a spec, in sentences ─────────────────────────────────────────────────────────────────────────
export function chartIssues(spec, { points = 100, series: most = 4, annotations = 8 } = {}) {
  const out = [];
  const bad = (m) => out.push(m);
  const series = spec.series || [];
  const type = spec.type;
  const cats = spec.x?.categories;
  if (!spec.y?.unit) bad('the y axis has no unit: say what the numbers count (ms, requests/s, GB, %)');
  if (!cats && !spec.x?.unit) bad('the x axis has no unit');
  if (!series.length) bad('no data series');
  if (series.length > most) bad(`${series.length} series (at most ${most})`);
  series.forEach((se, i) => {
    const pts = valuesOf(se);
    if (!pts.length) bad(`series ${i + 1} has no data`);
    if (pts.length > points) bad(`series ${i + 1} has ${pts.length} points (at most ${points}: small data only)`);
    if (pts.some((p) => !Array.isArray(p) || !p.every(Number.isFinite))) bad(`series ${i + 1} has a value that is not a number`);
    if (cats && se.values && se.values.length !== cats.length) bad(`series ${i + 1} has ${se.values.length} values for ${cats.length} categories`);
    if (type === 'bar' && !se.values) bad(`series ${i + 1}: a bar chart takes values per category`);
  });
  for (const k of ['stacked', 'lying', 'total', 'rest']) if (spec[k] != null && type !== 'bar') bad(`${k} is only for a bar chart`);
  if (series.some(isBefore) && type !== 'bar') bad('before is only for a bar chart');
  if (series.some(isBefore)) {
    const now = series.filter((s) => !isBefore(s)).length;
    if (!now) bad('every series is before: give today\'s series too');
    else if (series.filter(isBefore).length > now) bad('more before series than series of today: each before needs one to be before');
    if (spec.stacked) bad('stacked bars cannot have a before series');
  }
  if (spec.stacked) {
    if (series.some((s) => (s.values || []).some((v) => v < 0))) bad('stacked bars cannot have values below 0');
    if ((spec.annotations || []).length) bad('stacked bars take no annotations: each part already carries its number');
    if (spec.total != null && cats?.some((_, i) => sumAt(series, i) > spec.total + 1e-9)) bad(`total ${spec.total} is less than the parts add to`);
  } else if (spec.total != null || spec.rest != null) bad('total and rest are for stacked bars: set stacked: true');
  if (spec.rest != null && spec.total == null) bad('rest names what is left of the total: give total');
  if (isLog(spec)) {
    if (series.some((s) => valuesOf(s).some((p) => !(p?.[1] > 0))) || (spec.markers || []).some((m) => m.y != null && !(m.y > 0))) bad('a log scale takes only values above 0');
    if (spec.y?.min != null && !(spec.y.min > 0)) bad('a log scale needs y.min above 0');
    if (spec.stacked) bad('stacked bars cannot be on a log scale: the parts would not add up to the eye');
  }
  const markers = spec.markers;
  if (markers != null) {
    if (!Array.isArray(markers) || !markers.length || markers.length > MARKERS) bad(`markers is a list of 1 to ${MARKERS} lines`);
    else markers.forEach((m, i) => {
      const at = `marker ${i + 1}`;
      if (!String(m?.label ?? '').trim()) bad(`${at} needs a label: say what the line is`);
      if ((m?.x == null) === (m?.y == null)) { bad(`${at} gives one of y (a level) or x (a moment)`); return; }
      if (!Number.isFinite(m.x ?? m.y)) bad(`${at} is not a number`);
      if (m.x != null && (type === 'bar' || cats)) bad(`${at}: x is only for a line chart with a number axis`);
      if (m.y != null && ((spec.y?.max != null && m.y > spec.y.max) || (spec.y?.min != null && m.y < spec.y.min))) bad(`${at} at ${m.y} is outside the y axis`);
      if (m.x != null && ((spec.x?.max != null && m.x > spec.x.max) || (spec.x?.min != null && m.x < spec.x.min))) bad(`${at} at ${m.x} is outside the x axis`);
    });
  }
  if ((spec.annotations || []).length > annotations) bad(`${spec.annotations.length} annotations (at most ${annotations})`);
  (spec.annotations || []).forEach((a, i) => {
    const r = resolveAnnotation(spec, a);
    if (r.error) bad(`annotation ${i + 1} ${r.error}`);
    else if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) bad(`annotation ${i + 1} needs x and y (a spot), or series and x (a data point)`);
    else if (!r.derived && !String(a.label ?? '').trim()) bad(`annotation ${i + 1} marks a spot and needs a label`);
    if (a?.opens != null && a.opens !== 'answered') bad(`annotation ${i + 1}: opens is "answered"`);
    if (a?.opens != null && !(type === 'bar' && r.derived)) bad(`annotation ${i + 1}: only a marked bar can wait (opens)`);
  });
  return out;
}

// The words a chart may show, for the limit on their length and for terms of later lessons.
export function chartLabels(spec) {
  const out = [];
  (spec.markers || []).forEach((m, i) => out.push([`marker ${i + 1}`, m.label]));
  if (spec.rest != null) out.push(['rest', spec.rest]);
  return out;
}

// The chart in sentences (In words, the tutor). shut: the bars that still wait for an answer are not told.
export function chartWords(spec, shut = false) {
  const u = (a) => (a?.unit ? ` ${a.unit}` : '');
  const cats = spec.x?.categories;
  const asleep = new Set(shut ? waiting(spec).map((w) => `${w.series}:${w.x}`) : []);
  const lines = [];
  (spec.series || []).forEach((se, k) => {
    const pts = valuesOf(se).map(([x, y], i) => `${cats ? cats[i] ?? i : x}${u(spec.x)} → ${asleep.has(`${k}:${x}`) ? 'after your answer' : `${y}${u(spec.y)}`}`);
    lines.push(`${se.label}${isBefore(se) ? ' (before)' : ''}: ${pts.join(', ')}`);
  });
  if (spec.total != null) (cats || []).forEach((c, i) => lines.push(`${c}: ${exact(spec.total)}${u(spec.y)} in all${spec.rest ? `, ${exact(+(spec.total - sumAt(spec.series, i)).toFixed(6))}${u(spec.y)} of it: ${spec.rest}` : ''}`));
  (spec.markers || []).forEach((m) => lines.push(`Line: ${m.label} (${m.y != null ? `${m.y}${u(spec.y)}` : `${m.x}${u(spec.x)}`})`));
  (spec.annotations || []).forEach((a) => {
    const r = resolveAnnotation(spec, a);
    if (!r.error && !(shut && a.opens)) lines.push(`Marked: ${r.label} (${r.x}${u(spec.x)}, ${r.y}${u(spec.y)})`);
  });
  return lines;
}
// The marked bars that wait for the screen's answer (annotations with opens: "answered").
export function waiting(spec) {
  return (spec.annotations || []).filter((a) => a.opens === 'answered').map((a) => {
    const r = resolveAnnotation(spec, a);
    const k = a.series == null ? 0 : typeof a.series === 'number' ? a.series : (spec.series || []).findIndex((s) => s.label === a.series);
    return { series: k, x: r.x };
  });
}

// ── layout ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const widest = (lines, font, measure) => Math.max(0, ...lines.map((l) => measure(l, font)));
const domain = (spec, extra) => {
  const all = extra.filter(Number.isFinite);
  if (isLog(spec)) {
    const lo = spec.y?.min ?? 10 ** Math.floor(Math.log10(Math.min(...all)) - 1e-9);
    const hi = spec.y?.max ?? 10 ** Math.ceil(Math.log10(Math.max(...all)) + 1e-9);
    const ticks = [];
    for (let e = Math.ceil(Math.log10(lo) - 1e-9); e <= Math.floor(Math.log10(hi) + 1e-9); e++) ticks.push(10 ** e);
    const a = Math.log10(lo), b = Math.log10(Math.max(hi, lo * 10));
    return { lo, hi, ticks, at: (v) => (Math.log10(Math.max(v, lo)) - a) / (b - a) };
  }
  const lo = spec.y?.min ?? Math.min(0, ...all), hi = spec.y?.max ?? Math.max(...all, lo + 1);
  return { lo, hi, ticks: null, at: null };
};
// The value axis of a drawing: ticks and where a value stands (0 at its foot, 1 at its head).
function valueAxis(spec, values, want) {
  const d = domain(spec, values);
  if (d.at) return { ...d, y0: d.lo, y1: d.hi };
  const ticks = niceTicks(d.lo, d.hi, want);
  const y0 = spec.y?.min ?? ticks[0], y1 = spec.y?.max ?? ticks[ticks.length - 1];
  return { lo: d.lo, hi: d.hi, y0, y1, ticks: ticks.filter((t) => t >= y0 - 1e-9 && t <= y1 + 1e-9), at: (v) => (v - y0) / (y1 - y0 || 1) };
}
const unitOf = (a) => (a?.unit ? ` (${a.unit})` : '');
const valueTitle = (spec) => (isLog(spec) ? `${spec.y?.label || ''}, log scale` : `${spec.y?.label || ''}${unitOf(spec.y)}`);
// Every `every`th tick, so that their names do not run together along `room` px.
function thinTicks(ticks, say, room, measure) {
  for (let every = 1; ; every++) {
    const kept = ticks.filter((_, i) => i % every === 0);
    if (kept.length < 3 || kept.every((t) => measure(say(t), NAME) + 8 <= room / Math.max(1, kept.length - 1))) return kept;
  }
}

// height: the drawing's height, when it is not to follow the width. ghost: series of an earlier run, drawn faint behind;
// the axes hold them too, so the two are read on one scale.
export function layoutChart(spec, opts = {}) {
  if ((spec.type || 'line') !== 'bar') return layoutLines(spec, opts);
  return layoutBars(spec, opts);
}

// ── lines and areas ─────────────────────────────────────────────────────────────────────────────────────────────────
function layoutLines(spec, { measure = approxMeasure, width = 680, height = 0, ghost = [], named = true } = {}) {
  const type = spec.type || 'line';
  const series = spec.series || [];
  const cats = spec.x?.categories;
  const markers = spec.markers || [];
  const W = Math.max(280, width);
  const narrow = W < 480;
  const H = height || Math.round(narrow ? Math.max(240, W * 0.78) : Math.max(220, Math.min(330, W * 0.56)));
  const pts = [...series, ...ghost].flatMap(valuesOf);
  const V = valueAxis(spec, [...pts.map((p) => p[1]), ...markers.filter((m) => m.y != null).map((m) => m.y)], H < 170 ? 3 : H < 260 ? 4 : 5);
  let xT, x0, x1;
  if (cats) { x0 = -0.5; x1 = cats.length - 0.5; xT = cats.map((c, i) => [i, String(c)]); }
  else {
    const xs = [...pts.map((p) => p[0]), ...markers.filter((m) => m.x != null).map((m) => m.x)].filter(Number.isFinite);
    const lo = spec.x?.min ?? Math.min(...xs), hi = spec.x?.max ?? Math.max(...xs);
    const ticks = niceTicks(lo, hi, W < 420 ? 4 : 6);
    x0 = spec.x?.min ?? ticks[0]; x1 = spec.x?.max ?? ticks[ticks.length - 1];
    xT = ticks.filter((t) => t >= x0 - 1e-9 && t <= x1 + 1e-9).map((t) => [t, fmtNum(t)]);
  }
  const say = tickSay(spec, V.y1);
  const yTicks = V.ticks;
  const tickW = Math.max(...yTicks.map((t) => measure(say(t), NAME)));
  const multi = named && series.length > 1 && !narrow; // on a phone the legend alone names the lines
  const levels = markers.filter((m) => m.y != null).map((m) => ({ m, lines: wrapText(m.label, Math.max(96, Math.min(150, W * 0.22)), NOTE, measure, 3) }));
  const endW = multi ? Math.max(...series.map((s) => measure(s.label, NOTE))) + 16 : 0;
  const markW = levels.length ? Math.max(...levels.map((l) => widest(l.lines, NOTE, measure))) + 14 : 0;
  const moments = markers.filter((m) => m.x != null);
  const plot = { x: Math.ceil(tickW + 14), y: 34 + (moments.length ? 20 : 0), w: 0, h: 0 };
  // the last number under the axis is centred on its mark: it needs half its width to the right
  const lastW = !cats && xT.length ? measure(xT[xT.length - 1][1], NAME) / 2 + 4 : 0;
  plot.w = W - plot.x - Math.max(14, lastW, endW, markW);
  // a category's name keeps to its own place under the axis: it takes a second or third line before it runs into the next
  const names = cats ? xT.map(([, l]) => wrapText(l, plot.w / cats.length - 8, NAME, measure, 3)) : null;
  const under = names ? (Math.max(...names.map((n) => n.length)) - 1) * LINE : 0;
  plot.h = H - plot.y - 46; // (the chart grows by the extra lines: its drawing keeps its height)
  const sx = (v) => plot.x + ((v - x0) / (x1 - x0 || 1)) * plot.w;
  const sy = (v) => plot.y + plot.h - V.at(v) * plot.h;
  const foot = isLog(spec) ? V.y0 : Math.max(V.y0, 0);
  const sOut = series.map((s, k) => {
    const raw = valuesOf(s);
    const p = raw.map(([x, y]) => pt(r1(sx(x)), r1(sy(y))));
    const out = { key: `s:${k}`, k, label: s.label, points: p, data: raw, d: p.map((q, i) => `${i ? 'L' : 'M'}${q.x},${q.y}`).join('') };
    if (type === 'area') out.area = `${out.d}L${p[p.length - 1].x},${r1(sy(foot))}L${p[0].x},${r1(sy(foot))}Z`;
    // (a line that runs to the edge has its name just over its end, not on it)
    const room = W - measure(s.label, NOTE) - 2;
    if (multi) out.end = { x: Math.min(p[p.length - 1].x + 8, room), y: p[p.length - 1].y - (p[p.length - 1].x + 8 > room ? 11 : 0) };
    out.last = p[p.length - 1];
    return out;
  });
  const ghosts = ghost.map((s) => {
    const k = Math.max(0, series.findIndex((q) => q.label === s.label));
    return { k, d: valuesOf(s).map(([x, y], i) => `${i ? 'L' : 'M'}${r1(sx(x))},${r1(sy(y))}`).join('') };
  });
  // The names right of the drawing (lines' ends, levels) stand clear of each other; a line's name also beside its own end,
  // or there are none: then the legend names the lines, and the drawing has their room.
  const right = [...(multi ? sOut.map((s) => ({ y: s.end.y, h: END_GAP, s })) : []), ...levels.map((l) => ({ y: sy(l.m.y), h: l.lines.length * LINE + 1, l }))];
  const places = spread(right, plot.y - 4, plot.y + plot.h + 8);
  if (multi && right.some((it, i) => it.s && Math.abs(places[i] - it.y) > END_OFF)) return layoutLines(spec, { measure, width, height, ghost, named: false });
  right.forEach((it, i) => { if (it.s) it.s.end.y = r1(places[i]); else it.l.y = places[i]; });
  const marks = [
    ...levels.map((l) => {
      const y = r1(sy(l.m.y)), h = l.lines.length * LINE, w = widest(l.lines, NOTE, measure);
      return { line: { x1: plot.x, x2: plot.x + plot.w, y1: y, y2: y }, label: { x: plot.x + plot.w + 8, y: r1(l.y - h / 2), lines: l.lines, anchor: 'start', w, h } };
    }),
    ...momentMarks(moments, sx, plot, W, measure),
  ];
  // annotation labels: the first of eight spots around the point that stays inside the plot and off every line,
  // bar, end label and earlier annotation
  const segs = [...sOut.flatMap((x) => x.points.slice(1).map((q, i) => [x.points[i], q])), ...marks.map((m) => [pt(m.line.x1, m.line.y1), pt(m.line.x2, m.line.y2)])];
  const taken = [...sOut.filter((x) => x.end).map((x) => ({ x: x.end.x - 2, y: x.end.y - 9, w: measure(x.label, NOTE) + 4, h: 18 })),
    ...marks.map((m) => ({ x: m.label.anchor === 'middle' ? m.label.x - m.label.w / 2 : m.label.x, y: m.label.y, w: m.label.w, h: m.label.h })),
    { x: 0, y: 0, w: measure(`${spec.y?.label || ''} (${spec.y?.unit || ''})`, NOTE) + 12, h: 22 }];
  const hits = (b) => segs.reduce((n, [p0, p1]) => { for (let k = 0; k <= 24; k++) { const t = k / 24; const X = p0.x + (p1.x - p0.x) * t, Y = p0.y + (p1.y - p0.y) * t; if (X > b.x - 3 && X < b.x + b.w + 3 && Y > b.y - 3 && Y < b.y + b.h + 3) n++; } return n; }, 0);
  const ann = (spec.annotations || []).map((a0, i) => {
    const r = resolveAnnotation(spec, a0);
    if (r.error) return null; // the gate refuses it; the page never draws it
    return spotLabel({ ...a0, x: r.x, y: r.y, label: r.label ?? '' }, i, { sx, sy, plot, W, measure, taken, hits });
  }).filter(Boolean);
  return {
    kind: 'chart', type, width: W, height: H + under, plot,
    xTicks: xT.map(([v, l], i) => ({ x: r1(sx(v)), label: l, lines: names ? names[i] : [l] })), yTicks: yTicks.map((v) => ({ y: r1(sy(v)), label: say(v) })),
    xTitle: `${spec.x?.label || ''}${unitOf(spec.x)}`, yTitle: valueTitle(spec),
    series: sOut, ghosts, annotations: ann, marks, values: [], baseline: r1(sy(foot)), named: multi,
  };
}
// A moment (a line down the drawing) has its name over its head; two names that would meet stand one under the other.
function momentMarks(moments, sx, plot, W, measure) {
  const placed = [];
  return moments.map((m) => {
    const x = r1(sx(m.x));
    const w = measure(m.label, NOTE);
    let box = { x: Math.max(2, Math.min(W - w - 2, x - w / 2)), y: plot.y - 19, w, h: LINE };
    while (placed.some((p) => hit(p, box, 6))) box = { ...box, y: box.y - LINE };
    placed.push(box);
    return { line: { x1: x, x2: x, y1: box.y + LINE + 1, y2: plot.y + plot.h }, label: { x: r1(box.x + w / 2), y: r1(box.y), lines: [m.label], anchor: 'middle', w, h: LINE } };
  });
}
function spotLabel(a, i, { sx, sy, plot, W, measure, taken, hits }) {
  const ax = sx(a.x), ay = sy(a.y);
  const lines = wrapText(a.label, Math.min(170, Math.max(110, plot.w * 0.45)), NOTE, measure, 3);
  const lw = widest(lines, NOTE, measure) + (a.step ? 22 : 0);
  const lh = lines.length * LINE;
  const spots = [[1, -1], [-1, -1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [0, 1]].map(([h, v]) => {
    const x = h > 0 ? ax + 10 : h < 0 ? ax - 10 - lw : ax - lw / 2;
    const y = v < 0 ? ay - 12 - lh : v > 0 ? ay + 12 : ay - lh / 2;
    return { x, y, w: lw, h: lh, anchor: h > 0 ? 'start' : h < 0 ? 'end' : 'middle', tx: h > 0 ? ax + 10 + (a.step ? 22 : 0) : h < 0 ? ax - 10 : ax };
  });
  const inside = (b) => b.x >= plot.x - 4 && b.x + b.w <= W - 4 && b.y >= 4 && b.y + b.h <= plot.y + plot.h - 2;
  const free = (b) => !taken.some((t) => hit(t, b, 8)); // (8: the page's letters may run wider than the measure here)
  const pick = spots.find((b) => inside(b) && !hits(b) && free(b))
    || spots.filter((b) => inside(b) && free(b)).sort((a, b) => hits(a) - hits(b))[0] || spots.find(inside) || spots[0];
  taken.push(pick);
  return { key: `a:${i}`, i, step: a.step, x: r1(ax), y: r1(ay), label: { x: r1(pick.tx), y: r1(pick.y), anchor: pick.anchor, lines, w: lw, h: lh, bx: r1(pick.x) } };
}

// ── bars ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The bars of one category, in the order they stand: a pale one just before its partner of today; stacked, one bar in parts.
function seats(spec) {
  const series = spec.series || [];
  const was = pairs(series);
  const k = new Map(series.filter((s) => !isBefore(s)).map((s, i) => [s, i]));
  const order = [];
  for (const s of series.filter((x) => !isBefore(x))) {
    for (const [w, now] of was) if (now === s) order.push({ s: w, k: k.get(s), before: true, of: s });
    order.push({ s, k: k.get(s), before: false });
  }
  return order;
}
const STUB = 36; // a bar that waits shows no height: a short empty place with a question mark

function layoutBars(spec, { measure = approxMeasure, width = 680, height = 0, ghost = [], awake = true } = {}) {
  const series = spec.series || [];
  const cats = spec.x?.categories || [];
  const markers = (spec.markers || []).filter((m) => m.y != null);
  const W = Math.max(280, width);
  const narrow = W < 480;
  const stacked = !!spec.stacked;
  const lying = !!spec.lying;
  const order = seats(spec);
  const n = stacked ? 1 : order.length;
  const total = spec.total;
  const tops = cats.map((_, i) => (stacked ? Math.max(sumAt(series, i), total ?? 0) : 0));
  const ys = [...[...series, ...ghost].flatMap(valuesOf).map((p) => p[1]), ...markers.map((m) => m.y), ...tops];
  const say = saying(spec);
  const marked = new Map(); // "series:category" → its annotation
  const spots = [];
  (spec.annotations || []).forEach((a0, i) => {
    const r = resolveAnnotation(spec, a0);
    if (r.error) return;
    const k = a0.series == null ? 0 : typeof a0.series === 'number' ? a0.series : series.findIndex((q) => q.label === a0.series);
    const a = { ...a0, x: r.x, y: r.y, label: r.label ?? '', i };
    // a spot written at the top of a bar is a note on that bar: it stands for the bar's number
    const on_ = r.derived ? k : series.findIndex((q, j) => q.values?.[r.x] === r.y && !marked.has(`${j}:${r.x}`));
    if (on_ >= 0 && valuesOf(series[on_] || {}).some((d) => d[0] === r.x)) marked.set(`${on_}:${r.x}`, a); else spots.push(a);
  });
  const G = { spec, series, cats, markers, order, n, W, narrow, stacked, lying, total, say, marked, spots, measure, ghost, height, ys, awake, tickSay: tickSay(spec, Math.max(...ys)) };
  return lying ? lyingBars(G) : uprightBars(G);
}

// what a bar says at its end, and the note of a pale bar
function words(G, seat, i, v) {
  if (!seat.before) return G.say(v);
  const now = seat.of.values?.[i];
  return now === v ? '' : `was ${G.say(v)}`;
}
// the parts of a stacked category, foot first, the empty rest last
function parts(G, i) {
  let from = 0;
  const out = G.series.map((s, k) => { const v = s.values[i]; const p = { k, v, from, to: from + v }; from += v; return p; });
  if (G.total != null && G.total > from + 1e-9) out.push({ k: -1, v: +(G.total - from).toFixed(6), from, to: G.total, rest: true });
  return out;
}
const barKey = (k, i) => `${k}:${i}`;

function uprightBars(G) {
  const { spec, series, cats, order, n, W, measure, say, marked, stacked, markers, awake } = G;
  const H = G.height || Math.round(G.narrow ? Math.max(240, W * 0.78) : Math.max(220, Math.min(330, W * 0.56)));
  const V = valueAxis(spec, G.ys, H < 170 ? 3 : H < 260 ? 4 : 5);
  const tickW = Math.max(...V.ticks.map((t) => measure(G.tickSay(t), NAME)));
  const levels = markers.map((m) => ({ m, lines: wrapText(m.label, Math.max(84, Math.min(132, W * 0.2)), NOTE, measure, 4) }));
  const markW = levels.length ? Math.max(...levels.map((l) => widest(l.lines, NOTE, measure))) + 14 : 0;
  const plot = { x: Math.ceil(tickW + 14), y: 42, w: 0, h: 0 };
  plot.w = W - plot.x - Math.max(14, markW);
  const names = cats.map((l) => wrapText(String(l), plot.w / cats.length - 8, NAME, measure, 3));
  const under = (Math.max(1, ...names.map((x) => x.length)) - 1) * LINE;
  plot.h = H - plot.y - 46;
  const sy = (v) => plot.y + plot.h - Math.max(0, Math.min(1, V.at(v))) * plot.h;
  const foot = isLog(spec) ? V.y0 : Math.max(V.y0, Math.min(0, V.y1));
  const band = plot.w / Math.max(1, cats.length);
  const bars = cats.length * n;
  const most = bars <= 2 ? 112 : bars <= 4 ? 100 : bars <= 6 ? 76 : bars <= 12 ? 52 : 34;
  const gap = 2;
  const bw = Math.max(3, Math.min(most, (band * 0.76) / n - gap));
  const xAt = (i, at) => plot.x + band * (i + 0.5) - (n * bw + (n - 1) * gap) / 2 + at * (bw + gap);
  const sOut = series.map((s, k) => ({ key: `s:${k}`, k, label: s.label, data: valuesOf(s), bars: [], points: [] }));
  const values = [], leaders = [], rests = [];
  const boxes = []; // what stands: bars, names on the right, lines
  if (stacked) {
    for (let i = 0; i < cats.length; i++) {
      const x = xAt(i, 0);
      const outs = [];
      for (const p of parts(G, i)) {
        const y = sy(p.to), h = Math.max(0, sy(p.from) - y);
        const bar = { x: r1(x), y: r1(y), w: r1(bw), h: r1(Math.max(1, h)), v: p.v, xi: i };
        if (p.rest) rests.push(bar); else sOut[p.k].bars.push(bar);
        const text = say(p.v);
        const tw = measure(text, VAL);
        if (h >= 17 && bw >= tw + 8) values.push({ text, x: r1(x + bw / 2), y: r1(y + h / 2 + 4.5), anchor: 'middle', in: true, box: { x: x + bw / 2 - tw / 2, y: y + h / 2 - 8, w: tw, h: 16 } });
        else if (p.v > 0) outs.push({ y: y + h / 2, h: 16, text, tw });
      }
      spread(outs, plot.y, plot.y + plot.h - 6).forEach((ly, j) => {
        const o = outs[j];
        leaders.push({ x: r1(x + bw), y: r1(o.y), x2: r1(x + bw + 8), y2: r1(ly) });
        values.push({ text: o.text, x: r1(x + bw + 10), y: r1(ly + 4.5), anchor: 'start', box: { x: x + bw + 10, y: ly - 8, w: o.tw, h: 16 } });
      });
      const top = Math.max(sumAt(series, i), G.total ?? 0);
      const text = G.total != null ? `of ${say(G.total)}` : say(top);
      const tw = measure(text, VAL), y = sy(top) - 8;
      values.push({ text, x: r1(x + bw / 2), y: r1(y), anchor: 'middle', soft: true, box: { x: x + bw / 2 - tw / 2, y: y - 11, w: tw, h: 14 } });
    }
  } else {
    cats.forEach((_, i) => order.forEach((seat, at) => {
      const k = series.indexOf(seat.s);
      const v = seat.s.values[i];
      const x = xAt(i, at);
      const a = marked.get(barKey(k, i));
      const top = sy(Math.max(v, foot)), base = sy(Math.max(V.y0, Math.min(foot, v)));
      const bar = { x: r1(x), y: r1(top), w: r1(bw), h: r1(Math.max(1, base - top)), v, xi: i, before: seat.before || undefined, ck: seat.k };
      if (a?.opens && !awake) Object.assign(bar, { asleep: true, y: r1(base - STUB), h: STUB });
      sOut[k].bars.push(bar);
      boxes.push({ x, y: bar.y, w: bw, h: bar.h });
    }));
  }
  const ghosts = ghostBars(G, sOut);
  // levels and their names
  const right = levels.map((l) => ({ y: sy(l.m.y), h: l.lines.length * LINE + 2, l }));
  const places = spread(right, plot.y - 4, plot.y + plot.h + 8);
  const marks = right.map((it, i) => {
    const y = r1(sy(it.l.m.y)), h = it.l.lines.length * LINE, w = widest(it.l.lines, NOTE, measure);
    boxes.push({ x: plot.x + plot.w + 8, y: places[i] - h / 2, w, h }, { x: plot.x, y: y - 1.5, w: plot.w, h: 3 });
    return { line: { x1: plot.x, x2: plot.x + plot.w, y1: y, y2: y }, label: { x: plot.x + plot.w + 8, y: r1(places[i] - h / 2), lines: it.l.lines, anchor: 'start', w, h } };
  });
  // Each value over its own bar, clear of bars, lines and other values: it moves up (and a little to a side) until it is.
  const taken = [...boxes, { x: 0, y: 0, w: measure(valueTitle(spec), NOTE) + 12, h: 22 }];
  const ann = [];
  let crowded = false;
  if (!stacked) for (const se of sOut) for (const bar of se.bars) {
    const i = bar.xi, k = se.k, seat = order.find((o) => o.s === series[k]);
    const a = marked.get(barKey(k, i));
    if (a) { ann.push(noteOverBar(G, a, bar, taken, plot)); continue; }
    const text = words(G, seat, i, bar.v);
    if (!text) continue;
    const tw = measure(text, VAL);
    const cx = bar.x + bar.w / 2;
    let box = null;
    for (let up = 0; !box && up <= 66; up += 6) {
      for (const dx of [0, -7, 7, -14, 14]) {
        const b = { x: cx - tw / 2 + dx, y: bar.y - 13.5 - up, w: tw, h: 10 };
        if (b.y < 12 || b.x < plot.x - 6 || b.x + b.w > plot.x + plot.w + 6) continue;
        if (taken.every((t) => !hit(t, b, 0.5))) { box = b; break; }
      }
    }
    if (!box) { crowded = true; box = { x: cx - tw / 2, y: bar.y - 13.5, w: tw, h: 10 }; }
    taken.push(box);
    values.push({ text, x: r1(box.x + tw / 2), y: r1(box.y + 9.5), anchor: 'middle', soft: !!bar.before, box });
    if (bar.y - (box.y + box.h) > 12) leaders.push({ x: r1(cx), y: r1(box.y + box.h + 1), x2: r1(cx), y2: r1(bar.y - 2) });
  }
  for (const a of G.spots) ann.push(spotLabel(a, a.i, { sx: (v) => plot.x + band * (v + 0.5), sy, plot, W, measure, taken, hits: () => 0 }));
  return {
    kind: 'chart', type: 'bar', width: W, height: H + under, plot, lying: false, stacked,
    xTicks: cats.map((l, i) => ({ x: r1(plot.x + band * (i + 0.5)), label: String(l), lines: names[i] })),
    yTicks: V.ticks.map((v) => ({ y: r1(sy(v)), label: G.tickSay(v) })),
    xTitle: `${spec.x?.label || ''}${unitOf(spec.x)}`, yTitle: valueTitle(spec),
    series: sOut, ghosts, rests, values, leaders, marks, annotations: ann.sort((a, b) => a.i - b.i), baseline: r1(sy(foot)), named: false, crowded,
  };
}
function ghostBars(G, sOut) {
  return G.ghost.map((s) => {
    const k = Math.max(0, G.series.findIndex((q) => q.label === s.label));
    const of = sOut[k]?.bars || [];
    return { k, bars: valuesOf(s).map(([x, y], i) => {
      const b = of[i] || of[0];
      return G.lying ? { x: b.x, y: b.y, w: r1(Math.max(1, G.along(y) - b.x)), h: b.h } : { x: b.x, y: r1(G.up(y)), w: b.w, h: r1(Math.max(1, b.y + b.h - G.up(y))) };
    }) };
  });
}
// An annotation on a bar stands over it in place of its number. Where a taller neighbour or another value is in the way,
// it moves up (and to the side) until it is clear, with a thin line down to its bar. The unit is in the axis title, so a
// bare value is a number.
function noteOverBar(G, a, bar, taken, plot) {
  const { spec, W, measure } = G;
  const ax = bar.x + bar.w / 2;
  const plain = `${fmtNum(a.y)}${spec.y?.unit ? ` ${spec.y.unit}` : ''}`;
  const text = bar.asleep ? '?' : a.label === plain || a.label === G.say(a.y) ? G.say(a.y) : a.label;
  const tight = text.replace(/(\d) (?=[^\d\s]+$)/, '$1\u0001'); // "2 min" never parts
  let lines, lw, lh, pick = null;
  // as wide as it likes first, then narrower: a narrow one fits between taller neighbours
  for (const max of [150, 100, 70]) {
    lines = wrapText(tight, max, NOTE, measure, 4).map((l) => l.replace('\u0001', ' '));
    lw = widest(lines, NOTE, measure) + 4 + (a.step ? 22 : 0);
    lh = lines.length * LINE;
    for (let up = 0; !pick && bar.y - 6 - lh - up >= 20; up += 6) {
      const y = bar.y - 6 - lh - up;
      // over its bar first, then further to a side, where a short neighbour leaves room
      pick = [ax - lw / 2, bar.x, bar.x + bar.w - lw, ...[30, 60, 90, 120].flatMap((d) => [ax - lw / 2 + d, ax - lw / 2 - d])].map((x) => ({ x, y, w: lw, h: lh })).find((b) => b.x >= plot.x && b.x + b.w <= W - 2 && !taken.some((t) => hit(t, b, 3)));
    }
    if (pick) break;
  }
  pick ||= { x: Math.max(plot.x, Math.min(W - 2 - lw, ax - lw / 2)), y: Math.max(20, bar.y - 6 - lh), w: lw, h: lh };
  taken.push(pick);
  const tx = pick.x + (a.step ? 22 : 0) + (lw - (a.step ? 22 : 0)) / 2;
  const leader = bar.y - (pick.y + lh) > 9 ? { x: r1(Math.max(pick.x + 6, Math.min(pick.x + lw - 6, ax))), y: r1(pick.y + lh + 2), x2: r1(ax), y2: r1(bar.y - 2) } : null;
  return { key: `a:${a.i}`, i: a.i, step: a.step, x: r1(ax), y: r1(bar.y), bar: true, waits: !!bar.asleep, opens: a.opens, series: a.series, leader, label: { x: r1(tx), y: r1(pick.y), anchor: 'middle', lines, w: lw, h: lh, bx: r1(pick.x) } };
}

function lyingBars(G) {
  const { spec, series, cats, order, n, W, measure, say, marked, stacked, markers, total, awake } = G;
  const nameMax = Math.max(60, W * 0.32);
  const names = cats.map((l) => wrapText(String(l), nameMax, NAME, measure, 3));
  const nameW = Math.max(...names.map((ls) => widest(ls, NAME, measure)));
  // the longest thing said after a bar's end
  let endW = 0;
  const after = [];
  cats.forEach((_, i) => {
    if (stacked) { if (total != null) after.push(`of ${say(total)}`); else after.push(say(sumAt(series, i))); return; }
    order.forEach((seat) => {
      const a = marked.get(barKey(series.indexOf(seat.s), i));
      after.push(a ? a.label : words(G, seat, i, seat.s.values[i]));
    });
  });
  for (const t of after) endW = Math.max(endW, measure(t, VAL) + (t.length ? 12 : 0));
  const x = Math.ceil(nameW + 14);
  const room = W - x - Math.max(10, endW);
  const levels = markers.map((m) => ({ m }));
  const V = valueAxis(spec, G.ys, room < 260 ? 3 : 5);
  const along = (v) => x + Math.max(0, Math.min(1, V.at(v))) * room;
  G.along = along;
  // names of the lines stand over the drawing, one under another where they would meet
  const heads = [];
  const labelAt = levels.map((l) => {
    const cx = along(l.m.y), w = measure(l.m.label, NOTE);
    let b = { x: Math.max(2, Math.min(W - w - 2, cx - w / 2)), y: 0, w, h: LINE };
    while (heads.some((p) => hit(p, b, 8))) b = { ...b, y: b.y + LINE };
    heads.push(b);
    return b;
  });
  const headH = levels.length ? Math.max(...labelAt.map((b) => b.y)) + LINE + 4 : 0;
  const plot = { x, y: 30 + headH, w: room, h: 0 };
  const natural = Math.min(420, Math.max(200, plot.y + 46 + cats.length * (n * 24 + 14)));
  const H = G.height || natural;
  plot.h = H - plot.y - 46;
  const rowH = plot.h / Math.max(1, cats.length);
  const count = cats.length * n;
  const most = count <= 1 ? 190 : count <= 3 ? 72 : count <= 6 ? 46 : count <= 10 ? 34 : 26;
  const gap = 2;
  const bh = Math.max(6, Math.min(most, (rowH * 0.72) / n - gap));
  const yAt = (i, at) => plot.y + rowH * (i + 0.5) - (n * bh + (n - 1) * gap) / 2 + at * (bh + gap);
  const sOut = series.map((s, k) => ({ key: `s:${k}`, k, label: s.label, data: valuesOf(s), bars: [], points: [] }));
  const values = [], leaders = [], rests = [], ann = [];
  const foot = isLog(spec) ? V.y0 : Math.max(V.y0, Math.min(0, V.y1));
  let crowded = room < 120 || n * (bh + gap) > rowH + 1;
  const marks = levels.map((l, i) => {
    const mx = r1(along(l.m.y)), b = labelAt[i];
    return { line: { x1: mx, x2: mx, y1: 24 + b.y + LINE, y2: plot.y + plot.h }, label: { x: r1(b.x + b.w / 2), y: 24 + b.y, lines: [l.m.label], anchor: 'middle', w: b.w, h: LINE } };
  });
  const sideOf = (bx, by, t, soft) => {
    const tw = measure(t, VAL);
    let vx = bx + 7;
    // a number never sits on a level's line: it steps over it
    for (const m of marks) if (m.line.x1 > vx - 3 && m.line.x1 < vx + tw + 3) vx = m.line.x1 + 6;
    if (vx + tw > W - 1) crowded = true;
    values.push({ text: t, x: r1(vx), y: r1(by + 4.5), anchor: 'start', soft, box: { x: vx, y: by - 8, w: tw, h: 16 } });
  };
  cats.forEach((_, i) => {
    if (stacked) {
      const y = yAt(i, 0);
      let free = 0;
      for (const p of parts(G, i)) {
        const x0 = along(p.from), x1 = along(p.to), w = x1 - x0;
        const bar = { x: r1(x0), y: r1(y), w: r1(Math.max(1, w)), h: r1(bh), v: p.v, xi: i };
        if (p.rest) rests.push(bar); else sOut[p.k].bars.push(bar);
        const text = say(p.v), tw = measure(text, VAL);
        if (w >= tw + 8 && bh >= 16) values.push({ text, x: r1(x0 + w / 2), y: r1(y + bh / 2 + 4.5), anchor: 'middle', in: true, box: { x: x0 + w / 2 - tw / 2, y: y + bh / 2 - 8, w: tw, h: 16 } });
        else if (p.v > 0) {
          const cx = Math.min(W - tw / 2 - 1, Math.max(x0 + w / 2, free + tw / 2));
          free = cx + tw / 2 + 8;
          leaders.push({ x: r1(x0 + w / 2), y: r1(y + bh), x2: r1(cx), y2: r1(y + bh + 7) });
          values.push({ text, x: r1(cx), y: r1(y + bh + 19), anchor: 'middle', box: { x: cx - tw / 2, y: y + bh + 9, w: tw, h: 14 } });
        }
      }
      const end = along(Math.max(sumAt(series, i), total ?? 0));
      sideOf(end, y + bh / 2, total != null ? `of ${say(total)}` : say(sumAt(series, i)), true);
      return;
    }
    order.forEach((seat, at) => {
      const k = series.indexOf(seat.s);
      const v = seat.s.values[i];
      const y = yAt(i, at);
      const a = marked.get(barKey(k, i));
      const x0 = along(Math.max(V.y0, Math.min(foot, v))), x1 = along(Math.max(v, foot));
      const bar = { x: r1(x0), y: r1(y), w: r1(Math.max(1, x1 - x0)), h: r1(bh), v, xi: i, before: seat.before || undefined, ck: seat.k };
      if (a?.opens && !awake) Object.assign(bar, { asleep: true, w: STUB });
      sOut[k].bars.push(bar);
      if (a) {
        const t = bar.asleep ? '?' : a.label;
        const bx = bar.x + bar.w;
        const tw = measure(t, NOTE) + (a.step ? 22 : 0);
        ann.push({ key: `a:${a.i}`, i: a.i, step: a.step, x: r1(bx), y: r1(y + bh / 2), bar: true, waits: bar.asleep, opens: a.opens, series: a.series, leader: null,
          label: { x: r1(bx + 7 + (a.step ? 22 : 0)), y: r1(y + bh / 2 - 8), anchor: 'start', lines: [t], w: tw, h: 16, bx: r1(bx + 7) } });
        return;
      }
      const t = words(G, seat, i, v);
      if (t) sideOf(bar.x + bar.w, y + bh / 2, t, seat.before);
    });
  });
  const ghosts = ghostBars(G, sOut);
  for (const a of G.spots) ann.push(spotLabel(a, a.i, { sx: along, sy: () => plot.y, plot, W, measure, taken: [], hits: () => 0 }));
  const xTickValues = thinTicks(V.ticks, G.tickSay, room, measure);
  return {
    kind: 'chart', type: 'bar', width: W, height: H, plot, lying: true, stacked,
    xTicks: xTickValues.map((v) => ({ x: r1(along(v)), label: G.tickSay(v), lines: [G.tickSay(v)] })),
    yTicks: [], rows: cats.map((l, i) => ({ y: r1(plot.y + rowH * (i + 0.5)), lines: names[i] })),
    xTitle: valueTitle(spec), yTitle: `${spec.x?.label || ''}${unitOf(spec.x)}`,
    series: sOut, ghosts, rests, values, leaders, marks, annotations: ann.sort((a, b) => a.i - b.i), baseline: r1(along(foot)), named: false, crowded,
  };
}
