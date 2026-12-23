// The lesson desk: the words on the left; on the right the program, the bar with Run, and the result. One page for both
// looks. It lives beside the old lesson page, behind developer mode:
//   ?dev=1#/dev/desk/<screen>          a screen of Python's first lesson, by number (8: Break it · 14: the endless loop)
//   ?dev=1#/dev/desk/<screen>/<trial>  the same screen with another program in it (TRIALS)
import { html, useState, useEffect, useRef, useMemo } from '../../lib.js';
import { useStore } from '../../store.js';
import { warmUp } from '../../py.js';
import { openCourse } from '../../py-open.js';
import { openTutor } from '../tutor.js';
import { useLight, SunKey } from '../../looks/theme.js';
import { lookName } from '../../looks/name.js';
import { DESK_LOOKS } from '../../looks/desk.js';
import { Beads, Ic, Niche, Scene, on, useLook } from '../../looks/kit.js';
import { move as nextMove, litKey, ticks as ticksOf, done as isDone } from '../../core/move.js';
import { caughtUp } from '../../core/run-record.js';
import { useProgram } from './use-program.js';
import { useRun } from './use-run.js';
import { useStage, useSpare, seam, turnTo } from './stage.js';
import { Words } from './words.js';
import { Program, onAndOn } from './program.js';
import { Result } from './result.js';
import { TRIALS } from './trials.js';

const COURSE = 'python';
const TOPIC = 'py-running-python';

