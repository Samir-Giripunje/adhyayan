// One screen of a lesson: its words on the left, and on the right what it works with: a program and its result, the
// prompt (>>>), a picture. This file puts the facts together and asks app/core/move.js what comes next; everything that
// shows the way (the lit key, Diya, the bead, the ticks) is told by that one answer.
import { html, Md, useState, useEffect, useLayoutEffect, useRef, useMemo, useMeasured } from '../../lib.js';
import { useStore } from '../../store.js';
import { Scene, on } from '../../looks/kit.js';
import { move as nextMove, litKey, ticks as ticksOf, done as programDone, openStep } from '../../core/move.js';
import { caughtUp } from '../../core/run-record.js';
import { deskOf, phaseOf, promptShown, isReading } from '../../core/stops.js';
import { cellFile, freshCell, afterRun, solutionReady } from '../../core/cell.js';
import { givenOf } from '../../core/given.js';
import { gradeTurn, isTyped, snap } from '../../core/turn.js';
import { carriedTurns, carriedText } from '../../core/screens.js';
import { besideOf, sceneryAgain } from '../../core/desk-layout.js';
import { readVersion, keepCopy } from '../../files.js';
import { onEngine } from '../../py.js';
import { Item } from './item.js';
import { useProgram, fileNews } from './use-program.js';
import { useRun } from './use-run.js';
import { drawsCharts } from '../../core/run-chart.js';
import { useCheck, checks, sameStart } from './use-check.js';
import { typedDone } from './use-prompt.js';
import { useSpare, seam } from './stage.js';
import { OpensScope, answeredOf } from '../../opens.js';
import { Words, ScreenBlocks, Block } from './words.js';
import { Board, Told, useBoard } from './board.js';
import { Question } from './question.js';
import { cleanTurn, cleanGuess, freshTurn } from '../../core/kept.js';
import { Program, onAndOn } from './program.js';
import { Result } from './result.js';
import { Prompt } from './prompt.js';
import { Picture, PictureAsks, picturePhase, pictureAt, tapping, clearUnder } from './picture.js';
import { useFonts } from '../diagram.js';
import { Tool, useTried } from './tool.js';
import { Faults, faultsOf, faultsOpen } from './fault.js';
import { Asks, Pad } from './asks.js';
import { Earlier, useEarlierPlace } from './earlier.js';
import { Other } from './other.js';
import { LitScope } from './paper-block.js';
import { Showing } from './showing.js';
import { Tabs } from './tabs.js';
import { Skip } from './skip.js';
import { roundKey, useKept } from './round-kept.js';
import { roundWaits } from './round.js';
import { roundsIn, asksAgain } from '../../core/round.js';

