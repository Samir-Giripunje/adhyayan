// A running round, over the whole window: the interviewer's present words, large; the step the learner is in; the time
// that has passed, small; and as little else as can be. It is a modal <dialog>, so nothing of the app is in sight or in
// reach behind it. How it looks is each look's own (app/looks/<look>/round.css); how it works is app/css/round.css.
import { html, Md, useState, useEffect, useRef } from '../../lib.js';
import { lookName } from '../../looks/name.js';
import { useStore } from '../../store.js';
import { useLight } from '../../looks/theme.js';
import { elapsed, clockText, minuteOf, cardAt, pause, resume, running, slept, beat, finish, nextStep, backStep, markBox, unmarkBox, stepOf, total, worthKeeping, stepsOf, hasTable, speaker, named } from '../../core/round.js';
import { writeBeat } from './round-kept.js';

const TICK_MS = 500;
const SAVE_MS = 30000;
const NEW_MS = 9000; // so long a card that has just come is marked as new

// ── the sound: two soft notes, made here, so there is no file ──
export function chimeContext(had) {
  if (had) return had;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  try { return Ctx ? new Ctx() : null; } catch { return null; }
}
export function chime(ctx) {
  if (!ctx) return;
  ctx.resume?.().catch(() => {});
  const t = ctx.currentTime + 0.02;
  [[523.25, 0], [783.99, 0.22]].forEach(([hz, after]) => {
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.type = 'sine';
    tone.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t + after);
    gain.gain.exponentialRampToValueAtTime(0.09, t + after + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + after + 1.6);
    tone.connect(gain).connect(ctx.destination);
    tone.start(t + after);
    tone.stop(t + after + 1.7);
  });
}

const sizeOf = (card) => {
  const n = String(card.md).split(/\s+/).length;
  return hasTable(card) ? 'table' : n > 55 ? 'long' : n > 28 ? 'mid' : 'short';
};

// What the interviewer says on one card: the words, and under them its small tables, side by side where there is room.
const Cell = ({ v }) => html`<${Md} inline src=${String(v)} />`;
export const Card = ({ card }) => html`<${Md} class="rd-said" src=${card.md} />
  ${card.blocks?.length > 0 && html`<div class="rd-tables">${card.blocks.map((t, i) => html`<table key=${i}>
    ${t.title && html`<caption>${t.title}</caption>`}
    ${t.head && html`<thead><tr>${t.head.map((c) => html`<th><${Cell} v=${c} /></th>`)}</tr></thead>`}
    <tbody>${t.rows.map((r) => html`<tr>${r.map((c) => html`<td><${Cell} v=${c} /></td>`)}</tr>`)}</tbody></table>`)}</div>`}`;
const was = (n) => (n < 1 ? 'That was less than a minute.' : `That was ${n} ${n === 1 ? 'minute' : 'minutes'}.`);

