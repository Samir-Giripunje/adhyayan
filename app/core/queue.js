// A work queue as a fluid model, for the queue simulator widget (app/visuals.js) and its gate (app/core/vstate.js).
// Jobs arrive at a rate that follows a profile (a peak, then a steady rate), `workers` start jobs at `workers ÷ job_s`
// a second, first come first started. The backlog is piecewise linear, so every number here is closed-form arithmetic,
// never a stepped simulation: the widget's curve, markers and readouts all come from this one function.
//
//   profile: [{ until, rate }]  arrivals per second until `until` seconds (increasing), the peak phases
//   after:   arrivals per second once the profile ends (for ever)
//   drain:   jobs started per second (workers ÷ seconds per job)
//
// Two limits a lesson may set:
//   limit   how many jobs may wait. A job that comes when the line is that long is turned away ("refused").
//   cap     how many jobs a second the next step accepts: `drain` is then min(workers ÷ job_s, cap), and the rest of
//           what the workers could start is "held back" (queueAt).
//
// Two clocks, as the lesson says them: the wait of the last job of the peak is the backlog ahead of it ÷ the drain;
// the time until no jobs wait is the backlog ÷ (drain − arrivals), and only when the drain is faster.

import { niceTicks } from './diagram-layout.js';

const EPS = 1e-9;
const clean = (x) => (Math.abs(x - Math.round(x)) < 1e-7 ? Math.round(x) : x);

export function queueModel({ profile = [], after = 0, drain, limit = Infinity }) {
  if (!(drain > 0)) throw new Error('the workers start no jobs: drain must be above 0');
  if (!(limit >= 0)) throw new Error(`a limit of ${limit} waiting jobs`);
  const phases = [];
  let t = 0;
  for (const p of profile) {
    if (!(p.until > t)) throw new Error(`profile times must increase (${p.until} after ${t})`);
    if (!(p.rate >= 0)) throw new Error(`a rate of ${p.rate} jobs a second`);
    phases.push({ from: t, to: p.until, rate: p.rate });
    t = p.until;
  }
  if (!(after >= 0)) throw new Error(`a rate of ${after} jobs a second after the peak`);
  const peakEnd = t;
  const held = (b) => Math.min(limit, Math.max(0, b)); // the line is never shorter than nothing, nor longer than the limit
  // the backlog at each phase boundary, and the points where the curve bends (a phase edge, the queue running dry or
  // filling up). `full` lists the stretches in which the line stands at the limit and jobs are turned away.
  const points = [[0, 0]];
  const full = [];
  let b = 0;
  for (const ph of phases) {
    const net = ph.rate - drain;
    const len = ph.to - ph.from;
    if (net < 0 && b > 0 && b + net * len < 0) points.push([clean(ph.from + b / -net), 0]);
    if (net > EPS && b + net * len > limit + EPS) {
      const at = ph.from + (limit - b) / net;
      if (at > ph.from + EPS && at < ph.to - EPS) points.push([clean(at), limit]);
      full.push({ from: clean(at), to: ph.to, by: clean(net) });
    }
    b = held(b + net * len);
    points.push([ph.to, clean(b)]);
  }
  const backlogEnd = clean(b);
  const net = after - drain;
  let clear;
  if (net > EPS && limit < Infinity) {
    const at = peakEnd + (limit - backlogEnd) / net;
    clear = { kind: 'full', at: limit, from: clean(at), by: clean(net) };
    if (at > peakEnd + EPS) points.push([clean(at), limit]);
    full.push({ from: clean(at), to: Infinity, by: clean(net) });
  } else if (backlogEnd <= EPS) clear = net > EPS ? { kind: 'grows', by: clean(net) } : { kind: 'never-builds' };
  else if (net < -EPS) clear = { kind: 'clears', after: clean(backlogEnd / -net) };
  else if (Math.abs(net) <= EPS) clear = { kind: 'stays', at: backlogEnd };
  else clear = { kind: 'grows', by: clean(net) };
  if (clear.kind === 'clears') points.push([clean(peakEnd + clear.after), 0]);
  const backlogAt = (x) => {
    if (x <= 0) return 0;
    let v = 0;
    for (const ph of phases) {
      if (x <= ph.from) break;
      v = held(v + (ph.rate - drain) * (Math.min(x, ph.to) - ph.from));
    }
    if (x > peakEnd) v = held(backlogEnd + net * (x - peakEnd));
    return clean(v);
  };
  return {
    drain, limit, peakEnd, backlogEnd, full,
    // the last job of the peak (the last one let in, with a limit) starts once the backlog ahead of it has drained
    waitLast: backlogEnd > EPS ? clean(backlogEnd / drain) : 0,
    clear,
    // jobs turned away in the first x seconds
    refusedBy: (x) => clean(full.reduce((sum, s) => sum + Math.max(0, Math.min(x, s.to) - s.from) * s.by, 0)),
    // a job that arrives at x waits for the backlog ahead of it
    waitAt: (x) => clean(backlogAt(x) / drain),
    backlogAt,
    // the curve up to `horizon` seconds: the bend points, then the end
    curve(horizon) {
      const pts = points.filter(([x]) => x < horizon);
      pts.push([horizon, backlogAt(horizon)]);
      return pts;
    },
  };
}

