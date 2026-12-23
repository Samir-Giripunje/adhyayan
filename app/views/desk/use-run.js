// One program, run and watched: starts it at app/py.js, writes the events down (app/core/run-record.js) and plays them
// back on one clock, the page's own frames. The parts below only ever see { play, running, … }, never an event.
import { useState, useRef, useEffect } from '../../lib.js';
import * as py from '../../py.js';
import { pyReady } from '../../py-open.js';
import { newRecord, newPlay, take } from '../../core/run-record.js';

const DRAW_MS = 66;  // while a program goes on and on: this often is enough for numbers and the last lines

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

  async function start({ file, code, mine, steps }) {
    const turn = ++L.turn;
    L.handle?.stop();
    L.handle = null;
    const rec = newRecord({ file, code, mine });
    const play = newPlay(rec, { steps });
    L.play = play;
    show();
    follow(play);
    await pyReady();
    if (turn !== L.turn) return;
    L.handle = py.startRun({ file, code, where: mine ? 'mine' : 'practice', given: [], trace: true }, (e) => { if (L.play === play) take(rec, e); });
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
      play.steps = false;
      play.wanted = true;
      play.finish();
      L.handle?.stop();
      show();
    },
    more() { L.play.rec.paused = null; L.handle?.more(); show(); },
    send(text) { L.play.rec.waiting = null; L.handle?.send(text); show(); },
    forget() { L.turn++; L.play = null; L.handle?.stop(); show(); },
  };
}
