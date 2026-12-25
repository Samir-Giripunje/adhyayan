// The right side when he types to Python itself: >>>. What was typed and what came back, line under line, and the line
// he is typing now. The talk goes on through the whole lesson (use-prompt.js).
import { html, useRef, useState, useEffect, useLayoutEffect } from '../../lib.js';
import { Ic, Key, Surface, on } from '../../looks/kit.js';
import { pyTokens } from '../../core/codehtml.js';
import { useSink } from './sink.js';

const Coloured = ({ text }) => pyTokens(text).map(([t, s], i) => (s ? html`<span key=${i} class=${`cm-${s.trim().replace(/ +/g, ' cm-')}`}>${t}</span>` : t));

function Line({ x }) {
  if (x.is === 'typed' && x.answer) return html`<li data-is="typed" data-answer><b class="d-sign">${x.prompt}</b><code>${x.text}</code></li>`;
  if (x.is === 'typed') return html`<li data-is="typed"><b class="d-sign">${x.prompt.trim()}</b><code class="cm-s-dark cm-s-desk"><${Coloured} text=${x.text} /></code></li>`;
  if (x.is === 'quiet') return html`<li data-is="quiet">${x.named ? 'No answer: that line only gave a name to a value.' : 'No answer: that line had nothing to show.'}</li>`;
  if (x.is === 'given') return html`<li data-is="quiet" data-testid="desk-given-here">${x.text}</li>`;
  if (x.is === 'reset') return html`<li data-is="quiet">Python was started again here. The names from before are gone.</li>`;
  return html`<li class="d-came">${x.lines.map((l, i) => html`<p key=${i} data-is=${l.is} data-last=${on(l.last)}>${l.text}</p>`)}</li>`;
}

// What Python answered to one line stands on one slip, however many lines it has.
function slips(lines) {
  const out = [];
  for (const x of lines) {
    if (x.is !== 'said' && x.is !== 'error') out.push(x);
    else if (out.at(-1)?.lines) out.at(-1).lines.push(x);
    else out.push({ is: 'slip', lines: [x] });
  }
  return out;
}

export function Prompt({ prompt, asked, about = null, place = 'type', children }) {
  const { log, state } = prompt;
  const input = useRef();
  const [text, setText] = useState('');
  const back = useRef(0); // how far he has gone back with the arrow keys
  const box = useSink([log.length, log.at(-1)?.text, state]);
  const typed = log.filter((x) => x.is === 'typed' && !x.answer);
  // the last line of an error names it: the only one in the colour of errors
  const lines = log.map((x, i) => (x.is === 'error' && log[i + 1]?.is !== 'error' ? { ...x, last: true } : x));
  const shown = slips(lines);
  useEffect(() => { prompt.open(); }, []);
  useEffect(() => { prompt.give(about); });
  useLayoutEffect(() => { if (state === 'waiting' && !asked) input.current?.focus({ preventScroll: true }); }, [state === 'waiting', asked]);
  const go = (e) => { e.preventDefault(); if (prompt.send(text)) { setText(''); back.current = 0; } };
  const older = (e) => {
    const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    back.current = Math.max(0, Math.min(typed.length, back.current + d));
    setText(back.current ? typed[typed.length - back.current].text : '');
  };
  return html`<${Surface} name="prompt" aria-label="The Python prompt">${children}
    <div class="d-talk" ref=${box} data-testid="desk-talk" onClick=${() => { if (!String(getSelection())) input.current?.focus(); }}>
      ${!log.length && state === 'waiting' && html`<p class="d-talk-say">Python waits here for a line of yours. Type one and press Enter: it answers at once.</p>`}
      <ol>${shown.map((x, i) => html`<${Line} key=${i} x=${x} />`)}</ol>
      ${state === 'loading' && html`<p class="d-talk-say" role="status">Getting Python ready. That happens once.</p>`}
      ${state === 'broken' && html`<p class="d-talk-say" role="status">${prompt.message}</p>`}
      ${state === 'paused' && html`<p class="d-talk-say">It has printed a great deal and is still going. <button type="button" class="d-key d-small" onClick=${prompt.more}><span>Let it go on</span></button></p>`}
      ${state !== 'closed' && state !== 'broken' && html`<form class="d-typing" data-busy=${on(state !== 'waiting')} onSubmit=${go}><b class="d-sign">${prompt.asking ? prompt.prompt : prompt.prompt.trim()}</b>
        <input ref=${input} value=${text} data-place=${place} readonly=${state !== 'waiting'} aria-label=${prompt.asking ? 'Your answer to input()' : 'A line for Python'} autocomplete="off" autocapitalize="off" spellcheck=${false} data-testid="desk-type" onInput=${(e) => setText(e.target.value)} onKeyDown=${older} /></form>`}
    </div>
    <footer class="d-prompt-foot"><p>${prompt.asking ? 'input() is waiting: type your answer and press Enter.' : about && prompt.hasRun(about.id) ? 'Changed your file? Run it again, and >>> has the new one.' : 'One line, one answer. Nothing here is saved.'}</p>
      ${state === 'busy' || state === 'paused' || prompt.asking ? html`<${Key} name="halt" icon="stop" onClick=${prompt.stop}>Stop</${Key}>` : html`<button type="button" class="d-quiet" data-testid="desk-again" onClick=${prompt.again}><${Ic} n="undo" />Start again</button>`}</footer>
  </${Surface}>`;
}
