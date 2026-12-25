// A part of a paper (a unit test, a second try, a recall) from its first question to handing it in: what is kept while it
// is open, how a program in it is judged, and what is written down at the end.
import { useState, useEffect, useRef } from '../lib.js';
import { emit, emitMany, getDraft, setDraft, now } from '../store.js';
import { gradeItem, isAnswered } from '../core/items.js';
import { READ_RULE } from '../core/evidence.js';
import { practiceFile, programOf, stoppedIn, checkStopped, checkSaid } from '../core/cell.js';
import { givenOf } from '../core/given.js';
import { runPython } from '../runner.js';
import { fetchHeldOut } from '../held-out.js';
import { setCtx } from './tutor.js';

// What a failed check says about this run, when it says something of its own.
const plain = (m) => (m && !/^(assertion failed|It should be true that)/.test(m) ? m : '');

// Runs a task's every check on a text, as hand-in does: { unavailable } when Python could not run at all, else whether
// it passed, each check's name, result and advice, and what stopped the program.
export async function checkCode(item, text) {
  const got = await fetchHeldOut(item), held = got || [];
  const all = [...item.tests.visible, ...held];
  const r = await runPython({ prelude: '', code: text, tests: all, file: practiceFile(item), given: givenOf(item), run: programOf(item) });
  const type = r.error?.type;
  if (type === 'HarnessError' || type === 'RuntimeUnavailable' || ((!got || !all.length) && !type)) return { unavailable: true, run: r, tests: all };
  const checks = all.map((t) => { const x = r.tests.find((y) => y.id === t.id), stopped = !x?.passed && stoppedIn(x) && !checkStopped(x); if (checkStopped(x) && !x.passed) return { name: t.name, shown: item.tests.visible.some((v) => v.id === t.id), passed: false, said: '', why: t.fail_md || checkSaid(x) }; return { name: t.name, shown: item.tests.visible.some((v) => v.id === t.id), passed: !!x?.passed && !r.error, said: x?.passed || stopped ? '' : plain(x?.message), why: x?.passed || stopped ? '' : t.fail_md || plain(x?.message) || '', ...(stopped ? { raised: x.raised || null, said: '' } : {}) }; });
  const stop = r.error ? { type: r.error.type, message: r.error.message, line: r.error.line ?? null } : null;
  return { correct: !r.error && all.length > 0 && checks.every((c) => c.passed), checks, error: stop ? `${stop.type}: ${stop.message}` : null, stop, run: r, tests: all };
}

export const written = (item, value) => typeof value === 'string' && value.trim() !== '' && value.trim() !== String(item.code).trim();

// Every program of a part tried with every check: { [item]: { correct, checks, error } }, or null when Python could not start.
async function recordsOf(items, answers, meta) {
  const records = {};
  for (const x of items.filter((y) => y.class === 'code' && written(y, answers[y.id]))) {
    const kept = meta[x.id]?.code;
    const c = kept?.ran === answers[x.id] && kept.checks ? kept : await checkCode(x, answers[x.id]);
    if (c.unavailable) return null;
    records[x.id] = { correct: !!c.correct, checks: c.checks, error: c.error || null };
  }
  return records;
}

export function submitPart(p, partNo, part, lookup, answers, meta, { timeout = false, stale = false, code = null } = {}) {
  const evs = [];
  let blanks = 0;
  if (code) evs.push(['paper.meta', { attempt: p.attempt, meta: { [`part${partNo}`]: { answers, checks: code } } }]);
  for (const id of part.items) {
    const it = lookup[id];
    if (!it) continue;
    const m = meta[id] || {};
    const res = it.class === 'code' ? (code ? (code[id] ? { correct: !!code[id].correct } : null) : m.code ? { correct: !!m.code.correct } : null) : isAnswered(it, answers[id]) ? gradeItem(it, answers[id]) : null;
    if (!res) blanks++;
    evs.push(['graded', { item: id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, ctx: 'paper', ref: p.attempt, slot: null, correct: !!res?.correct, blank: !res, ...(!res && (timeout || stale) ? { timeout: true } : {}), first: true, assisted: false, revealed: false, confidence: 'think', hints: 0, seconds: Math.round((m.ms || 0) / 1000), changes: m.changes || 0, misconception: res?.misconception || null, marked: false }]);
  }
  evs.push(['paper.submitted', { attempt: p.attempt, part: partNo, rule: READ_RULE, answered: part.items.length - blanks, blanks, minutes: Math.round(Object.values(meta).reduce((a, m) => a + (m.ms || 0), 0) / 60000) }]);
  emitMany(evs);
  setDraft(`paper:${p.attempt}:${partNo}`, undefined);
}