// The model at one setting of the controls. What the chart and the readouts count as refused is what was turned away
// by the end of the chart (all of it, unless jobs still come faster than they are started after the peak). `could` is
// what the workers could start a second, `held` how much of that the next step's cap stops.
export function queueAt(P, v) {
  const limit = v.limit ?? P.limit?.value, cap = v.cap ?? P.cap?.value;
  const could = v.workers / v.job_s;
  const m = queueModel({ profile: P.profile, after: v.arrivals, drain: Math.min(could, cap ?? Infinity), limit: limit ?? Infinity });
  return { ...m, could: clean(could), cap: cap ?? null, held: cap == null ? 0 : clean(Math.max(0, could - cap)), refused: m.refusedBy(P.horizon) };
}

// The workers when the next step takes only so many a second: how many can work, how many are held back.
export function queueCrew({ workers, job_s, cap }) {
  if (cap == null) return null;
  const busy = Math.min(workers, Math.ceil(cap * job_s - 1e-9));
  return { busy, waiting: Math.max(0, workers - busy) };
}

// Seconds and job counts as the lesson writes them: thousands separated, at most one decimal (758.2 s, 8,340 s).
export function fmtQ(x) {
  const r = Math.round(x * 10) / 10;
  const [i, d] = Math.abs(r).toFixed(1).split('.');
  return `${r < 0 ? '−' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${d === '0' ? '' : `.${d}`}`;
}

// A rate or a job time with the digits it has (8.75, 0.25): a sum the reader redoes must come out. Up to three places;
// past that two places, or two figures below one.
const exact = (x) => Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-6;
export function fmtFine(x) {
  const r = exact(x) ? Math.round(x * 1000) / 1000 : x >= 1 ? Math.round(x * 100) / 100 : Number(x.toPrecision(2));
  const [i, d] = String(r).split('.');
  return `${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${d ? `.${d}` : ''}`;
}

// Things a second, in words. Slow work whose decimal never ends is said the other way round ("one job every 15 s",
// not 0.067 jobs a second); anything else that had to be rounded says "about".
export function sayRate(x, unit = ' a second', one = '') {
  const every = 1 / x;
  if (x > 0 && x < 1 && !exact(x) && Math.abs(every * 10 - Math.round(every * 10)) < 1e-6) return `one${one} every ${fmtQ(every)} s`;
  return `${exact(x) ? '' : 'about '}${fmtFine(x)}${unit}`;
}

