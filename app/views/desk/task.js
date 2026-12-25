// Practice, a quick check, the questions of a mixed practice: one task at a time, on the same desk as a lesson. The words
// are on the left (the problem, its hints, his earlier tries), and on the right what the task works with: his program and
// every case it was tried with, or the script a question is about. What counts, and what comes back, is decided where it
// always was (app/views/runner.js gives the rows and takes the answers).
import { html, Md, useState, useEffect, useLayoutEffect, useRef, useMemo } from '../../lib.js';
import { getContent, now } from '../../store.js';
import { Ic, Key, Mark, Scene, on } from '../../looks/kit.js';
import { useCourseStory, unitOfLesson } from '../../looks/data.js';
import { gradeItem, isAnswered, emptyResponse, unopened } from '../../core/items.js';
import { isWritten, pointsOf, goodAnswer, selfCheck } from '../../core/written.js';
import { programOf } from '../../core/cell.js';
import { givenOf } from '../../core/given.js';
import { caughtUp } from '../../core/run-record.js';
import { said } from '../../core/said.js';
import { litKey } from '../../core/move.js';
import { promptShown } from '../../core/stops.js';
import { pyLines } from '../../core/codehtml.js';
import { unmark } from '../../core/util.js';
import { isProgram, taskFile, taskTitle, taskBody, rowTitles, askedIn, besideOf, taskMove, questionMove, solutionParts, sameProgram, headingOf, saysNothing, fileNamed } from '../../core/task.js';
import { canRun } from '../../core/alone.js';
import { useDesk, Frame } from './frame.js';
import { useProgram } from './use-program.js';
import { useRun } from './use-run.js';
import { drawsCharts } from '../../core/run-chart.js';
import { useCases } from './use-cases.js';
import { usePrompt } from './use-prompt.js';
import { seam } from './stage.js';
import { Words, Block } from './words.js';
import { Program } from './program.js';
import { Result } from './result.js';
import { Cases } from './cases.js';
import { Prompt } from './prompt.js';
import { Given } from './screen.js';
import { Tabs } from './tabs.js';
import { ItemForm, leftToDo, startOf } from './form.js';
import { Board, Told, useItemBoard } from './board.js';
import { namedByChoices } from '../../core/board.js';

const LOOK_MS = 4000;
const KEEP_TRIES = 12;
const bare = (code) => String(code).replace(/\s+/g, '').replace(/'/g, '"');
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* storage is blocked: it lives as long as the page */ } },
};
const parsed = (s) => { try { return JSON.parse(s); } catch { return null; } };

// The facts of a task stand on the page for the sheets and the tests, and the guide goes to his next move.
export function useFacts({ root, stage }, move, facts, place = move) {
  useLayoutEffect(() => {
    for (const [k, v] of Object.entries({ 'data-running': null, 'data-end': null, 'data-right': null, 'data-words-only': null, 'data-done': null, 'data-just-done': null, 'data-ready': true, ...facts, 'data-move': move })) {
      if (v == null || v === false) root.current.removeAttribute(k); else root.current.setAttribute(k, v === true ? '' : v);
    }
    stage.follow(place);
  });
}
// ⌘ Enter runs, ⌘ . stops, wherever the cursor is.
export function useRunKeys(start, run, when) {
  const keys = useRef();
  keys.current = (e) => {
    if (!(e.metaKey || e.ctrlKey) || !when) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); start(); } else if (e.key === '.' && run.running) { e.preventDefault(); e.stopPropagation(); run.stop(); }
  };
  useEffect(() => { const k = (e) => keys.current(e); window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true); }, []);
}
// After an error the broken line comes first, for a moment, or until he does something himself.
export function useFresh(end) {
  const [fresh, set] = useState(false);
  useEffect(() => {
    if (end?.how !== 'error') { set(false); return undefined; }
    set(true);
    const go = () => set(false);
    const timer = setTimeout(go, LOOK_MS);
    const by = ['wheel', 'pointerdown', 'keydown'];
    for (const t of by) window.addEventListener(t, go, { passive: true, capture: true });
    return () => { clearTimeout(timer); for (const t of by) window.removeEventListener(t, go, { capture: true }); };
  }, [end]);
  return fresh;
}
export const Seam = () => html`<div class="d-seam" role="separator" aria-orientation="vertical" aria-label="Width of the words" tabindex="0" ...${seam}></div>`;

// ── the left side ──────────────────────────────────────────────────────────────────────────────────────────────────
// Its tabs: the problem, the hints, his earlier tries.
export function Sides({ list, shown, onShow }) {
  if (list.length < 2) return null;
  const step = (e, i) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const next = (i + d + list.length) % list.length;
    onShow(list[next].id);
    e.currentTarget.parentElement.children[next]?.focus();
  };
  return html`<div class="d-sides" role="tablist" aria-label="The task">${list.map((t, i) => html`<button type="button" key=${t.id} class="d-side" role="tab" aria-selected=${t.id === shown} tabindex=${t.id === shown ? 0 : -1} data-testid=${`desk-side-${t.id}`} onClick=${() => onShow(t.id)} onKeyDown=${(e) => step(e, i)}><${Ic} n=${t.ic} />${t.name}${t.n > 0 && html`<small>${t.n}</small>`}</button>`)}</div>`;
}

