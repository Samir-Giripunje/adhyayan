// One program, run and watched: starts it at app/py.js, writes the events down (app/core/run-record.js) and plays them
// back on one clock, the page's own frames. The parts below only ever see { play, running, … }, never an event.
import { useState, useRef, useEffect } from '../../lib.js';
import * as py from '../../py.js';
import { pyReady } from '../../py-open.js';
import { newRecord, newPlay, take, answer } from '../../core/run-record.js';
import { keepRun } from '../pages/ran.js';

const DRAW_MS = 66;  // while a program goes on and on: this often is enough for numbers and the last lines

const stoppedUnbegun = () => ({ type: 'end', how: 'stopped', why: 'user', exit: false, error: { type: 'Stopped', message: 'You stopped it.' }, ran: [], lines: 0, seconds: 0 });

export function useRun() {
  const [, redraw] = useState(0);
  const live = useRef({ play: null, handle: null, frame: 0, turn: 0 });
  const L = live.current;
  const show = () => redraw((n) => n + 1);

  function follow(play) {
    let last = performance.now();
    let drawn = 0;
    let owed = false;
    const step = (t) => {
      if (L.play !== play) return;
      const ms = Math.min(200, Math.max(0, t - last));
      last = t;
      const waiting = play.rec.waiting || play.rec.paused;
      if (play.tick(ms) || waiting !== L.waiting) owed = true;
      L.waiting = waiting;
      if (owed && (play.arrived || play.shown < 1000 || t - drawn >= DRAW_MS)) { drawn = t; owed = false; show(); }
      if (!play.arrived) L.frame = requestAnimationFrame(step);
    };
    cancelAnimationFrame(L.frame);
    L.frame = requestAnimationFrame(step);
  }

  // ended: called with the play the moment Python has ended, often long before the page has shown all of it
  async function start({ file, folder, code, mine, steps, given = [], starter, ended }) {
    const turn = ++L.turn;
    L.handle?.stop();
    L.handle = null;
    const rec = newRecord({ file, code, mine });
    rec.typed = [];
    const play = newPlay(rec, { steps });
    L.play = play;
    show();
    follow(play);
    await pyReady();
    if (turn !== L.turn) return;
    // stopped while Python was still on its way: it is not started at all
    if (play.rec.end) { ended?.(play); return; }
    L.handle = py.startRun({ file, folder, code, where: mine ? 'mine' : 'practice', given, starter, trace: true }, (e) => {
      if (L.play !== play) return;
      take(rec, e);
      if (e.type === 'long') show();
      if (e.type !== 'end') return;
      if (mine) keepRun(file, rec); // home and the finished lesson show what his file last printed
      ended?.(play);
    });
    if (play.arrived || play.wanted) L.handle.stop();
  }

  useEffect(() => () => { L.turn++; L.play = null; cancelAnimationFrame(L.frame); L.handle?.stop(); }, []);

  return {
    play: L.play,
    running: !!L.play && !L.play.arrived,
    start,
    // Stop: what is on the page goes at once to where Python really is, and Python is told to end.
    stop() {
      const { play } = L;
      if (!play || play.arrived) return;
      play.saw = play.printed;
      play.steps = false;
      play.wanted = true;
      // Before Python has begun there is nothing to wait for: it is stopped here and now, however long Python would
      // have taken to come (a busy computer, its own Python still being asked). What the engine says later is the same.
      if (!play.rec.began && !play.rec.end) take(play.rec, stoppedUnbegun());
      // Python in the page prints so fast that it was ended for its many lines before the page could show them. What he
      // saw is a program that went on, and he stopped it: that is what is said, and what counts.
      const { end } = play.rec;
      if (end?.how === 'stopped' && end.why !== 'replaced') play.rec.end = { ...end, why: 'user', seconds: play.shown / 1000 };
      play.finish();
      L.handle?.stop();
      show();
    },
    more() { L.play.rec.paused = null; L.handle?.more(); show(); },
    send(text) { const { rec } = L.play; rec.typed.push(text); rec.waiting = null; answer(rec, text); L.handle?.send(text); show(); },
    forget() { L.turn++; L.play = null; L.handle?.stop(); show(); },
  };
}
