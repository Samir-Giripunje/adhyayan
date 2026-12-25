// One clock from left to right, a lane for each party: what app/lanes.js draws and app/core/vstate.js checks.
// A bar is a length (a TTL, a lease, a wait, a call), a moment a dot with a name, a line a time that matters to every
// lane. The learner looks, steps through, switches between sets of the same lanes, or moves one time (a question, a
// crash, the end of a copy) and reads the sentence the lesson wrote for that stretch. Nothing here states a rule.
// Pure; tests/core/lanes.test.js. AUTHORING.md documents the params.

const KEYS = ['from', 'to', 'unit', 'clock', 'axis_label', 'lanes', 'lines', 'bands', 'spans', 'steps', 'sets', 'probe'];
const BAR = ['from', 'to', 'label', 'tone', 'step', 'opens'];
const MOMENT = ['at', 'label', 'tone', 'step', 'opens'];
const LINE = ['at', 'label', 'step', 'opens'];
const BAND = ['from', 'to', 'label', 'step', 'opens'];
const SPAN = ['from', 'to', 'label', 'lane', 'step', 'opens'];
const LANE = ['label', 'bars', 'moments'];
const SET = ['label', 'lanes', 'lines', 'bands', 'spans', 'says', 'opens'];
const PROBE = ['label', 'lane', 'start', 'from', 'to', 'every', 'says'];
export const TONES = ['watch', 'compared', 'grey', 'wrong', 'wait'];
export const UNITS = ['ms', 's', 'min', 'h', 'days'];
export const LANES_MAX = 8;
export const ITEMS_MAX = 60;
const PROBE_AT = 'probe';

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (v) => (typeof v === 'string' || Number.isFinite(v) ? String(v).trim() : '');
const list = (v, what) => { if (v == null) return []; if (!Array.isArray(v)) throw new Error(`${what} must be a list`); return v; };
const only = (o, keys, what) => {
  if (!isObj(o)) throw new Error(`${what} must be an object`);
  const extra = Object.keys(o).find((k) => !keys.includes(k));
  if (extra) throw new Error(`${what}: “${extra}” is not a setting (it takes ${keys.join(', ')})`);
};

// ── times ── Numbers in `unit`, or with `clock: true` "09:42" and "09:42:30" (seconds since midnight inside).
export function readClock(s) {
  const m = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d(?:\.\d+)?))?$/.exec(String(s).trim());
  return m && +m[1] < 48 ? +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0) : null;
}
const two = (n) => String(Math.floor(n)).padStart(2, '0');
const num = (n) => { const [i, f] = String(Math.round(n * 1000) / 1000).split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? `.${f}` : ''); };
// A unit that is no unit of time ("term") counts things: "term 4", and a length of 2 terms.
export const counts = (P) => !P.clock && !UNITS.includes(P.unit);
export function timeText(P, t, secs = P.secs) {
  if (!P.clock) return counts(P) ? `${P.unit} ${num(t)}` : `${num(t)} ${P.unit}`;
  const h = Math.floor(t / 3600) % 24, m = Math.floor((t % 3600) / 60), s = t % 60;
  return secs || s ? `${two(h)}:${two(m)}:${s % 1 ? s.toFixed(1).padStart(4, '0') : two(s)}` : `${two(h)}:${two(m)}`;
}
// A length, said the way a person would: 37 s, 11 min, 1 min 30 s.
export function lengthText(P, d) {
  if (!P.clock) return `${num(d)} ${P.unit}${counts(P) && d !== 1 ? 's' : ''}`;
  if (d < 90) return `${num(d)} s`;
  const h = Math.floor(d / 3600), m = Math.floor((d % 3600) / 60), s = Math.round(d % 60);
  return [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean).join(' ') || '0 s';
}