function Hints({ item, k, onOpen, children }) {
  const { hints = [] } = item;
  const n = Math.min(k.hints || 0, hints.length);
  return html`${!n && html`<p class="d-block">Try it by yourself first. If you are stuck, a hint shows you the next step, and not the answer.</p>`}
    ${n > 0 && html`<ol class="d-block d-hints" data-testid="desk-hints">${hints.slice(0, n).map((h, i) => html`<li key=${i}><${Ic} n="hint" data-extra /><${Md} inline src=${h} /></li>`)}</ol>`}
    <div class="d-ways">${n < hints.length && html`<button type="button" class="d-key" data-testid="desk-hint" onClick=${() => onOpen(n + 1)}><span>${n ? 'Another hint' : 'Show me a hint'}</span></button>`}${children}</div>`;
}

export const Context = ({ item }) => item.context_md && item.kind !== 'trace' && html`<${Md} class="d-block" src=${item.context_md} />`;

// ── a program to write or to mend ──────────────────────────────────────────────────────────────────────────────────
const lines = (code) => String(code).replace(/\s+$/, '').split('\n');
// What of a try is worth seeing again: its own lines, not the ones the task gave him.
function ownLines(code, starter) {
  const had = new Set(lines(starter).map((l) => l.trimEnd()));
  const mine = lines(code).filter((l) => l.trim() && !had.has(l.trimEnd()));
  return (mine.length ? mine : lines(code)).slice(0, 8);
}

function Tries({ list, starter, code, item, right, onTake }) {
  const ours = solutionParts(item);
  const newest = [...list].reverse();
  const one = (t, i) => {
    const here = bare(t.code) === bare(code);
    return html`<li key=${t.at} data-is=${t.right ? 'ok' : undefined}><pre class="cm-s-dark cm-s-desk" dangerouslySetInnerHTML=${{ __html: pyLines(ownLines(t.code, starter).join('\n')).join('\n') }}></pre>
      <p class="d-try-signs">${t.signs ? t.signs.map((ok, j) => html`<${Mark} key=${j} is=${ok ? 'ok' : 'ne'} />`) : html`<${Mark} is=${t.end === 'error' ? 'bad' : 'stop'} />`}</p>
      ${here ? html`<p class="d-soft">in the editor now</p>` : html`<button type="button" class="d-quiet" data-testid="desk-try-back" onClick=${() => onTake(t.code)}><${Ic} n="undo" />Take this one back</button>`}</li>`;
  };
  const why = right && item.solution_md && html`<h2 class="d-block-name">Why it works</h2>
    ${sameProgram(ours.code, code) || !ours.code ? html`${ours.code && html`<p class="d-block">You wrote it just as we would.</p>`}<${Md} class="d-block" src=${ours.says} />` : html`<${Md} class="d-block" src=${ours.says} /><p class="d-block">Yours works, and that is what counts. This is our way, to compare:</p><${Block} block=${{ type: 'code', lang: 'python', kind: 'python', code: ours.code }} />`}`;
  if (!list.length) return html`<p class="d-block">Every version you run is kept here, so you can try something and always go back.</p>`;
  return html`${!right && html`<p class="d-block">Each version you ran, the newest first. Take one back whenever you like.</p>`}
    <ol class="d-block d-tries" data-testid="desk-tries">${newest.slice(0, right ? 1 : undefined).map(one)}</ol>
    ${why}
    ${right && newest.length > 1 && html`<h2 class="d-block-name">Your earlier tries</h2><ol class="d-block d-tries">${newest.slice(1).map(one)}</ol>`}`;
}

