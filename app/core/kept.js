// What the learner did, and the lesson as it is now. A saved answer, a picture's place, a program: each is kept with a
// short signature of the content it belongs to, and comes back only onto that same content, in a shape the page can
// show. Every page that keeps something goes through here. Pure; tests/core/kept.test.js.
import { gradeTurn, recased, answerOfTurn, initialTurn } from './turn.js';
import { keepsState, picShape, steppedFrom, playSteps, pauseBefore } from './diagram.js';
import { isCell, cleanCell, folds, cellSig } from './cell.js';
import { hashOf } from './util.js';

const S = (b) => b?.spec || {};
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// ── a question ──
// One state per turn, saved with the learner's place: v (the value), s (idle · wrong · right · shown), n (wrong checks).
export const freshTurn = (block) => ({ v: initialTurn(block), s: 'idle', n: 0 });
export const attempted = (rec) => !!rec && (rec.s !== 'idle' || rec.n > 0);

// ── saved state against changed content ─────────────────────────────────────────────────────────────────────────────
// A saved answer comes back only onto the same question: the page keeps a short signature of the content beside each
// saved state (hashOf), and a value of the wrong shape for the question as it is now never reaches a form.
export const turnSig = (block) => hashOf({ form: block?.form, spec: block?.spec ?? null });
const isStr = (x) => typeof x === 'string';
export function validTurnValue(block, v) {
  const s = S(block);
  switch (block?.form) {
    case 'pick': {
      const ids = new Set((s.options || []).map((o) => o.id));
      return s.multi ? Array.isArray(v) && v.every((x) => ids.has(x)) && new Set(v).size === v.length : v === '' || (isStr(v) && ids.has(v));
    }
    case 'number': return s.typed === true ? isStr(v) && v.length <= 80 : typeof v === 'number' && Number.isFinite(v) && v >= s.min && v <= s.max;
    case 'open': return isObj(v) && isStr(v.text) && (v.again == null || isStr(v.again)) && (v.ticks == null || (isObj(v.ticks) && Object.values(v.ticks).every((x) => typeof x === 'boolean')));
    case 'order': {
      const ids = (s.items || []).map((x) => x.id);
      return Array.isArray(v) && v.length === ids.length && new Set(v).size === v.length && ids.every((id) => v.includes(id));
    }
    case 'sort': {
      const items = new Set((s.items || []).map((x) => x.id));
      const buckets = new Set((s.buckets || []).map((b) => b.id));
      return isObj(v) && Object.keys(v).every((k) => items.has(k) && buckets.has(v[k]));
    }
    case 'fill': return isObj(v) && Object.keys(v).every((k) => {
      const b = (s.blanks || []).find((x) => String(x.id) === k);
      return !!b && isStr(v[k]) && (!b.options || v[k] === '' || b.options.map(String).includes(v[k]));
    });
    case 'output': return isStr(v) && (!s.options || v === '' || s.options.includes(v));
    default: return false;
  }
}
// A saved turn as it can be shown now, or null (then the turn starts fresh).
export function cleanTurn(block, rec) {
  if (block?.form === 'open') return cleanOpen(block, rec, validTurnValue(block, rec?.v));
  if (!isObj(rec) || !['idle', 'wrong', 'right', 'shown'].includes(rec.s)) return null;
  const n = Number.isInteger(rec.n) && rec.n >= 0 ? rec.n : 0;
  if (rec.s === 'shown') return { v: answerOfTurn(block), s: 'shown', n };
  if (!validTurnValue(block, rec.v)) return null;
  const g = gradeTurn(block, rec.v);
  if (rec.s === 'right' && !g.correct) { const v = recased(block, rec.v); return v ? { v, s: 'right', n } : null; }
  if (rec.s === 'wrong' && !g.complete) return null;
  return { v: rec.v, s: rec.s, n };
}
export function cleanGuess(block, rec) {
  if (!isObj(rec) || !['idle', 'locked', 'skipped'].includes(rec.s)) return null;
  const ok = validTurnValue(block, rec.v);
  if (rec.s === 'skipped') return { v: ok ? rec.v : initialTurn(block), s: 'skipped' };
  if (!ok || (rec.s === 'locked' && !gradeTurn(block, rec.v).complete)) return null;
  return { v: rec.v, s: rec.s };
}

