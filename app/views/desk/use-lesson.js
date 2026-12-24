// What the learner did in a lesson, kept as the old lesson page keeps it (the same draft, so either page can open what
// the other saved): how far they came, every question, program and picture, and, new here, where they stopped last and
// which screens are done.
import { useState, useRef, useMemo } from '../../lib.js';
import { getDraft, setDraft } from '../../store.js';
import { restoreScreens, thenKey, sitKey, turnSig, picSig, foldSig } from '../../core/kept.js';
import { cellSig } from '../../core/cell.js';
import { hashOf } from '../../core/util.js';
import { stopsOf, openAt } from '../../core/stops.js';
import { draftOf } from '../../core/desk-layout.js';

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const draftKey = (courseId, topicId) => `screens:${courseId}:${topicId}`;
// A screen stays done as long as its job is the same.
const jobSig = (s) => hashOf(s.blocks.map(({ block: b }) => (b.type === 'code_cell' ? cellSig(b) : b.type === 'steps' ? b.items.map((x) => x.when || 0) : 0)));

export function useLesson({ courseId, topicId, L, finished = false, keep = true, carried = null }) {
  const key = draftKey(courseId, topicId);
  const stops = useMemo(() => stopsOf(L), [L]);
  const read = () => {
    const raw = keep ? getDraft(key) || draftOf(getDraft(`flow:${courseId}:${topicId}`), L) : null;
    const done = {};
    for (const s of L.steps) if (raw?.past?.includes(s.key)) done[s.key] = jobSig(s);
    for (const s of L.steps) if (isObj(raw?.done) && raw.done[s.key] === jobSig(s)) done[s.key] = raw.done[s.key];
    // a finished lesson is opened to look back at it: from its beginning, not at its last page
    // what he did on a screen that is worked on in files and a terminal (work-screen.js)
    const work = isObj(raw?.work) ? raw.work : {};
    const pads = isObj(raw?.pads) ? raw.pads : {};         // what he worked out beside an estimate (asks.js)
    return { ...restoreScreens(raw, L, finished, carried), done, work, pads, stop: finished && raw?.stop === 'end' ? '1' : raw?.stop ?? (finished ? '1' : null) };
  };
  const [st, setSt] = useState(read);
  const now = useRef(st);
  now.current = st;
  const N = L.steps.length;
  const save = (patch) => {
    const next = { ...now.current, ...patch(now.current) };
    now.current = next;
    setSt(next);
    if (keep) setDraft(key, { ...next, place: next.at > N ? 'recap' : L.steps[next.at - 1].key });
  };
  const put = (part, k, rec) => save((cur) => ({ [part]: { ...cur[part], [k]: rec } }));

  return {
    courseId, st, stops, N,
    open: (wanted) => openAt(stops, now.current, wanted),
    // the learner is at this stop now: how far they came never goes back
    visit(stop) {
      const at = stop.kind === 'screen' ? stop.s.n : stop.kind === 'part' ? stop.sit.to + 1 : stop.kind === 'keep' ? N + 1 : 1;
      const cur = now.current;
      if (cur.stop === stop.at && cur.at >= at) return;
      save((c) => ({ stop: stop.at, at: Math.max(c.at, at), recallDone: c.recallDone || stop.kind !== 'recall' }));
    },
    turn: (s, then) => now.current.turns[then ? thenKey(s) : s.key] || null,
    setTurn: (s, then, rec) => put('turns', then ? thenKey(s) : s.key, { ...rec, sig: turnSig((then ? s.then : s.turn).block) }),
    skip: (s) => now.current.skips[s.key] || null,
    setSkip: (s, rec) => put('skips', s.key, { ...rec, sig: turnSig(s.skip.block) }),
    recall: (b) => now.current.recall[b.id] || null,
    setRecall: (b, rec) => put('recall', b.id, { ...rec, sig: turnSig(b) }),
    cell: (c) => now.current.cells[c.id] || null,
    setCell: (c, rec) => put('cells', c.id, { ...rec, sig: cellSig(c) }),
    pic: (p) => now.current.pics[p.id] || null,
    setPic: (p, rec) => put('pics', p.id, { ...rec, sig: picSig(p) }),
    opened: (x) => !!now.current.opened?.[x.id],
    setOpened: (x, yes) => save((c) => { const opened = { ...c.opened }; if (yes) opened[x.id] = foldSig(x.block); else delete opened[x.id]; return { opened }; }),
    isDone: (s) => !!st.done[s.key],
    setDone: (s) => { if (!now.current.done[s.key]) put('done', s.key, jobSig(s)); },
    // sig: what the screen's steps and lines are; another text of the screen begins anew
    work: (s, sig) => { const w = now.current.work[s.key]; return w?.sig === sig ? w : { sig, steps: {}, ran: {} }; },
    setWork: (s, rec) => put('work', s.key, rec),
    pad: (s) => String(now.current.pads[s.key] ?? ''),
    setPad: (s, text) => put('pads', s.key, text),
    // what to keep was looked at: of a part (sit), or of the whole lesson
    shown: (sit) => (sit ? now.current.sitRecaps?.[sitKey(L, sit)] === true : now.current.recap === true),
    show: (sit) => (sit ? put('sitRecaps', sitKey(L, sit), true) : save(() => ({ recap: true }))),
  };
}