// k: what is kept of this row while the run lasts. onAnswered(result, meta), once: when it is right.
function TaskProgram({ row, item, k, runRef, desk, words, prompt, topic, answered, onAnswered }) {
  const { api } = desk;
  const [, redraw] = useState(0);
  const again = () => redraw((n) => n + 1);
  const file = taskFile(item);
  const starter = String(item.code ?? '');
  const key = `adhy.code-draft.${runRef}.${item.id}`;
  const triesKey = `adhy.code-tries.${runRef}.${item.id}`;
  const cell = useMemo(() => ({ type: 'code_cell', file, code: starter, given: item.given, run: item.run }), [item]);
  k.tries ||= parsed(store.get(triesKey)) || [];
  k.t0 ||= now();
  const program = useProgram({ cell, kept: { get: () => k.code ?? store.get(key) ?? item.kept, set: (code) => { k.code = code; if (!k.right) store.set(key, code); } } });
  const run = useRun();
  const { play, running } = run;
  const cases = useCases(item);
  const [text, setText] = useState({ stale: false, changed: false });
  const know = () => { const t = program.now(); const next = { stale: !!play && t !== play.rec.code, changed: bare(t) !== bare(starter) }; setText((o) => (o.stale === next.stale && o.changed === next.changed ? o : next)); };
  useEffect(know, [play, program.ready]);
  program.onOther((t) => { api.current?.set(t); know(); });
  const [walk, setWalk] = useState(true);
  const [side, setSide] = useState(k.right ? 'tries' : 'problem');
  const [front, setFront] = useState('file');

  const end = play?.arrived ? play.rec.end : null;
  const fresh = useFresh(end);
  const mine = cases.res?.play === play && play ? cases.res : null;
  const res = play ? mine : k.res || null;
  const right = !!k.right;
  const meta = () => ({ hints: k.hints || 0, revealed: !!k.seen, seconds: Math.round((now() - k.t0) / 1000) });

  // what came of a run: kept as a try, and when everything is right the task is answered, once
  useEffect(() => {
    if (!end || !play || play === k.play || (end.how === 'done' && (!mine || mine.busy))) return;
    if (end.how === 'broken') return;
    k.play = play;
    const { code } = play.rec;
    const rows = mine?.rows;
    k.res = rows ? { ...mine, play: null } : null;
    if (mine?.lost && !rows) { again(); return; }
    const last = k.tries.findIndex((t) => bare(t.code) === bare(code));
    if (last >= 0) k.tries.splice(last, 1);
    k.tries.push({ code, at: Date.now(), right: !!mine?.right, end: end.how, signs: rows ? rows.map((r) => r.is === 'ok') : null });
    k.tries = k.tries.slice(-KEEP_TRIES);
    if (mine?.right && !k.right) {
      k.right = true;
      k.code = code;
      store.set(key, null);
      store.set(triesKey, null);
      if (!answered) onAnswered({ correct: true, code }, meta());
      setSide('tries');
    } else if (!k.right) {
      if (rows && !mine.right && !mine.lost) k.fails = (k.fails || 0) + 1;
      k.meta = meta();
      store.set(triesKey, JSON.stringify(k.tries));
    }
    again();
  }, [end, mine]);

  // what `>>>` can reach beside this task (core/prompt-load.js)
  const about = { id: row.key, file, given: item.given, run: programOf(item) };
  async function start() {
    if (run.running) return;
    if (!(await program.save())) return;
    prompt.ran(about.id, program.now());
    run.start({ file, code: program.now(), mine: false, given: givenOf(item), starter: programOf(item) || undefined,
      steps: walk && !matchMedia('(prefers-reduced-motion: reduce)').matches && !desk.plain, ended: cases.look });
  }
  useRunKeys(start, run, front === 'file');

  const move = taskMove({
    waiting: !!play?.rec.waiting && running && caughtUp(play), running, checking: end?.how === 'done' && (!mine || mine.busy),
    how: end ? (end.how === 'stopped' && end.why !== 'user' ? 'ended' : end.how) : null, fresh, stale: text.stale, changed: text.changed, right,
  });
  const lit = litKey(move, { running });
  const wanted = front !== 'file' && ['run', 'edit', 'line'].includes(move) ? 'file' : null;
  const ok = end?.how === 'done' && !text.stale && mine?.right;
  useFacts(desk, move, { 'data-running': running, 'data-end': end && !text.stale ? end.how : null, 'data-right': ok, 'data-done': right, 'data-just-done': right && !answered, 'data-ready': program.ready }, wanted ? 'tab' : move);

  const tabs = [{ id: 'file', name: file, is: 'practice' }, ...givenOf(item).map((g) => ({ id: `given-${g.name}`, name: g.name, is: 'given', g })), ...(topic && promptShown(topic, 1e3) ? [{ id: 'prompt', name: '>>>', is: 'prompt' }] : [])];
  const row_ = html`<${Tabs} tabs=${tabs} shown=${front} wanted=${wanted} onShow=${setFront} />`;
  const take = async (code) => { if (await program.take(code)) again(); };
  const box = useRef();
  useEffect(() => { box.current?.scrollTo({ top: 0 }); }, [side]);

  // the solution: after a try that did not work, or when the hints are used up
  const noHints = !(item.hints?.length > (k.hints || 0));
  const canSee = !right && item.solution_md && (k.fails > 0 || (item.hints?.length && noHints)) && noHints;
  const ours = solutionParts(item);
  const sides = [{ id: 'problem', name: 'Problem', ic: 'box' }, ...(item.hints?.length || item.solution_md ? [{ id: 'hints', name: 'Hints', ic: 'hint' }] : []), { id: 'tries', name: 'Your tries', ic: 'undo', n: k.tries.length }];
  const title = { problem: html`<${Md} inline src=${taskTitle(item)} />`, hints: 'Hints', tries: 'Your tries' }[side];

  const plain = said({ play, stale: text.stale, idle: 'Each line lights up when Python comes to it.' });
  const show = res?.rows?.length && (!play || end) ? res : !play && cases.first; // no row to show: what was printed stays
  const idle = item.tests.held ? 'This is what it is checked for. Run checks all of it.' : cases.first ? 'These are the values it will be tried with. Run tries them all.' : 'Write it in the file, then press Run. Then you see here what it does with different values.';
  const sentence = text.stale && res?.rows ? { is: 'idle', head: typeof plain.head === 'string' ? plain.head : 'You changed the program', more: typeof plain.more === 'string' ? plain.more : '' } : show?.head ? { is: res.is, head: res.head, more: res.lost || res.more } : { is: 'idle', head: 'Not run yet', more: idle };

  return html`<${Words} ...${words} title=${title} kicker=${side === 'problem' ? words.kicker : null} box=${box} lit=${lit === 'next'} top=${html`<${Sides} list=${sides} shown=${side} onShow=${setSide} />`}>
      ${side === 'problem' && html`<${Md} class="d-block" src=${taskBody(item)} /><${Context} item=${item} />`}
      ${side === 'hints' && html`<${Hints} item=${item} k=${k} onOpen=${(n) => { k.hints = n; again(); }}>
        ${canSee && !k.seen && html`<button type="button" class="d-quiet" data-testid="desk-solution" onClick=${() => { k.seen = true; again(); }}>Show me one way</button>`}</${Hints}>
        ${k.seen && !right && html`<h2 class="d-block-name">One way to write it</h2><${Md} class="d-block" src=${ours.says} />${ours.code && html`<${Block} block=${{ type: 'code', lang: 'python', kind: 'python', code: ours.code }} />`}<p class="d-block">Read it until you could say why each line is there. Then write it yourself, without looking.</p>`}`}
      ${side === 'tries' && html`<${Tries} list=${k.tries} starter=${starter} code=${program.now()} item=${item} right=${right} onTake=${take} />`}
    </${Words}><${Seam} />
    <div class="d-desk" data-cases data-charts=${on(drawsCharts(cell))} data-shows=${front === 'file' ? 'file' : front === 'prompt' ? 'prompt' : 'given'}>
      ${program.ready && html`<${Program} api=${api} program=${program} cell=${cell} mine=${false} play=${play} running=${running} stale=${text.stale} lit=${wanted ? null : lit} hidden=${front !== 'file'}
        steps=${walk} onSteps=${() => setWalk(!walk)} onRun=${start} onStop=${run.stop} onTyped=${(t) => { program.typed(t); know(); }} onFresh=${text.changed ? () => take(starter) : null}>${front === 'file' && row_}</${Program}>`}
      ${front === 'file' && (show ? html`<${Cases} rows=${show.rows} file=${file} starter=${programOf(item)} sentence=${sentence} old=${text.stale && !!res?.rows} onPoint=${(n) => api.current?.point(n)} />`
      : html`<${Result} play=${play} stale=${text.stale} file=${file} idle=${idle} want=${null} cell=${cell} res=${mine && { play, busy: mine.busy, lost: mine.lost }} onMore=${run.more} onSend=${run.send}
        onPoint=${(n) => api.current?.point(n)} onLine=${(n, error) => { api.current?.show(n); api.current?.goTo(n, error?.col); }} />`)}
      ${front === 'prompt' && html`<${Prompt} prompt=${prompt} about=${about}>${row_}</${Prompt}>`}
      ${tabs.filter((t) => t.is === 'given' && t.id === front).map((t) => html`<${Given} key=${t.id} g=${t.g}>${row_}</${Given}>`)}
    </div>`;
}

