// A work queue as a fluid model, for the queue simulator widget (app/visuals.js) and its gate (app/core/vstate.js).
// Jobs arrive at a rate that follows a profile (a peak, then a steady rate), `workers` start jobs at `workers ÷ job_s`
// a second, first come first started. The backlog is piecewise linear, so every number here is closed-form arithmetic,
// never a stepped simulation: the widget's curve, markers and readouts all come from this one function.
//
//   profile: [{ until, rate }]  arrivals per second until `until` seconds (increasing), the peak phases
//   after:   arrivals per second once the profile ends (for ever)
//   drain:   jobs started per second (workers ÷ seconds per job)
//
// Two clocks, as the lesson says them: the wait of the last job of the peak is the backlog ahead of it ÷ the drain;
// the time until no jobs wait is the backlog ÷ (drain − arrivals), and only when the drain is faster.

const EPS = 1e-9;
const clean = (x) => (Math.abs(x - Math.round(x)) < 1e-7 ? Math.round(x) : x);

export function queueModel({ profile = [], after = 0, drain }) {
  if (!(drain > 0)) throw new Error('the workers start no jobs: drain must be above 0');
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
  // the backlog at each phase boundary, and the points where the curve bends (a phase edge or the queue running dry)
  const points = [[0, 0]];
  let b = 0;
  for (const ph of phases) {
    const net = ph.rate - drain;
    const len = ph.to - ph.from;
    if (net < 0 && b > 0 && b + net * len < 0) points.push([clean(ph.from + b / -net), 0]);
    b = Math.max(0, b + net * len);
    points.push([ph.to, clean(b)]);
  }
  const backlogEnd = clean(b);
  const net = after - drain;
  let clear;
  if (backlogEnd <= EPS) clear = net > EPS ? { kind: 'grows', by: clean(net) } : { kind: 'never-builds' };
  else if (net < -EPS) clear = { kind: 'clears', after: clean(backlogEnd / -net) };
  else if (Math.abs(net) <= EPS) clear = { kind: 'stays', at: backlogEnd };
  else clear = { kind: 'grows', by: clean(net) };
  if (clear.kind === 'clears') points.push([clean(peakEnd + clear.after), 0]);
  const backlogAt = (x) => {
    if (x <= 0) return 0;
    let v = 0;
    for (const ph of phases) {
      if (x <= ph.from) break;
      v = Math.max(0, v + (ph.rate - drain) * (Math.min(x, ph.to) - ph.from));
    }
    if (x > peakEnd) v = Math.max(0, backlogEnd + net * (x - peakEnd));
    return clean(v);
  };
  return {
    drain, peakEnd, backlogEnd,
    // the last job of the peak starts once the backlog ahead of it has drained
    waitLast: backlogEnd > EPS ? clean(backlogEnd / drain) : 0,
    clear,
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

// Seconds and job counts as the lesson writes them: thousands separated, at most one decimal (758.2 s, 8,340 s).
export function fmtQ(x) {
  const r = Math.round(x * 10) / 10;
  const [i, d] = Math.abs(r).toFixed(1).split('.');
  return `${r < 0 ? '−' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${d === '0' ? '' : `.${d}`}`;
}

// The widget's parameters → the model at a number of workers, a job time and a steady rate.
export function queueParams(params = {}) {
  const num = (x) => (typeof x === 'number' ? { value: x } : x || {});
  const workers = num(params.workers), jobS = num(params.job_s ?? 1), arrivals = num(params.arrivals);
  if (!Number.isFinite(workers.value)) throw new Error('workers needs a starting value');
  if (!Number.isFinite(jobS.value) || jobS.value <= 0) throw new Error('job_s (seconds a worker spends on one job) must be above 0');
  if (!Number.isFinite(arrivals.value)) throw new Error('arrivals needs a starting value (jobs a second, after any peak)');
  const profile = params.profile || [];
  const horizon = params.horizon ?? Math.max(60, (profile.at(-1)?.until || 0) * 4);
  if (!(horizon > (profile.at(-1)?.until || 0))) throw new Error('horizon must reach past the end of the peak');
  // one time origin for the chart and the readouts: 'start' (0), 'peak_end' (the peak ends at 0) or a number of seconds
  // from the start of the chart; left out, the chart counts from the start and the readouts from the end of the peak
  const origin = params.origin ?? null;
  if (origin !== null && !(['start', 'peak_end'].includes(origin) || Number.isFinite(origin)))
    throw new Error(`origin must be 'start', 'peak_end' or a number of seconds, not ${JSON.stringify(origin)}`);
  return { workers, jobS, arrivals, profile, horizon, origin };
}

// The origin as seconds from the start of the chart, or null when the author chose none (the old behaviour).
export function queueOrigin(origin, peakEnd) {
  if (origin == null) return null;
  return origin === 'start' ? 0 : origin === 'peak_end' ? peakEnd : origin;
}
const isControl = (c) => Number.isFinite(c.min) && Number.isFinite(c.max) && c.max > c.min;
export const queueControls = (P) => [['workers', P.workers], ['job_s', P.jobS], ['arrivals', P.arrivals]].filter(([, c]) => isControl(c));

// What the widget reports to its tasks (visual tasks are predicates over these): the three controls, the drain and the
// two clocks. `clears_after` is −1 when the backlog never clears; `grows` is 1 when it grows for ever, `stays` 1 when
// it never shrinks; `answered` is the number of workers at the last "This is my answer" (0 before one).
export function queueVars(P, { workers, job_s, arrivals, answered = 0 }) {
  const m = queueModel({ profile: P.profile, after: arrivals, drain: workers / job_s });
  return {
    workers, job_s, arrivals, drain: clean(m.drain),
    backlog_end: m.backlogEnd,
    wait_last: m.waitLast,
    clears_after: m.clear.kind === 'clears' ? m.clear.after : m.clear.kind === 'never-builds' ? 0 : -1,
    grows: m.clear.kind === 'grows' ? 1 : 0,
    stays: m.clear.kind === 'stays' ? 1 : 0,
    answered,
  };
}

// The readouts, in words, as the design writes them.
// `origin` (seconds from the start of the chart, from queueOrigin) puts the "no jobs waiting" time on the chart's own
// clock, so the readout and the marker on the chart say the same number.
export function queueReadouts(m, { peakWord = 'the peak', origin = null } = {}) {
  const out = [];
  if (m.peakEnd > 0) out.push({ id: 'backlog', label: `Backlog when ${peakWord} ends`, value: `${fmtQ(m.backlogEnd)} jobs` });
  if (m.peakEnd > 0) out.push({ id: 'wait', label: `Wait of the last job of ${peakWord}`, value: m.waitLast > 0 ? `${fmtQ(m.waitLast)} s` : 'no wait' });
  const c = m.clear;
  const onChart = origin !== null && Math.abs(origin - m.peakEnd) > EPS; // the clock is not "after the peak"
  const clearAt = c.kind === 'clears' ? fmtQ(m.peakEnd + c.after - (origin ?? m.peakEnd)) : '';
  out.push({ id: 'clear', label: onChart ? 'No jobs waiting again (time on the chart)' : m.peakEnd > 0 ? `No jobs waiting again (after ${peakWord})` : 'No jobs waiting',
    value: c.kind === 'never-builds' ? 'never builds up' : c.kind === 'clears' ? `${clearAt} s` : c.kind === 'stays' ? `never: stays at ${fmtQ(c.at)}` : `never: grows by ${fmtQ(c.by)} a second`,
    warn: c.kind === 'stays' || c.kind === 'grows' });
  if (c.kind === 'grows') out.push({ id: 'grows', label: 'Later jobs wait longer and longer.', value: '', warn: true });
  return out;
}
