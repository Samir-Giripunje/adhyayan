// A code cell in a lesson step (app/core/cell.js): an editor with the starter code, Run and Reset, and the output
// below it: what the code printed and, when Python stops with an error, the traceback as Python prints it (its last
// line, the error, emphasised). With a check, Run also checks: a pass says so; a miss says, kindly, which line of the
// output differs (expected and got) or which test did not pass. Hints open one at a time; the solution once the check
// passes, or after the last hint and one more failed run. A readonly cell is an example to run.
// Locked lines (block.locked) are shaded and cannot be edited; Reset puts the starter back. With variants, Run and check
// also runs the code and the solution with other values in the locked lines; a miss names the data set and the line.
//
// Python is the runner practice code items use (app/runner.js, Pyodide in a worker), started on the first Run, never
// on page load: "Starting Python…" until it is ready. On a phone the editor and the output scroll sideways inside their
// own boxes; the page never widens.
//
// rec/onChange: the learner's state (freshCell / cleanCell), saved with their place by the lesson page. Without
// onChange (the style guide, a cell outside a flow lesson) it keeps its own state while on screen.
// Styles: app/css/flow.css (.cc-*).
import { PY_MODE, ensurePythonMode } from '../core/pymode.js';
import { html, useState, useEffect, useRef, Md, cx, Icon, useOverflowX } from '../lib.js';
import { runPython, pyStatus, onPyStatus, stopPython } from '../runner.js';
import { stopWords, ranTooLong } from '../core/errors.js';
import { gradeCell, stoppedIn, checkStopped, failLine, testSays, tracebackParts, freshCell, cleanCell, afterRun, solutionReady, hasCheck, cellFile, lockedLines, lockedAt, lockNote, withVariant, variantsOf, variantLines, cellRun, valuesOnly, programOf } from '../core/cell.js';
import { Button } from './kit.js';
import { Tick, ticked } from './ui.js';
import { CodeBox } from './code.js';
import { codeHtml } from '../core/codehtml.js';
import { GivenFiles, YourFile } from './given.js';
import { givenOf } from '../core/given.js';

// Grey, read-only spans over the lines lock(code) returns (0-based). A span starts at its first line's start and ends at
// the start of the next line, so the learner can add lines between locked ones but never change or join them.
function applyLocks(ed, lock) {
  ed.getAllMarks().forEach((m) => { if (m.className === 'cc-lock-span') m.clear(); });
  for (let i = 0; i < ed.lineCount(); i++) ed.removeLineClass(i, 'wrap', 'cc-locked');
  const at = (lock && lock(ed.getValue())) || [];
  const last = ed.lineCount() - 1;
  for (let k = 0; k < at.length;) {
    let j = k;
    while (j + 1 < at.length && at[j + 1] === at[j] + 1) j++;
    const a = at[k], b = at[j], end = b === last;
    ed.markText({ line: a, ch: 0 }, end ? { line: b, ch: ed.getLine(b).length } : { line: b + 1, ch: 0 }, { readOnly: true, inclusiveLeft: true, inclusiveRight: end, className: 'cc-lock-span' });
    for (let i = a; i <= b; i++) ed.addLineClass(i, 'wrap', 'cc-locked');
    k = j + 1;
  }
}

// show_whitespace: the leading spaces of every line, marked as the learner types (the stylesheet dots .cm-ws-lead).
const WS_OVERLAY = { name: 'leading-whitespace', token(stream) { if (stream.sol() && stream.match(/^[ \t]+/)) return 'ws-lead'; stream.skipToEnd(); return null; } };

