import { PY_MODE, ensurePythonMode } from '../core/pymode.js';
import { CodeBox } from './code.js';
import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { emit, useStore, getDraft, setDraft, getDerived } from '../store.js';
import { runPython, pyStatus, onPyStatus, warmPython } from '../runner.js';
import { ranTooLong } from '../core/errors.js';
import { Streams, StopButton, StopSays } from './cell.js';
import { dayIndex } from '../core/rules.js';
import { Diff, Modal } from './ui.js';
import { setCtx } from './tutor.js';
import { Button, Tabs } from './kit.js';

// Plain-words names for an exercise's stage (the authoring names worked / faded / scratch never reach the learner).
export const STAGE = {
  worked: ['Read and change', 'Read it, run it, then make one change'],
  faded: ['Fill the blanks', 'Fill in the missing pieces'],
  scratch: ['Write it yourself', 'Write it from an empty function'],
  debug: ['Find the bug', 'Find and fix the bug'],
  build: ['Build it', 'A working piece of a real system'],
};
const STATUS = { attempted: 'Attempted', passed: 'Passed', assisted: 'Passed with help', revealed: 'Solution seen', 'revealed-passed': 'Passed after reveal', redeemed: 'Redeemed' };

function usePy() {
  const [s, setS] = useState(pyStatus());
  useEffect(() => onPyStatus(setS), []);
  return s;
}

export function HandsOn({ topic }) {
  const { derived } = useStore();
  const ho = topic.hands_on;
  const py = usePy();
  const [open, setOpen] = useState(() => ho.exercises.find((e) => !derived.ex[e.id]?.passT)?.id || ho.exercises[0].id);
  useEffect(() => { warmPython(); setCtx({ section: 'Hands-on lab', beat: null, beatTitle: '' }); }, []);
  return html`<div class="layer">
    <section class="layer-intro s-hands-on">
      <div class="layer-kicker">Layer 4 of 6 · Hands-on lab</div>
      <h2 class="display">Build it with your own hands</h2>
      <${Md} src=${ho.intro_md} />
      <div class=${cx('py-status', py.state)}><span class="pulse"></span>${py.state === 'idle' ? 'Python runtime: not loaded yet' : py.message}</div>
    </section>
    <ol class="ladder">
      ${ho.exercises.map((ex, i) => {
        const st = derived.ex[ex.id];
        return html`<li class=${cx('rung', open === ex.id && 'open', st?.passT && 'passed', st?.status && `st-${st.status}`)}>
          <button class="rung-head" onClick=${() => setOpen(open === ex.id ? null : ex.id)} aria-expanded=${open === ex.id}>
            <span class=${`stage-badge stage-${ex.stage}`}>${STAGE[ex.stage][0]}</span>
            <span class="rung-title">${i + 1}. ${ex.title}</span>
            <${Diff} n=${ex.difficulty} />
            <span class="rung-meta">${ex.est_minutes} min · ${ex.est_minutes * 5} XP</span>
            <span class=${cx('rung-status', st?.status)}>${st?.status ? STATUS[st.status] : 'Not started'}</span>
          </button>
          ${open === ex.id && html`<${Workspace} ex=${ex} topic=${topic} prelude=${ho.prelude} />`}
        </li>`;
      })}
    </ol>
  </div>`;
}