// ── reading the params ── Every complaint says in a sentence what is wrong.
export function lanesParams(params = {}) {
  only(params, KEYS, 'lanes');
  const clock = params.clock === true;
  if (params.clock != null && params.clock !== true) throw new Error('clock is true (times are then "09:42" or "09:42:30") or left out');
  if (clock && params.unit != null) throw new Error('give unit (for numbers) or clock (for times of day), not both');
  if (!clock && !(typeof params.unit === 'string' && /^[\p{L}µ][\p{L} ]{0,11}$/u.test(params.unit))) throw new Error(`give unit (${UNITS.join(', ')}, or a word the clock counts such as "term") for numbers, or clock: true for times such as "09:42"`);
  const time = (v, what, opts = {}) => {
    if (opts.probe && v === PROBE_AT) return PROBE_AT;
    if (clock) {
      const t = typeof v === 'string' ? readClock(v) : null;
      if (t == null) throw new Error(`${what} must be a time of day such as "09:42" or "09:42:30", not ${JSON.stringify(v)}`);
      return t;
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${what} must be a number of ${params.unit}, not ${JSON.stringify(v)}`);
    return v;
  };
  const from = time(params.from, 'from'), to = time(params.to, 'to');
  if (!(to > from)) throw new Error('to must be later than from');
  const inside = (t, what) => { if (t !== PROBE_AT && (t < from || t > to)) throw new Error(`${what} is outside the clock, which runs from ${JSON.stringify(params.from)} to ${JSON.stringify(params.to)}`); return t; };
  const at = (v, what, opts) => inside(time(v, what, opts), what);
  const label = (v, what, max = 80, need = false) => {
    if (v == null) { if (need) throw new Error(`${what} needs a label`); return ''; }
    const s = text(v);
    if (!s || s.length > max) throw new Error(`${what}: a label is 1 to ${max} characters`);
    return s;
  };
  const extras = (o, what) => {
    const out = {};
    if (o.tone != null) { if (!TONES.includes(o.tone)) throw new Error(`${what}: tone is one of ${TONES.join(', ')}, not ${JSON.stringify(o.tone)}`); out.tone = o.tone; }
    if (o.step != null) { if (!Number.isInteger(o.step) || o.step < 1 || o.step > 30) throw new Error(`${what}: step is a whole number from 1 to 30`); out.step = o.step; }
    if (o.opens != null) { if (o.opens !== 'answered') throw new Error(`${what}: opens is "answered" or left out`); out.opens = 'answered'; }
    return out;
  };
  const probeGiven = params.probe != null;
  const movable = (o, what) => {
    if ((o.from === PROBE_AT || o.to === PROBE_AT) && !probeGiven) throw new Error(`${what} follows the probe, and there is no probe`);
  };
  const ranged = (o, keys, what, more = {}) => {
    only(o, keys, what);
    movable(o, what);
    const a = at(o.from, `${what} from`, { probe: true }), b = at(o.to, `${what} to`, { probe: true });
    if (a !== PROBE_AT && b !== PROBE_AT && !(b > a)) throw new Error(`${what}: to must be later than from`);
    return { from: a, to: b, label: label(o.label, what, 80), ...extras(o, what), ...more };
  };
  const bars = (v, what) => list(v, `${what} bars`).map((b, i) => ranged(b, BAR, `${what}, bar ${i + 1}`));
  const moments = (v, what) => list(v, `${what} moments`).map((m, i) => {
    const w = `${what}, moment ${i + 1}`;
    only(m, MOMENT, w);
    return { at: at(m.at, `${w} at`, { probe: true }), label: label(m.label, w, 80), ...extras(m, w) };
  });
  const lanes = (v, what) => {
    const got = list(v, what);
    if (!got.length || got.length > LANES_MAX) throw new Error(`${what} must be a list of 1 to ${LANES_MAX} lanes`);
    const out = got.map((l, i) => {
      const w = `${what === 'lanes' ? '' : `${what}: `}lane ${i + 1}`;
      only(l, LANE, w);
      return { label: label(l.label, w, 40, true), bars: bars(l.bars, w), moments: moments(l.moments, w) };
    });
    const twice = out.find((l, i) => out.findIndex((x) => x.label === l.label) !== i);
    if (twice) throw new Error(`the lane “${twice.label}” is listed twice`);
    return out;
  };
  const lines = (v, what) => list(v, what).map((l, i) => {
    const w = `${what === 'lines' ? '' : `${what}: `}line ${i + 1}`;
    only(l, LINE, w);
    return { at: at(l.at, `${w} at`, { probe: true }), label: label(l.label, w, 40), ...extras(l, w) };
  });
  const bands = (v, what) => list(v, what).map((b, i) => ranged(b, BAND, `${what === 'bands' ? '' : `${what}: `}band ${i + 1}`));
  const spans = (v, what, names) => list(v, what).map((b, i) => {
    const w = `${what === 'spans' ? '' : `${what}: `}span ${i + 1}`;
    const out = ranged(b, SPAN, w);
    if (b.lane != null) { if (!names.includes(b.lane)) throw new Error(`${w}: lane “${b.lane}” is not one of ${names.join(', ')}`); out.lane = b.lane; }
    return out;
  });

  // every version may have lanes of its own (six connections against one); then none are needed outside them
  const own_ = Array.isArray(params.sets) && params.sets.length > 0 && params.sets.every((s) => s?.lanes != null);
  const base = params.lanes == null && own_ ? null : lanes(params.lanes, 'lanes');
  const labels = (l) => l.map((x) => x.label);
  const names = [...new Set([...labels(base || []), ...(Array.isArray(params.sets) ? params.sets.flatMap((s) => (Array.isArray(s?.lanes) ? s.lanes.map((l) => text(l?.label)) : [])) : [])])];
  const P = {
    clock, unit: clock ? 'clock' : params.unit, from, to, axis: params.axis_label == null ? '' : label(params.axis_label, 'axis_label', 50),
    lanes: base || [], lines: lines(params.lines, 'lines'), bands: bands(params.bands, 'bands'), spans: spans(params.spans, 'spans', names),
    steps: list(params.steps, 'steps').map((s, i) => { const t = text(s); if (!t || t.length > 300) throw new Error(`steps: sentence ${i + 1} is 1 to 300 characters`); return t; }),
  };

  P.sets = list(params.sets, 'sets').map((s, i) => {
    const w = `set ${i + 1}`;
    only(s, SET, w);
    const own = s.lanes == null ? base : lanes(s.lanes, w);
    return {
      label: label(s.label, w, 40, true), lanes: own, says: s.says == null ? '' : label(s.says, `${w} says`, 300),
      lines: lines(s.lines, w), bands: bands(s.bands, w), spans: spans(s.spans, w, names), ...extras(s, w),
    };
  });
  if (!base) P.lanes = P.sets[0].lanes;
  if (params.sets != null && P.sets.length < 2) throw new Error('sets is a switch: give at least two, or leave it out');
  if (P.sets.length > 4) throw new Error('at most 4 sets');

  if (probeGiven) {
    const p = params.probe;
    only(p, PROBE, 'probe');
    const a = p.from == null ? from : at(p.from, 'probe from'), b = p.to == null ? to : at(p.to, 'probe to');
    if (!(b > a)) throw new Error('probe: to must be later than from');
    const start = at(p.start, 'probe start');
    if (start < a || start > b) throw new Error('probe start must lie between the probe’s from and to');
    const nice = niceStep(b - a, 100, clock);
    const every = p.every == null ? nice : p.every;
    if (typeof every !== 'number' || !(every > 0) || (b - a) / every > 2000) throw new Error('probe every is a step above 0 that gives at most 2000 places');
    if (p.lane != null && !names.includes(p.lane)) throw new Error(`probe: lane “${p.lane}” is not one of ${names.join(', ')}`);
    const says = list(p.says, 'probe says').map((s, i) => {
      const w = `probe says ${i + 1}`;
      only(s, ['from', 'to', 'md'], w);
      const x = at(s.from, `${w} from`), y = at(s.to, `${w} to`);
      if (!(y > x)) throw new Error(`${w}: to must be later than from`);
      const md = text(s.md);
      if (!md || md.length > 300) throw new Error(`${w}: md is 1 to 300 characters`);
      return { from: x, to: y, md };
    }).sort((x, y) => x.from - y.from);
    if (!says.length) throw new Error('probe says: give a sentence for each stretch of the clock the learner can reach');
    for (let i = 1; i < says.length; i++) if (says[i].from < says[i - 1].to) throw new Error('probe says: two stretches overlap');
    if (says[0].from > a || says.at(-1).to < b || says.some((s, i) => i && s.from > says[i - 1].to)) throw new Error('probe says must cover every time the probe can reach, without gaps');
    P.probe = { label: p.label == null ? 'now' : label(p.label, 'probe', 30), lane: p.lane == null ? null : p.lane, start, from: a, to: b, every, says };
  }

  const all = [P, ...P.sets].flatMap((s) => [...s.lanes.flatMap((l) => [...l.bars, ...l.moments]), ...s.lines, ...s.bands, ...s.spans]);
  const count = P.lanes.reduce((n, l) => n + l.bars.length + l.moments.length, 0);
  for (const s of [P, ...P.sets]) if (s.lanes.reduce((n, l) => n + l.bars.length + l.moments.length, 0) > ITEMS_MAX) throw new Error(`at most ${ITEMS_MAX} bars and moments on one set of lanes`);
  if (!count && !P.sets.length) throw new Error('nothing to draw: give a lane some bars or moments');
  P.stepsMax = Math.max(0, ...all.map((x) => x.step || 0));
  if (P.steps.length > P.stepsMax) throw new Error(`${P.steps.length} sentences for steps, but nothing is drawn beyond step ${P.stepsMax}`);
  // the clock shows seconds as soon as any time in it has some
  const times = [from, to, ...all.flatMap((x) => [x.from, x.to, x.at])].filter((t) => typeof t === 'number');
  P.secs = clock && times.some((t) => t % 60 !== 0);
  return P;
}

// ── the clock's marks ── round numbers, about `want` of them.
const CLOCK_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400];
export function niceStep(range, want, clock) {
  const raw = range / Math.max(1, want);
  if (clock) return CLOCK_STEPS.find((s) => s >= raw) || CLOCK_STEPS.at(-1);
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = [1, 2, 5, 10].find((x) => x * p >= raw - 1e-12) || 10;
  return Math.round(m * p * 1e9) / 1e9;
}
export function ticks(P, width, labelW = 64) {
  if (counts(P)) {
    const each = Math.max(1, Math.ceil((P.to - P.from) / Math.max(1, Math.floor(width / labelW))));
    const out = [];
    for (let v = P.from; v < P.to - 1e-9; v += each) out.push({ v: v + Math.min(each, P.to - v) / 2, line: v, say: timeText(P, v) });
    return out;
  }
  const want = Math.max(2, Math.floor(width / labelW));
  const step = niceStep(P.to - P.from, want, P.clock);
  const out = [];
  for (let v = Math.ceil(P.from / step - 1e-9) * step; v <= P.to + step * 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6 + 0); // never −0
  return out.map((v) => ({ v, say: P.clock ? timeText(P, v, v % 60 !== 0) : num(v) }));
}

// ── the set that is shown ── set: its number; probe: where the movable time stands (null: there is none).
export function viewOf(P, set = 0, at = P.probe?.start ?? null) {
  const s = P.sets.length ? P.sets[set] : null;
  const fix = (t) => (t === PROBE_AT ? at : t);
  const ends = (x) => ({ ...x, from: fix(x.from), to: fix(x.to) });
  const lanes = (s ? s.lanes : P.lanes).map((l) => ({
    label: l.label, bars: l.bars.map(ends).map((b) => (b.to < b.from ? { ...b, to: b.from } : b)), moments: l.moments.map((m) => ({ ...m, at: fix(m.at) })),
  }));
  return {
    lanes,
    lines: [...P.lines, ...(s?.lines || [])].map((l) => ({ ...l, at: fix(l.at) })),
    bands: [...P.bands, ...(s?.bands || [])].map(ends),
    spans: [...P.spans, ...(s?.spans || [])].map(ends).filter((x) => x.to > x.from).map((x) => (x.lane == null ? x : { ...x, lane: lanes.findIndex((l) => l.label === x.lane) })).filter((x) => x.lane !== -1),
    says: s?.says || '',
  };
}
// The sentence for where the probe stands. A boundary belongs to the stretch that begins there.
export const saysAt = (P, at) => (P.probe ? (P.probe.says.findLast((s) => at >= s.from) || P.probe.says[0]).md : '');

// ── what the learner's tasks may ask about ──
export const lanesVars = (P, set, at, step, seen) => ({ ...(P.probe ? { at } : {}), set, sets_seen: seen, step });
export function lanesReach(P) {
  const ats = [null];
  if (P.probe) { ats.length = 0; const n = Math.round((P.probe.to - P.probe.from) / P.probe.every); for (let i = 0; i <= n; i++) ats.push(Math.min(P.probe.to, Math.round((P.probe.from + i * P.probe.every) * 1e6) / 1e6)); if (ats.at(-1) < P.probe.to) ats.push(P.probe.to); }
  const out = [];
  const sets = Math.max(1, P.sets.length);
  for (let set = 0; set < sets; set++) for (let step = 0; step <= P.stepsMax; step++) for (const at of ats) for (let seen = 1; seen <= sets; seen++) if (out.length < 20000) out.push(lanesVars(P, set, at, step, seen));
  return out;
}

// ── in words ── the same data as sentences, for a reader without the picture (the tutor, a reviewer, "In words").
export function laneWords(P, view, step = Infinity, shown = () => true) {
  const see = (x) => (x.step || 0) <= step && shown(x);
  const out = [];
  for (const l of view.lanes) {
    const bits = [...l.bars.filter(see).map((b) => ({ t: b.from, say: `${b.label ? `${b.label}, ` : ''}from ${timeText(P, b.from)} to ${timeText(P, b.to)} (${lengthText(P, b.to - b.from)})` })),
      ...l.moments.filter(see).map((m) => ({ t: m.at, say: `at ${timeText(P, m.at)}${m.label ? `: ${m.label}` : ''}` }))].sort((a, b) => a.t - b.t);
    out.push(`${l.label}: ${bits.length ? bits.map((x) => x.say).join('; ') : 'nothing yet'}.`);
  }
  for (const l of view.lines.filter(see)) out.push(`At ${timeText(P, l.at)}${l.label ? `: ${l.label}` : ''} (every lane).`);
  for (const b of view.bands.filter(see)) out.push(`${b.label || 'A marked stretch'}: from ${timeText(P, b.from)} to ${timeText(P, b.to)}.`);
  for (const b of view.spans.filter(see)) out.push(`${b.label ? b.label.replaceAll('{length}', lengthText(P, b.to - b.from)) : lengthText(P, b.to - b.from)}: from ${timeText(P, b.from)} to ${timeText(P, b.to)}.`);
  return out;
}
export function lanesWords(params) {
  let P;
  try { P = lanesParams(params); } catch { return ''; }
  const sets = P.sets.length ? P.sets.map((s, i) => `${s.label}. ${laneWords(P, viewOf(P, i)).join(' ')}${s.says ? ` ${s.says}` : ''}`) : [laneWords(P, viewOf(P)).join(' ')];
  const probe = P.probe ? ` The learner moves “${P.probe.label}” from ${timeText(P, P.probe.from)} to ${timeText(P, P.probe.to)}: ${P.probe.says.map((s) => `${timeText(P, s.from)} to ${timeText(P, s.to)}, ${s.md}`).join(' ')}` : '';
  return `One clock from ${timeText(P, P.from)} to ${timeText(P, P.to)}. ${sets.join(' | ')}${probe}`;
}

// ── where everything stands ── width: of the clock, in px. measure(text, size) → px. Every set is laid out so that a
// switch moves nothing but what differs; the view takes each lane's largest height.
export const METRICS = { size: 13, line: 17, barH: 30, gap: 6, railH: 14, padY: 9, minBar: 5, labelMax: 170, spanH: 26 };
const hit = (boxes, a, b) => boxes.some((x) => a < x.b + 8 && b > x.a - 8);
const place = (tiers, a, b, lines = 1) => {
  for (let t = 0; ; t++) {
    let free = true;
    for (let k = t; k < t + lines; k++) if (hit(tiers[k] || [], a, b)) { free = false; break; }
    if (!free) continue;
    for (let k = t; k < t + lines; k++) (tiers[k] ||= []).push({ a, b });
    return t;
  }
};
// Words that do not fit on one line of `max` px are broken at spaces into as few lines as do.
export function wrap(s, max, measure) {
  const words = String(s).split(/\s+/);
  const lines = [''];
  for (const w of words) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${w}` : w;
    if (measure(next) <= max || !lines.at(-1)) lines[lines.length - 1] = next; else lines.push(w);
  }
  return lines;
}
const clampAt = (a, w, width) => Math.max(0, Math.min(a, width - w));

// A name must not have a dashed line through it: it moves to the side of the line its own place is on.
const dodge = (a, w, width, own, at) => {
  for (const x of at) {
    if (a >= x + 3 || a + w <= x - 3 || Math.abs(own - x) < 2) continue;
    const left = x - 4 - w, right = x + 4;
    a = (own < x && left >= 0) || right + w > width ? Math.max(0, left) : right;
  }
  return a;
};

export function layoutLane(P, lane, spans, width, measure, m = METRICS, cuts = []) {
  const x = (t) => ((t - P.from) / (P.to - P.from)) * width;
  const bars = lane.bars.map((b, i) => ({ ...b, i, x: x(b.from), w: Math.max(m.minBar, x(b.to) - x(b.from)) })).sort((a, b) => a.x - b.x || b.w - a.w);
  // bars that share a time stand one under the other: a race is an overlap
  const ends = []; // by the true times: bars laid end to end stay in one row, however short
  for (const b of bars) {
    let r = ends.findIndex((e) => b.from >= e - 1e-9);
    if (r < 0) r = ends.length;
    ends[r] = b.to;
    b.row = r;
  }
  const rows = Math.max(1, ends.length);
  // a bar's name: inside it, else after it in the free room of its row, else above with the moments
  const tiers = [], after = [];
  for (const b of bars) {
    if (!b.label) continue;
    const tw = measure(b.label);
    b.tw = tw;
    if (tw + 14 <= b.w) { b.at_ = 'in'; continue; }
    const next = Math.min(width, ...bars.filter((o) => o !== b && o.row === b.row && o.from >= b.to - 1e-9).map((o) => o.x), ...cuts.filter((c) => c > b.x + b.w + 2));
    const used = after.filter((o) => o.row === b.row).map((o) => o.end);
    if (b.x + b.w + 6 + tw <= next - 6 && !used.some((e) => e > b.x + b.w)) { b.at_ = 'after'; after.push({ row: b.row, end: b.x + b.w + 6 + tw }); continue; }
    b.at_ = 'above';
  }
  // a run of three or more slivers laid end to end has one list of names, in their order, not a pile of them
  const clusters = [];
  for (let r = 0; r < rows; r++) {
    let run = [];
    const close = () => {
      if (run.length >= 3) {
        const first = run[0], last = run.at(-1), label = run.map((b) => b.label).join(' · ');
        for (const b of run) b.at_ = 'listed';
        const tw = measure(label), end = last.x + last.w, start = Math.max(end + 6, ...cuts.filter((c) => c > end - 3 && c < end + 8).map((c) => c + 6));
        const room = Math.min(width, ...bars.filter((o) => o.row === r && o.from >= last.to - 1e-9).map((o) => o.x), ...cuts.filter((c) => c > start)) - start;
        clusters.push(tw <= room - 4 ? { at_: 'after', row: r, x: start, label, tone: first.tone } : { at_: 'above', x: first.x, w: end - first.x, row: r, label, tone: first.tone });
      }
      run = [];
    };
    for (const b of bars.filter((o) => o.row === r)) {
      if (run.length && Math.abs(b.from - run.at(-1).to) > 1e-9) close();
      if (b.label && b.at_ !== 'in') run.push(b); else close();
    }
    close();
  }
  const moments = lane.moments.map((mo, i) => ({ ...mo, i, x: x(mo.at), label: mo.label === P.probe?.label ? '' : mo.label })).sort((a, b) => a.x - b.x);
  const floating = [...[...bars, ...clusters].filter((b) => b.at_ === 'above').map((b) => ({ of: b, cx: b.x + Math.min(b.w / 2, (b.tw || 0) / 2), left: b.x, label: b.label })), ...moments.filter((mo) => mo.label).map((mo) => ({ of: mo, cx: mo.x, label: mo.label }))].sort((a, b) => b.cx - a.cx); // from the right, so that a leader to a higher name crosses no lower one
  for (const f of floating) {
    const lines = wrap(f.label, Math.min(f.of.at_ === 'above' && f.label.includes(' · ') ? m.labelMax * 1.5 : m.labelMax, width), measure);
    const w = Math.min(width, Math.max(...lines.map((l) => measure(l)))) + 2;
    const a = clampAt(dodge(clampAt(f.left != null ? f.left : f.cx - w / 2, w, width), w, width, f.left != null ? f.left : f.cx, cuts), w, width);
    f.of.label_ = { x: a, w, lines, tier: place(tiers, a, a + w, lines.length) };
  }
  const tall = tiers.length;
  const labelH = tall * m.line;
  const railY = m.padY + labelH + (moments.length ? m.railH / 2 : 0);
  const barTop = m.padY + labelH + (moments.length ? m.railH : 0);
  // a label's lowest line sits just over the rail or the bars; tiers count from the bottom up
  for (const f of floating) { const l = f.of.label_; l.y = m.padY + (tall - l.tier - l.lines.length) * m.line; }
  for (const b of bars) b.y = barTop + b.row * (m.barH + m.gap);
  const barsH = lane.bars.length ? rows * m.barH + (rows - 1) * m.gap : (moments.length ? 2 : m.barH);
  const spanTop = barTop + barsH + (spans.length ? m.gap : 0);
  const spanTiers = [];
  const placedSpans = spans.map((s) => {
    const a = x(s.from), b = x(s.to);
    const long = lengthText(P, s.to - s.from);
    const say = s.label ? s.label.replaceAll('{length}', long) : long;
    const tw = measure(say) + 12;
    const la = clampAt(dodge(clampAt((a + b - tw) / 2, tw, width), tw, width, (a + b) / 2, cuts), tw, width);
    const tier = place(spanTiers, Math.min(a, la), Math.max(b, la + tw));
    return { ...s, x: a, w: Math.max(2, b - a), say, lx: la, lw: tw, y: spanTop + tier * m.spanH };
  });
  const h = spanTop + spanTiers.length * m.spanH + m.padY;
  for (const c of clusters) c.y = barTop + c.row * (m.barH + m.gap);
  return { bars, clusters, moments, spans: placedSpans, railY, barTop, barsH, h, rows };
}

// lines: the names of the dashed lines, in their own strip over the clock. Spans without a lane stand under the last one.
export function layout(P, view, width, measure, m = METRICS) {
  const x = (t) => ((t - P.from) / (P.to - P.from)) * width;
  const cuts = view.lines.map((l) => x(l.at));
  const lanes = view.lanes.map((l, i) => layoutLane(P, l, view.spans.filter((s) => s.lane === i), width, measure, m, cuts));
  const free = view.spans.filter((s) => s.lane == null);
  const foot = free.length ? layoutLane(P, { label: '', bars: [], moments: [] }, free, width, measure, { ...m, barH: 0, padY: 2 }) : null;
  const tiers = [];
  const lines = view.lines.map((l) => {
    const at = x(l.at);
    if (!l.label) return { ...l, x: at };
    const w = measure(l.label) + 14, a = clampAt(at - w / 2, w, width);
    return { ...l, x: at, lx: a, lw: w, tier: place(tiers, a, a + w) };
  });
  const bands = view.bands.map((b) => {
    const a = x(b.from), e = x(b.to);
    if (!b.label) return { ...b, x: a, w: e - a };
    const w = measure(b.label) + 14, la = clampAt((a + e - w) / 2, w, width);
    return { ...b, x: a, w: e - a, lx: la, lw: w, tier: place(tiers, la, la + w) };
  });
  return { lanes, foot, lines, bands, headTiers: tiers.length, headLine: m.line + 4 };
}