// ── a few sentences of his own ──
export const freshOpen = () => ({ v: { text: '', again: '', ticks: {} }, s: 'idle', n: 0 });

// A saved open answer as it can be shown now, or null. `ok`: the value has the right shape (validTurnValue).
export function cleanOpen(block, rec, ok) {
  if (!isObj(rec) || !['idle', 'pushback', 'review'].includes(rec.s) || !ok) return null;
  const s = S(block);
  const ids = new Set((s.rubric || []).map((r) => r.id));
  const v = { text: rec.v.text, again: rec.v.again || '', ticks: Object.fromEntries(Object.entries(rec.v.ticks || {}).filter(([k]) => ids.has(k))) };
  let st = rec.s;
  if (st !== 'idle' && !v.text.trim()) st = 'idle';
  if (st === 'pushback' && !s.pushback) st = 'review';
  if (st === 'review' && s.pushback && !v.again.trim()) st = 'pushback';
  const t = isObj(rec.tutor) && (Array.isArray(rec.tutor.verdicts) || typeof rec.tutor.error === 'string') ? rec.tutor : null;
  return { v, s: st, n: Number.isInteger(rec.n) && rec.n >= 0 ? rec.n : 0, ...(t && st === 'review' ? { tutor: t } : {}) };
}

// ── a picture ──
// A stepped picture's saved state (block.start, block.pauses): { at (the frame shown, 0-based), ask (the step whose
// pause question is open, or null), pauses: { [before]: a turn or guess record with its content signature, or
// { seen: true } for a note once shown } }, made to fit the picture as it is now. A record comes back only onto the
// same question (turnSig), as a lesson turn does.
// A sequence with fault toggles adds { fault (the place in use, or null), picks: { [place]: the outcome predicted } };
// a traceback with a tap question adds { tap: its turn record }.
export function cleanPics(block, raw) {
  if (!keepsState(block)) return null;
  const d = isObj(raw) ? raw : {};
  const out = {};
  const start = steppedFrom(block);
  if (start) {
    const n = playSteps(block).length;
    const at = Number.isInteger(d.at) ? Math.max(0, Math.min(n - 1, d.at)) : Math.min(n - 1, start - 1);
    const pauses = {};
    for (const p of block.pauses || []) {
      const rec = isObj(d.pauses) ? d.pauses[p.before] : null;
      if (!p?.turn && p?.note_md) { if (isObj(rec) && rec.seen === true) pauses[p.before] = { seen: true }; continue; }
      if (!p?.turn || !isObj(rec) || rec.sig !== turnSig(p.turn)) continue;
      const c = p.guess ? cleanGuess(p.turn, rec) : cleanTurn(p.turn, rec);
      if (c) pauses[p.before] = { ...c, sig: rec.sig };
    }
    const ask = Number.isInteger(d.ask) && d.ask === at + 2 && pauseBefore(block, at + 1) ? d.ask : null;
    Object.assign(out, { at, ask, pauses });
  }
  const f = block.kind === 'sequence' ? block.spec?.faults : null;
  if (f) {
    const ids = (f.points || []).map((p) => p.id);
    out.fault = d.fault === null || ids.includes(d.fault) ? d.fault : ids.includes(f.start) ? f.start : null;
    out.picks = Object.fromEntries(Object.entries(isObj(d.picks) ? d.picks : {}).filter(([k, v]) => ids.includes(k) && (f.outcomes || []).includes(v)));
  }
  const q = block.kind === 'traceback' ? block.spec?.ask?.turn : null;
  if (q) {
    const c = isObj(d.tap) && d.tap.sig === turnSig(q) ? cleanTurn(q, d.tap) : null;
    out.tap = c ? { ...c, sig: d.tap.sig } : null;
  }
  return out;
}
export const pauseDone = (p, rec) => !!rec && (!p.turn ? rec.seen === true : p.guess ? rec.s !== 'idle' : attempted(rec));
export const picSig = (b) => hashOf(picShape(b));
// A collapsed code block the learner opened stays open while its code is the same.
export const foldSig = (b) => hashOf({ code: b.code, lang: b.lang });