// The code workspace: the task, an editor, checks listed before the first run, and the output. `split` puts the task on
// the left (40%) and the editor with its checks and output on the right (60%) at 1024 px and wider, and tabs
// (Task | Code | Checks) on a phone. `head` and `foot` frame the task pane (a try-it's title and Skip for now).
// onSubmit (optional): called after a Submit run with { passed, hints, revealed } (a try-it emits its graded events there).
export function Workspace({ ex, topic, prelude, onSubmit = null, split = false, head = null, foot = null, file = 'solution.py' }) {
  const { derived, now } = useStore();
  const st = derived.ex[ex.id] || {};
  const draftKey = `code:${ex.id}`;
  const hostRef = useRef();
  const cmRef = useRef();
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);
  const [hints, setHints] = useState(0);
  const [confirmReveal, setConfirmReveal] = useState(false);
  const [showSol, setShowSol] = useState(false);
  const [peeked, setPeeked] = useState(false);
  const [tab, setTab] = useState('task');
  const runRef = useRef();
  useEffect(() => {
    const code = getDraft(draftKey) ?? ex.starter;
    if (window.CodeMirror && hostRef.current) {
      const cm = (ensurePythonMode(window.CodeMirror), window.CodeMirror)(hostRef.current, {
        value: code, mode: PY_MODE, lineNumbers: true, indentUnit: 4, tabSize: 4, viewportMargin: Infinity, theme: 'adhy', lineWrapping: true,
        extraKeys: { Tab: (c) => c.replaceSelection('    '), 'Cmd-Enter': () => runRef.current(false), 'Ctrl-Enter': () => runRef.current(false), 'Shift-Cmd-Enter': () => runRef.current(true), 'Shift-Ctrl-Enter': () => runRef.current(true) },
      });
      cm.on('change', () => setDraft(draftKey, cm.getValue()));
      cmRef.current = cm;
    }
    return () => { if (hostRef.current) hostRef.current.innerHTML = ''; };
  }, [ex.id]);
  useEffect(() => { if (tab === 'code') setTimeout(() => cmRef.current?.refresh(), 0); }, [tab]);
  const code = () => cmRef.current?.getValue() ?? ex.starter;
  const run = async (submit) => {
    setBusy(true);
    const tests = submit ? ex.tests : ex.tests.filter((t) => !t.hidden);
    const text = code();
    const r = await runPython({ prelude, code: text, tests });
    setBusy(false);
    const results = tests.map((t) => { const x = (r.tests || []).find((y) => y.id === t.id); return { id: t.id, name: t.name, hidden: !!t.hidden, passed: !!x?.passed, message: x?.message, raised: x?.raised, fail_md: t.fail_md, misconception: t.misconception }; });
    const passed = !r.error && results.length > 0 && results.every((x) => x.passed);
    setOut({ ...r, results, submit, passed, code: text });
    if (split && window.matchMedia?.('(max-width: 1023px)').matches) setTab('checks');
    if (ranTooLong(r.error) || r.error?.type === 'RuntimeUnavailable') return;
    if (submit) {
      emit('exercise_submit', { ex: ex.id, passed, results: results.map(({ id, name, passed: p, misconception }) => ({ id, name, passed: p, misconception })), est: ex.est_minutes, kcs: ex.kcs, topic: topic.id, clean: hints === 0 && !peeked && !(st.revealed && !st.passT), code: code() });
      onSubmit?.({ passed, hints, revealed: peeked || !!st.revealed });
    }
    else emit('exercise_run', { ex: ex.id, passed, topic: topic.id });
  };
  runRef.current = run;
  const hint = () => { const n = hints + 1; setHints(n); emit('exercise_hint', { ex: ex.id, level: n, topic: topic.id }); };
  const reset = () => { cmRef.current?.setValue(ex.starter); setOut(null); };
  const redoOpen = (st.status === 'assisted' || st.status === 'revealed-passed') && st.passT && dayIndex(now) - dayIndex(st.passT) >= 2;
  const redoIn = (st.status === 'assisted' || st.status === 'revealed-passed') && st.passT ? Math.max(0, 2 - (dayIndex(now) - dayIndex(st.passT))) : null;
  const visible = ex.tests.filter((t) => !t.hidden);
  const hidden = ex.tests.length - visible.length;
  const byId = Object.fromEntries((out?.results || []).map((r) => [r.id, r]));

  const brief = html`<div class="ws-brief">
    ${head}
    <div class="ws-brief-md" data-content><${Md} src=${ex.brief_md} /></div>
    ${redoIn != null && html`<div class=${cx('redo-note', redoOpen && 'open')}><${Icon} name="clock" size=${14} /> ${redoOpen ? 'You can redo it now: reset to the starter and solve it with no hints to earn the rest of the XP.' : `A clean redo opens in ${redoIn} day${redoIn === 1 ? '' : 's'}: solve it again with no hints to earn the rest of the XP.`}</div>`}
    <div class="ws-help">
      <${Button} variant="ghost" size="sm" type="submit" disabled=${hints >= ex.hints.length} onClick=${hint}><${Icon} name="spark" size=${14} /> ${hints ? 'Another hint' : 'Hint'} · ${hints}/${ex.hints.length}</${Button}>
      <${Button} variant="ghost" size="sm" type="submit" onClick=${() => { if (st.revealed) { setShowSol(!showSol); setPeeked(true); } else setConfirmReveal(true); }}>${st.revealed ? (showSol ? 'Hide' : 'Show') + ' solution' : 'Reveal solution'}</${Button}>
    </div>
    ${hints > 0 && html`<ol class="hints">${ex.hints.slice(0, hints).map((h) => html`<li><${Md} src=${h} inline /></li>`)}</ol>`}
    ${showSol && html`<div class="solution"><h5>Reference solution</h5><${CodeBox} class="code-pre" bar=${false} code=${ex.solution} kind=${{ kind: 'python' }} />${ex.solution_walkthrough_md && html`<${Md} src=${ex.solution_walkthrough_md} />`}</div>`}
    ${foot}
  </div>`;

  const checks = html`<section class=${cx('ws-checks', out && 'ws-out', out && (out.passed ? 'ok' : 'bad'))} aria-label="Checks" data-testid="ws-checks">
    <header class="ws-panel-h"><span>Checks</span><span class="small">${out ? `${out.results.filter((r) => r.passed).length} of ${out.results.length} pass` : `${ex.tests.length} check${ex.tests.length === 1 ? '' : 's'}`}</span></header>
    ${out?.error && (ranTooLong(out.error) ? html`<p class="cc-long" data-testid="cell-long">${out.error.type === 'Stopped' ? 'You stopped it.' : out.error.message}</p>` : html`<${StopSays} error=${out.error} code=${out.code} full />`)}
    <ul class="tests">
      ${visible.map((t) => { const r = byId[t.id]; return html`<li class=${cx(r ? (r.passed ? 'pass' : 'fail') : 'todo')}>
        <span class=${cx('ck', r ? (r.passed ? 'ck-pass' : 'ck-fail') : 'ck-todo')} aria-hidden="true"></span><span class="tname">${t.name}</span><span class="sr-only">${r ? (r.passed ? 'passes' : 'not yet') : 'not run yet'}</span>
        ${r && !r.passed && html`<div class="fail-md">${r.raised ? html`<${StopSays} error=${r.raised} code=${out.code} />` : html`${r.message && html`<code>${r.message}</code>`}<${Md} src=${r.fail_md} />`}</div>`}
      </li>`; })}
      ${hidden > 0 && (out?.submit ? (out.results.filter((r) => r.hidden)).map((r) => html`<li class=${r.passed ? 'pass' : 'fail'}><span class=${cx('ck', r.passed ? 'ck-pass' : 'ck-fail')} aria-hidden="true"></span><span class="tname"><span class="hidden-tag">edge case</span> ${r.name}</span>${!r.passed && html`<div class="fail-md">${r.raised ? html`<${StopSays} error=${r.raised} code=${out.code} />` : html`${r.message && html`<code>${r.message}</code>`}<${Md} src=${r.fail_md} />`}</div>`}</li>`)
        : html`<li class="todo hidden-row"><span class="ck ck-lock" aria-hidden="true"></span><span class="tname">${hidden} more edge case${hidden === 1 ? '' : 's'}, checked when you submit</span></li>`)}
    </ul>
    ${out?.submit && out.passed && html`<p class="ok-text ws-verdict"><${Icon} name="check" size=${14} /> Every check passes, edge cases too.</p>`}
    ${out && !out.submit && out.passed && html`<p class="small muted ws-verdict">The visible checks pass. <b>Submit</b> to run the edge cases and earn XP.</p>`}
  </section>`;
  const output = html`<section class="ws-output" aria-label="Output">
    <header class="ws-panel-h"><span>Output</span></header>
    ${out?.parts ? html`<${Streams} parts=${out.parts} class="stdout" testid="handson-stdout" />` : out?.stdout ? html`<${CodeBox} class="stdout" bar=${false} code=${out.stdout} kind=${{ kind: 'printed' }} />` : html`<p class="ws-empty">${out ? 'Your code printed nothing.' : 'Nothing yet. Run your code to see what it prints.'}</p>`}
  </section>`;
  const bar = html`<div class="ws-bar">
    <${Button} variant="run" size="sm" type="submit" disabled=${busy} onClick=${() => run(false)} title="Run the visible checks (⌘↵)"><${Icon} name="play" size=${13} /> Run visible checks</${Button}>
    <${Button} variant="primary" size="sm" type="submit" disabled=${busy} onClick=${() => run(true)} title="Run every check, edge cases too (⇧⌘↵)"><${Icon} name="check" size=${13} /> Submit</${Button}>
    <${StopButton} busy=${busy} />
    ${busy && html`<span class="small muted"><span class="dots"><i></i><i></i><i></i></span> running…</span>`}
  </div>`;
  const editor = html`<div class="ws-editor-wrap">
    <div class="ws-file"><span class="ws-file-name"><${Icon} name="code" size=${13} /> ${file}</span><${Button} variant="ghost" size="sm" class="ws-reset" type="submit" onClick=${reset}><${Icon} name="undo" size=${13} /> Reset</${Button}></div>
    <div class="ws-editor" ref=${hostRef}></div>
  </div>`;
  const reveal = confirmReveal && html`<${Modal} title="Reveal the solution?" onClose=${() => setConfirmReveal(false)}>
      <p>You can still pass afterwards, but it pays <b>0 XP now</b>. A clean solo redo <b>2 or more days later</b> earns the full XP. That wait is the point: it turns a copied answer into one you remember.</p>
      <div class="btn-row"><${Button} variant="primary" type="submit" onClick=${() => { emit('exercise_reveal', { ex: ex.id, topic: topic.id }); setShowSol(true); setPeeked(true); setConfirmReveal(false); }}>Reveal</${Button}><${Button} variant="ghost" type="submit" onClick=${() => setConfirmReveal(false)}>Keep trying</${Button}></div>
    </${Modal}>`;
  if (!split) return html`<div class="workspace">${brief}${editor}${bar}${checks}${output}${reveal}</div>`;
  const TABS = [['task', 'Task'], ['code', 'Code'], ['checks', out ? `Checks · ${out.results.filter((r) => r.passed).length}/${out.results.length}` : 'Checks']];
  return html`<div class="workspace split" data-tab=${tab}>
    <${Tabs} class="ws-tabs" label="Task, code and checks" value=${tab} onChange=${setTab} tabs=${TABS} />
    <div class="ws-pane ws-task" data-pane="task">${brief}</div>
    <div class="ws-pane ws-work">
      <div class="ws-code" data-pane="code">${editor}${bar}</div>
      <div class="ws-panels" data-pane="checks">${checks}${output}</div>
    </div>
    ${reveal}
  </div>`;
}
