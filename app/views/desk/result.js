// The right side, below: what came. A plain sentence first, then what Python printed (beside what the lesson asked for,
// when it asked for something), and Python's own message with the line that names the error always in view.
import { html, useState, useRef, useEffect, useLayoutEffect, useMemo, Md } from '../../lib.js';
import { Ic, Mark, Name, Surface, mac, on, useLook } from '../../looks/kit.js';
import { caughtUp, foldRows, traceParts, namesOn } from '../../core/run-record.js';
import { said, judged } from '../../core/said.js';
import { runOf } from '../../core/command.js';
import { programOf } from '../../core/cell.js';
import { goingRound, onAndOn } from './program.js';
import { Match, rowsNow } from './match.js';
import { Told } from './question.js';
import { RunChart } from './run-chart.js';
import { Opens } from '../../opens.js';
import { drawsCharts, readChart, remember, lastChart } from '../../core/run-chart.js';

const CHUNK = 200;   // a long print is laid out in pieces, so only the piece in view costs anything
const TAIL = 40;     // while it goes on and on, the newest lines

function Rows({ rows, look, last }) {
  const line = (r, i) => html`<li key=${i} data-line=${r.line ?? undefined} data-err=${on(r.err)} data-by=${r.line ? look.voice.printedBy(r.line) : undefined}><span>${r.text}</span></li>`;
  if (rows.length <= CHUNK) return html`<ol class="d-rows" data-last=${on(last)}>${rows.map(line)}</ol>`;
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
  const cap = play.arrived && rec.end.how === 'stopped' && rec.end.why === 'flood';
  if (live && n) {
    return html`<div class="d-printed" data-tail style="--rows:5" data-testid="desk-printed"><p class="d-printed-name" data-extra><span>Printed</span><small>${n.toLocaleString('en-US')} lines</small></p>
      <${Rows} rows=${have.slice(-TAIL)} look=${look} /></div>`;
  }
  if (nothing && !asks) return live ? html`<p class="d-soft">Nothing printed yet.</p>` : null;
  const middle = rec.letGo && !fold ? rec.letGo : 0;
  // what had been printed before an error keeps its last line in view over the message
  const lead = trace && have.length ? have.slice(0, -1) : have;
  const rows = have.length + (trace ? trace.parts.reduce((k, p) => k + (p.folded ? 1 : p.lines.length), 1) : 0) + (asks ? 1 : 0);
  return html`<div class="d-printed" style=${`--rows:${Math.min(trace ? 8 : 5, rows)}`} data-testid="desk-printed">
    <p class="d-printed-name" data-extra><span>Printed</span>${n > 20 && html`<small>${n.toLocaleString('en-US')} lines</small>`}</p>
    ${fold ? html`${fold.from > 0 && html`<${Rows} rows=${have.slice(0, fold.from)} look=${look} />`}
      <${Fold} data-testid="desk-more-rows" onOpen=${() => setOpen({ ...open, rows: true })}>${(fold.to - fold.from + rec.letGo).toLocaleString('en-US')} ${error ? 'lines came before this one.' : 'more lines came here.'}</${Fold}>
      ${!trace && html`<${Rows} rows=${have.slice(fold.to)} look=${look} />`}`
    : middle ? html`<${Rows} rows=${have.slice(0, 1000)} look=${look} /><p class="d-fold">${middle.toLocaleString('en-US')} lines here are not kept.</p><${Rows} rows=${lead.slice(1000)} look=${look} />`
    : lead.length > 0 && html`<${Rows} rows=${lead} look=${look} />`}
    ${trace && have.length > 0 && html`<${Rows} rows=${have.slice(-1)} look=${look} last />`}
    ${rec.open && !play.arrived && caughtUp(play) && html`<ol class="d-rows"><li><span>${rec.open.text}</span></li></ol>`}
    ${asks && html`<${Answer} onSend=${onSend} />`}
    ${cap && html`<p class="d-cap" data-testid="desk-cap"><span>stopped here, at ${rec.end.lines.toLocaleString('en-US')} lines</span></p>`}
    ${trace && html`<div class="d-trace" data-testid="desk-trace">${trace.parts.map((p, i) => (p.folded && !open.trace
      ? html`<${Fold} key=${i} data-testid="desk-more-trace" onOpen=${() => setOpen({ ...open, trace: true })}>${p.folded} calls in between.</${Fold}>`
      : html`<pre key=${i}>${p.lines.join('\n')}</pre>`))}</div>
      <p class="d-trace-end" data-testid="desk-trace-end">${trace.last}</p>`}
  </div>`;
}

// input(): Python holds until he answers.
function Answer({ onSend }) {
  const box = useRef();
  useLayoutEffect(() => { box.current?.focus(); }, []); // at once: he may be typing already
  return html`<form class="d-answer" onSubmit=${(e) => { e.preventDefault(); onSend(box.current.value); box.current.value = ''; }}>
    <input ref=${box} data-place="type" aria-label="Your answer" autocomplete="off" spellcheck=${false} data-testid="desk-answer" /><small>Enter</small>
  </form>`;
}