// ── a lesson in screens ──
const cellsOf = (s) => s.blocks.map((x) => x.block).filter((b) => isCell(b));
const picsOf = (s) => s.blocks.map((x) => x.block).filter((b) => b.type === 'diagram' && steppedFrom(b));
const cleanAny = (block, rec, guess) => (guess ? cleanGuess(block, rec) : cleanTurn(block, rec));
// a screen's second turn (then) is kept beside its first, under the screen's key with ":then"
export const thenKey = (s) => `${s.key}:then`;
export const sitKey = (L, sit) => L.steps[sit.from] ? L.steps[sit.from].key : `sit${sit.n}`;

// A saved draft, made to fit the lesson as it is now. at: screens revealed (1…N), N + 1 once the recap is out.
// carried: after a course update, the cells whose starter did not change, with the signatures they had before
// (reanchor.json, bridge/install.mjs). What was typed in one comes back; its verdict is for the new check to give.
export function restoreScreens(raw, L, finished, carried = null) {
  const d = isObj(raw) ? raw : {};
  const N = L.steps.length;
  const turns = {}, skips = {}, cells = {}, pics = {}, recall = {}, jumped = {}, sitRecaps = {}, opened = {};
  const keep = (into, k, block, saved, guess) => { if (block && isObj(saved) && saved.sig === turnSig(block)) { const c = cleanAny(block, saved, guess); if (c) into[k] = { ...c, sig: saved.sig }; } };
  for (const s of L.steps) {
    const k = s.key;
    keep(turns, k, s.turn?.block, isObj(d.turns) ? d.turns[k] : null, s.guess);
    keep(turns, thenKey(s), s.then?.block, isObj(d.turns) ? d.turns[thenKey(s)] : null, s.then?.guess);
    keep(skips, k, s.skip?.block, isObj(d.skips) ? d.skips[k] : null, false);
    for (const c of cellsOf(s)) {
      const cs = isObj(d.cells) ? d.cells[c.id] : null;
      if (!isObj(cs)) continue;
      const same = cs.sig === cellSig(c);
      if (!same && !carried?.[c.id]?.includes(cs.sig)) continue;
      const x = cleanCell(c, same || cs.s === 'idle' ? cs : { ...cs, s: 'ran' });
      if (x) cells[c.id] = { ...x, sig: cellSig(c) };
    }
    for (const p of picsOf(s)) { const ps = isObj(d.pics) ? d.pics[p.id] : null; if (isObj(ps) && ps.sig === picSig(p)) { const x = cleanPics(p, ps); if (x) pics[p.id] = { ...x, sig: ps.sig }; } }
    if (isObj(d.jumped) && d.jumped[k] === true) jumped[k] = true;
    for (const x of s.blocks) if (folds(x.block) && isObj(d.opened) && d.opened[x.id] === foldSig(x.block)) opened[x.id] = d.opened[x.id];
  }
  for (const r of L.recall) keep(recall, r.block.id, r.block, isObj(d.recall) ? d.recall[r.block.id] : null, true);
  for (const sit of L.sittings) if (sit.recap && isObj(d.sitRecaps) && d.sitRecaps[sitKey(L, sit)] === true) sitRecaps[sitKey(L, sit)] = true;
  let at = d.place === 'recap' ? N + 1 : L.steps.find((s) => s.key === d.place)?.n;
  if (at == null) at = clamp(Number.isInteger(d.at) ? d.at : 1, 1, N + 1);
  let recap = d.recap === true && at === N + 1;
  let recallDone = !L.recall.length || d.recallDone === true || at > 1;
  if (finished) { at = N + 1; recap = true; recallDone = true; }
  return { at, recallDone, recall, turns, skips, jumped, cells, pics, opened, recap, sitRecaps, all: d.all === true };
}