// The widget's parameters → the model at a number of workers, a job time and a steady rate.
export function queueParams(params = {}) {
  const num = (x) => (typeof x === 'number' ? { value: x } : x || {});
  const workers = num(params.workers), jobS = num(params.job_s ?? 1), arrivals = num(params.arrivals);
  if (!Number.isFinite(workers.value)) throw new Error('workers needs a starting value');
  if (!Number.isFinite(jobS.value) || jobS.value <= 0) throw new Error('job_s (seconds a worker spends on one job) must be above 0');
  if (!Number.isFinite(arrivals.value)) throw new Error('arrivals needs a starting value (jobs a second, after any peak)');
  const own = (k, ok, must) => {
    if (params[k] == null) return null;
    const c = num(params[k]);
    if (!Number.isFinite(c.value) || !ok(c.value) || (Number.isFinite(c.min) && !ok(c.min))) throw new Error(`${k} (${must}`);
    return c;
  };
  const limit = own('limit', (x) => x >= 0, 'how many jobs may wait) must be 0 or more: a number, or { value, min, max, step }');
  const cap = own('cap', (x) => x > 0, 'jobs a second the next step accepts) must be above 0: a number, or { value, min, max, step }');
  const profile = params.profile || [];
  const horizon = params.horizon ?? Math.max(60, (profile.at(-1)?.until || 0) * 4);
  if (!(horizon > (profile.at(-1)?.until || 0))) throw new Error('horizon must reach past the end of the peak');
  // one time origin for the chart and the readouts: 'start' (0), 'peak_end' (the peak ends at 0) or a number of seconds
  // from the start of the chart; left out, the chart counts from the start and the readouts from the end of the peak
  const origin = params.origin ?? null;
  if (origin !== null && !(['start', 'peak_end'].includes(origin) || Number.isFinite(origin)))
    throw new Error(`origin must be 'start', 'peak_end' or a number of seconds, not ${JSON.stringify(origin)}`);
  return { workers, jobS, arrivals, limit, cap, profile, horizon, origin };
}

// The origin as seconds from the start of the chart, or null when the author chose none (the old behaviour).
export function queueOrigin(origin, peakEnd) {
  if (origin == null) return null;
  return origin === 'start' ? 0 : origin === 'peak_end' ? peakEnd : origin;
}
const isControl = (c) => Number.isFinite(c.min) && Number.isFinite(c.max) && c.max > c.min;
export const queueControls = (P) => [['workers', P.workers], ['job_s', P.jobS], ['arrivals', P.arrivals], ['cap', P.cap], ['limit', P.limit]].filter(([, c]) => c && isControl(c));

// What the widget reports to its tasks (visual tasks are predicates over these): the three controls, the drain and the
// two clocks; with a limit `refused` too, with a cap `held`. `clears_after` is −1 when the backlog never clears; `grows` is 1 when it grows for ever, `stays` 1 when
// it never shrinks; `answered` is the number of workers at the last "This is my answer" (0 before one).
export function queueVars(P, v) {
  const { workers, job_s, arrivals, answered = 0 } = v;
  const m = queueAt(P, v);
  return {
    workers, job_s, arrivals, drain: clean(m.drain),
    backlog_end: m.backlogEnd,
    wait_last: m.waitLast,
    clears_after: m.clear.kind === 'clears' ? m.clear.after : m.clear.kind === 'never-builds' ? 0 : -1,
    grows: m.clear.kind === 'grows' ? 1 : 0,
    stays: m.clear.kind === 'stays' || m.clear.kind === 'full' ? 1 : 0,
    answered,
    ...(P.limit && { limit: v.limit ?? P.limit.value, refused: m.refused }),
    ...(P.cap && { cap: m.cap, held: m.held }),
  };
}

