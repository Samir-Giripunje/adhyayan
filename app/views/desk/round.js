// The block `round` on the desk: before the round, the choice between running it and reading it, and what became of
// earlier rounds. A round that runs takes the whole window (round-room.js). The clock and the record: core/round.js.
import { html, useState, useEffect, useRef } from '../../lib.js';
import { now } from '../../store.js';
import { Key, on } from '../../looks/kit.js';
import { startRound, restore, finish, worthKeeping, elapsed, minuteOf, running, resume, stepsOf, speaker, named } from '../../core/round.js';
import { useKept, readBeat } from './round-kept.js';
import { Room, Card, chimeContext, chime } from './round-room.js';

const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const minutesWord = (n) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

// a round that was never run or read, or one that is waiting: the learner's next move is here, not the next screen
export const roundWaits = (kept) => !!kept.live || !(kept.runs?.length || kept.read);

import { useOpens, Why } from '../../opens.js';

// solo: the only round of its screen. In a drawer of several none is lit: which to run is the learner's choice.
// compact: the screen's own question is what to do, and the round one quiet line above it.
export function Round({ block, at = null, keep = true, solo = true, compact = false }) {
  const key = at;
  const [kept, save, cur] = useKept(key, keep);
  const [open, setOpen] = useState(false);
  const audio = useRef(null);
  const live = kept.live || null;
  const gate = useOpens();
  const asleep = gate.shut(block);
  const why = asleep && html`<${Why} why=${gate.why} />`;
  const woke = gate.woke(block) ? '' : undefined;

  // found running, and no room is open: the app was closed, or the page reloaded. It stands paused.
  useEffect(() => {
    if (!open && running(live)) save({ live: restore(live, readBeat(key), block) });
  }, [open, live?.since]);

  const runs = kept.runs || [];
  const keepRun = (r, how) => { const run = finish(r, Date.now(), block, how); return worthKeeping(run) ? [...(cur.current.runs || []), { ...run, date: now() - (Date.now() - run.date) }] : cur.current.runs || []; };
  const begin = () => {
    audio.current = cur.current.quiet ? null : chimeContext(audio.current);
    save({ live: startRound(Date.now(), block), ...(cur.current.live ? { runs: keepRun(cur.current.live, 'stopped') } : {}), reading: false });
    setOpen(true);
  };
  const goOn = () => {
    audio.current = cur.current.quiet ? null : chimeContext(audio.current);
    save({ live: resume(cur.current.live, Date.now()) });
    setOpen(true);
  };
  const hear = () => { audio.current = chimeContext(audio.current); chime(audio.current); };
  const read = () => save({ read: true, reading: true });

  const steps = stepsOf(block).map((s) => s.name).join(' · ');
  const who = named(block);
  const sound = html`<p class="rd-sound"><label><input type="checkbox" data-testid="round-sound" checked=${!kept.quiet} onChange=${(e) => save({ quiet: !e.target.checked })} /> ${who ? 'A soft sound with each card' : 'A soft sound when the interviewer speaks'}</label>
      ${!kept.quiet && html`<button type="button" class="d-link" data-testid="round-hear" onClick=${hear}>Hear it</button>`}</p>`;
  // one line: its own keys are quiet ones
  const short = html`<p class="rd-short"><span>${live ? `Your round is kept, paused at minute ${minuteOf(elapsed(live, Date.now(), block))}.` : `Or take it with a clock: ${minutesWord(block.minutes)}, spoken aloud.`}</span>
    ${live ? html`<button type="button" class="d-link" data-testid="round-go-on" onClick=${goOn}>Go on with it</button>
      <button type="button" class="d-link" data-testid="round-again" onClick=${begin}>Start again</button>`
    : html`<button type="button" class="d-link" data-testid="round-start" data-woke=${woke} disabled=${asleep} onClick=${begin}>${runs.length ? 'Run it again' : 'Start the round'}${why}</button>
      <button type="button" class="d-link" data-testid="round-read" disabled=${asleep} onClick=${read}>Read it as a conversation</button>`}</p>`;

  return html`<div class="d-block rd-block" data-compact=${compact ? '' : undefined} data-testid="round" data-state=${open ? 'open' : live ? 'waiting' : kept.reading ? 'reading' : 'before'}>
    ${block.title && !compact && html`<h3 class="rd-title">${block.title}</h3>`}
    ${kept.reading ? html`<div class="rd-reading" data-testid="round-reading">
      <ol>${block.cards.map((c, i) => html`<li key=${i}><p class="rd-when">Minute ${c.at}${who ? `, ${speaker(block, c)}` : ''}</p><${Card} card=${c} /></li>`)}</ol>
      <div class="rd-ways"><button type="button" class="d-quiet" data-testid="round-unread" onClick=${() => save({ reading: false })}>Back to the start of the round</button></div>
    </div>`
    : compact ? html`${short}${!live && !runs.length && sound}`
    : live && !open ? html`<p class="rd-lead">Your round is kept, paused at minute ${minuteOf(elapsed(live, Date.now(), block))}.</p>
      <div class="rd-ways"><${Key} lit=${solo} onClick=${goOn} data-testid="round-go-on">Go on with it</${Key}>
      <button type="button" class="d-quiet" data-testid="round-again" onClick=${begin}>Start again from minute 0</button></div>`
    : html`<p class="rd-lead">${minutesWord(block.minutes)}, a sheet of paper and a pen. You speak aloud. ${who ? 'The words come by themselves' : 'The interviewer’s words come by themselves'}${steps ? ', and the app notes when each step begins' : ''}.</p>
      ${steps && html`<p class="rd-steps-line">${steps}</p>`}
      <div class="rd-ways"><${Key} lit=${!asleep && solo && roundWaits(kept)} disabled=${asleep} data-woke=${woke} onClick=${begin} data-testid="round-start">${runs.length ? 'Run it again' : 'Start the round'}${why}</${Key}>
      <button type="button" class="d-quiet" data-testid="round-read" disabled=${asleep} onClick=${read}>Read it as a conversation</button></div>
      <p class="rd-small">During the round, ${steps ? html`<kbd>space</kbd> says “next step” and ` : ''}<kbd>B</kbd> says “first box”. Missing one is no fault.</p>
      ${sound}
      ${kept.read && html`<p class="rd-small" data-testid="round-not-fresh">You have read the conversation, so a round won't be fresh. It is still worth running.</p>`}`}
    ${runs.length > 0 && !open && html`<ul class="rd-runs" data-testid="round-runs">${runs.map((x, i) => html`<li key=${i}>${day(x.date)}: ${minutesWord(minuteOf(x.ms))}</li>`)}</ul>`}
    ${open && html`<${Room} block=${block} beatKey=${key} kept=${kept} cur=${cur} save=${save} audio=${audio} keepRun=${keepRun} onClose=${() => setOpen(false)} />`}
  </div>`;
}
