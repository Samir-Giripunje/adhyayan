// The right side, above: the program and the bar with Run.
import { html, useMemo, useRef, useEffect } from '../../lib.js';
import { Ic, Key, Surface, mac, on, useLook } from '../../looks/kit.js';
import { fates, loopAt, caughtUp } from '../../core/run-record.js';
import { ProgramText, chipsOf } from './editor.js';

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

export function Program({ api, program, file, mine, play, running, stale, lit, steps, onSteps, onRun, onStop, onTyped, folder }) {
  const look = useLook();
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
  useEffect(() => {
    if (!moment.at || (his.current && !moment.error)) return;
    api.current?.show(moment.at);
  }, [moment.at, moment.error, look]);

  return html`<${Surface} name="program" data-own=${on(mine)} aria-label="Your program">
    <div class="d-tabs" data-place="edit">
      <span class="d-folder" data-extra><${Ic} n="folder" />${folder}</span>
      <span class="d-tab" aria-current="true"><b>${file}</b><small data-extra data-is=${mine ? 'yours' : 'practice'}>${mine ? 'yours' : 'practice'}</small></span>
    </div>
    <span class="d-saved" role="status">${program.saved ? html`<${Ic} n="tick" />Saved` : 'Saving…'}</span>
    <div class="d-text" ref=${host}><${ProgramText} api=${api} value=${program.first} label=${`${file}, your program`} onChange=${onTyped} moment=${moment} /></div>
    <${Key} name="run" icon=${running ? 'stop' : 'play'} kbd=${running ? (mac ? '⌘ .' : 'Ctrl .') : (mac ? '⌘ ↵' : 'Ctrl ↵')} lit=${lit === 'run'} place="run"
      data-going=${on(running)} data-testid="desk-run" onClick=${running ? onStop : onRun}>${running ? 'Stop' : 'Run'}</${Key}>
    <button type="button" class="d-switch" role="switch" aria-checked=${steps} onClick=${onSteps}>Show the steps</button>
    ${program.note && html`<p class="d-note" role="status">${program.note}</p>`}
  </${Surface}>`;
}