// The readouts, in words, as the design writes them.
// `origin` (seconds from the start of the chart, from queueOrigin) puts the "no jobs waiting" time on the chart's own
// clock, so the readout and the marker on the chart say the same number.
export function queueReadouts(m, { peakWord = 'the peak', origin = null, horizon = null } = {}) {
  const out = [];
  if (m.peakEnd > 0) out.push({ id: 'backlog', label: `Backlog when ${peakWord} ends`, value: `${fmtQ(m.backlogEnd)} jobs` });
  const limited = m.limit < Infinity;
  if (m.peakEnd > 0) out.push({ id: 'wait', label: limited ? `Wait of the last job let in during ${peakWord}` : `Wait of the last job of ${peakWord}`, value: m.waitLast > 0 ? `${fmtQ(m.waitLast)} s` : 'no wait' });
  const c = m.clear;
  const onChart = origin !== null && Math.abs(origin - m.peakEnd) > EPS; // the clock is not "after the peak"
  const clearAt = c.kind === 'clears' ? fmtQ(m.peakEnd + c.after - (origin ?? m.peakEnd)) : '';
  out.push({ id: 'clear', label: onChart ? 'No jobs waiting again (time on the chart)' : m.peakEnd > 0 ? `No jobs waiting again (after ${peakWord})` : 'No jobs waiting',
    value: c.kind === 'never-builds' ? 'never builds up' : c.kind === 'clears' ? `${clearAt} s` : c.kind === 'stays' || c.kind === 'full' ? `never: stays at ${fmtQ(c.at)}` : `never: grows by ${sayRate(c.by)}`,
    warn: c.kind === 'stays' || c.kind === 'grows' || c.kind === 'full' });
  if (limited) {
    const refused = m.refusedBy(horizon ?? m.peakEnd);
    out.push({ id: 'refused', label: c.kind === 'full' && horizon ? `Refused by ${fmtQ(horizon - (origin ?? 0))} s, and ${sayRate(c.by, ' more each second', ' more')}` : 'Refused: the queue was full',
      value: refused > 0 ? `${fmtQ(refused)} jobs` : 'none', warn: refused > 0 });
  }
  if (m.cap != null) out.push({ id: 'held', label: 'Held back by the next step', value: m.held > 0 ? sayRate(m.held) : 'none', warn: m.held > 0 });
  if (c.kind === 'grows') out.push({ id: 'grows', label: 'Later jobs wait longer and longer.', value: '', warn: true });
  return out;
}

// The sum under the chart: what the workers start, and what the next step lets them.
export function queueSays(v, m) {
  const n = `${fmtQ(v.workers)} worker${v.workers === 1 ? '' : 's'}`;
  if (m.held > 0) return `${n} could start ${sayRate(m.could)}; the next step takes ${sayRate(m.cap, '')}`;
  return `${n} × 1 job per ${fmtFine(v.job_s)} s = ${sayRate(m.drain, ' jobs a second', ' job')}${m.cap == null ? '' : `; the next step takes up to ${sayRate(m.cap, '')}`}`;
}

