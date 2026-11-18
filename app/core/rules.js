import { DAY_MS, clamp } from './util.js';
import { sumUsage } from './tutor.js';

export const RULES_VERSION = 'strata-core@1';
export const LAYERS = ['basics', 'intermediate', 'advanced', 'hands-on', 'interview', 'real-world'];
export const LAYER_META = {
  basics: { n: 1, short: 'Basics', name: 'Basics', arc: 'basic' },
  intermediate: { n: 2, short: 'Intermediate', name: 'Intermediate', arc: 'intermediate' },
  advanced: { n: 3, short: 'Advanced', name: 'Advanced', arc: 'advanced' },
  'hands-on': { n: 4, short: 'Hands-on', name: 'Hands-on lab', arc: 'hands-on' },
  interview: { n: 5, short: 'Interview', name: 'Interview room', arc: 'interview-ready' },
  'real-world': { n: 6, short: 'Real world', name: 'In production', arc: 'real-world' },
};

export const XP = {
  check: { mcq: 4, multi: 5, numeric: 5, order: 5, short: 6 },
  layerClear: 20,
  visualTask: 3,
  perExerciseMinute: 5,
  dppByDifficulty: [0, 3, 5, 8, 12],
  interviewBase: [0, 15, 20, 30, 45],
  followUp: 5,
  decision: 5,
  bridgeHolds: 10,
  proof: { 1: 90, 2: 110 },
};

export const levelXp = (L) => Math.round(60 * Math.pow(L - 1, 1.8));
export function levelFor(xp) {
  let L = 1;
  while (levelXp(L + 1) <= xp) L++;
  const cur = levelXp(L), next = levelXp(L + 1);
  return { level: L, into: xp - cur, span: next - cur, next };
}