// ── a question ─────────────────────────────────────────────────────────────────────────────────────────────────────
// The script it is about stands on the desk. It can be run once the question is answered: then it shows why.
export function Script({ code, item, desk, open, move, waiting, scene }) {
  const { api } = desk;
  const cell = useMemo(() => ({ type: 'code_cell', file: /\.py$/.test(item.file || '') ? item.file : fileNamed(item) || 'script.py', code, given: item.given, run: item.run }), [item]);
  const keep = useRef(code);
  const program = useProgram({ cell, kept: { get: () => keep.current, set: (t) => { keep.current = t; } } });
  const run = useRun();
  const { play, running } = run;
  const [walk, setWalk] = useState(true);
  const [stale, setStale] = useState(false);
  program.onOther((t) => { api.current?.set(t); setStale(!!play && t !== play.rec.code); });
  const start = async () => { if (!open || run.running) return; await program.save(); setStale(false); run.start({ file: cell.file, code: program.now(), mine: false, given: givenOf(item), starter: programOf(item) || undefined, steps: walk && !desk.plain, ended: () => {} }); };
  // a part of a program, or one that asks for what is not there, is for reading: no Run, and no result to wait for
  const runs = useMemo(() => canRun(code, item), [code, item]);
  useRunKeys(start, run, open && runs);
  const end = play?.arrived ? play.rec.end : null;
  const waits = !!play?.rec.waiting && running && caughtUp(play);
  useFacts(desk, move, { 'data-running': running, 'data-end': end && !stale ? end.how : null, 'data-done': open, 'data-ready': program.ready }, waits ? 'type' : move);
  const tabs = [{ id: 'file', name: cell.file, is: 'example' }];
  return html`<div class="d-desk" data-shows="file" data-reads data-no-run=${runs ? null : ''}>
    ${program.ready && html`<${Program} api=${api} program=${program} cell=${open && runs ? cell : { ...cell, readonly: true }} key=${open ? 'open' : 'closed'} noRun=${!runs} mine=${false} sample play=${play} running=${running} stale=${stale} lit=${null} steps=${walk} onSteps=${() => setWalk(!walk)}
      onRun=${start} onStop=${run.stop} closed=${!open} onTyped=${(t) => { program.typed(t); setStale(!!play && t !== play.rec.code); }}><${Tabs} tabs=${tabs} shown="file" onShow=${() => {}} /></${Program}>`}
    ${!runs && scene && html`<${Scene} of="rest" ...${scene} still />`}
    ${runs && html`<${Result} play=${play} stale=${stale} file=${cell.file} idle=${open ? 'Now you can run it, and change it, and see for yourself.' : waiting} want=${null} cell=${cell} res=${null} onMore=${run.more} onSend=${run.send}
      onPoint=${(n) => api.current?.point(n)} onLine=${(n, error) => { api.current?.show(n); api.current?.goTo(n, error?.col); }} />`}
  </div>`;
}
// Without one: what the question is about, or what the look has for such a place.
export const NoScript = ({ desk, move, done, scene, board }) => {
  const has = board.pieces.length > 0;
  useFacts(desk, move, { 'data-words-only': !has, 'data-done': done });
  return has ? html`<${Board} board=${board} scene=${scene} />` : html`<${Scene} of="beside" ...${scene} />`;
};