export function Room({ block, beatKey, kept, cur, save, audio, keepRun, onClose }) {
  const { state } = useStore();
  const light = useLight();
  const [, draw] = useState(0);
  const [done, setDone] = useState(null); // the finished round, while its last card stands
  const live = cur.current.live;
  const ms = done ? done.ms : live ? elapsed(live, Date.now(), block) : 0;
  const latest = cardAt(block, ms);
  const [front, setFront] = useState(latest); // the card in the large place
  const [came, setCame] = useState({ n: 0, fresh: true }); // how many have arrived in this room, for the movement
  const [asking, setAsking] = useState(false);
  const had = useRef(latest);
  const dialog = useRef();
  const last = useRef(Date.now());
  const hidden = useRef(false);
  const saved = useRef(Date.now());
  const ended = useRef(false);

  const put = (r) => { saved.current = Date.now(); save({ live: r }); draw((x) => x + 1); };
  const sound = () => { if (!cur.current.quiet) { audio.current = chimeContext(audio.current); chime(audio.current); } };
  const end = (how) => {
    const r = cur.current.live;
    if (!r || ended.current) return;
    ended.current = true;
    const run = finish(r, Date.now(), block, how);
    save({ live: null, runs: keepRun(r, how) });
    setAsking(false);
    setFront(cardAt(block, run.ms));
    setDone(run);
  };

  // ── the clock ──
  const tick = () => {
    const r = cur.current.live;
    const t = Date.now();
    const since = last.current;
    const out = hidden.current || document.hidden;
    last.current = t;
    hidden.current = document.hidden;
    if (!running(r) || ended.current) return;
    const asleep = slept(r, since, t, out, block);
    if (asleep) { put(asleep); return; }
    writeBeat(beatKey, t);
    const at = elapsed(r, t, block);
    if (at >= total(block)) { end('end'); return; }
    const card = cardAt(block, at);
    if (card > had.current) {
      had.current = card;
      setFront(card);
      setCame((c) => ({ n: c.n + 1, fresh: true }));
      sound();
      put(beat(r, t));
    } else if (t - saved.current >= SAVE_MS) put(beat(r, t));
    else draw((x) => x + 1);
  };
  const tickRef = useRef(tick);
  tickRef.current = tick;

  useEffect(() => {
    const el = dialog.current;
    if (!el.open) el.showModal();
    el.focus();
    if (ms < TICK_MS * 4) sound(); // the interviewer's first words; going on again says nothing
    const timer = setInterval(() => tickRef.current(), TICK_MS);
    const seen = () => { if (document.hidden) hidden.current = true; else tickRef.current(); };
    const going = () => { const r = cur.current.live; if (running(r)) save({ live: beat(r, Date.now()) }); };
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('pagehide', going);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('pagehide', going);
      // taken away without being left (Back, another screen): the round waits
      const r = cur.current.live;
      if (running(r) && !ended.current) save({ live: pause(r, Date.now(), block, 'left') });
    };
  }, []);

  // the screen stays awake while the clock runs: nobody touches the laptop for minutes on end
  const going = running(live) && !done;
  useEffect(() => {
    if (!going || !navigator.wakeLock) return undefined;
    let lock = null;
    let over = false;
    const ask = () => { if (!document.hidden) navigator.wakeLock.request('screen').then((l) => { if (over) l.release(); else lock = l; }, () => {}); };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { over = true; lock?.release().catch(() => {}); document.removeEventListener('visibilitychange', ask); };
  }, [going]);

  useEffect(() => {
    if (!came.fresh) return undefined;
    const timer = setTimeout(() => setCame((c) => ({ ...c, fresh: false })), NEW_MS);
    return () => clearTimeout(timer);
  }, [came.n]);

  // ── what the learner does ──
  const steps = stepsOf(block);
  const step = live ? stepOf(live) : 0;
  const lastStep = step === steps.length - 1;
  // the first card with a table holds the facts: one press away for the whole round
  const facts = block.cards.findIndex((c, i) => i <= latest && hasTable(c));
  const showFacts = () => setFront(front === facts ? latest : facts);
  const act = (f) => { tickRef.current(); const r = cur.current.live; if (r && !ended.current) put(f(r, Date.now(), block)); };
  const toggle = () => {
    const r = cur.current.live;
    if (!r) return;
    last.current = Date.now();
    if (running(r)) put(pause(r, Date.now(), block));
    else put(resume(r, Date.now()));
  };
  // the one large button, and the space bar: go on if paused, else the next step
  const big = () => { if (!going) toggle(); else if (steps.length && !lastStep) act(nextStep); };
  const leave = () => {
    const r = cur.current.live;
    if (r) save({ live: pause(r, Date.now(), block, 'left') });
    ended.current = true;
    onClose();
  };

  const key = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (done) onClose(); else setAsking(!asking); return; }
    if (asking || done || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ') { if (e.target.matches('input, button:focus-visible')) return; e.preventDefault(); big(); }
    else if (e.key === 'b' || e.key === 'B') { e.preventDefault(); act(markBox); }
    else if ((e.key === 'f' || e.key === 'F') && facts >= 0) { e.preventDefault(); showFacts(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); act(backStep); }
    else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); toggle(); }
  };

  const card = block.cards[Math.min(front, block.cards.length - 1)];
  const shownCards = block.cards.slice(0, latest + 1);
  const noClock = !!kept.noClock;
  const paused = !done && !going;
  const press = (f) => (e) => { e.currentTarget.blur(); f(); dialog.current.focus(); };

  return html`<dialog ref=${dialog} class="rd-room" data-testid="round-room" data-round-look=${lookName(state.settings)} data-sky=${light} data-is=${done ? 'done' : paused ? 'paused' : 'running'} data-fresh=${came.fresh && !done ? '' : undefined} data-plain=${state.settings.plain ? '' : undefined} tabindex="-1" aria-label="Your round" onKeyDown=${key} onCancel=${(e) => e.preventDefault()} onClose=${() => { if (dialog.current?.isConnected) { if (done) onClose(); else leave(); } }}>
    <div class="rd-ground" aria-hidden="true"><i class="rd-lamp"></i><i class="rd-window"><i></i></i></div>
    ${!done && came.fresh && html`<i class="rd-signal" key=${came.n} aria-hidden="true"></i>`}
    <header class="rd-top">
      ${done ? html`<span></span>` : html`<button type="button" class="rd-quiet" data-testid="round-leave" onClick=${press(() => setAsking(true))}>Leave the round</button>`}
      <span class="rd-name">${block.title}</span>
      ${done ? html`<span></span>` : html`<div class="rd-clock-box">
        ${!noClock && html`<span class="rd-clock" data-testid="round-clock" aria-label="Time passed">${clockText(ms)}</span>`}
        <button type="button" class="rd-quiet" data-testid="round-hide-clock" onClick=${press(() => { save({ noClock: !noClock }); draw((x) => x + 1); })}>${noClock ? 'Show the time' : 'Hide the time'}</button>
      </div>`}
    </header>
    <main class="rd-middle">
      <article class="rd-card" key=${front} data-size=${sizeOf(card)} data-testid="round-card" data-at=${card.at} aria-live="polite">
        <p class="rd-when">${front === latest ? speaker(block, card) : `${speaker(block, card)}, at minute ${card.at}`}</p>
        <div class="rd-words"><${Card} card=${card} /></div>
      </article>
      ${done && html`<div class="rd-over" data-testid="round-over">
        <p>${done.how === 'end' ? `${was(block.minutes)} Stop, even in the middle of a sentence.` : was(minuteOf(done.ms))}${worthKeeping(done) ? '' : ' Too short to keep.'}</p>
        <button type="button" class="rd-big" data-testid="round-close" onClick=${onClose}>Back to the lesson</button>
      </div>`}
      ${(shownCards.length > 1 || facts >= 0) && html`<nav class="rd-earlier" aria-label=${named(block) ? 'What has been said' : 'What the interviewer has said'}>
        ${facts >= 0 && latest > facts && html`<button type="button" class="rd-chip rd-facts-key" data-testid="round-facts-key" data-on=${front === facts ? '' : undefined} onClick=${press(showFacts)}>The facts <kbd>F</kbd></button>`}
        ${shownCards.map((c, i) => html`<button type="button" key=${i} class="rd-chip" data-testid="round-chip" data-on=${i === front ? '' : undefined} onClick=${press(() => setFront(i))}>Minute ${c.at}</button>`)}
      </nav>`}
    </main>
    ${!done && html`<footer class="rd-foot">
      ${steps.length > 0 && html`<ol class="rd-stepline" data-testid="round-steps">${steps.map((s, i) => html`<li key=${i} data-is=${i === step ? 'here' : undefined} aria-current=${i === step ? 'step' : undefined}>${s.name}</li>`)}</ol>`}
      ${paused && html`<p class="rd-paused" data-testid="round-paused">Paused at minute ${minuteOf(ms)}.</p>`}
      <div class="rd-keys">
        <div class="rd-side">
          ${steps.length > 0 && html`<button type="button" class="rd-quiet" data-testid="round-back" disabled=${paused || step === 0} onClick=${press(() => act(backStep))}>Back a step <kbd>←</kbd></button>`}
          <button type="button" class="rd-quiet" data-testid="round-pause" onClick=${press(toggle)}>${paused ? 'Go on' : 'Pause'} <kbd>P</kbd></button>
        </div>
        ${paused || steps.length ? html`<button type="button" class="rd-big" data-testid="round-next" disabled=${!paused && lastStep} onClick=${press(big)}>${paused ? 'Go on' : lastStep ? 'The last step' : 'Next step'} <kbd>space</kbd></button>` : html`<span></span>`}
        <div class="rd-side">
          ${live?.box == null ? html`<button type="button" class="rd-quiet" data-testid="round-box" disabled=${paused} onClick=${press(() => act(markBox))}>First box <kbd>B</kbd></button>`
          : html`<span class="rd-boxed" data-testid="round-boxed">First box: minute ${minuteOf(live.box)}</span><button type="button" class="rd-quiet" data-testid="round-unbox" onClick=${press(() => put(unmarkBox(cur.current.live)))}>Undo</button>`}
        </div>
      </div>
    </footer>`}
    ${asking && html`<div class="rd-ask" data-testid="round-ask" role="alertdialog" aria-label="Leave the round?">
      <div>
        <p>Leave the round? It is kept, paused at minute ${minuteOf(ms)}.</p>
        <button type="button" class="rd-big" data-testid="round-stay" autofocus onClick=${() => { setAsking(false); dialog.current.focus(); }}>Stay</button>
        <button type="button" class="rd-quiet" data-testid="round-keep" onClick=${leave}>Leave, and keep it</button>
        <button type="button" class="rd-quiet" data-testid="round-stop" onClick=${() => end('stopped')}>End the round here</button>
      </div>
    </div>`}
  </dialog>`;
}