const DAY_START_H = 4;
export function dayKey(t) {
  const d = new Date(t - DAY_START_H * 3600000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dayIndex(t) {
  const d = new Date(t - DAY_START_H * 3600000);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}
export function weekStartIndex(t) {
  const di = dayIndex(t);
  const dow = (new Date(di * DAY_MS).getUTCDay() + 6) % 7;
  return di - dow;
}

const S0 = { again: 0.5, hard: 1.4, good: 3.7, easy: 13.8 };
const GROWTH = { hard: 0.6, good: 1, easy: 1.4 };
export const retrievability = (card, t) => {
  if (!card) return null;
  const days = Math.max(0, (t - card.last) / DAY_MS);
  return Math.pow(1 + (19 / 81) * days / card.S, -0.5);
};
function rateCard(card, rating, t) {
  if (!card) return { S: S0[rating], last: t, reps: 1, lapses: rating === 'again' ? 1 : 0, lastRating: rating };
  const R = retrievability(card, t);
  let S;
  if (rating === 'again') S = Math.max(0.3, card.S * 0.3);
  else S = card.S * (1 + 15 * Math.pow(card.S, -0.2) * (Math.exp(1 - R) - 1) * GROWTH[rating]);
  return { S, last: t, reps: card.reps + 1, lapses: card.lapses + (rating === 'again' ? 1 : 0), lastRating: rating };
}
export const spacingBonus = (intervalDays) => Math.min(2, 1 + 0.25 * Math.log2(1 + Math.max(0, intervalDays)));

export function emptyDerived() {
  return {
    xp: 0, ledger: [], paid: new Set(), q: {}, kc: {}, ex: {}, vt: new Set(), checkpoints: {}, seen: {}, visitedLayers: {},
    dpp: {}, interview: {}, followups: {}, decisions: {}, doubts: [], bridges: {}, mistakes: {}, activeDays: new Set(),
    proof: {}, practicedAt: {}, provenAt: {}, retainedAt: {}, lastLocation: null, milestones: [], lastTopic: null,
  };
}

function pay(d, key, amount, label, t, kind, topic) {
  if (d.noPay || amount <= 0 || d.paid.has(key)) return 0;
  d.paid.add(key);
  d.xp += amount;
  d.ledger.push({ key, xp: amount, label, t, kind, topic });
  d.activeDays.add(dayKey(t));
  return amount;
}

function milestone(d, id, label, t) {
  if (d.milestones.some((m) => m.id === id)) return;
  d.milestones.push({ id, label, t });
}

function logMistake(d, ev, mc, detail) {
  const key = mc || `kc:${(ev.kcs || ['?'])[0]}`;
  const m = d.mistakes[key] || (d.mistakes[key] = { key, mc: mc || null, kcs: ev.kcs || [], count: 0, confident: 0, items: [], first: ev.t, last: ev.t, cleanSince: 0, topic: ev.topic });
  m.count++;
  m.last = ev.t;
  m.cleanSince = 0;
  if (ev.confidence === 'sure') m.confident++;
  m.items.push({ id: ev.qid || ev.ex || ev.bridge, t: ev.t, ctx: ev.ctx, detail });
}

function creditClean(d, kcs, t) {
  for (const m of Object.values(d.mistakes)) {
    if (m.last < t && m.kcs.some((k) => kcs.includes(k))) m.cleanSince++;
  }
}

function rateKcs(d, kcs, rating, t) {
  for (const k of kcs || []) d.kc[k] = rateCard(d.kc[k], rating, t);
}

export function fold(events, content) {
  const d = emptyDerived();
  for (const ev of events) apply(d, ev, content);
  finalize(d, content, events);
  return d;
}

export const LEGACY_RULES = 'strata-core@1';
function apply(d, ev, content) {
  const t = ev.t ?? ev.ts;
  d.noPay = !!ev.rules && ev.rules !== LEGACY_RULES;
  if (ev.topic) d.lastTopic = ev.topic;
  switch (ev.type) {
    case 'visit': {
      d.lastLocation = { topic: ev.topic, layer: ev.layer, t };
      (d.visitedLayers[ev.topic] ||= new Set()).add(ev.layer);
      break;
    }
    case 'beat_seen': {
      (d.seen[ev.topic] ||= new Set()).add(ev.beat);
      break;
    }
    case 'answer': {
      const st = d.q[ev.qid] || (d.q[ev.qid] = { attempts: 0, firstCorrect: null, lastCorrect: null, lastChoice: null, t: 0, everCorrect: false });
      const first = st.attempts === 0;
      st.attempts++;
      st.lastCorrect = ev.correct;
      st.lastChoice = ev.choice;
      st.t = t;
      if (first) st.firstCorrect = ev.correct;
      if (ev.correct) st.everCorrect = true;
      if (ev.ctx === 'predict' || ev.ctx === 'bridge') break;
      const rating = !ev.correct ? 'again' : (!first || ev.hinted) ? 'hard' : ev.confidence === 'sure' ? 'easy' : ev.confidence === 'guess' ? 'hard' : 'good';
      const before = Object.fromEntries((ev.kcs || []).map((k) => [k, d.kc[k]]));
      rateKcs(d, ev.kcs, rating, t);
      if (!ev.correct) logMistake(d, ev, ev.misconception, ev.choiceLabel);
      else creditClean(d, ev.kcs || [], t);
      if (ev.ctx === 'lesson' || ev.ctx === 'checkpoint') {
        if (first && ev.correct) pay(d, `q:${ev.qid}`, XP.check[ev.kind] || 4, `Check, first try${ev.hinted ? ' (hinted)' : ''}`, t, 'check', ev.topic);
      } else if (ev.ctx === 'dpp' && ev.correct) {
        let amt = XP.dppByDifficulty[ev.difficulty || 1];
        let label = `DPP ${'★'.repeat(ev.difficulty || 1)}`;
        if (ev.review) {
          const card = before[(ev.kcs || [])[0]];
          if (card) {
            const R = retrievability(card, t);
            const interval = (t - card.last) / DAY_MS;
            if (R < 0.9) { amt = Math.round(amt * spacingBonus(interval)); label += ` · spaced review ×${spacingBonus(interval).toFixed(2)}`; }
            else { label += ' · review (not due yet)'; }
          }
        }
        pay(d, `dpp:${ev.day}:${ev.qid}`, amt, label, t, 'dpp', ev.topic);
      }
      break;
    }
    case 'checkpoint': {
      const k = `${ev.topic}:${ev.layer}`;
      const c = d.checkpoints[k] || (d.checkpoints[k] = { passed: false, best: 0, attempts: 0 });
      c.attempts++;
      c.best = Math.max(c.best, ev.score);
      if (ev.passed && !c.passed) {
        c.passed = true; c.t = t;
        pay(d, `layer:${k}`, XP.layerClear, `Layer cleared: ${ev.layer}`, t, 'layer', ev.topic);
        milestone(d, 'first-layer', 'First layer cleared', t);
      }
      break;
    }
    case 'visual_task': {
      d.vt.add(`${ev.visual}:${ev.task}`);
      pay(d, `vt:${ev.visual}:${ev.task}`, XP.visualTask, 'Visual task solved', t, 'visual', ev.topic);
      break;
    }
    case 'exercise_hint': {
      const e = d.ex[ev.ex] || (d.ex[ev.ex] = { status: 'attempted', hints: 0, runs: 0 });
      e.hints = Math.max(e.hints, ev.level);
      if (!e.passT) e.assistedAttempt = true;
      break;
    }
    case 'exercise_reveal': {
      const e = d.ex[ev.ex] || (d.ex[ev.ex] = { status: 'attempted', hints: 0, runs: 0 });
      e.revealed = true;
      if (!e.passT) e.status = 'revealed';
      e.revealT ||= t;
      break;
    }
    case 'exercise_run': {
      const e = d.ex[ev.ex] || (d.ex[ev.ex] = { status: 'attempted', hints: 0, runs: 0 });
      e.runs++;
      break;
    }
    case 'exercise_submit': {
      const e = d.ex[ev.ex] || (d.ex[ev.ex] = { status: 'attempted', hints: 0, runs: 0 });
      e.submits = (e.submits || 0) + 1;
      e.lastResults = ev.results;
      const full = Math.round((ev.est || 5) * XP.perExerciseMinute);
      if (!ev.passed) {
        for (const r of ev.results || []) if (!r.passed && r.misconception) logMistake(d, { ...ev, kcs: ev.kcs }, r.misconception, `test “${r.name}” failed`);
        rateKcs(d, ev.kcs, 'again', t);
        break;
      }
      const assisted = e.hints > 0 || e.assistedAttempt;
      if (!e.passT) {
        e.passT = t;
        if (e.revealed) { e.status = 'revealed-passed'; }
        else if (assisted) { e.status = 'assisted'; pay(d, `ex:${ev.ex}`, Math.round(full / 2), `Exercise passed with hints (½ now, ½ on a clean redo)`, t, 'exercise', ev.topic); }
        else { e.status = 'passed'; pay(d, `ex:${ev.ex}`, full, `Exercise passed, no help`, t, 'exercise', ev.topic); }
        rateKcs(d, ev.kcs, assisted || e.revealed ? 'hard' : 'good', t);
        creditClean(d, ev.kcs || [], t);
        if (e.status === 'passed') milestone(d, 'first-clean-exercise', 'First exercise passed with no help', t);
      } else if ((e.status === 'assisted' || e.status === 'revealed-passed') && ev.clean && dayIndex(t) - dayIndex(e.passT) >= 2) {
        const owed = e.status === 'assisted' ? full - Math.round(full / 2) : full;
        pay(d, `redeem:${ev.ex}`, owed, 'Redemption: clean redo after 2+ days', t, 'exercise', ev.topic);
        e.status = 'redeemed';
        rateKcs(d, ev.kcs, 'good', t);
        milestone(d, 'first-redemption', 'First redemption: solved it alone later', t);
      }
      break;
    }
    case 'dpp_open': {
      d.dpp[ev.day] ||= { items: ev.items, focus: ev.focus, submitted: false, opened: t };
      break;
    }
    case 'dpp_submit': {
      const s = d.dpp[ev.day] || (d.dpp[ev.day] = { items: ev.items || [] });
      s.submitted = true; s.score = ev.score; s.total = ev.total; s.t = t; s.elapsed = ev.elapsed; s.answers = ev.answers;
      d.activeDays.add(dayKey(t));
      if (ev.total && ev.score / ev.total >= 0.8) milestone(d, 'clean-sheet', 'Clean sheet: ≥ 80% on a DPP', t);
      break;
    }
    case 'interview': {
      const st = d.interview[ev.iq] || (d.interview[ev.iq] = { best: 0, attempts: 0, paid: 0 });
      st.attempts++;
      st.best = Math.max(st.best, ev.coverage);
      st.last = { coverage: ev.coverage, covered: ev.covered, t };
      if (ev.coverage >= 0.5) {
        const target = Math.round(XP.interviewBase[ev.difficulty || 2] * ev.coverage);
        const owed = target - st.paid;
        if (owed > 0) {
          const key = `iv:${ev.iq}:${st.attempts}`;
          pay(d, key, owed, st.paid ? `Interview answer improved (${Math.round(ev.coverage * 100)}% coverage)` : `Interview answer, ${Math.round(ev.coverage * 100)}% rubric coverage`, t, 'interview', ev.topic);
          st.paid = target;
        }
      }
      rateKcs(d, ev.kcs, ev.coverage >= 0.7 ? 'good' : ev.coverage >= 0.4 ? 'hard' : 'again', t);
      break;
    }
    case 'followup': {
      d.followups[`${ev.iq}:${ev.fu}`] = { covered: ev.covered, t };
      if (ev.covered) pay(d, `fu:${ev.iq}:${ev.fu}`, XP.followUp, 'Follow-up handled', t, 'interview', ev.topic);
      break;
    }
    case 'decision': {
      if (d.decisions[ev.cs]) break;
      d.decisions[ev.cs] = { option: ev.option, verdict: ev.verdict, t };
      if (ev.verdict === 'best') pay(d, `cs:${ev.cs}`, XP.decision, 'Case study: made the best call first', t, 'realworld', ev.topic);
      if (ev.verdict === 'trap') logMistake(d, { ...ev, kcs: ev.kcs || [] }, null, `case study “${ev.cs}”: picked a trap`);
      break;
    }
    case 'doubt': {
      d.doubts.push({ id: ev.id, t, ctx: ev.ctx, text: ev.text, answer: ev.answer ?? null, matched: ev.matched, status: 'open', mocked: ev.mocked ?? true, topic: ev.topic, provider: ev.provider || null, model: ev.model || null, turns: [], usage: null });
      break;
    }
    case 'doubt_ask': {
      const x = d.doubts.find((y) => y.id === ev.doubt);
      if (x) x.turns.push({ q: ev.text, a: null, t });
      break;
    }
    case 'doubt_reply': {
      const x = d.doubts.find((y) => y.id === ev.doubt);
      if (!x) break;
      const turn = ev.turn ? x.turns[ev.turn - 1] : null;
      const reply = { mocked: !!ev.mocked, provider: ev.provider || null, model: ev.model || null, effort: ev.effort || null, latency_ms: ev.latency_ms ?? null, reason: ev.reason || null };
      if (turn) Object.assign(turn, { a: ev.answer, ...reply, usage: ev.usage ? { ...ev.usage } : null });
      else Object.assign(x, { answer: ev.answer, matched: ev.matched ?? x.matched, ...reply });
      if (ev.thread) x.thread = ev.thread;
      if (ev.disagrees) x.disagrees = true;
      if (ev.usage) x.usage = sumUsage(x.usage, ev.usage);
      break;
    }
    case 'doubt_followup': {
      const x = d.doubts.find((y) => y.id === ev.doubt);
      if (x) { x.deeper = ev.answer; x.stillConfused = (x.stillConfused || 0) + 1; }
      break;
    }
    case 'doubt_resolve': {
      const x = d.doubts.find((y) => y.id === ev.doubt);
      if (x && x.status === 'open') { x.status = 'resolved'; x.resolvedBy = ev.by; x.resolvedT = t; }
      break;
    }
    case 'bridge_applied': {
      d.bridges[ev.block.id] = { block: ev.block, ...(ev.anchor ? { anchor: ev.anchor } : {}), status: 'live', t, doubt: ev.doubt, verified: null, upstream: false };
      const x = d.doubts.find((y) => y.id === ev.doubt);
      if (x) x.bridge = ev.block.id;
      break;
    }
    case 'bridge_reverted': {
      if (d.bridges[ev.id]) { d.bridges[ev.id].status = 'reverted'; d.bridges[ev.id].revertedT = t; }
      break;
    }
    case 'bridge_reapplied': {
      if (d.bridges[ev.id]) d.bridges[ev.id].status = 'live';
      break;
    }
    case 'bridge_verify': {
      const b = d.bridges[ev.id];
      if (!b) break;
      b.attempts = (b.attempts || 0) + 1;
      if (ev.correct) {
        b.verified = true; b.verifiedT ||= t;
        pay(d, `bridge:${ev.id}`, XP.bridgeHolds, 'Bridge holds: your doubt is resolved', t, 'bridge', ev.topic);
        rateKcs(d, ev.kcs, 'good', t);
        const x = d.doubts.find((y) => y.id === b.doubt);
        if (x && x.status === 'open') { x.status = 'resolved'; x.resolvedBy = 'bridge'; x.resolvedT = t; }
        milestone(d, 'first-bridge', 'First bridge held: a doubt became understanding', t);
      } else {
        if (b.verified !== true) b.verified = false;
        rateKcs(d, ev.kcs, 'again', t);
        logMistake(d, { ...ev, bridge: ev.id }, ev.misconception, 'bridge check missed');
      }
      break;
    }
    case 'bridge_upstream': {
      if (d.bridges[ev.id]) d.bridges[ev.id].upstream = t;
      break;
    }
    case 'proof': {
      const k = `${ev.topic}:${ev.set}`;
      const p = d.proof[k] || (d.proof[k] = { attempts: 0, passed: false });
      p.attempts++; p.last = { score: ev.score, total: ev.total, t };
      for (const r of ev.results || []) {
        rateKcs(d, r.kcs, r.correct ? 'good' : 'again', t);
        if (!r.correct) logMistake(d, { ...ev, kcs: r.kcs, qid: r.qid }, r.misconception, 'proof item missed');
      }
      if (ev.passed && !p.passed) {
        p.passed = true; p.t = t;
        if (ev.set === 1) { d.provenAt[ev.topic] = t; milestone(d, 'first-proven', 'First topic Proven', t); }
        if (ev.set === 2) { d.retainedAt[ev.topic] = t; milestone(d, 'first-retained', 'First topic Retained', t); }
        pay(d, `proof:${ev.topic}:${ev.set}`, XP.proof[ev.set], ev.set === 1 ? 'Proof check passed: Proven' : 'Retained check passed', t, 'proof', ev.topic);
      }
      break;
    }
    default:
      break;
  }
  if (ev.topic) markPracticed(d, ev.topic, content, t);
}

export function practicedStatus(d, topicId, content) {
  const topic = content.topics[topicId];
  if (!topic || topic.status === 'stub') return { practiced: false, layers: 0, exercises: 0, needEx: 0 };
  const layers = ['basics', 'intermediate', 'advanced'].filter((l) => d.checkpoints[`${topicId}:${l}`]?.passed).length;
  const exs = topic.hands_on?.exercises || [];
  const passed = exs.filter((e) => d.ex[e.id]?.passT).length;
  const needEx = Math.min(exs.length, 5);
  return { practiced: layers === 3 && passed >= needEx, layers, exercises: passed, needEx };
}

function markPracticed(d, topicId, content, t) {
  if (d.practicedAt[topicId] || d.noPay) return;
  if (practicedStatus(d, topicId, content).practiced) {
    d.practicedAt[topicId] = t;
    d.milestones.push({ id: `practiced:${topicId}`, label: `Practiced: ${content.topics[topicId]?.title}`, t });
  }
}

function finalize(d) {
  for (const m of Object.values(d.mistakes)) m.status = m.cleanSince >= 2 ? 'resolved' : 'active';
}

export function topicEvidence(d, topicId) {
  if (d.retainedAt[topicId]) return 'retained';
  if (d.provenAt[topicId]) return 'proven';
  if (d.practicedAt[topicId]) return 'practiced';
  if (d.visitedLayers[topicId]?.size || d.seen[topicId]?.size) return 'learning';
  return 'new';
}

export const EVIDENCE_LABEL = { new: 'Not started', learning: 'Learning', practiced: 'Practiced', proven: 'Proven', retained: 'Retained' };

export function kcHealth(d, kcId, now) {
  const c = d.kc[kcId];
  return c ? retrievability(c, now) : null;
}

export function topicHealth(d, topic, now) {
  const rs = (topic.kcs || []).map((k) => kcHealth(d, k.id, now)).filter((x) => x != null);
  if (!rs.length) return null;
  return rs.reduce((a, b) => a + b, 0) / rs.length;
}

export const healthTier = (r) => (r == null ? 'none' : r >= 0.9 ? 'fresh' : r >= 0.8 ? 'fading' : 'rusty');

export function proofAvailability(d, topicId, now) {
  const practiced = d.practicedAt[topicId];
  const proven = d.provenAt[topicId];
  if (!practiced) return { set: 1, open: false, reason: 'Unlocks the calendar day after the topic is Practiced.' };
  if (!proven) {
    const open = dayIndex(now) > dayIndex(practiced);
    return { set: 1, open, reason: open ? 'Unseen items, no help, a later day: this is what “Proven” means.' : 'Come back tomorrow: proof must be on a later calendar day than practice.' };
  }
  if (d.retainedAt[topicId]) return { set: 2, open: false, done: true, reason: 'Retained. Reviews keep it fresh.' };
  const days = dayIndex(now) - dayIndex(proven);
  return { set: 2, open: days >= 7, reason: days >= 7 ? 'A transfer check in a new context, at least 7 days after proof.' : `Retained check unlocks in ${7 - days} day${7 - days === 1 ? '' : 's'}.` };
}

export function weekly(d, now, target) {
  const ws = weekStartIndex(now);
  const activeIdx = new Set([...d.activeDays].map((k) => {
    const [y, m, dd] = k.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, dd) / DAY_MS);
  }));
  const days = Array.from({ length: 7 }, (_, i) => ({ idx: ws + i, active: activeIdx.has(ws + i), today: ws + i === dayIndex(now), future: ws + i > dayIndex(now) }));
  const thisWeek = days.filter((x) => x.active).length;
  let streak = 0;
  for (let w = ws - 7; w > ws - 7 * 60; w -= 7) {
    let n = 0;
    for (let i = 0; i < 7; i++) if (activeIdx.has(w + i)) n++;
    if (n >= target) streak++; else break;
  }
  if (thisWeek >= target) streak++;
  return { days, thisWeek, target, streak, met: thisWeek >= target, totalDays: activeIdx.size };
}