// A part with a clock that was left open on an earlier day: what was answered then counts.
export async function closeStale(p, partNo, lookup) {
  const saved = getDraft(`paper:${p.attempt}:${partNo}`) || {};
  const part = p.parts[partNo];
  const code = await recordsOf(part.items.map((id) => lookup[id]).filter(Boolean), saved.answers || {}, saved.meta || {});
  if (code) submitPart(p, partNo, part, lookup, saved.answers || {}, saved.meta || {}, { stale: true, code });
  return !!code;
}

// A part of a paper while it is open: what was answered, where the learner is, and handing it in. One stop more than
// there are questions: the last look over everything. timed: this part has a clock, and hands itself in when it is out.
// The page is the desk's (app/views/desk/paper.js).
export function usePart({ p, partNo, lookup, timed = false }) {
  const part = p.parts[partNo];
  const key = `paper:${p.attempt}:${partNo}`;
  const saved = getDraft(key) || {};
  const items = part.items.map((id) => lookup[id]).filter(Boolean);
  const [answers, setAnswers] = useState(saved.answers || {});
  const [meta, setMeta] = useState(saved.meta || {});
  const [cur, setCur] = useState(Math.min(saved.cur || 0, items.length));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const enter = useRef(now());
  const it = items[cur] || null;
  const startedAt = useRef(saved.startedAt || now());
  const given = useRef(false); // handed in: nothing of it is kept as a draft any more
  const said = useRef({});
  Object.assign(said.current, { answers, meta, cur });
  const keep = () => { if (!given.current) setDraft(key, { ...said.current, startedAt: startedAt.current }); };
  useEffect(keep, [answers, meta, cur]);
  useEffect(() => { setCtx({ topic: null, section: 'Test', beat: null, beatTitle: '', item: null, check: true }); }, []);
  const spent = (m) => (it ? { ...m, [it.id]: { ...(m[it.id] || {}), ms: (m[it.id]?.ms || 0) + (now() - enter.current) } } : m);
  const stamp = (i) => { const id = it?.id; const ms = now() - enter.current; enter.current = now(); if (id) setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), ms: (m[id]?.ms || 0) + ms, visited: true } })); setCur(i); window.scrollTo?.(0, 0); };
  // (kept at once: what he typed last comes just before he leaves the page)
  const setAns = (id, v) => { said.current.answers = { ...said.current.answers, [id]: v }; keep(); setAnswers((a) => ({ ...a, [id]: v })); setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), changes: (m[id]?.changes || 0) + 1 } })); };
  const onCode = (id) => (rec) => setMeta((m) => ({ ...m, [id]: { ...(m[id] || {}), code: rec } }));
  const done = (x) => (x.class === 'code' ? written(x, answers[x.id]) : isAnswered(x, answers[x.id]));
  const unrun = items.filter((x) => x.class === 'code' && written(x, answers[x.id]) && meta[x.id]?.code?.ran !== answers[x.id]);
  const answeredN = items.filter(done).length;
  const laterParts = p.manifest.topics.length > p.parts.reduce((a, x) => a + x.topics.length, 0);
  const handIn = async (timeout = false) => {
    setBusy(true); setProblem(null);
    const records = await recordsOf(items, said.current.answers, meta);
    if (!records) { setBusy(false); setProblem('Python could not start, so your code can’t be tried yet. Nothing is lost: hand it in again in a moment.'); return; }
    given.current = true;
    submitPart(p, partNo, part, lookup, said.current.answers, spent(meta), { code: records, timeout });
    location.hash = `#/analysis/${p.attempt}`;
  };
  const minutesLeft = () => (timed ? Math.max(0, part.minutes - (now() - startedAt.current) / 60000) : null);
  const [left, setLeft] = useState(minutesLeft);
  useEffect(() => { if (!timed) return; const t = setInterval(() => setLeft(minutesLeft()), 5000); return () => clearInterval(t); }, []);
  useEffect(() => { if (left === 0) handIn(true); }, [left === 0]);
  const note = (item, text) => emit('paper.flag', { attempt: p.attempt, item, reason: 'unclear', note: text });
  return { left, note, p, items, answers, meta, cur, it, stamp, setAns, onCode, done, unrun, answeredN, laterParts, busy, problem, handIn };
}
