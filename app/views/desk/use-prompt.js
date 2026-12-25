// The prompt, >>>: one conversation with Python for the whole lesson, so a name given on one screen is still there on
// the next. log: what was typed and what came back, in order.
//   { is: 'typed', prompt, text, answer? } (answer: typed to input(); prompt is its question) · { is: 'said' | 'error', text } · { is: 'quiet', named } · { is: 'reset', why }
//   · { is: 'given', text }: what the screen put within reach here (core/prompt-load.js)
import { useState, useRef, useEffect } from '../../lib.js';
import * as py from '../../py.js';
import { pyReady } from '../../py-open.js';
import { LOADED, promptJob, loadLines, loadNote } from '../../core/prompt-load.js';

const GIVES_A_NAME = /^\s*[A-Za-z_]\w*(\s*,\s*[A-Za-z_]\w*)*\s*([-+*/%&|^]|\/\/|\*\*)?=(?!=)/;
const KEEP = 600; // lines kept on the page

export function usePrompt() {
  const [, redraw] = useState(0);
  const show = () => redraw((n) => n + 1);
  const live = useRef({ handle: null, turn: 0, log: [], lines: 0, state: 'closed', prompt: '>>> ', open: null, answered: true, last: '', ran: {}, loaded: null, loading: null, slow: null });
  const P = live.current;
  const add = (x) => { P.log.push(x); if (P.log.length > KEEP) P.log.splice(0, P.log.length - KEEP); };

  // the hidden load is over: say what is here now
  function loaded() {
    const { about, code, how, timer } = P.loading;
    clearTimeout(timer);
    P.loading = null;
    add({ is: 'given', text: loadNote(about, code, how) });
    Object.assign(P, { answered: true, open: null, prompt: '>>> ', state: 'waiting' });
    show();
  }
  // → was the event part of the hidden load, and so not for the page?
  function hidden(e) {
    const L = P.loading;
    if (!L) return false;
    if (e.type === 'out') {
      L.heard += e.text;
      const m = new RegExp(`${LOADED}(files|ran|stopped)`).exec(L.heard);
      // the typing place may have come first (the computer's own Python prints by another pipe)
      if (m && !L.how) { L.how = m[1]; L.timer = setTimeout(loaded, 300); }
    } else if (e.type === 'wait' && !e.asks) { if (L.how) loaded(); } else if (e.type === 'reset' || e.type === 'end') {
      // it took too long, or Python went: the program is not run here again as it stands
      clearTimeout(L.timer);
      if (e.type === 'reset' && e.why !== 'user') P.slow = L.key;
      P.loading = null;
      return false;
    }
    return true;
  }
  function take(e) {
    if (e.type === 'reset') P.loaded = null;
    if (hidden(e)) return;
    if (e.type === 'out') {
      P.answered = true;
      const is = e.stream === 'e' ? 'error' : 'said';
      const parts = e.text.split('\n');
      parts.forEach((text, i) => {
        const last = i === parts.length - 1;
        if (last && !text) { P.open = null; return; }
        if (P.open?.is === is) P.open.text += text; else { P.open = { is, text }; add(P.open); }
        // a traceback names a given file by its name, as a run's does, not by the folder it was laid in
        if (is === 'error') P.open.text = P.open.text.replace(/(File ")[^"]*adhy-prompt-[^"/\\]*[/\\]/g, '$1');
        if (!last) P.open = null;
      });
    } else if (e.type === 'wait' && e.asks) {
      // input() waits: the question it printed stands before the typing place, as in a terminal
      const q = P.open?.is === 'said' && P.log.at(-1) === P.open ? P.log.pop().text : '';
      Object.assign(P, { answered: true, open: null, asking: true, prompt: q, state: 'waiting' });
    } else if (e.type === 'wait') {
      P.asking = false;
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
    clearTimeout(P.loading?.timer);
    Object.assign(P, { loaded: null, loading: null, handle: null, log: [], state: 'loading', prompt: '>>> ', open: null, answered: true, asking: false });
    show();
    // a >>> screen opened first: this runs before the page has said which course it is, so let it say so
    await new Promise((done) => setTimeout(done));
    await pyReady();
    if (turn === P.turn) P.handle = py.openPrompt((e) => { if (turn === P.turn) take(e); });
  }
  useEffect(() => () => { P.turn++; P.handle?.close(); }, []);

  return {
    log: P.log, state: P.state, prompt: P.prompt, asking: !!P.asking && P.state === 'waiting', message: P.message, lines: P.lines,
    open() { if (P.state === 'closed' && !P.handle) open(); },
    again: open,
    // Run was pressed on this screen's program: these are the names `>>>` gets next
    ran(id, code) { P.ran[id] = code; show(); },
    hasRun: (id) => P.ran[id] != null,
    // What the screen has for `>>>`, sent once it waits for a line. about: { id, file, given, run, endless } or null.
    give(about) {
      if (P.state !== 'waiting' || P.asking || !P.handle || !P.prompt.startsWith('>>>')) return;
      const code = about ? P.ran[about.id] ?? null : null;
      let job = promptJob(about, code);
      if (!job) return;
      const key = JSON.stringify(job);
      if (key === P.loaded) return;
      const slow = key === P.slow && !!job.program;
      if (slow) job = { ...job, program: null };
      P.loaded = key;
      P.loading = { key, about, code, how: null, heard: '', timer: 0 };
      if (slow) add({ is: 'given', text: loadNote(about, code, 'slow') });
      P.state = 'busy';
      for (const line of loadLines(job)) P.handle.send(line);
      show();
    },
    send(text) {
      if (P.state !== 'waiting') return false;
      if (P.asking) add({ is: 'typed', prompt: P.prompt, text, answer: true }); // not a line of Python: no lesson counts it
      else {
        add({ is: 'typed', prompt: P.prompt, text, n: ++P.lines });
        if (P.prompt.startsWith('>>>')) P.last = text;
      }
      P.answered = !P.asking && !text.trim();
      P.asking = false;
      P.open = null;
      P.state = 'busy';
      P.handle.send(text);
      show();
      return true;
    },
    more() { P.state = 'busy'; P.handle?.more(); show(); },
    stop() { if (P.asking) { P.asking = false; P.state = 'busy'; show(); } P.handle?.stop(); },
  };
}

// The lines a lesson asks for: done when a typed line begins with it, spaces aside.
const bare = (s) => String(s).replace(/\s+/g, '').replace(/"/g, "'");
export const typedDone = (wanted, log, since = 0) => (wanted || []).map((w) => log.some((x) => x.is === 'typed' && x.n > since && bare(x.text).startsWith(bare(w))));