function TaskQuestion({ row, item, k, desk, words, scene, profiles, comesBack, onAnswered }) {
  const [, redraw] = useState(0);
  const again = () => redraw((n) => n + 1);
  k.t0 ||= now();
  if (!('v' in k)) k.v = startOf(item, emptyResponse(item));
  const { md, code, below } = useMemo(() => besideOf(item), [item]);
  const { head: heading, rest } = headingOf(md, { beside: !!code });
  const board = useItemBoard(item, rest, below, !!code);
  const [side, setSide] = useState('problem');
  const res = k.res || null;
  const ready = isAnswered(item, k.v);
  const move = questionMove({ answered: !!res, ready });
  const box = useRef();
  const meta = () => ({ hints: k.hints || 0, seconds: Math.round((now() - k.t0) / 1000) });
  const give = (r) => { k.res = r; onAnswered(r, meta()); setSide('problem'); again(); };
  const check = () => { const r = ready && !res && gradeItem(item, k.v, {}); if (r) give(r); };
  // the answer comes into view, and Enter goes on
  const had = useRef(!!res);
  useEffect(() => {
    if (!res || had.current) return;
    had.current = true;
    box.current?.querySelector('.d-verdict')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    document.querySelector('.d-onward')?.focus({ preventScroll: true });
  }, [res]);
  const said_ = res && !res.correct && (res.commonWrong || (item.options || []).some((o) => (o.id === k.v || [k.v].flat().includes(o.id)) && o.why_md) || res.rows);
  const why = res && !res.correct && (!said_ || res.skipped) ? unopened(item.solution_md) || item.hints?.[0] || null : null;
  const worked = res && (res.correct ? item.solution_md : unopened(item.solution_md));
  const more = worked && worked !== why;
  // what the right answer he gave says for itself: it stands beside "Right."
  const because = res?.correct && item.kind !== 'multi' && item.options?.find((o) => o.id === k.v)?.why_md;
  // a short reason is said at once after a right answer: it tells a lucky one from an understood one
  const brief = res?.correct && !because && more && worked.split(/\s+/).length <= 50 && !worked.includes('```');
  const say = res && (res.correct ? (item.kind === 'multi' ? 'Every one is right.' : 'Right.') : res.skipped ? 'Here is how it goes.' : res.partial > 0 ? `Not yet: ${Math.round(res.partial * 100)}% of it is right.` : 'Not yet.');
  const sides = [{ id: 'problem', name: 'Question', ic: 'box' }, ...(item.hints?.length ? [{ id: 'hints', name: 'Hints', ic: 'hint' }] : [])];
  const asked = move === 'guess' && side === 'problem';
  const titled = titleOf(item, heading, side);
  const told = html`<${Told} board=${namedByChoices(board, item)} />`;
  return html`<${Words} ...${words} ...${titled} kicker=${side === 'hints' ? null : words.kicker} asked=${asked} lit=${move === 'next'} box=${box} top=${html`<${Sides} list=${sides} shown=${side} onShow=${setSide} />`}>
      ${side === 'hints' ? html`<${Hints} item=${{ ...item, hints: item.hints.slice(0, 2) }} k=${k} onOpen=${(n) => { k.hints = n; again(); }} />` : html`${titled.titleIs === 'none' ? html`<div class="d-lead" data-place=${asked ? 'guess' : undefined}>${told}</div>` : told}
      <div class="d-block d-asked" data-item=${item.id} data-kind=${item.kind} data-state=${res ? (res.correct ? 'right' : 'wrong') : 'open'}>
        <${ItemForm} item=${item} profiles=${profiles} v=${k.v} set=${res ? null : (v) => { k.v = v; again(); }} res=${res} seed=${row.seed} onEnter=${check} />
        ${res && html`<div class="d-verdict" data-is=${res.correct ? 'ok' : 'wait'} data-testid="verdict" role="status"><${Mark} is=${res.correct ? 'ok' : 'wait'} /><div>
          <p><b>${say}</b>${because && html` <${Md} inline src=${unopened(because)} />`}${!res.correct && comesBack && ' It comes back later, so it sticks.'}</p>
          ${res.commonWrong && html`<${Md} src=${res.commonWrong.why_md} />`}
          ${why && html`<div data-testid="verdict-why"><${Md} src=${why} /></div>`}
          ${more && (brief ? html`<div data-testid="verdict-why"><${Md} src=${unopened(worked)} /></div>` : k.sol ? html`<${Md} src=${worked} />` : html`<p><button type="button" class="d-link" data-testid="desk-worked" onClick=${() => { k.sol = true; again(); }}>How to work it out</button></p>`)}
        </div></div>`}
        ${!res && html`<${Ways}><${Key} name="hand" lit=${move === 'answer'} place="answer" disabled=${!ready} data-testid="runner-check" onClick=${check}>Check</${Key}>
          ${!ready && html`<span class="d-soft">${leftToDo(item)}</span>`}
          ${item.solution_md && item.class !== 'judged' && html`<button type="button" class="d-quiet" data-testid="runner-showme" onClick=${() => give({ correct: false, skipped: true })}>Not sure? Show me</button>`}</${Ways}>`}
      </div>`}
    </${Words}><${Seam} />
    ${code ? html`<${Script} code=${code} item=${item} desk=${desk} scene=${scene} open=${!!res} move=${move} waiting="Answer first, from reading it. Then you can run it and see." />` : html`<${NoScript} desk=${desk} move=${move} done=${!!res} scene=${scene} board=${board} />`}`;
}