function Bar({ screens, at, unit, unitNo, lesson, lessonNo, onLook, look }) {
  const [list, setList] = useState(false);
  return html`<header class="d-bar">
    <a class="d-up" href="#/"><${Scene} of="unit" courseId=${COURSE} topicId=${TOPIC} /><${Ic} n="left" /><span>${look.voice.up(unit, unitNo)}</span></a>
    <p class="d-where"><span class="d-where-no" data-extra>Lesson ${lessonNo}</span><span class="d-where-name">${lesson}</span></p>
    <button type="button" class="d-way" aria-haspopup="true" aria-expanded=${list} onClick=${() => setList(!list)}>
      <${Beads} of=${screens.length} at=${at} /><span class="d-count">${at + 1} of ${screens.length}</span><${Ic} n="list" data-extra />
    </button>
    <span class="d-looks" role="radiogroup" aria-label="Look">${DESK_LOOKS.map((l) => html`<button type="button" key=${l.id} role="radio" aria-checked=${l.id === look.id} data-testid=${`look-${l.id}`} onClick=${() => l.id !== look.id && onLook(l.id)}>${l.name}</button>`)}</span>
    <span class="d-sun"><${SunKey} /></span>
    <button type="button" class="d-ask" onClick=${() => openTutor()}><${Ic} n="lamp" data-extra />Ask Diya</button>
    ${list && html`<nav class="d-list d-surface" aria-label="The screens of this lesson"><${Niche} /><ol>${screens.map((s, i) => html`<li key=${i} data-is=${i === at ? 'here' : i < at ? 'past' : 'ahead'}><a href=${`#/dev/desk/${i + 1}`} onClick=${() => setList(false)}>${s.title}</a></li>`)}</ol></nav>`}
  </header>`;
}

export function DeskPage({ at: number, trial }) {
  const { content } = useStore();
  const topic = content.courses.atlas.topics[TOPIC];
  const at = Math.max(0, Math.min((topic?.screens?.length || 1) - 1, (Number(number) || 8) - 1));
  useEffect(() => { openCourse(content.courses, COURSE).then(() => warmUp()); return () => { openCourse(content.courses, null); }; }, []);
  if (!topic?.screens) return html`<p>The first Python lesson is not in this course folder.</p>`;
  return html`<${Desk} key=${`${at}/${trial || ''}`} topic=${topic} at=${at} trial=${TRIALS[trial] && { id: trial, ...TRIALS[trial] }} />`;
}

function Desk({ topic, at, trial }) {
  const { content, state } = useStore();
  const look = useLook();
  const light = useLight();
  const root = useRef();
  const api = useRef(null);
  const screen = topic.screens[at];
  const lessonCell = screen.blocks?.find((b) => b.type === 'code_cell');
  const cell = trial ? { id: `${screen.id}-${trial.id}`, file: trial.file, code: trial.code } : lessonCell;
  const steps = screen.blocks?.find((b) => b.type === 'steps')?.items || [];
  const program = useProgram({ id: cell?.id || screen.id, file: cell?.file || '', starter: cell?.code || '', mine: !!cell?.mine });
  const run = useRun();
  const { play, running } = run;

  const [text, setText] = useState({ stale: false, changed: false }); // facts about the text, not the text: a letter typed draws nothing here
  const [picked, setPicked] = useState(null);
  const [steps_, setSteps] = useState(true);
  const [seen, setSeen] = useState({ failed: false, shown: false });

  const know = () => {
    const now = program.now();
    const next = { stale: !!run.play && now !== run.play.rec.code, changed: now.trimEnd() !== String(cell?.code || '').trimEnd() };
    setText((t) => (t.stale === next.stale && t.changed === next.changed ? t : next));
  };
  useEffect(know, [play, program.ready]);
  program.onOther((t) => api.current?.set(t));
  const typed = (value) => { program.typed(value); know(); };

  const end = play?.arrived ? play.rec.end : null;
  const facts = {
    program: !!cell, running, how: end?.how || null, unread: !!end?.error?.unread, stale: text.stale, changed: text.changed || !!trial,
    asks: !!screen.turn && !picked && !play, guessed: !!picked, tests: {}, failedBefore: seen.failed,
    starting: !!play && !play.rec.began, waiting: !!play?.rec.waiting && running && caughtUp(play),
  };
  const move = nextMove(steps, facts);
  const lit = litKey(move, facts);
  const done = isDone(steps, facts);
  useEffect(() => {
    if (end?.how === 'error') setSeen((s) => ({ ...s, failed: true }));
    if (done && end) setSeen((s) => (s.shown ? s : { ...s, shown: true }));
  }, [end, done]);

  const stage = useStage(root, { look, move, light, ready: program.ready });
  const fits = done && !!end; // the answer is about the run the lesson asked for, not about any other
  const told = useMemo(() => screen.turn && picked && fits && { turn: screen.turn, picked }, [picked, fits]);
  useSpare(root, { quiet: running, full: onAndOn(play), deps: [running, onAndOn(play), play, look, light, text.stale, program.ready, told] });

  async function start() {
    if (!cell || run.running) return;
    if (!(await program.save())) return;
    run.start({ file: cell.file, code: program.now(), mine: !!cell.mine, steps: steps_ && !matchMedia('(prefers-reduced-motion: reduce)').matches && !state.settings.plain });
  }
  // the keys of the page: Run, Stop
  const keys = useRef();
  keys.current = (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); start(); }
    else if (e.key === '.' && run.running) { e.preventDefault(); e.stopPropagation(); run.stop(); }
  };
  useEffect(() => {
    const k = (e) => keys.current(e);
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, []);
  // words that come after a run are brought into view, once
  useEffect(() => {
    const el = seen.shown && root.current?.querySelector('.d-after');
    if (!el) return;
    const box = el.closest('.d-read');
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const by = Math.min(a.bottom + 16 - b.bottom, a.top - b.top - 90);
    if (by > 0) box.scrollBy({ top: by, behavior: 'smooth' });
  }, [seen.shown]);

  const unit = content.courses.courses[COURSE]?.units?.['py-u1-first-steps'];
  const to = (i) => (topic.screens[i] ? `#/dev/desk/${i + 1}` : null);
  const unitName = unit?.title?.split(':')[0] || 'First steps';

  return html`<main class="d-page" ref=${root} data-desk data-time=${light} data-move=${move} data-running=${on(running)} data-end=${end && !text.stale ? end.how : undefined} data-testid="desk" data-words-only=${on(!cell)}>
    <i class="d-ground" aria-hidden="true"><i data-light></i></i>
    <${Bar} screens=${topic.screens} at=${at} unit=${unitName} unitNo=${1} lesson=${topic.title} lessonNo=${1} look=${look}
      onLook=${(id) => turnTo(id, { host: root.current, editor: api.current, from: stage.where() })} />
    <${Words} screen=${screen} ticks=${ticksOf(steps, facts)} picked=${picked} onPick=${setPicked} ran=${!!play} asked=${move === 'guess'} shown=${!!screen.after_md && seen.shown}
      lit=${lit} back=${to(at - 1)} onward=${{ href: to(at + 1) || '#/', title: topic.screens[at + 1]?.title }} />
    ${cell && program.ready && html`<div class="d-seam" role="separator" aria-orientation="vertical" aria-label="Width of the words" tabindex="0" ...${seam}></div>
    <div class="d-desk">
      <${Program} api=${api} program=${program} file=${cell.file} mine=${!!cell.mine} folder="reports" play=${play} running=${running} stale=${text.stale} lit=${lit}
        steps=${steps_} onSteps=${() => setSteps(!steps_)} onRun=${start} onStop=${run.stop} onTyped=${typed} />
      <${Result} play=${play} stale=${text.stale} file=${cell.file} told=${told} onMore=${run.more} onSend=${run.send}
        idle=${screen.turn && !play ? (picked ? 'Your guess is made. Press Run, and compare.' : 'Make your guess first, then press Run. It makes the answer easier to remember.') : cell.endless ? 'This program has no end: Run, watch, then Stop.' : null}
        onLine=${(n, error) => { api.current?.show(n); api.current?.goTo(n, error?.col); }} />
      <${Scene} of="rest" courseId=${COURSE} topicId=${TOPIC} />
    </div>`}
    <div class="d-guide" aria-hidden="true">${look.guide && html`<${look.guide.Drawn} />`}</div>
  </main>`;
}
export { lookName };