// The chart of the queue for a box of a given size: the line, its ticks and the few places worth a name. Drawn by
// app/views/desk/tools.js. v: { workers, job_s, arrivals }. The height stands for the worst the handles allow (or what the
// author named), so moving a handle never changes the scale.
export function queueChart(P, params, v, { w = 800, h = 380 } = {}) {
  const m = queueAt(P, v), first = queueAt(P, { workers: P.workers.value, job_s: P.jobS.value, arrivals: P.arrivals.value });
  const H = P.horizon, org = queueOrigin(P.origin, m.peakEnd) ?? 0, peak = params.peak_word || 'the peak';
  const end = (c, k) => (Number.isFinite(c[k]) ? c[k] : c.value);
  const worst = queueAt(P, { arrivals: end(P.arrivals, 'max'), workers: end(P.workers, 'min'), job_s: end(P.jobS, 'max'), limit: P.limit ? end(P.limit, 'max') : undefined, cap: P.cap ? end(P.cap, 'min') : undefined });
  // a fixed limit is always inside the chart, so its line can be seen even when the queue stays under it
  const roof = P.limit && !isControl(P.limit) ? P.limit.value : 0;
  const high = Number.isFinite(params.y_max) ? params.y_max : niceTicks(0, Math.max(1, roof, ...worst.curve(H).map(([, y]) => y)), 4).at(-1);
  const low = h < 270, rows = low ? [12, 28, 44] : [16, 36, 56];
  const yv = niceTicks(0, high, low ? 3 : 4).filter((n) => n <= high), top = high;
  const l = Math.max(...yv.map((t) => fmtQ(t).length)) * 8 + 16, r = w - Math.max(14, Math.ceil(fmtQ(H).length * 4.4)), t = low ? 72 : 96, b = h - (low ? 40 : 48);
  const x = (s) => l + (s / H) * (r - l), y = (n) => b - (Math.min(n, top) / top) * (b - t);
  const clock = (s) => `${P.origin == null || org === 0 ? 't = ' : ''}${fmtQ(s - org)} s`;
  const path = (q) => q.curve(H).map(([s, n], i) => `${i ? 'L' : 'M'}${x(s).toFixed(1)} ${y(n).toFixed(1)}`).join('');
  // the limit's line, and the stretches of the queue's own line that stand on it
  const roofAt = P.limit && m.limit <= top ? y(m.limit) : null;
  const fullPath = m.full.filter((s) => s.from < H).map((s) => `M${x(s.from).toFixed(1)} ${y(m.limit).toFixed(1)}H${x(Math.min(s.to, H)).toFixed(1)}`).join('');
  const roofSays = !P.limit ? '' : m.limit > top ? `limit ${fmtQ(m.limit)}: above the chart` : m.full.length && m.full[0].from < H ? `full at ${fmtQ(m.limit)} from ${clock(m.full[0].from)}: more are refused` : `limit: ${fmtQ(m.limit)} may wait`;
  const mark = (id, s, text, row, n, far) => { const px = x(Math.min(s, H)), left = s > H || px > w * 0.6; return { id, x: s > H ? r : px, y: rows[row], to: s > H ? null : y(n), text: s > H ? `${far || text} at ${clock(s)} →` : text && `${text}${id === 'peak' ? '' : ` · ${clock(s)}`}`, anchor: left ? 'end' : 'start', tx: s > H ? r : px + (left ? -7 : 7) }; };
  const marks = [];
  if (m.peakEnd > 0) marks.push(mark('peak', m.peakEnd, params.peak_label || `${peak} ends`, 0, 0));
  if (m.peakEnd > 0 && m.waitLast > 0) { const s = m.peakEnd + m.waitLast; marks.push(mark('last', s, params.last_label || (m.refusedBy(m.peakEnd) > 0 ? `last job let in starts` : `last job of ${peak} starts`), 1, m.backlogAt(Math.min(s, H)))); }
  if (m.clear.kind === 'clears') marks.push(mark('clear', m.peakEnd + m.clear.after, 'no jobs waiting', 2, 0));
  if (['stays', 'grows', 'full'].includes(m.clear.kind)) marks.push({ id: 'never', x: r, tx: r, y: rows[2], to: null, anchor: 'end', warn: true, text: m.clear.kind === 'stays' ? 'never empties: stays level →' : m.clear.kind === 'full' ? 'never empties: stays full →' : 'never empties: keeps growing →' });
  const line = path(m), was = path(first);
  // the strip of workers is drawn where a handle can change who is held back or somebody is; it says so in workers, so
  // the desk has no "held back" readout besides
  const holding = m.held > 0 || [P.workers, P.jobS, P.cap].some((c) => c && isControl(c));
  return {
    w, h, l, r, t, b, line, was, moved: line !== was, area: `${line}L${r} ${b}L${l} ${b}Z`, marks,
    yTicks: yv.map((n) => ({ v: n, y: y(n), say: fmtQ(n) })),
    xTicks: niceTicks(org > 0 ? -org : 0, H - org, 6).filter((s) => s + org <= H && s + org >= 0).map((s) => ({ v: s, x: x(s + org), say: fmtQ(s) })),
    yName: params.y_label || 'jobs waiting',
    xName: params.x_label || (P.origin == null || org === 0 ? 'seconds since the start' : org === m.peakEnd ? `seconds after ${peak} ends` : 'seconds'),
    reads: queueReadouts(m, { peakWord: peak, origin: queueOrigin(P.origin, m.peakEnd), horizon: H }).filter((x) => x.id !== 'held'),
    says: queueSays(v, m),
    roof: P.limit ? { y: roofAt, says: roofSays, full: fullPath } : null,
    crew: holding ? queueCrew({ workers: v.workers, job_s: v.job_s, cap: m.cap }) : null,
  };
}

// The limit and the cap as words, for a reader without the tool (the tutor, a reviewer). Empty for a queue with neither.
export function queueWords(params) {
  const say = (c) => (typeof c === 'number' ? fmtFine(c) : `${fmtFine(c.value)} at the start, from ${fmtFine(c.min)} to ${fmtFine(c.max)}`);
  const out = [];
  if (params?.limit != null) out.push(`At most ${say(params.limit)} jobs may wait; a job that comes when the queue is that long is refused.`);
  if (params?.cap != null) out.push(`The next step accepts ${say(params.cap)} jobs a second; workers beyond that are held back.`);
  return out.join(' ');
}