// CodeMirror when it loaded (app/vendor), else a plain text area. Tab indents; Escape lets Tab leave the editor.
export function Editor({ value, readonly, onInput, label, api, lock, ws = false, mode = PY_MODE }) {
  const host = useRef();
  const cm = useRef(null);
  const [plain, setPlain] = useState(!window.CodeMirror);
  useEffect(() => {
    if (!window.CodeMirror || !host.current) { setPlain(true); return undefined; }
    const ed = (ensurePythonMode(window.CodeMirror), window.CodeMirror)(host.current, {
      value, mode, theme: 'adhy', lineNumbers: true, indentUnit: 4, tabSize: 4, matchBrackets: true, viewportMargin: Infinity,
      readOnly: !!readonly, screenReaderLabel: label, lineWrapping: false,
      extraKeys: { Tab: (c) => c.execCommand(c.somethingSelected() ? 'indentMore' : 'insertSoftTab'), 'Shift-Tab': 'indentLess', Esc: (c) => c.getInputField().blur() },
    });
    ed.on('change', (_, ch) => { if (ch.origin !== 'setValue') onInput(ed.getValue()); });
    applyLocks(ed, lock);
    if (ws) ed.addOverlay(WS_OVERLAY);
    cm.current = ed;
    return () => { cm.current = null; host.current && (host.current.textContent = ''); };
  }, []);
  api.current = {
    set: (code) => { if (cm.current) { cm.current.setValue(code); applyLocks(cm.current, lock); } onInput(code); },
    get: () => (cm.current ? cm.current.getValue() : null),
    focus: () => { if (!cm.current) return; host.current.scrollIntoView({ block: 'nearest' }); cm.current.focus(); },
  };
  return html`<div class=${cx('cc-editor', readonly && 'is-readonly', ws && 'show-ws')} data-testid="cell-editor">
    <div class="cc-cm" ref=${host}></div>
    ${plain && html`<textarea class="cc-plain" aria-label=${label} spellcheck="false" readonly=${!!readonly} rows=${Math.max(3, String(value).split('\n').length + 1)} value=${value} onInput=${(e) => onInput(e.target.value)}></textarea>`}
  </div>`;
}

function useStarting() {
  const [st, setSt] = useState(pyStatus());
  useEffect(() => onPyStatus(setSt), []);
  return st;
}

// "Scroll for more" beside a box's label while what it holds is wider than the box (a long line on a phone).
const More = ({ on }) => on && html`<span class="code-more" data-testid="cell-more">Scroll for more <${Icon} name="arrow" size=${12} /></span>`;

// Beside a run that is taking long: end it. A quick run never shows it.
export function StopButton({ busy, class: klass }) {
  const [slow, setSlow] = useState(false);
  // only once Python is running: stopping it while it is still starting would stop nothing of theirs
  const py = useStarting();
  const running = !!busy && py.state === 'ready';
  useEffect(() => { if (!running) return setSlow(false); const t = setTimeout(() => setSlow(true), 700); return () => clearTimeout(t); }, [running]);
  return running && slow ? html`<${Button} variant="secondary" icon="x" class=${klass} data-testid="run-stop" onClick=${stopPython}>Stop</${Button}>` : null;
}