// The row with Check stays in reach at the foot of the column. It has a ground of its own only while words really pass
// under it (data-held); where it stands at its own place it lies on the panel like the rest.
function Ways({ children }) {
  const row = useRef(), mark = useRef();
  useLayoutEffect(() => {
    const el = row.current, box = el.closest('.d-read');
    const look = () => el.toggleAttribute('data-held', mark.current.getBoundingClientRect().top - el.getBoundingClientRect().bottom > parseFloat(getComputedStyle(el).marginBottom) + 2);
    const sized = new ResizeObserver(look);
    sized.observe(box);
    for (const x of box.querySelectorAll('.d-block, h1')) sized.observe(x);
    box.addEventListener('scroll', look, { passive: true });
    look();
    return () => { sized.disconnect(); box.removeEventListener('scroll', look); };
  });
  return html`<div class="d-ways" ref=${row}>${children}</div><i class="d-ways-at" ref=${mark} aria-hidden="true"></i>`;
}

// The heading over a question: his own question, when it can stand there. Else the kind of task where that says something
// ("Work it out", "Put them in order"), and no heading to be seen where it would say nothing.
const titleOf = (item, heading, side) => {
  if (side === 'hints') return { title: 'Hints' };
  if (heading) return { title: html`<${Md} inline src=${heading} />`, titleIs: 'question' };
  return saysNothing(item) ? { title: 'Question', titleIs: 'none' } : { title: taskTitle(item) };
};