export function dueKcs(d, now) {
  return Object.entries(d.kc)
    .map(([id, c]) => ({ id, R: retrievability(c, now), card: c }))
    .filter((x) => x.R < 0.9)
    .sort((a, b) => a.R - b.R);
}

export function weakestKcs(d, now, n = 4) {
  return Object.entries(d.kc)
    .map(([id, c]) => ({ id, R: retrievability(c, now), card: c }))
    .sort((a, b) => a.R - b.R)
    .slice(0, n);
}

export function layerProgress(d, topic, layer) {
  if (!topic.layers?.[layer]) return null;
  const L = topic.layers[layer];
  const seen = d.seen[topic.id] || new Set();
  const beats = L.beats.length;
  const seenN = L.beats.filter((b) => seen.has(b.id)).length;
  const checks = L.beats.flatMap((b) => b.blocks.filter((x) => x.type === 'check').map((x) => x.question.id));
  const correct = checks.filter((id) => d.q[id]?.everCorrect).length;
  const cp = d.checkpoints[`${topic.id}:${layer}`];
  const frac = clamp((seenN / beats) * 0.5 + (checks.length ? (correct / checks.length) * 0.25 : 0.25) + (cp?.passed ? 0.25 : 0), 0, 1);
  return { beats, seenN, checks: checks.length, correct, cleared: !!cp?.passed, frac };
}

export function sectionProgress(d, topic, section) {
  if (['basics', 'intermediate', 'advanced'].includes(section)) return layerProgress(d, topic, section);
  if (section === 'hands-on') {
    const exs = topic.hands_on?.exercises || [];
    const n = exs.filter((e) => d.ex[e.id]?.passT).length;
    return { frac: exs.length ? n / exs.length : 0, label: `${n}/${exs.length} passed`, cleared: n === exs.length && n > 0 };
  }
  if (section === 'interview') {
    const qs = topic.interview?.questions || [];
    const n = qs.filter((q) => (d.interview[q.id]?.best || 0) >= 0.7).length;
    return { frac: qs.length ? n / qs.length : 0, label: `${n}/${qs.length} ≥ 70%`, cleared: n === qs.length && n > 0 };
  }
  if (section === 'real-world') {
    const cs = topic.real_world?.case_studies || [];
    const n = cs.filter((c) => d.decisions[c.id]).length;
    return { frac: cs.length ? n / cs.length : 0, label: `${n}/${cs.length} decisions`, cleared: n === cs.length && n > 0 };
  }
  return { frac: 0 };
}