// The learner's program stopped: which error, on which line, and that line. `full`: Python's own message, folded away.
export function StopSays({ error, code, tried, full = false }) {
  const w = stopWords(error, code);
  if (!w) return null;
  return html`<div class="stop-says" data-testid="stop-says">
    <p><b>${w.where}${tried ? ', while being tried with a check' : ''}.</b>${w.why ? ` ${w.why}.` : ''}</p>
    ${w.at?.src && html`<${CodeBox} class="stop-line" bar=${false} noCopy kind=${{ kind: 'python' }} code="" preProps=${{ 'data-testid': 'stop-line' }}><span class="stop-no" aria-hidden="true">${w.at.line}  </span><span dangerouslySetInnerHTML=${{ __html: codeHtml(w.at.src, { kind: 'python' }) }}></span><//>`}
    ${tried && html`<p class="small muted">It was being checked for: ${ticked(tried)}</p>`}
    <p class="small">Python says: <code>${w.python}</code></p>
    ${full && error.traceback && html`<details class="small"><summary>Python’s full message</summary><${CodeBox} class="cc-tb" bar=${false} kind=${{ kind: 'error' }} code="" preProps=${{ 'data-testid': 'cell-traceback', tabindex: '0' }}>${tracebackParts(error).head}<b class="cc-tb-last">${tracebackParts(error).last}</b><//></details>`}
  </div>`;
}

// Output and error stream together, in the order written; what went to the error stream is set a little apart.
export function Streams({ parts, preRef, class: klass = 'cc-stdout', testid = 'cell-stdout' }) {
  const last = parts.length - 1;
  const text = (p, i) => (i === last ? p[1].replace(/\n$/, '') : p[1]);
  return html`<${CodeBox} class=${klass} bar=${false} kind=${{ kind: 'printed' }} code="" preRef=${preRef} preProps=${{ 'data-testid': testid, tabindex: '0' }}>${parts.map((p, i) => (p[0] === 'e' ? html`<span class="cc-err" data-testid="stream-err">${text(p, i)}</span>` : text(p, i)))}<//>
  <p class="small muted cc-err-note"><span class="cc-err-key" aria-hidden="true"></span> Marked lines went to the error stream, where warnings and logging write. <code>print</code> writes to the normal output.</p>`;
}

// The output: what was printed, then the traceback with its last line emphasised. A run that never ended keeps what it
// printed, with one sentence; with `code` (a task, not a lesson), an error is said in plain words first.
export function Output({ run, starting, code = null }) {
  const out = useRef(), tbox = useRef();
  const wideOut = useOverflowX(out, [run]), wideTb = useOverflowX(tbox, [run]);
  const wide = wideOut || wideTb;
  if (starting) return html`<div class="cc-out is-starting" data-testid="cell-output" data-state="starting"><span class="cc-spin" aria-hidden="true"></span> Starting Python… <span class="small muted">The first run takes a few seconds.</span></div>`;
  if (!run) return null;
  const err = run.error;
  const long = ranTooLong(err);
  const tb = err && !long ? tracebackParts(err) : null;
  const printed = String(run.stdout || '');
  const parts = run.parts || null;
  return html`<div class="cc-out" data-testid="cell-output" data-state=${err ? 'error' : 'ok'}>
    <p class="cc-out-h"><span>${long ? (printed ? 'The first lines it printed' : 'Stopped') : err ? 'Python stopped' : 'Output'}</span><${More} on=${wide} /></p>
    ${parts ? html`<${Streams} preRef=${out} parts=${parts} />`
      : printed ? html`<${CodeBox} class="cc-stdout" bar=${false} kind=${{ kind: 'printed' }} code=${printed.replace(/\n$/, '')} preRef=${out} preProps=${{ 'data-testid': 'cell-stdout', tabindex: '0' }} />` : !err && html`<p class="small muted cc-none">It ran and printed nothing.</p>`}
    ${long && html`<p class="cc-long" data-testid="cell-long">${err.type === 'Stopped' ? 'You stopped it.' : err.message}</p>`}
    ${tb && code != null && html`<${StopSays} error=${err} code=${code} full />`}
    ${tb && code == null && html`<${CodeBox} class="cc-tb" bar=${false} kind=${{ kind: 'error' }} code="" preRef=${tbox} preProps=${{ 'data-testid': 'cell-traceback', tabindex: '0' }}>${tb.head}<b class="cc-tb-last">${tb.last}</b><//>`}
  </div>`;
}

function Verdict({ block, g, rec, code }) {
  const v = g?.variant;
  if (!hasCheck(block) || block.readonly || !g || g.passed == null) return null;
  if (g.passed) {
    return html`<div class="fl-fb right cc-fb" tabindex="-1" data-testid="cell-verdict" data-state="right">
      <p class="fl-fb-head"><span class="fl-tick"><${Tick} /></span><span>Right. ${block.check.output != null ? 'It prints what it should.' : 'Every check passes.'}</span></p>
      ${block.success_md && html`<${Md} src=${block.success_md} class="fl-fb-md" />`}</div>`;
  }
  const d = g.diff;
  return html`<div class="fl-fb wrong cc-fb" tabindex="-1" data-testid="cell-verdict" data-state="wrong">
    <p class="fl-fb-head"><${Icon} name="loop" size=${15} /><span>${failLine(g)}</span></p>
    ${v && html`<div class="cc-variant" data-testid="cell-variant"><p class="fl-label">Data set ${v.n}: the locked lines were</p><${CodeBox} class="cc-variant-code" bar=${false} preProps=${{ tabindex: '0' }} code=${v.lines.join('\n')} kind=${{ kind: 'python' }} /></div>`}
    ${d && html`<dl class="cc-diff" data-testid="cell-diff">
      <div><dt>Expected</dt><dd><code>${d.expected ?? '(nothing)'}</code></dd></div>
      <div><dt>Got</dt><dd><code>${d.got ?? '(nothing)'}</code></dd></div></dl>`}
    ${v && g.error && html`<dl class="cc-diff" data-testid="cell-diff"><div><dt>Got</dt><dd><code>${tracebackParts(g.error).last}</code></dd></div></dl>`}
    ${g.said && html`<dl class="cc-diff" data-testid="cell-said"><div><dt>Python said</dt><dd><code>${g.said}</code></dd></div></dl>`}
    ${g.note && html`<div data-testid="cell-error-note"><${Md} src=${g.note} class="fl-fb-md" /></div>`}
    ${g.failed?.fail_md && !g.note && !stoppedIn(g.failed) && html`<${Md} src=${g.failed.fail_md} class="fl-fb-md" />`}
    ${g.failed && !g.note && g.failed.raised && !checkStopped(g.failed) && html`<${StopSays} error=${g.failed.raised} code=${code} tried=${g.failed.name} />`}
    ${g.failed && !g.failed.fail_md && !g.note && testSays(g.failed.message) && html`<p class="fl-fb-md" data-testid="cell-test-said">${testSays(g.failed.message)}</p>`}
    ${rec.fails === 1 && !g.error && html`<p class="small muted">Change the code and run it again. Nothing is lost.</p>`}
  </div>`;
}

export function CodeCell({ block, rec: saved, onChange, lead = false, testid = 'code-cell', all = false }) {
  const [local, setLocal] = useState(() => freshCell(block));
  const controlled = !!onChange;
  const rec = (controlled ? cleanCell(block, saved) : local) || freshCell(block);
  const latest = useRef(rec);
  latest.current = rec;
  const commit = (r) => { latest.current = r; if (controlled) onChange(r); else setLocal(r); };
  // typing: kept here and saved after a short pause (and before a run), so the page does not redraw per key
  const [code, setCode] = useState(rec.code);
  const timer = useRef(null);
  const typed = (c) => { setCode(c); clearTimeout(timer.current); timer.current = setTimeout(() => { if (latest.current.code !== c) commit({ ...latest.current, code: c }); }, 400); };
  useEffect(() => () => { clearTimeout(timer.current); }, []);
  const editor = useRef(null);
  const [res, setRes] = useState(null);
  const run = res?.run || null;
  const [busy, setBusy] = useState(false);
  const py = useStarting();
  const fb = useRef();
  const check = hasCheck(block) && !block.readonly;
  const g = run && check ? res.g : null;
  const locks = lockedLines(block).length > 0;
  const lock = locks ? (c) => lockedAt(block, c) : null;

  const go = async () => {
    clearTimeout(timer.current);
    const now = editor.current?.get() ?? code;
    setBusy(true);
    const file = cellFile(block);
    const given = givenOf(block);
    const py = (c, tests = [], prelude = '') => runPython({ prelude, code: c, tests, file, given, run: programOf(block), keep: true });
    const plan = (v) => cellRun(block, now, v);
    const first = check ? plan(null) : { code: now, tests: [], prelude: '' };
    const r = await py(first.code, first.tests, first.prelude);
    let verdict = { passed: null };
    if (check) {
      // with variants: the solution's output is the answer on each data set (and on the data shown, when the check
      // states no output); tests marked every_variant run on each data set too, against the solution's names (ref).
      // A changed locked line fails before anything else runs.
      const vs = variantsOf(block);
      const values = valuesOnly(block);
      const more = { locked: locks && !lockedAt(block, now) ? false : undefined };
      if (vs.length && more.locked !== false && !r.error) {
        if (block.check.output == null && !values) more.expected = (await py(block.solution)).stdout;
        if (gradeCell(block, r, more).passed) {
          more.variants = [];
          for (const v of vs) {
            const x = plan(v);
            const mine = await py(x.code, x.tests, x.prelude), ours = values ? null : await py(withVariant(block, block.solution, v));
            more.variants.push({ run: mine, expected: ours?.stdout ?? '', lines: variantLines(v) });
          }
        }
      }
      verdict = gradeCell(block, r, more);
    }
    setBusy(false);
    // a run the learner ended is not a try: nothing is judged or counted
    if (r.error?.type === 'Stopped') { setRes({ run: r, g: { passed: null }, code: now }); commit({ ...latest.current, code: now }); return; }
    setRes({ run: r, g: verdict, code: now });
    commit(afterRun(block, { ...latest.current, code: now }, verdict));
    requestAnimationFrame(() => fb.current?.querySelector('.cc-fb')?.focus({ preventScroll: true }));
  };
  const reset = () => { editor.current?.set(String(block.code)); setCode(String(block.code)); setRes(null); commit({ ...latest.current, code: String(block.code) }); };
  const useSolution = () => { editor.current?.set(String(block.solution)); setCode(String(block.solution)); commit({ ...latest.current, code: String(block.solution) }); };
  const hints = block.hints || [];
  const changed = code !== String(block.code);
  const ready = solutionReady(block, rec);
  const starting = busy && py.state !== 'ready';
  const label = block.readonly ? 'Example code (read only)' : 'Your code';
  // with given files the note stands under the learner's own heading, so it cannot be read as being about them
  const lockLine = locks && html`<p class="small muted cc-lock-note" data-testid="cell-lock-note"><${Icon} name="lock" size=${12} /> ${lockNote(block, code)}</p>`;
  return html`<section class=${cx('cc', block.readonly && 'is-readonly', givenOf(block).length > 0 && 'has-given')} data-testid=${testid} data-cell=${block.id} data-state=${rec.s} aria-label=${block.readonly ? 'Code to run' : 'Your turn: code'}>
    <p class="fl-kicker"><${Icon} name=${block.readonly ? 'play' : 'terminal'} size=${13} /> ${block.readonly ? 'Run it · an example' : check ? 'Your turn · write and run' : 'Try it · change and run'}</p>
    ${block.goal_md && html`<${Md} src=${block.goal_md} class="fl-prompt cc-goal" />`}
    ${!givenOf(block).length && lockLine}
    <div class="cc-work">
      <${GivenFiles} item=${block} all=${all} />
      <${YourFile} item=${block} file=${cellFile(block)} readonly=${block.readonly} />
      ${givenOf(block).length > 0 && lockLine}
      <${Editor} value=${rec.code} readonly=${block.readonly} onInput=${typed} label=${label} api=${editor} lock=${lock} ws=${block.show_whitespace === true} />
    </div>
    <div class="fl-actions cc-actions">
      <${Button} variant=${lead && rec.s !== 'right' ? 'primary' : 'secondary'} icon="play" disabled=${busy} data-testid="cell-run" onClick=${go}>${busy ? 'Running…' : check ? 'Run and check' : 'Run'}</${Button}>
      <${StopButton} busy=${busy} />
      ${!block.readonly && html`<${Button} variant="ghost" icon="undo" disabled=${busy || !changed} data-testid="cell-reset" onClick=${reset}>Reset</${Button}>`}
      ${check && rec.s !== 'right' && rec.hints < hints.length && html`<${Button} variant="quiet" data-testid="cell-hint" onClick=${() => commit({ ...latest.current, hints: latest.current.hints + 1, late: 0 })}>${rec.hints ? `Another hint (${rec.hints + 1} of ${hints.length})` : 'A hint'}</${Button}>`}
    </div>
    <div class="cc-below" ref=${fb} aria-live="polite">
      <${Output} run=${busy ? null : run} starting=${starting} />
      ${!busy && html`<${Verdict} block=${block} g=${g} rec=${rec} code=${res?.code} />`}
      ${!run && !busy && rec.s === 'right' && html`<p class="small cc-passed" data-testid="cell-passed"><${Icon} name="check" size=${13} /> You passed this check before. Run it again any time.</p>`}
      ${rec.hints > 0 && html`<ol class="cc-hints" data-testid="cell-hints">${hints.slice(0, rec.hints).map((h, i) => html`<li><span class="fl-label">Hint ${i + 1}</span> <${Md} src=${h} inline /></li>`)}</ol>`}
      ${ready && !rec.sol && html`<div class="fl-actions"><${Button} variant="ghost" data-testid="cell-show-solution" onClick=${() => commit({ ...latest.current, sol: true })}>${rec.s === 'right' ? 'Compare with our solution' : 'Show the solution'}</${Button}></div>`}
      ${rec.sol && html`<div class="cc-solution" data-testid="cell-solution"><p class="fl-label">${rec.s === 'right' ? 'One solution' : 'The solution'}</p>
        <${CodeBox} class="cc-sol-code" bar=${false} preProps=${{ tabindex: '0' }} code=${block.solution} kind=${{ kind: 'python' }} />
        ${rec.s !== 'right' && html`<div class="fl-actions"><${Button} size="sm" variant="secondary" data-testid="cell-use-solution" onClick=${useSolution}>Put it in the editor</${Button}><span class="small muted">Then run it and see why it works.</span></div>`}</div>`}
    </div>
    ${block.caption_md && html`<${Md} src=${block.caption_md} class="small muted cc-cap" />`}
  </section>`;
}
