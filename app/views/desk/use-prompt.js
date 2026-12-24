// The prompt, >>>: one conversation with Python for the whole lesson, so a name given on one screen is still there on
// the next. log: what was typed and what came back, in order.
//   { is: 'typed', prompt, text } · { is: 'said' | 'error', text } · { is: 'quiet', named } · { is: 'reset', why }
import { useState, useRef, useEffect } from '../../lib.js';
import * as py from '../../py.js';
import { pyReady } from '../../py-open.js';

const GIVES_A_NAME = /^\s*[A-Za-z_]\w*(\s*,\s*[A-Za-z_]\w*)*\s*([-+*/%&|^]|\/\/|\*\*)?=(?!=)/;
const KEEP = 600; // lines kept on the page

export function usePrompt() {
  const [, redraw] = useState(0);
  const show = () => redraw((n) => n + 1);
  const live = useRef({ handle: null, turn: 0, log: [], lines: 0, state: 'closed', prompt: '>>> ', open: null, answered: true, last: '' });
  const P = live.current;
  const add = (x) => { P.log.push(x); if (P.log.length > KEEP) P.log.splice(0, P.log.length - KEEP); };

  function take(e) {
    if (e.type === 'out') {
      P.answered = true;
      const is = e.stream === 'e' ? 'error' : 'said';
      const parts = e.text.split('\n');
      parts.forEach((text, i) => {
        const last = i === parts.length - 1;
        if (last && !text) { P.open = null; return; }
        if (P.open?.is === is) P.open.text += text; else { P.open = { is, text }; add(P.open); }
        if (!last) P.open = null;
      });
    } else if (e.type === 'wait') {
      const { prompt } = e;
      if (!P.answered && prompt.startsWith('>>>')) add({ is: 'quiet', named: GIVES_A_NAME.test(P.last) });
      P.answered = true;
      P.open = null;
      P.prompt = prompt;
      P.state = 'waiting';
    } else if (e.type === 'pause') P.state = 'paused';
    else if (e.type === 'reset') { add({ is: 'reset', why: e.why }); P.state = 'loading'; P.answered = true; } else if (e.type === 'end') { P.state = e.how === 'broken' ? 'broken' : 'closed'; P.message = e.message; P.handle = null; }
    show();
  }
  async function open() {
    const turn = ++P.turn;
    P.handle?.close();
    Object.assign(P, { handle: null, log: [], state: 'loading', prompt: '>>> ', open: null, answered: true });
    show();
    await pyReady();
    if (turn === P.turn) P.handle = py.openPrompt((e) => { if (turn === P.turn) take(e); });
  }
  useEffect(() => () => { P.turn++; P.handle?.close(); }, []);

  return {
    log: P.log, state: P.state, prompt: P.prompt, message: P.message, lines: P.lines,
    open() { if (P.state === 'closed' && !P.handle) open(); },
    again: open,
    send(text) {
      if (P.state !== 'waiting') return false;
      add({ is: 'typed', prompt: P.prompt, text, n: ++P.lines });
      if (P.prompt.startsWith('>>>')) P.last = text;
      P.answered = !text.trim();
      P.open = null;
      P.state = 'busy';
      P.handle.send(text);
      show();
      return true;
    },
    more() { P.state = 'busy'; P.handle?.more(); show(); },
    stop() { P.handle?.stop(); },
  };
}

// The lines a lesson asks for: done when a typed line begins with it, spaces aside.
const bare = (s) => String(s).replace(/\s+/g, '').replace(/"/g, "'");
export const typedDone = (wanted, log, since = 0) => (wanted || []).map((w) => log.some((x) => x.is === 'typed' && x.n > since && bare(x.text).startsWith(bare(w))));