// res: what the lesson's look at this run found (use-check.js). want, notes: what it should print. todo: the step that
// is still open after a good run. told: { block, rec } his guess beside the answer.
export function Result({ play, stale, file, idle, told, want, notes, cell, res, todo, onLine, onPoint, onMore, onSend }) {
  const ran = runOf(file, { starter: cell && programOf(cell), mine: !!cell?.mine });
  const look = useLook();
  const box = useRef();
  const loop = goingRound(play);
  const live = onAndOn(play);
  const end = play?.arrived ? play.rec.end : null;
  const error = end?.how === 'error' ? end.error : null;
  const mine = res?.play === play ? res : null;
  const plain = said({ play, stale, idle: idle || look.voice.idle, loop });
  const good = end?.how === 'done' && !stale;
  const verdict = useMemo(() => (good && mine?.g ? judged({ g: mine.g, rows: want != null ? rowsNow(want, play.rec, 0, true).rows : null, block: cell }) : null), [good, mine, want]);
  const s = verdict ? { ...verdict, more: '' } : good && mine?.busy ? { is: 'run', head: 'It ran. Comparing it with the job', more: '' } : plain;
  const names = useMemo(() => (error?.line && !error.unread && !s.inside ? namesOn(play.rec, error.line) : []), [error]);
  const [before, after] = s.line ? s.head.split(`line ${s.line}`) : [s.head];
  const table = want != null && !error && !live && !(play && !play.arrived && play.rec.waiting) && end?.how !== 'stopped';

  // After an error the last lines matter, so the result goes to its end; the headline, the last line printed and
  // Python's last line stay in view by themselves (they stick, see the sheets). After Stop he goes on seeing the lines
  // he stopped at. Any other result is read from its beginning.
  useLayoutEffect(() => {
    const el = box.current?.querySelector('.d-printed');
    if (!el || !play?.arrived) return undefined;
    // A run he typed into stays where he was, at its end.
    if (!error && play.rec.end.how !== 'stopped' && !play.rec.asked) { el.scrollTop = 0; return undefined; }
    // … and stays at its end while the page finds its room (his guess comes in below it), until he scrolls himself
    let ends = true;
    const down = () => { if (ends) el.scrollTop = el.scrollHeight; };
    const his = () => { ends = false; };
    down();
    const sized = new ResizeObserver(down);
    sized.observe(el);
    for (const t of ['wheel', 'pointerdown', 'keydown']) el.addEventListener(t, his, { passive: true });
    return () => { sized.disconnect(); for (const t of ['wheel', 'pointerdown', 'keydown']) el.removeEventListener(t, his); };
  }, [play, play?.arrived]);

  // the chart this run drew, if a given file of the screen hands one over; a run that failed or was stopped has none
  const key = `${file}\n${cell?.id || ''}\n${cell?.code || ''}`;
  const got = useMemo(() => {
    const read = end?.how === 'done' && end.chart != null ? readChart(end.chart) : null;
    if (read?.problem) console.warn(`Adhyayan: no chart of this run: ${read.problem}`);
    return read?.chart ? remember(key, play, read.chart) : null;
  }, [end]);
  // its place is kept from the moment Run is pressed, so nothing moves when it comes
  const coming = !!play && !play.arrived && !live && drawsCharts(cell);

  const at = (e) => { const n = Number(e.target.closest?.('[data-line]')?.dataset.line); onPoint(n && !stale ? n : null); };

  return html`<${Surface} name="result" data-old=${on(stale && play?.arrived)} aria-label="The result">
    <h2 class="d-result-name" data-extra><${Ic} n="lamp" />Result</h2>
    <code class="d-command">${mac ? 'python3' : 'python'} ${ran}</code>
    <div class="d-said" ref=${box} data-live=${on(live)} tabindex="-1" data-testid="desk-result" onMouseOver=${at} onMouseLeave=${() => onPoint(null)}>
      <div class="d-sentence" data-is=${s.is} role="status" data-testid="desk-sentence"><${Mark} is=${s.is} />
        <h3>${before}${s.line && html`<button type="button" class="d-link" data-place="line" onClick=${() => onLine(s.line, error)}>line ${s.line}</button>${after}`}</h3>
        ${s.inside ? html`<p>It was inside <code>${s.inside}</code>${s.more[0] && `, ${s.more[0]}`}; ${s.more[1]}.</p>` : s.more && html`<p>${s.more}</p>`}
        ${error && mine?.g?.note && !stale && html`<p class="d-says"><${Md} inline src=${mine.g.note} /></p>`}
        ${s.md && html`<p class="d-says"><${Md} inline src=${s.md} /></p>`}
        ${s.data && html`<ul class="d-tried">${s.data.map((l) => html`<li key=${l}><code>${l}</code></li>`)}</ul>`}
        ${s.python && html`<p class="d-python">${s.python}</p>`}
        ${good && !verdict && mine?.lost && html`<p>${mine.lost}</p>`}
        ${good && todo && (!verdict || verdict.is === 'ok') && html`<p class="d-todo" data-testid="desk-todo">Still to do: <${Md} inline src=${todo} /></p>`}
        ${s.pause && html`<p><button type="button" class="d-key d-small" data-testid="desk-more" onClick=${onMore}><span>Let it go on</span></button></p>`}
      </div>
      ${names.length > 0 && html`<div class="d-names"><span class="d-soft">On that line</span><ul>${names.map((n) => html`<${Name} key=${n.name} ...${n} />`)}</ul></div>`}
      ${(got || coming) && html`<${Opens} part=${cell} name="A chart of this run"><${RunChart} entry=${got} waiting=${coming ? lastChart(key) : null} /></${Opens}>`}
      ${table ? html`<${Match} want=${want} notes=${notes} play=${play} look=${look} />`
      : play ? html`<${Printed} play=${play} error=${error} live=${live} look=${look} onSend=${onSend} />`
      : html`<div class="d-printed d-ready" data-extra aria-hidden="true"><p class="d-printed-name"><span>Printed</span></p><p>$ ${mac ? 'python3' : 'python'} ${ran}</p></div>`}
      ${told && html`<${Told} ...${told} came="What came" />`}
    </div>
  </${Surface}>`;
}