const LOOK_MS = 4000;  // so long the broken line comes before Next
const bare = (code) => String(code).replace(/\s+/g, '').replace(/'/g, '"');
const FOLDER = 'reports';

// What a screen says about itself on the page, for the sheets and the tests
const setFact = (el, name, value) => (value == null || value === false ? el.removeAttribute(name) : el.setAttribute(name, value === true ? '' : value));

export function LessonScreen({ s, les, L, topic, ctx, trial, prompt, stage, root, look, light, back, onward, lead, tutor, apiRef, sample, hrefOf }) {
  const { state } = useStore();
  const blocks = s.blocks.map((x) => x.block);
  const desk = useMemo(() => deskOf({ blocks }), [s]);
  const own = useMemo(() => { const b = desk.find((x) => x.kind === 'file')?.block; return b ? (b.file ? b : { ...b, file: cellFile(b) }) : null; }, [desk]);
  const cell = trial ? { id: `${s.key}-${trial.id}`, type: 'code_cell', file: trial.file, code: trial.code } : own;
  const typing = desk.find((x) => x.kind === 'prompt')?.block || null;
  const pictures = desk.filter((x) => x.kind === 'picture');
  const tools = desk.filter((x) => x.kind === 'tool');
  const tried_ = useTried(topic, sample);
  const mine = !!cell?.mine && !sample;
  const rounds = blocks.filter((b) => b.type === 'round');
  const round_ = rounds.length === 1 ? rounds[0] : null;
  const [roundKept] = useKept(round_ && roundKey(les.courseId, topic.id, round_.id), !sample && !trial);
  // A screen of words, one round and a question of its own: what is read stays on the left, the question takes the right,
  // and the round stands over it as one quiet line.
  const roundBeside = !desk.length && !trial && !!round_ && s.blocks.length === 1 && !!s.text && !!s.turn;
  const roundAhead = !!round_ && !roundBeside && !sample && !trial && roundWaits(roundKept);
  // Where there is a picture and a question, a table stands in a tab beside the picture: among the words it would push
  // the question far down.
  const tables = pictures.length && s.turn ? s.blocks.filter((x) => x.block.type === 'compare') : [];
  const onDesk = (b) => ['code_cell', 'diagram', 'visual'].includes(b.type) || tables.some((x) => x.block === b);
  const bare_ = !desk.length && !trial; // no program and no picture: what the screen is about stands there instead
  // Short code may stand among the words, but only when something else takes the right half: a question, what an earlier
  // screen showed, or his own answers. Else the code has it, and not the room.
  const elsewhere = !!s.turn || !!besideOf(L, s) || s.blocks.some((x) => x.block.type === 'carried');
  const board = useBoard(bare_ ? [s.text && { id: s.text.id, block: { type: 'prose', md: s.text.md } }, ...(roundBeside ? [] : s.blocks)] : [], [s, bare_], elsewhere);
  const turn = s.turn?.block || null;
  const then = s.then?.block || null;
  // nothing to work with but the question: that has the desk. A question that is all there is stays where the words are.
  // (a sheet shown again keeps the right side: it is read while answering, and the question stands under the words)
  const sheet = bare_ && !!besideOf(L, s)?.blocks.some((x) => x.block.type === 'paper');
  const asks = bare_ && !board.pieces.length && !sheet && !!turn && !!(s.text || s.blocks.length);
  const again = bare_ && !board.pieces.length && !roundBeside ? besideOf(L, s) : null; // these words go on from what an earlier screen showed
  // His own earlier answers are something to work with: they stand on the right. With a question or a table there, over
  // the question or under the table; where the right would be only scenery, in its place. (Beside a picture or an earlier
  // screen's thing they stay with the words, which is beside it.)
  const yours = bare_ ? s.blocks.filter((x) => x.block.type === 'carried') : [];
  const kept = yours.length && !board.pieces.length && !asks && !again ? yours : [];
  const joined = board.pieces.length || asks ? yours : [];
  const right = joined.length && board.pieces.length ? { ...board, pieces: board.pieces.map((p, i) => (i ? p : { ...p, parts: [...p.parts, ...joined] })) } : board;
  const shownAgain = useMemo(() => again && [again.text && { id: again.text.id, block: { type: 'prose', md: again.text.md } }, ...again.blocks].filter(Boolean), [again]);

  // what a later screen starts his file from: where no solution says what this screen changes, that does
  const fileAfter = mine ? L.steps.slice(s.i + 1).flatMap((x) => x.blocks || []).map((x) => x.block).find((b) => b.type === 'code_cell' && b.mine && b.file === cell.file && b.code !== cell.code)?.code : undefined;

  // ── the program, its run, and the lesson's look at it ──
  const api = apiRef;
  const rec = (cell && les.cell(cell)) || (cell ? freshCell(cell) : null);
  const program = useProgram({ cell: cell && { ...cell, mine }, kept: { get: () => (trial ? undefined : les.cell(cell)?.code), set: (code) => { if (!trial) les.setCell(cell, { ...(les.cell(cell) || freshCell(cell)), code }); } } });
  const run = useRun();
  const check = useCheck();
  const { play, running } = run;
  const [text, setText] = useState({ stale: false, changed: false }); // facts about the text, not the text: a letter typed draws nothing here
  const know = () => {
    if (!cell) return;
    const now = program.now();
    const next = { stale: !!run.play && now !== run.play.rec.code, changed: bare(now) !== bare(cell.code) };
    setText((t) => (t.stale === next.stale && t.changed === next.changed ? t : next));
  };
  useEffect(know, [play, program.ready]);
  program.onOther((t) => { api.current?.set(t); know(); });
  const typed = (value) => { program.typed(value); know(); };
  const [walk, setWalk] = useState(true);
  const [failed, setFailed] = useState(false);
  const [fresh, setFresh] = useState(false);

  // ── the steps ──
  // (a program's goal_md is not shown: on this page the words and the steps say what to do)
  const listed = blocks.find((b) => b.type === 'steps')?.items || [];
  const wanted = typing?.check?.typed || [];
  const since = useRef(prompt.lines);
  const said = typing ? typedDone(wanted, prompt.log, since.current) : [];
  const steps = useMemo(() => (typing ? listed.map((x) => { const k = wanted.findIndex((w) => !x.when && x.md.includes(w)); return k < 0 ? x : { ...x, when: `typed-${k}` }; }) : listed), [s]);

  // ── the question ── A guess beside a program is answered by the run (at >>> by the first line typed), so it closes then.
  const guess = !!s.guess && !!turn;
  const byRun = guess && !!(cell || typing);
  const saved = turn && les.turn(s);
  const chosen = guess && !!saved && gradeTurn(turn, saved.v).complete;
  const closed = byRun && !!saved && saved.s !== 'idle';
  const lock = () => { if (byRun && !closed) les.setTurn(s, false, { ...(saved || { v: null }), s: chosen ? 'locked' : 'skipped' }); };
  const lines = prompt.lines;
  useEffect(() => { if (typing && lines > since.current) lock(); }, [lines]);

  // ── the facts ──
  const isDone = les.isDone(s) && !trial;
  const end = play?.arrived ? play.rec.end : null;
  const seen = check.res?.play === play ? check.res : null;
  const graded = !!cell && checks(cell);
  const reading = !trial && isReading(s, own) && !graded;
  const asGiven = end?.how === 'error' && !text.changed && !graded && !trial;       // the lesson's own program ends that way
  const tried = useRef(new Set()); // the different programs he has run here
  if (end && end.how !== 'broken') tried.current.add(bare(play.rec.code));
  const facts = {
    program: !!cell || !!typing, prompt: !!typing, running, reading,
    checking: graded && !!end && end.how === 'done' && (!seen || seen.busy),
    how: end ? (end.how === 'stopped' && end.why !== 'user' ? 'ended' : end.how) : null,
    wants: cell?.raises || asGiven ? 'error' : cell?.endless ? 'stopped' : 'done',
    unread: !!end?.error?.unread, stale: text.stale, changed: text.changed || !!trial,
    asks: byRun && !closed && !chosen, guessed: closed || chosen,
    tests: typing ? Object.fromEntries(said.map((x, i) => [`typed-${i}`, x])) : seen?.tests || {},
    passed: typing ? (wanted.length ? said.every(Boolean) : lines > since.current) : graded ? (!end || (end.how === 'done' && (!seen || seen.busy)) ? null : seen?.g?.passed === true) : undefined,
    held: rec?.held, tried: tried.current.size, failedBefore: failed, finished: isDone, fresh,
    starting: !!play && !play.rec.began, waiting: !!play?.rec.waiting && running && caughtUp(play),
  };
  const program_ = programDone(steps, facts);
  // the questions that are not answered by a run come after it, one after the other
  const phase = turn && !byRun ? phaseOf(turn, guess, saved) : null;
  const answered = !turn ? true : byRun ? (closed && (isDone || program_)) : phase === 'done';
  const thenPhase = then && answered ? phaseOf(then, !!s.then.guess, les.turn(s, true)) : null;
  facts.question = phase && phase !== 'done' ? phase : thenPhase && thenPhase !== 'done' ? thenPhase : null;
  const waiting = (b) => b.opens === 'answered' && !answeredOf(turn, guess, saved); // (opens.js: nothing to do with it yet)
  const drawn = pictures.map((p) => (waiting(p.block) ? null : picturePhase(p.block, les.pic(p.block))));
  facts.picture = drawn.find(Boolean) || null;
  facts.tries = tools.some((t) => !waiting(t.block) && tried_.open(t.block)) || pictures.some((p) => faultsOpen(p.block, les.pic(p.block)));
  facts.first = desk[0]?.kind === 'picture' ? 'picture' : null;
  const move = nextMove(steps, facts);
  const lit = litKey(move, facts);
  const marks = ticksOf(steps, facts);
  const nowAt = marks.findIndex((t) => t !== true);

  useEffect(() => { if (program_ && !trial) les.setDone(s); }, [program_]);
  useEffect(() => { if ((!facts.program || reading) && move === 'next') les.setDone(s); }, [move]);
  useEffect(() => { if (end?.how === 'error') setFailed(true); if (end && mine) program.look(); }, [end]);
  // After an error the broken line comes first, for a moment, or until he does something himself.
  useEffect(() => {
    if (end?.how !== 'error') { setFresh(false); return undefined; }
    setFresh(true);
    const go = () => setFresh(false);
    const timer = setTimeout(go, LOOK_MS);
    const on_ = ['wheel', 'pointerdown', 'keydown'];
    for (const t of on_) window.addEventListener(t, go, { passive: true, capture: true });
    return () => { clearTimeout(timer); for (const t of on_) window.removeEventListener(t, go, { capture: true }); };
  }, [end]);

  // ── what stands in front on the right ──
  const tabs = [
    ...desk.filter((x) => x.kind !== 'prompt').map((x) => (x.kind === 'file' ? { id: 'file', name: cell.file, is: mine ? 'yours' : cell.readonly ? 'example' : 'practice' } : x.kind === 'tool' ? { id: x.id, name: tools.length > 1 ? x.block.title : 'Try it', is: 'picture' } : { id: x.id, name: pictures.length > 1 ? x.block.title : 'Picture', is: 'picture' })),
    ...tables.map((x) => ({ id: x.id, name: x.block.title || 'Table', is: 'picture', bare: true })),
    ...(cell ? givenOf(cell).map((g) => ({ id: `given-${g.name}`, name: g.name, is: 'given', g })) : []),
    ...(typing || (cell && promptShown(topic, s.i)) ? [{ id: 'prompt', name: '>>>', is: 'prompt' }] : []),
  ];
  const [front, setFront] = useState(() => (typing ? 'prompt' : trial ? 'file' : tabs[0]?.id));
  const shown = tabs.some((t) => t.id === front) ? front : tabs[0]?.id;
  // a picture that has been seen to its end makes room for the program
  // his next move is behind another tab: that tab is lit, and the guide stands there
  const holds_ = { run: 'file', edit: 'file', line: 'file', type: typing ? 'prompt' : 'file', step: pictures.find((p, i) => drawn[i] === 'step')?.id, try: tools.find((t) => !waiting(t.block) && tried_.open(t.block))?.id }[move];
  const wanted_ = holds_ && holds_ !== shown && !running && tabs.some((t) => t.id === holds_) ? holds_ : null;
  const row = html`<${Tabs} tabs=${tabs} shown=${shown} wanted=${wanted_} onShow=${setFront} folder=${mine ? FOLDER : null} file=${mine ? cell.file : null} onOpen=${program.save}
    onVersion=${async (v, when) => { const f = await readVersion(cell.file, v.id); setOther({ title: `${cell.file}, ${when}`, text: f.text ?? f, words: 'Bring this back', take: () => program.bring(v.id) }); }} />`;

  // ── his file and what this screen starts from ──
  const [other, setOther] = useState(null);
  const [differs, setDiffers] = useState(false);
  useEffect(() => {
    if (!mine || !program.ready || !program.had || isDone) return undefined;
    let live = true;
    const ask = async () => {
      const same = await sameStart({ file: cell.file, text: program.now(), start: cell.code, want: cell.check?.output });
      if (live && same === false) setDiffers(true);
      if (same !== null) off();
    };
    const off = onEngine(() => { ask(); });
    ask();
    return () => { live = false; off(); };
  }, [program.ready]);
  const taken = async (f) => { if (await f()) { setOther(null); setDiffers(false); run.forget(); } };
  const beside = () => setOther({ title: `${cell.file}, as this screen starts from it`, text: cell.code, words: 'Copy into my file', take: () => program.take(cell.code) });
  const news = fileNews(program) || (differs && !other && !isDone && !play ? html`<p>Your ${cell.file} prints something else than this screen starts from.</p><button type="button" class="d-link" data-testid="desk-beside" onClick=${beside}>See it beside yours</button><button type="button" class="d-link" data-testid="desk-copy-in" onClick=${() => taken(() => program.take(cell.code))}>Copy into my file</button>` : null);

  // ── run ──
  async function start() {
    if (!cell || run.running) return;
    if (!(await program.save())) return;
    if (mine) keepCopy(cell.file).catch(() => {}); // an earlier version for each run, when the text is a new one
    setOther(null);
    lock();
    prompt.ran(cell.id, program.now());
    run.start({
      file: cell.file, code: program.now(), mine, given: givenOf(cell), starter: typeof cell.run === 'string' ? cell.run : undefined,
      steps: walk && !matchMedia('(prefers-reduced-motion: reduce)').matches && !state.settings.plain,
      ended: (p) => check.look(p, { cell: trial ? null : cell, typed: p.rec.typed, steps, held: rec?.held }),
    });
  }
  // his tries, for the hints and the solution (cell.js afterRun)
  useEffect(() => {
    if (!cell || !end || trial) return;
    const base = les.cell(cell) || freshCell(cell);
    const newly = steps.filter((x, i) => x.once && marks[i] === true && !base.held?.includes(x.when)).map((x) => x.when);
    if (!seen?.g && !newly.length) return;
    const next = seen?.g ? afterRun(cell, { ...base, code: mine ? cell.code : program.now() }, seen.g) : base;
    les.setCell(cell, newly.length ? { ...next, held: [...(base.held || []), ...newly] } : next);
  }, [seen?.g, end]);
  const keys = useRef();
  keys.current = (e) => {
    if (!(e.metaKey || e.ctrlKey) || !cell || shown !== 'file') return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); start(); } else if (e.key === '.' && run.running) { e.preventDefault(); e.stopPropagation(); run.stop(); }
  };
  useEffect(() => {
    const k = (e) => keys.current(e);
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, []);

  // ── after every drawing: the facts stand on the page, and the guide goes where the next move is ──
  const was = useRef(isDone);
  useLayoutEffect(() => {
    const el = root.current;
    for (const [k, v] of Object.entries({
      'data-move': move, 'data-running': running, 'data-end': end && !text.stale ? (asGiven ? 'given' : end.how) : null, 'data-right': end && !text.stale && facts.passed === true,
      'data-words-only': bare_ && !board.pieces.length && !asks && !again, 'data-done': isDone || (facts.program && program_), 'data-just-done': !was.current && (isDone || program_), 'data-ready': !cell || program.ready,
    })) setFact(el, k, v);
    stage.follow(wanted_ ? 'tab' : move);
  });
  const after = s.after && answered && (!byRun || isDone || program_);
  const thenAfter = s.then?.after && thenPhase === 'done';
  const told = useMemo(() => (byRun && saved && cell && closed && end && (isDone || program_) && !text.stale ? { block: turn, rec: saved } : null), [byRun, saved?.v, closed, end, isDone || program_, text.stale]);
  useSpare(root, { quiet: running, full: onAndOn(play), deps: [running, onAndOn(play), play, look, light, text.stale, program.ready, told, shown, other, check.res] });

  // A question stands under the words wherever it fits there without scrolling. Where it doesn't, it stands under the
  // drawing, if the drawing stays clear at the height that leaves; if not, it stays with the words, which scroll. Once
  // answered it stays put while the window does: what comes after an answer must not send the question away.
  const mark = useRef();
  const [crowded, setCrowded] = useMeasured(false, { best: () => false }); // two places that take turns: with the words, which scroll
  const tail = useRef();
  const drawnHere = pictures.length > 0 && !cell && !typing;
  const inFront = pictures.find((p) => p.id === shown);
  const asksTall = useRef(0);
  const sizeSeen = useRef('');
  const fonts = useFonts();
  useLayoutEffect(() => {
    const el = box.current, at = mark.current;
    if (!drawnHere || !inFront || !el || !at) return undefined;
    const look = () => {
      const size = `${el.clientWidth}x${el.clientHeight}`;
      if (answered && sizeSeen.current === size) return;
      const top = (n) => n.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      const end = top(at), under = !!root.current.querySelector('.d-picture-asks');
      // measured while it stands under the words, and remembered for when it does not. It ends where the mark after it
      // stands (its margins too), and it fits by the one rule wherever it stands now: else the two places take turns.
      if (!under) asksTall.current = top(tail.current) - end;
      if (asksTall.current <= 0) return;
      const fits = end + asksTall.current + parseFloat(getComputedStyle(el).paddingBottom) <= el.clientHeight + 1;
      sizeSeen.current = size;
      setCrowded(!fits && clearUnder(root.current.querySelector('.d-picture:not([hidden])'), inFront.block, asksTall.current));
    };
    look();
    const sized = new ResizeObserver(look);
    sized.observe(el);
    [...el.children].forEach((x) => sized.observe(x));
    return () => sized.disconnect();
  }, [drawnHere, inFront?.id, answered, crowded, fonts]);
  const below = drawnHere && crowded && pictures.some((p) => p.id === shown);

  // A table on the right has width to spare: where the words beside it don't fit, they get more of the page. It stays so
  // for as long as the screen does.
  const besideTable = bare_ && board.pieces.length > 0 && s.blocks.some((x) => x.block.type === 'compare');
  useLayoutEffect(() => {
    const el = box.current, page = root.current;
    if (!besideTable || !el) return undefined;
    const look = () => { if (el.scrollHeight > el.clientHeight + 1) setFact(page, 'data-long-beside-table', true); };
    const sized = new ResizeObserver(look);
    [el, ...el.children].forEach((x) => sized.observe(x));
    return () => { sized.disconnect(); setFact(page, 'data-long-beside-table', false); };
  }, [besideTable, s]);

  // words that come after a run or an answer are brought into view, once
  const box = useRef();
  const [earlierAt, earlierOn] = useEarlierPlace(box, s.key); // what stands beside a question (earlier.js)
  const asksBox = useRef();
  const came = useRef({ after: !!after, then: !!thenAfter, first: true });
  useEffect(() => {
    const fresh_ = (after && !came.current.after) || (thenAfter && !came.current.then);
    came.current = { after: !!after, then: !!thenAfter };
    if (!fresh_) return;
    const holder = asks ? asksBox.current : box.current;
    const el = [...holder.querySelectorAll('.d-after')].at(-1);
    const a = el.getBoundingClientRect();
    const b = holder.getBoundingClientRect();
    const by = Math.min(a.bottom + 16 - b.bottom, a.top - b.top - 90);
    if (by > 0) holder.scrollBy({ top: by, behavior: 'smooth' });
  }, [!!after, !!thenAfter]);

  // ── what is said ──
  const step = openStep(steps, facts);
  const nextWords = move === 'edit' && step ? `Thanks. ${step.md}` : move === 'type' ? 'Thanks. Now type it at `>>>`, and compare.' : 'Thanks. Now press **Run**, and compare what comes with your guess.';
  const idle = move === 'edit' ? (facts.asks ? 'First the change, then your guess, then Run.' : byRun && chosen ? 'Your guess is made. Make the change, then press Run, and compare.' : 'Make your change in the file, then press Run.')
    : facts.asks ? 'Make your guess first, then press Run. It makes the answer easier to remember.'
    : byRun && chosen && !closed ? 'Your guess is made. Press Run, and compare.'
    : reading ? 'This screen is for reading. Run works whenever you want it.'
    : cell?.endless ? 'This program has no end: Run, watch, then Stop.' : null;
  const carried = (b) => (b.turns || []).map((id) => {
    const c = carriedTurns(topic).find((x) => x.turn.id === id);
    const from = c && L.steps[c.screen];
    return c && { id, label: c.label, text: carriedText(c.turn, les.turn(from, c.then)), where: from.title };
  }).filter(Boolean);
  // a round and its review are kept under the round's own id
  const roundOf = (id) => ({ at: roundKey(les.courseId, topic.id, id), keep: !sample && !trial });
  const more = (x) => (x.block.type === 'round' ? { ...roundOf(x.block.id), solo: !!round_ } : x.block.type === 'round-review' ? { ...roundOf(x.block.of), round: roundsIn(topic).find((r) => r.id === x.block.of), asks: asksAgain(topic, x.block) } : x.block.type === 'steps' ? { ticks: marks, now: nowAt } : x.block.type === 'carried' ? { rows: carried(x.block) } : x.block.type === 'code' ? { opened: les.opened(x), onOpen: (v) => les.setOpened(x, v) } : {});
  const ask = (b, record, set, isGuess, extra = {}) => html`<${Question} block=${b} rec=${record} guess=${isGuess} onChange=${set} asked=${move === 'guess'} lit=${lit === 'answer'} tutor=${tutor && { packet: { ...tutor.packet, section: s.title } }} ...${extra} />`;

  // (beside words only: his own file when this screen or the one before it works in it, and otherwise not)
  const near = [s, L.steps[s.i - 1]].flatMap((x) => x?.blocks || []).map((x) => x.block).find((b) => b.type === 'code_cell' && b.mine)?.file || null;
  const scene = { courseId: les.courseId, topicId: topic.id, L, at: s.i, done: (i) => les.isDone(L.steps[i]), near, back: sceneryAgain(L, s) };

  // a number he works out has a pad under its question, when the question has the desk
  const known = asks && turn.form === 'number' && ((guess ? cleanGuess(turn, saved) : cleanTurn(turn, saved)) || freshTurn(turn));
  const pad = known && html`<${Pad} text=${les.pad(s)} onText=${(t) => les.setPad(s, t)} onTake=${phase === 'done' ? null : (v) => les.setTurn(s, false, { ...known, v: isTyped(turn) ? v : snap(turn.spec, +v), s: 'idle' })} />`;
  const first = turn && html`<${Item} id=${s.turn.id} ...${ctx}>${ask(turn, saved, (r) => les.setTurn(s, false, r), guess, { byRun, closed, next: nextWords, children: pad })}</${Item}>`;
  const came1 = after && html`<${Item} id=${s.after.id} ...${ctx}><div class="d-block d-after" data-testid="desk-after"><${Md} src=${s.after.md} /></div></${Item}>`;
  const second = then && answered && html`<${Item} id=${s.then.id} ...${ctx}>${ask(then, les.turn(s, true), (r) => les.setTurn(s, true, r), !!s.then.guess)}</${Item}>`;
  const came2 = thenAfter && html`<${Item} id=${s.then.after.id} ...${ctx}><div class="d-block d-after"><${Md} src=${s.then.after.md} /></div></${Item}>`;
  const line = roundBeside && html`<${Item} id=${s.blocks[0].id} ...${ctx}><${Block} block=${round_} ...${more(s.blocks[0])} compact /></${Item}>`;
  const questions = html`${line}${first}${came1}${second}${came2}`;
  // what the picture asks: a box to press, a pause on the way, a place for the fault
  const pictureQs = html`${pictures.map((p) => { const q = tapping(p.block, les.pic(p.block), (x) => les.setPic(p.block, x)); return q && html`<div class="d-block" key=${`${p.id}-q`}>${ask(q.turn, q.rec, q.set, false)}</div>`; })}
      ${pictures.filter((p) => p.id === shown).map((p) => html`<${PictureAsks} key=${`${p.id}-w`} block=${p.block} state=${les.pic(p.block)} onState=${(x) => les.setPic(p.block, x)} move=${move} lit=${lit} />`)}
      ${pictures.filter((p) => faultsOf(p.block)).map((p) => html`<${Faults} key=${`${p.id}-f`} block=${p.block} state=${les.pic(p.block)} onState=${(x) => les.setPic(p.block, x)} />`)}`;
  const asked = turn || then || pictures.some((p) => faultsOf(p.block) || pictureAt(p.block, les.pic(p.block)).asking || tapping(p.block, les.pic(p.block), () => {}));
  const under = below && asked ? html`${pictureQs}${first}${second}` : null;
  const shownBeside = asks && again && html`<${Earlier} key=${`${s.key}-${earlierAt}`} where=${earlierAt} onFull=${earlierOn} entries=${shownAgain.filter((x) => x.block.type !== 'prose')} from=${{ title: again.title, href: hrefOf(again), back: s.i - again.i }} topic=${topic} sample=${sample} />`;

  return html`<${OpensScope} answered=${answeredOf(turn, guess, saved)} guess=${guess}><${LitScope} lit=${again && s.screen?.lit}><${Words} title=${s.title} back=${back} onward=${onward} lit=${lit === 'next' && !roundAhead} box=${box} askable=${!sample} beat=${ctx.beat}>
      ${lead}
      ${s.skip && !trial && html`<${Skip} s=${s} L=${L} les=${les} ctx=${ctx} hrefOf=${hrefOf} />`}
      ${bare_ ? html`<${Told} board=${kept.length || joined.length ? { ...board, words: board.words.filter((x) => x.block?.type !== 'carried') } : board} ctx=${ctx} more=${more} />` : html`${s.text && html`<${Item} id=${s.text.id} ...${ctx}><${Block} block=${{ type: 'prose', md: s.text.md }} /></${Item}>`}
      <${ScreenBlocks} blocks=${s.blocks} beside=${onDesk} ctx=${ctx} more=${more} />`}
      <i ref=${mark} aria-hidden="true"></i>
      ${!under && pictureQs}
      ${cell && !trial && html`<${Help} cell=${cell} rec=${rec} mine=${mine} done=${isDone || facts.passed === true} onRec=${(r) => les.setCell(cell, r)}
        onTake=${() => (mine ? setOther({ title: `${cell.file}, one way to write it`, text: cell.solution, words: 'Copy into my file', take: () => program.take(cell.solution) }) : taken(() => program.take(cell.solution)))} />`}
      ${under ? html`${came1}${came2}` : !asks && questions}
      <i ref=${tail} aria-hidden="true"></i>
      ${earlierAt === 'words' && shownBeside}
    </${Words}>
    <div class="d-seam" role="separator" aria-orientation="vertical" aria-label="Width of the words" tabindex="0" ...${seam}></div>
    ${bare_ && board.pieces.length ? html`<${Board} board=${right} ctx=${ctx} more=${more} askable=${!sample} scene=${scene} />`
    : asks ? html`<${Asks} box=${asksBox} ctx=${ctx} askable=${!sample} scene=${scene} form=${turn.form} name=${guess ? 'Your guess' : 'The question'}
        earlier=${earlierAt !== 'words' && shownBeside}>${joined.map((x) => html`<${Item} key=${x.id} id=${x.id} ...${ctx}><${Block} block=${x.block} ...${more(x)} /></${Item}>`)}${questions}</${Asks}>`
    : again ? html`<${Showing} entries=${shownAgain} from=${{ title: again.title, href: hrefOf(again), back: s.i - again.i }} les=${les} topic=${topic} ctx=${ctx} sample=${sample} scene=${scene} />`
    : kept.length ? html`<${Board} board=${{ pieces: kept.map((x) => ({ n: null, name: x.block.title || 'What you answered', title: null, is: 'words', parts: [x] })), words: [] }} ctx=${ctx} more=${more} askable=${!sample} scene=${scene} />`
    : bare_ ? html`<${Scene} of="beside" ...${scene} />`
    : html`<div class="d-desk" data-charts=${on(drawsCharts(cell))} data-compares=${on(shown === 'file' && !trial && cell.check?.output != null)} data-shows=${shown === 'file' ? 'file' : shown?.startsWith('given') ? 'given' : shown === 'prompt' ? 'prompt' : tables.some((t) => t.id === shown) ? 'given' : tools.some((t) => t.id === shown) ? 'tool' : 'picture'}>
      ${cell && program.ready && html`<${Program} api=${api} program=${program} cell=${cell} mine=${mine} play=${play} running=${running} stale=${text.stale} lit=${wanted_ ? null : lit} hidden=${shown !== 'file'}
        steps=${walk} onSteps=${() => setWalk(!walk)} onRun=${start} onStop=${run.stop} onTyped=${typed} news=${news} after=${fileAfter}
        onFresh=${!mine && !cell.readonly && !trial && text.changed ? () => taken(() => program.take(cell.code)) : null}>${shown === 'file' && row}</${Program}>
      ${shown === 'file' && (other ? html`<${Other} ...${other} mine=${program.now()} onTake=${() => taken(other.take)} onClose=${() => { setOther(null); setDiffers(false); }} />`
      : html`<${Result} play=${play} stale=${text.stale} file=${cell.file} told=${told} idle=${idle} want=${trial ? null : cell.check?.output ?? null} notes=${cell.check?.notes} cell=${cell} res=${check.res}
        todo=${step && !isDone && !facts.checking ? step.md : null} onMore=${run.more} onSend=${run.send} onPoint=${(n) => api.current?.point(n)}
        onLine=${(n, error) => { api.current?.show(n); api.current?.goTo(n, error?.col); }} />`)}
      ${shown === 'file' && !other && html`<${Scene} of="rest" ...${scene} play=${play?.arrived && !text.stale ? play : null} />`}`}
      ${pictures.map((p) => html`<${Picture} key=${p.id} block=${p.block} state=${les.pic(p.block)} onState=${(x) => les.setPic(p.block, x)} lit=${wanted_ ? null : lit} shown=${shown === p.id} under=${shown === p.id ? under : null}>${shown === p.id && row}</${Picture}>`)}
      ${tools.map((t) => html`<${Tool} key=${t.id} block=${t.block} tried=${tried_} shown=${shown === t.id} lit=${move === 'try'}>${shown === t.id && row}</${Tool}>`)}
      ${shown === 'prompt' && html`<${Prompt} prompt=${prompt} asked=${facts.asks} about=${cell && !typing ? cell : null} place=${typing ? 'type' : undefined}>${row}</${Prompt}>`}
      ${tables.filter((t) => t.id === shown).map((t) => html`<section class="d-given d-surface" key=${t.id} aria-label=${t.block.title || 'Table'} data-testid="desk-table">${row}
        <div class="d-given-table"><${Item} id=${t.id} ...${ctx}><${Block} block=${t.block} /></${Item}></div></section>`)}
      ${tabs.filter((t) => t.is === 'given' && t.id === shown).map((t) => html`<${Given} key=${t.id} g=${t.g}>${row}</${Given}>`)}
    </div>`}</${LitScope}></${OpensScope}>`;
}

