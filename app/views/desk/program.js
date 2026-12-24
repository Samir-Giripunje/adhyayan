// The right side, above: the program and the bar with Run.
import { html, useMemo, useRef, useEffect } from '../../lib.js';
import { Ic, Key, Surface, mac, on, useLook } from '../../looks/kit.js';
import { fates, loopAt, caughtUp } from '../../core/run-record.js';
import { ProgramText, chipsOf } from './editor.js';
import { lockedLines, lockedAt, changeAt } from '../../core/cell.js';

const NONE = { fates: new Map(), chips: [], error: null, loop: null, at: 0, ended: false };

// The moment of the run that is drawn on the lines. Nothing at all when the text is not the one that ran.
export function momentOf(play, { stale, look }) {
  if (!play || stale) return { ...NONE, look };
  const { rec } = play;
  const map = fates(play);
  const error = play.arrived && rec.end.how === 'error' ? rec.end.error : null;
  const round = goingRound(play);
  const live = !!round && !play.arrived && !(rec.paused && caughtUp(play));
  if (live) for (let n = round.from; n <= round.to; n++) if (map.has(n)) map.set(n, 'now'); // too fast to show one by one
  return {
    look,
    fates: map,
    chips: error ? chipsOf(map, error.unread) : [],
    error,
    at: error ? error.line : play.arrived ? 0 : play.now,
    ended: play.arrived && rec.end.how === 'done',
    loop: round && { ...round, live, words: (play.arrived ? look.voice.rounds : look.voice.round)(round.round, round.from) },
  };
}
// The loop is drawn when a program goes on and on, or was stopped while it did: not for three quick rounds.
export function goingRound(play) {
  if (!play) return null;
  const { end } = play.rec;
  if (end ? end.how !== 'stopped' : play.shown < 500) return null;
  return loopAt(play);
}

// It prints on and on: the newest lines are shown while they come.
export const onAndOn = (play) => !!play && !play.arrived && !(play.rec.waiting && caughtUp(play)) && (play.printed > 200 || !!goingRound(play));

const DEAF_MS = 600; // so long after a run ended by itself the key does nothing: he meant Stop, and it says Run by now

// news: something about his file that he should know (page.js). children: the row of tabs.
// sample: a script that belongs to a question. He may change it, and nothing of it is kept.
// text: a file that is no program (notes, a table, settings): there is nothing to run. still: it is run in the terminal.
export function Program({ api, program, cell, after, mine, sample, text, still, play, running, stale, lit, steps, onSteps, onRun, onStop, onTyped, onFresh, news, hidden, closed, noRun, children }) {
  const look = useLook();
  const { file, readonly } = cell;
  const moment = useMemo(() => momentOf(play, { stale, look }), [play, play?.at, play?.printed, play?.arrived, play?.rec.paused && caughtUp(play), stale, look]);

  // While it is shown, the program goes along with Python; at the end it goes to the line that matters. The moment he
  // scrolls or types himself, it leaves the place to him.
  const his = useRef(false);
  const host = useRef();
  useEffect(() => { his.current = false; }, [play]);
  useEffect(() => {
    const el = host.current;
    const mark = () => { his.current = true; };
    el.addEventListener('wheel', mark, { passive: true });
    el.addEventListener('keydown', mark, true);
    return () => { el.removeEventListener('wheel', mark); el.removeEventListener('keydown', mark, true); };
  }, []);
  // A long file opens where this screen's change is: once, and never after he has scrolled, typed or run it.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || hidden || !program.ready || play || text || still || sample) return undefined;
    let live = true;
    (document.fonts?.ready || Promise.resolve()).then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!live || his.current || !api.current) return;
      opened.current = true;
      const n = changeAt(cell, program.now(), cell.solution ?? after);
      if (n) api.current.peek(n);
    })));
    return () => { live = false; };
  }, [program.ready, hidden]);
  useEffect(() => {
    const at = moment.at || (moment.ended ? Infinity : 0); // ran to the end: the end is shown, with its word
    if (!at || (his.current && !moment.error)) return;
    api.current?.show(at);
  }, [moment.at, moment.error, moment.ended, look]);

  const turned = useRef({ running: false, at: 0 });
  if (turned.current.running !== running) turned.current = { running, at: performance.now() };
  const press = () => { if (running) onStop(); else if (performance.now() - turned.current.at > DEAF_MS || !play || stale) onRun(); };

  return html`<${Surface} name="program" data-own=${on(mine)} data-sample=${on(sample)} data-text=${on(text || still)} aria-label=${sample ? 'The script' : text ? file : 'Your program'} hidden=${hidden}>${children}
    <span class="d-saved" role="status">${readonly || sample ? '' : program.saved ? html`<${Ic} n="tick" />Saved` : program.news === 'both' ? 'Not saved yet' : 'Saving…'}</span>
    <div class="d-text" ref=${host}><${ProgramText} api=${api} value=${program.now()} label=${readonly || sample ? `${file}, an example` : text ? `${file}, your file` : `${file}, your program`} mode=${text ? null : undefined} onChange=${onTyped} moment=${moment}
      readonly=${!!readonly} spaces=${!!cell.show_whitespace} locked=${lockedLines(cell).length ? (code) => lockedAt(cell, code) : null} /></div>
    ${!text && !still && !noRun && html`<${Key} name="run" icon=${running ? 'stop' : 'play'} kbd=${running ? (mac ? '⌘ .' : 'Ctrl .') : (mac ? '⌘ ↵' : 'Ctrl ↵')} lit=${lit === 'run'} place="run"
      data-going=${on(running)} disabled=${closed} data-testid="desk-run" onClick=${press}>${running ? 'Stop' : 'Run'}</${Key}>`}
    ${onFresh && html`<button type="button" class="d-quiet d-fresh" data-testid="desk-fresh" disabled=${running} onClick=${onFresh}><${Ic} n="undo" />Start over</button>`}
    ${!text && !still && !noRun && html`<button type="button" class="d-switch" role="switch" aria-checked=${steps} onClick=${onSteps}>Show the steps</button>`}
    ${(program.note || news) && html`<div class="d-note" role="status" data-testid="desk-note">${program.note ? html`<p>${program.note}</p>` : news}</div>`}
  </${Surface}>`;
}
