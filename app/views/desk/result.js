// The right side, below: what came. A plain sentence first, then exactly what Python printed, and its own message with
// the line that names the error always in view.
import { html, useState, useRef, useEffect, useLayoutEffect, useMemo, Md } from '../../lib.js';
import { Ic, Mark, Name, Surface, mac, on, useLook } from '../../looks/kit.js';
import { caughtUp, foldRows, traceParts, namesOn } from '../../core/run-record.js';
import { said } from '../../core/said.js';
import { goingRound, onAndOn } from './program.js';

const CHUNK = 200;   // a long print is laid out in pieces, so only the piece in view costs anything
const TAIL = 40;     // while it goes on and on, the newest lines

function Rows({ rows, look }) {
  const line = (r, i) => html`<li key=${i} data-line=${r.line ?? undefined} data-err=${on(r.err)} data-by=${r.line ? look.voice.printedBy(r.line) : undefined}><span>${r.text}</span></li>`;
  if (rows.length <= CHUNK) return html`<ol class="d-rows">${rows.map(line)}</ol>`;
  const parts = Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) => rows.slice(i * CHUNK, (i + 1) * CHUNK));
  return html`<div class="d-long">${parts.map((p, i) => html`<ol key=${i} class="d-rows" style=${`--n:${p.length}`}>${p.map(line)}</ol>`)}</div>`;
}

const Fold = ({ children, onOpen, ...rest }) => html`<button type="button" class="d-fold" onClick=${onOpen} ...${rest}>${children} <u>Show them</u></button>`;

// What Python printed. open: the parts he has unfolded.
function Printed({ play, error, live, look, onSend }) {
  const { rec } = play;
  const [open, setOpen] = useState({});
  useEffect(() => setOpen({}), [play]);
  const n = play.printed;
  // rows of the record that are on the page at this moment (letGo: the middle of a very long print is not kept)
  const have = play.arrived || rec.cut ? rec.rows : rec.rows.slice(0, n);
  const fold = open.rows ? null : foldRows(have.length, { error: !!error });
  const trace = useMemo(() => (error?.traceback ? traceParts(error.traceback) : null), [error]);
  const asks = rec.waiting && !play.arrived && caughtUp(play);
  const nothing = !have.length && !rec.open && !trace;
  if (live) {
    return html`<div class="d-printed" data-tail style="--rows:5" data-testid="desk-printed"><p class="d-printed-name" data-extra><span>Printed</span><small>${n.toLocaleString('en-US')} lines</small></p>
      <${Rows} rows=${have.slice(-TAIL)} look=${look} /></div>`;
  }
  if (nothing && !asks) return null;
  const middle = rec.letGo && !fold ? rec.letGo : 0;
  const rows = have.length + (trace ? trace.head.length + trace.foot.length + 1 : 0) + (asks ? 1 : 0);
  return html`<div class="d-printed" style=${`--rows:${Math.min(5, rows)}`} data-testid="desk-printed">
    <p class="d-printed-name" data-extra><span>Printed</span>${n > 20 && html`<small>${n.toLocaleString('en-US')} lines</small>`}</p>
    ${fold ? html`${fold.from > 0 && html`<${Rows} rows=${have.slice(0, fold.from)} look=${look} />`}
      <${Fold} data-testid="desk-more-rows" onOpen=${() => setOpen({ ...open, rows: true })}>${(fold.to - fold.from + rec.letGo).toLocaleString('en-US')} ${error ? 'lines came before this one.' : 'more lines came here.'}</${Fold}>
      <${Rows} rows=${have.slice(fold.to)} look=${look} />`
    : middle ? html`<${Rows} rows=${have.slice(0, 1000)} look=${look} /><p class="d-fold">${middle.toLocaleString('en-US')} lines here are not kept.</p><${Rows} rows=${have.slice(1000)} look=${look} />`
    : have.length > 0 && html`<${Rows} rows=${have} look=${look} />`}
    ${rec.open && !play.arrived && caughtUp(play) && html`<ol class="d-rows"><li><span>${rec.open.text}</span></li></ol>`}
    ${asks && html`<${Answer} onSend=${onSend} />`}
    ${trace && html`<pre class="d-trace" data-testid="desk-trace">${trace.head.join('\n')}${trace.folded.length > 0 && (open.trace
      ? `\n${trace.folded.join('\n')}\n${trace.foot.join('\n')}`
      : html`<${Fold} data-testid="desk-more-trace" onOpen=${() => setOpen({ ...open, trace: true })}>${trace.frames} calls in between.</${Fold}>${trace.foot.join('\n')}`)}</pre>
      <p class="d-trace-end" data-testid="desk-trace-end">${trace.last}</p>`}
  </div>`;
}