// A file that belongs to the program: it is read here, never changed.
export function Given({ g, children }) {
  return html`<section class="d-given d-surface" aria-label=${g.name}>${children}
    ${g.note_md && html`<p class="d-given-say"><${Md} inline src=${g.note_md} /></p>`}
    <${Block} block=${{ type: 'code', code: g.code.replace(/\n$/, ''), bare: true, kind: g.name.endsWith('.py') ? 'python' : 'file', lang: g.name.split('.').pop() }} /></section>`;
}

// Hints, one at a time, and one way to write it when they were not enough. Never in the way: a word until it is wanted.
function Help({ cell, rec, mine, done, onRec, onTake }) {
  const hints = cell.hints || [];
  const open = hints.slice(0, rec.hints);
  const ready = solutionReady(cell, rec);
  const [see, setSee] = useState(false);
  if (!hints.length && !ready) return null;
  if (done && !open.length && !cell.solution) return null;
  return html`<div class="d-block d-help" data-testid="desk-help">
    ${open.length > 0 && html`<ul>${open.map((h, i) => html`<li key=${i}><${Md} inline src=${h} /></li>`)}</ul>`}
    ${see && html`<${Block} block=${{ type: 'code', lang: 'python', kind: 'python', code: cell.solution }} />`}
    <div class="d-ways">
      ${!done && open.length < hints.length && html`<button type="button" class="d-quiet" data-testid="desk-hint" onClick=${() => onRec({ ...rec, hints: rec.hints + 1 })}>${open.length ? 'Another hint' : 'A hint'}</button>`}
      ${ready && !see && html`<button type="button" class="d-quiet" data-testid="desk-solution" onClick=${() => setSee(true)}>${done ? 'Compare with our way' : 'Show me one way'}</button>`}
      ${ready && see && html`<button type="button" class="d-quiet" data-testid="desk-solution-take" onClick=${onTake}>${mine ? 'See it beside mine' : 'Put it in the editor'}</button>`}
    </div></div>`;
}
