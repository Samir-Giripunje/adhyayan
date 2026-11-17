import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { emit, useStore, getDraft, setDraft, getDerived } from '../store.js';
import { runPython, pyStatus, onPyStatus, warmPython } from '../runner.js';
import { dayIndex } from '../core/rules.js';
import { Diff, Modal } from './ui.js';
import { setCtx } from './tutor.js';

const STAGE = {
  worked: ['Worked', 'Read it, run it, tweak it'],
  faded: ['Faded', 'Fill the blanks'],
  scratch: ['Scratch', 'Write it yourself'],
  debug: ['Debug', 'Find and fix the bug'],
  build: ['Build', 'A working piece of a real system'],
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

export function Workspace({ ex, topic, prelude }) {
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
  const runRef = useRef();
  useEffect(() => {
    const code = getDraft(draftKey) ?? ex.starter;
    if (window.CodeMirror && hostRef.current) {
      const cm = window.CodeMirror(hostRef.current, {
        value: code, mode: 'python', lineNumbers: true, indentUnit: 4, tabSize: 4, viewportMargin: Infinity, theme: 'adhy',
        extraKeys: { Tab: (c) => c.replaceSelection('    '), 'Cmd-Enter': () => runRef.current(false), 'Ctrl-Enter': () => runRef.current(false), 'Shift-Cmd-Enter': () => runRef.current(true), 'Shift-Ctrl-Enter': () => runRef.current(true) },
      });
      cm.on('change', () => setDraft(draftKey, cm.getValue()));
      cmRef.current = cm;
    }
    return () => { if (hostRef.current) hostRef.current.innerHTML = ''; };
  }, [ex.id]);
  const code = () => cmRef.current?.getValue() ?? ex.starter;
  const run = async (submit) => {
    setBusy(true);
    const tests = submit ? ex.tests : ex.tests.filter((t) => !t.hidden);
    const r = await runPython({ prelude, code: code(), tests });
    setBusy(false);
    const results = tests.map((t) => { const x = (r.tests || []).find((y) => y.id === t.id); return { id: t.id, name: t.name, hidden: !!t.hidden, passed: !!x?.passed, message: x?.message, fail_md: t.fail_md, misconception: t.misconception }; });
    const passed = !r.error && results.length > 0 && results.every((x) => x.passed);
    setOut({ ...r, results, submit, passed });
    if (r.error?.type === 'Timeout' || r.error?.type === 'RuntimeUnavailable') return;
    if (submit) emit('exercise_submit', { ex: ex.id, passed, results: results.map(({ id, name, passed: p, misconception }) => ({ id, name, passed: p, misconception })), est: ex.est_minutes, kcs: ex.kcs, topic: topic.id, clean: hints === 0 && !peeked && !(st.revealed && !st.passT), code: code() });
    else emit('exercise_run', { ex: ex.id, passed, topic: topic.id });
  };
  runRef.current = run;
  const hint = () => { const n = hints + 1; setHints(n); emit('exercise_hint', { ex: ex.id, level: n, topic: topic.id }); };
  const reset = () => { cmRef.current?.setValue(ex.starter); setOut(null); };
  const redoOpen = (st.status === 'assisted' || st.status === 'revealed-passed') && st.passT && dayIndex(now) - dayIndex(st.passT) >= 2;
  const redoIn = (st.status === 'assisted' || st.status === 'revealed-passed') && st.passT ? Math.max(0, 2 - (dayIndex(now) - dayIndex(st.passT))) : null;
  return html`<div class="workspace">
    <div class="ws-brief"><${Md} src=${ex.brief_md} />
      <div class="ws-tags"><span class="small muted">${STAGE[ex.stage][1]}</span>${ex.kcs.map((k) => html`<span class="kc-tag">${k.replace('kc-', '')}</span>`)}</div>
      ${redoIn != null && html`<div class=${cx('redo-note', redoOpen && 'open')}><${Icon} name="clock" size=${14} /> ${redoOpen ? 'Redemption open: reset to the starter and solve it with no hints to earn the deferred XP.' : `Redemption opens in ${redoIn} day${redoIn === 1 ? '' : 's'}: a clean solo redo earns the rest of the XP.`}</div>`}
    </div>
    <div class="ws-editor" ref=${hostRef}></div>
    <div class="ws-bar">
      <button class="btn sm" disabled=${busy} onClick=${() => run(false)} title="Run visible tests (⌘↵)"><${Icon} name="play" size=${13} /> Run</button>
      <button class="btn primary sm" disabled=${busy} onClick=${() => run(true)} title="Run all tests including hidden ones (⇧⌘↵)"><${Icon} name="check" size=${13} /> Submit</button>
      ${busy && html`<span class="small muted"><span class="dots"><i></i><i></i><i></i></span> running in Pyodide…</span>`}
      <span class="grow"></span>
      <button class="btn ghost sm" disabled=${hints >= ex.hints.length} onClick=${hint}>Hint ${hints}/${ex.hints.length}</button>
      <button class="btn ghost sm" onClick=${() => { if (st.revealed) { setShowSol(!showSol); setPeeked(true); } else setConfirmReveal(true); }}>${st.revealed ? (showSol ? 'Hide' : 'Show') + ' solution' : 'Reveal solution'}</button>
      <button class="btn ghost sm" onClick=${reset}>Reset</button>
    </div>
    ${hints > 0 && html`<ol class="hints">${ex.hints.slice(0, hints).map((h) => html`<li><${Md} src=${h} inline /></li>`)}</ol>`}
    ${out && html`<div class=${cx('ws-out', out.passed ? 'ok' : 'bad')}>
      ${out.error && html`<div class="err"><b>${out.error.type}</b>${out.error.line ? ` (line ${out.error.line})` : ''}: ${out.error.message}</div>`}
      ${out.results.length > 0 && !out.error && html`<ul class="tests">${out.results.map((t) => html`<li class=${t.passed ? 'pass' : 'fail'}>
        <${Icon} name=${t.passed ? 'check' : 'x'} size=${14} /><span>${t.hidden ? html`<span class="hidden-tag">hidden</span> ` : ''}${t.name}</span>
        ${!t.passed && html`<div class="fail-md">${t.message && html`<code>${t.message}</code>`}<${Md} src=${t.fail_md} /></div>`}
      </li>`)}</ul>`}
      ${out.stdout && html`<pre class="stdout">${out.stdout}</pre>`}
      ${out.submit && out.passed && html`<p class="ok-text"><${Icon} name="check" size=${14} /> All tests pass, including hidden ones.</p>`}
      ${!out.submit && out.passed && html`<p class="small muted">Visible tests pass. <b>Submit</b> to run the hidden tests and earn XP.</p>`}
    </div>`}
    ${showSol && html`<div class="solution"><h5>Reference solution</h5><pre class="code-pre">${ex.solution}</pre>${ex.solution_walkthrough_md && html`<${Md} src=${ex.solution_walkthrough_md} />`}</div>`}
    ${confirmReveal && html`<${Modal} title="Reveal the solution?" onClose=${() => setConfirmReveal(false)}>
      <p>You can still pass afterwards, but it pays <b>0 XP now</b>. A clean solo redo <b>2+ days later</b> earns the full XP. That delay is the point: it turns a copied answer into a retrieved one.</p>
      <div class="btn-row"><button class="btn primary" onClick=${() => { emit('exercise_reveal', { ex: ex.id, topic: topic.id }); setShowSol(true); setPeeked(true); setConfirmReveal(false); }}>Reveal</button><button class="btn ghost" onClick=${() => setConfirmReveal(false)}>Keep trying</button></div>
    </${Modal}>`}
  </div>`;
}