// input(): Python holds until he answers.
function Answer({ onSend }) {
  const box = useRef();
  useLayoutEffect(() => { box.current?.focus(); }, []); // at once: he may be typing already
  return html`<form class="d-answer" onSubmit=${(e) => { e.preventDefault(); onSend(box.current.value); box.current.value = ''; }}>
    <input ref=${box} data-place="type" aria-label="Your answer" autocomplete="off" spellcheck="false" data-testid="desk-answer" /><small>Enter</small>
  </form>`;
}

const Told = ({ turn, picked }) => {
  const mine = turn.spec.options.find((o) => o.id === picked);
  const right = turn.spec.options.find((o) => o.correct);
  if (!mine || !right) return null;
  return html`<dl class="d-told" data-testid="desk-told">
    <div><dt>You guessed</dt><dd><${Md} inline src=${mine.md} /></dd></div>
    <div><dt>What came</dt><dd><${Md} inline src=${right.md} /></dd></div>
    ${turn.explain_md && html`<div class="d-told-why"><dd><${Md} inline src=${turn.explain_md} /></dd></div>`}
  </dl>`;
};

export function Result({ play, stale, file, idle, told, onLine, onMore, onSend }) {
  const look = useLook();
  const box = useRef();
  const loop = goingRound(play);
  const live = onAndOn(play);
  const s = said({ play, stale, idle: idle || look.voice.idle, loop });
  const error = play?.arrived && play.rec.end.how === 'error' ? play.rec.end.error : null;
  const names = useMemo(() => (error?.line && !error.unread && !s.inside ? namesOn(play.rec, error.line) : []), [error]);
  const [before, after] = s.line ? s.head.split(`line ${s.line}`) : [s.head];

  // After an error the last lines matter, so the result goes to its end; the headline and Python's last line stay in
  // view by themselves (they stick, see the sheets). After Stop he goes on seeing the lines he stopped at. Any other
  // result is read from its beginning.
  useLayoutEffect(() => {
    const el = box.current?.querySelector('.d-printed');
    if (!el || !play?.arrived) return undefined;
    if (!error && play.rec.end.how !== 'stopped') { el.scrollTop = 0; return undefined; }
    // … and stays at its end while the page finds its room (his guess comes in below it), until he scrolls himself
    let end = true;
    const down = () => { if (end) el.scrollTop = el.scrollHeight; };
    const his = () => { end = false; };
    down();
    const sized = new ResizeObserver(down);
    sized.observe(el);
    for (const t of ['wheel', 'pointerdown', 'keydown']) el.addEventListener(t, his, { passive: true });
    return () => { sized.disconnect(); for (const t of ['wheel', 'pointerdown', 'keydown']) el.removeEventListener(t, his); };
  }, [play, play?.arrived]);

  return html`<${Surface} name="result" data-old=${on(stale && play?.arrived)} aria-label="The result">
    <h2 class="d-result-name" data-extra><${Ic} n="lamp" />Result</h2>
    <code class="d-command">${mac ? 'python3' : 'python'} ${file}</code>
    <div class="d-said" ref=${box} data-live=${on(live)} tabindex="-1" data-testid="desk-result">
      <div class="d-sentence" data-is=${s.is} role="status" data-testid="desk-sentence"><${Mark} is=${s.is} />
        <h3>${before}${s.line && html`<button type="button" class="d-link" data-place="line" onClick=${() => onLine(s.line, error)}>line ${s.line}</button>${after}`}</h3>
        ${s.inside ? html`<p>It was inside <code>${s.inside}</code>${s.more[0] && `, ${s.more[0]}`}; ${s.more[1]}.</p>` : s.more && html`<p>${s.more}</p>`}
        ${s.pause && html`<p><button type="button" class="d-key d-small" data-testid="desk-more" onClick=${onMore}><span>Let it go on</span></button></p>`}
      </div>
      ${names.length > 0 && html`<div class="d-names"><span class="d-soft">On that line</span><ul>${names.map((n) => html`<${Name} key=${n.name} ...${n} />`)}</ul></div>`}
      ${play && html`<${Printed} play=${play} error=${error} live=${live} look=${look} onSend=${onSend} />`}
      ${told && html`<${Told} ...${told} />`}
    </div>
  </${Surface}>`;
}