// ── a few sentences of his own ── Nobody marks them: he lays them beside a good answer and ticks what his says.
function TaskWritten({ row, item, k, runRef, desk, words, scene, later, onAnswered }) {
  const [, redraw] = useState(0);
  const key = `adhy.written-draft.${runRef}.${item.id}`;
  k.t0 ||= now();
  k.w ||= (() => { const x = parsed(store.get(key)); return x && typeof x.text === 'string' ? { text: x.text, stage: x.stage === 'compare' && x.text.trim() ? 'compare' : 'write', ticks: x.ticks || {} } : { text: '', stage: 'write', ticks: {} }; })();
  const d = k.w;
  const save = (x) => { k.w = { ...d, ...x }; store.set(key, JSON.stringify(k.w)); redraw((n) => n + 1); };
  const [side, setSide] = useState('problem');
  const box = useRef();
  const points = pointsOf(item);
  const ticked = points.filter((c) => d.ticks[c.id]).map((c) => c.id);
  const over = d.stage === 'done' || d.stage === 'stuck';
  const finish = (stage) => {
    const stuck = stage === 'stuck';
    k.w = { ...d, stage };
    store.set(key, null);
    onAnswered({ correct: null, written: { ticked: stuck ? [] : ticked, stuck, done: selfCheck(item, ticked, stuck).done } }, { hints: k.hints || 0, seconds: Math.round((now() - k.t0) / 1000) });
    redraw((n) => n + 1);
  };
  useEffect(() => { if (d.stage !== 'write') box.current?.querySelector('.d-model')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [d.stage]);
  const move = over ? 'next' : d.stage === 'compare' || d.text.trim() ? 'answer' : 'guess';
  const result = d.stage === 'done' ? selfCheck(item, ticked) : null;
  const { head: heading, rest } = headingOf(item.prompt_md);
  const board = useItemBoard(item, rest);
  const sides = [{ id: 'problem', name: 'Question', ic: 'box' }, ...(item.hints?.length ? [{ id: 'hints', name: 'Hints', ic: 'hint' }] : [])];
  return html`<${Words} ...${words} ...${titleOf(item, heading, side)} kicker=${side === 'hints' ? null : words.kicker} asked=${move === 'guess' && side === 'problem'} lit=${move === 'next'} box=${box} top=${html`<${Sides} list=${sides} shown=${side} onShow=${setSide} />`}>
      ${side === 'hints' ? html`<${Hints} item=${item} k=${k} onOpen=${(n) => { k.hints = n; redraw((x) => x + 1); }} />` : html`<${Told} board=${board} />
      <div class="d-block d-asked" data-item=${item.id} data-kind=${item.kind} data-stage=${d.stage}>
        ${d.stage === 'write' ? html`<textarea class="d-blank d-lines" rows="8" aria-label="Your answer" data-testid="written-text" value=${d.text} onInput=${(e) => save({ text: e.target.value })}></textarea>
          <p class="d-soft">Say it as you would to a friend. Nobody marks it: you compare it with a good answer yourself.</p>
          <${Ways}><${Key} name="hand" lit=${move === 'answer'} place="answer" disabled=${!d.text.trim()} data-testid="written-compare" onClick=${() => save({ stage: 'compare' })}>Compare with a good answer</${Key}><button type="button" class="d-quiet" data-testid="written-stuck" onClick=${() => finish('stuck')}>I am stuck, show me</button></${Ways}>`
        : html`${d.text.trim() && html`<div class="d-own" data-testid="written-mine"><h3>Your answer</h3><p>${d.text}</p></div>`}
          <div class="d-model" data-testid="written-good"><h3>A good answer</h3><${Md} src=${goodAnswer(item)} /></div>
          ${d.stage === 'stuck' ? html`<div class="d-points"><h3>It makes these points</h3><ul>${points.map((c) => html`<li key=${c.id}><${Md} inline src=${c.text} /></li>`)}</ul></div>`
          : html`<fieldset class="d-points" disabled=${over}><legend>Tick what yours says too, even in other words</legend>
            ${points.map((c) => html`<label key=${c.id}><input type="checkbox" data-testid="written-tick" checked=${!!d.ticks[c.id]} onChange=${(e) => save({ ticks: { ...d.ticks, [c.id]: e.target.checked } })} /><span><${Md} inline src=${c.text} /></span></label>`)}</fieldset>`}
          ${d.stage === 'compare' && html`<${Ways}><${Key} name="hand" lit place="answer" data-testid="written-done" onClick=${() => finish('done')}>I have ticked what I said</${Key}><button type="button" class="d-quiet" data-testid="written-edit" onClick=${() => save({ stage: 'write' })}>Change my answer</button></${Ways}>`}
          ${over && html`<div class="d-verdict" data-is=${result && !result.missed.length ? 'ok' : 'wait'} data-testid="written-note" role="status"><${Mark} is=${result && !result.missed.length ? 'ok' : 'wait'} /><p>${result ? (result.missed.length ? html`<b>Take with you what was missing.</b> It is the part worth saying next time.` : html`<b>You said every point.</b>`) : html`<b>Read it slowly, and see how it gets there.</b>`}${!(result && result.done) && later ? ' It comes back in a later practice.' : ''}</p></div>`}`}
      </div>`}
    </${Words}><${Seam} /><${NoScript} desk=${desk} move=${move} done=${over} scene=${scene} board=${board} />`;
}

// ── the run of tasks ───────────────────────────────────────────────────────────────────────────────────────────────
// queue, at, go(i): the tasks and the one in front · answered: { key: result } · onAnswered(row, result, meta)
// title: 'Practice · Whole division' · comesBack: a missed question returns
// aside: a quiet way out of the first task, where there is one · facts: data-… attributes for the page
export function DeskRun({ courseId, title, queue, at, go, answered, onAnswered, onDone, runRef, later, comesBack, testid, aside = null, facts = null, last = 'See how it went' }) {
  const desk = useDesk(courseId);
  const { root } = desk;
  const view = useCourseStory(courseId);
  const { story } = view;
  const { courses } = getContent();
  const kept = useRef({});
  const prompt = usePrompt();
  const row = queue[at];
  const { item } = row;
  const k = (kept.current[row.key] ||= {});
  const far = useRef(0);
  far.current = Math.max(far.current, at);
  const topicId = row.topic || item.topic;
  const unit = unitOfLesson(view, topicId);
  const [kind, name] = title.includes(' · ') ? title.split(' · ') : [null, title];
  useEffect(() => { document.title = title; }, [title]);
  const came = useRef(false);
  useLayoutEffect(() => { if (came.current) { const el = root.current.querySelector('.d-read'); el.scrollTop = 0; el.focus({ preventScroll: true }); } came.current = true; }, [at]);

  const isOpen = (i) => !answered[queue[i].key];
  const after = queue.findIndex((r, i) => i > at && isOpen(i));
  const passed = queue.findIndex((r, i) => i < at && isOpen(i) && !isProgram(r.item));
  const next = after >= 0 ? after : passed;
  const stuck = next < 0 && isOpen(at) && !isProgram(item);   // the last one still waits for its answer
  // what was tried and not solved counts as not yet; it comes back in a later practice
  const finish = () => {
    for (const r of queue) { const x = kept.current[r.key]; if (isProgram(r.item) && x?.fails && !x.right && !answered[r.key]) onAnswered(r, { correct: false }, x.meta); }
    onDone();
  };
  const words = {
    label: 'The task', kicker: row.label || (row.again ? 'Once more' : null), ways: 'Tasks', askable: false, testid: 'desk-words',
    back: at > 0 ? () => go(at - 1) : null,
    left: aside && at === 0 && !answered[row.key] ? html`<button type="button" class="d-quiet d-back" data-testid=${aside.testid} onClick=${aside.onClick}>${aside.words}</button>` : undefined,
    onward: next >= 0 ? { words: queue[next].item.title ? `Next task: ${queue[next].item.title}` : 'Next task', onClick: () => go(next), testid: 'runner-next' }
      : { words: last, onClick: finish, no: stuck, testid: 'runner-next' },
  };
  // The questions of this sitting, each once. One that was missed comes back at the end ("Once more"): it is the same
  // question, so it is not counted or listed a second time, and while it is asked its own place is the one that is lit.
  const firsts = queue.map((r, i) => ({ r, i })).filter((x) => !x.r.again);
  const own = row.again ? firsts.findIndex(({ r }) => r.item.id === (row.orig || row.item).id || (row.slot != null && r.slot === row.slot && r.topic === row.topic)) : firsts.findIndex((x) => x.i === at);
  const rows = rowTitles(firsts.map(({ r }) => r.item), (x) => askedIn(x, 64)).map(unmark);
  const bar = {
    courseId, topicId, ask: true,
    up: { href: unit ? `#/c/${courseId}/u/${unit.id}` : `#/c/${courseId}`, unit: unit ? unit.title.split(':')[0] : story.title, n: unit?.n },
    place: { no: kind, name },
    way: {
      label: 'The tasks', words: row.again ? 'Once more' : `${own + 1} of ${firsts.length}`,
      beads: firsts.map(({ r }, k) => (k === own ? 'here' : answered[r.key] ? 'past' : 'ahead')),
      list: firsts.map(({ r, i }, k) => ({ key: r.key, title: rows[k], kind: 'screen', is: k === own ? 'here' : i < at ? 'past' : 'ahead', here: k === own, done: !!answered[r.key], onClick: i <= far.current || answered[r.key] ? () => go(i) : null })),
    },
  };
  const scene = { courseId, topicId, test: true, at: Math.max(0, own), done: (k) => !!answered[firsts[k]?.r.key], L: { of: firsts.length === 1 ? 'task' : 'tasks', name: typeof kind === 'string' ? kind : 'The tasks', steps: firsts.map(({ r }, k) => ({ key: r.key, title: rows[k] })) } };
  const give = (r, meta) => onAnswered(row, r, meta);
  const shared = { key: row.key, row, item, k, runRef, desk, words, prompt, scene, later: later && row.ctx !== 'exit', comesBack, answered: answered[row.key], onAnswered: give, topic: courses.atlas.topics[topicId], profiles: courses.profiles };
  return html`<${Frame} desk=${desk} bar=${bar} testid=${testid} facts=${{ 'data-page': 'task', 'data-item': item.id, 'data-kind': item.kind, ...facts }}>
    ${isProgram(item) ? html`<${TaskProgram} ...${shared} />` : isWritten(item) ? html`<${TaskWritten} ...${shared} />` : html`<${TaskQuestion} ...${shared} />`}
  </${Frame}>`;
}
