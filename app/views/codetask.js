// A write-or-repair code task inside a practice run: the task beside the editor, so both are on screen at once.
// Run runs the checks you can see; Check runs them all, and a pass ends the task. Hints open one at a time and the
// worked answer after a failed check (or both hints). Nothing has to be passed to go on: what is left or failed comes
// back in a later practice. The learner's text is kept in this browser, so a reload brings it back.
// In a test (exam) there are no hints and no shown answer, hidden checks are only counted, and the test keeps the text.
// In the end of a unit (exam.gentle) there is only Run, as often as they like: what the checks on other data found is
// said when the part is handed in.
import { html, useState, useEffect, useRef, Md, Icon } from '../lib.js';
import { runPython, warmPython, pyStatus, onPyStatus } from '../runner.js';
import { practiceFile, programOf, sameSaid, stoppedIn, checkStopped, checkSaid } from '../core/cell.js';
import { Editor, Output, StopButton, StopSays } from './cell.js';
import { ranTooLong } from '../core/errors.js';
import { GivenFiles, YourFile } from './given.js';
import { givenOf } from '../core/given.js';
import { fetchHeldOut } from '../held-out.js';
import { Button, Card } from './kit.js';
import { Dots } from './runner.js';
import { ticked } from './ui.js';
import { now } from '../store.js';

const DRAFT = 'adhy.code-draft';
const draftKey = (ref, id) => `${DRAFT}.${ref}.${id}`;
const readDraft = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeDraft = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* storage blocked */ } };

// What a failed test says about this run: its own message when it says something, then the author's advice.
const plain = (m) => (m && !/^(assertion failed|It should be true that)/.test(m) ? m : '');
// `facts`: in a test, what holds and what came out, and none of the author's advice.
function Checks({ tests, results, facts = false, code = '' }) {
  return html`<ul class="ct-checks">${tests.map((t) => {
    const r = results.find((x) => x.id === t.id);
    if (!r) return null;
    return html`<li class=${r.passed ? 'ok' : 'bad'} data-testid="code-check" data-passed=${String(!!r.passed)}>
      <p class="ct-name"><${Icon} name=${r.passed ? 'check' : 'x'} size=${14} /> <span>${ticked(t.name)}</span></p>
      ${!r.passed && html`<div class="ct-why">${checkStopped(r) ? html`<${Md} src=${(!facts && t.fail_md) || checkSaid(r)} />` : stoppedIn(r) ? (r.raised ? html`<${StopSays} error=${r.raised} code=${code} />` : html`<p class="ct-said">${r.message}</p>`)
        : html`${plain(r.message) && (facts || !sameSaid(r.message, t.fail_md)) && html`<p class="ct-said">${r.message}</p>`}${!facts && t.fail_md && html`<${Md} src=${t.fail_md} />`}`}</div>`}</li>`;
  })}</ul>`;
}

// Runs a task's every check on a text, as hand-in does: { unavailable } when Python could not run at all, else whether
// it passed, each check's name, result and advice, and what stopped the program.
export async function checkCode(item, text) {
  const held = await fetchHeldOut(item);
  const all = [...item.tests.visible, ...held];
  const r = await runPython({ prelude: '', code: text, tests: all, file: practiceFile(item), given: givenOf(item), run: programOf(item) });
  const type = r.error?.type;
  if (type === 'HarnessError' || type === 'RuntimeUnavailable' || (!held.length && !type)) return { unavailable: true, run: r, tests: all };
  const checks = all.map((t) => { const x = r.tests.find((y) => y.id === t.id), stopped = !x?.passed && stoppedIn(x) && !checkStopped(x); if (checkStopped(x) && !x.passed) return { name: t.name, shown: item.tests.visible.some((v) => v.id === t.id), passed: false, said: '', why: t.fail_md || checkSaid(x) }; return { name: t.name, shown: item.tests.visible.some((v) => v.id === t.id), passed: !!x?.passed && !r.error, said: x?.passed || stopped ? '' : plain(x?.message), why: x?.passed || stopped ? '' : t.fail_md || plain(x?.message) || '', ...(stopped ? { raised: x.raised || null, said: '' } : {}) }; });
  const stop = r.error ? { type: r.error.type, message: r.error.message, line: r.error.line ?? null } : null;
  return { correct: !r.error && all.length > 0 && checks.every((c) => c.passed), checks, error: stop ? `${stop.type}: ${stop.message}` : null, stop, run: r, tests: all };
}

export function CodeTask({ row, item, runRef, onAnswered, onNext, last, exam = null }) {
  const key = exam ? null : draftKey(runRef, item.id);
  const starter = String(item.code);
  const [code, setCode] = useState(() => (exam ? exam.value || starter : readDraft(key) ?? starter));
  const [hints, setHints] = useState(0);
  const [busy, setBusy] = useState(null); // 'run' | 'check'
  const [out, setOut] = useState(null); // { run, tests, hidden, checked }
  const [fails, setFails] = useState(0);
  const [passed, setPassed] = useState(false);
  const [seen, setSeen] = useState(false); // the worked answer was opened
  const [py, setPy] = useState(pyStatus());
  const editor = useRef(null);
  const t0 = useRef(now());
  useEffect(() => { warmPython(); return onPyStatus(setPy); }, []);
  const type = (c) => { setCode(c); exam ? exam.onChange(c) : writeDraft(key, c); };
  const reset = () => { editor.current?.set(starter); setCode(starter); exam ? exam.onChange(starter) : writeDraft(key, null); setOut(null); };
  const gentle = !!exam?.gentle;
  const go = async (check) => {
    setBusy(check ? 'check' : 'run');
    const text = editor.current?.get() ?? code;
    if (gentle) {
      const c = await checkCode(item, text);
      // Run shows the program and the checks you can see; the rest is kept for the hand-in
      setOut({ run: c.run, tests: c.tests.filter((t) => item.tests.visible.some((v) => v.id === t.id)), checked: false, unavailable: !!c.unavailable, code: text });
      if (c.run.error?.type === 'Stopped') { setBusy(null); return; }
      setBusy(null);
      exam.onResult(c.unavailable ? { ran: text } : { ran: text, correct: c.correct, checks: c.checks, error: c.error, stop: c.stop });
      return;
    }
    const held = check ? await fetchHeldOut(item) : [];
    const all = [...item.tests.visible, ...held];
    const r = await runPython({ prelude: '', code: text, tests: all, file: practiceFile(item), given: givenOf(item), run: programOf(item) });
    const ok = !r.error && all.length > 0 && all.every((t) => r.tests.find((x) => x.id === t.id)?.passed);
    // a check with no hidden tests to hand (they failed to load) is not a pass
    const pass = check && ok && held.length > 0;
    setOut({ run: r, tests: all, checked: check, offline: check && !held.length, code: text });
    setBusy(null);
    // a run the learner ended is not a try
    if (!check || r.error?.type === 'Stopped') return;
    if (exam) {
      const passes = (list) => list.map((t) => !!r.tests.find((x) => x.id === t.id)?.passed);
      // the record the test marks (a program that does not run is not a submission)
      exam.onResult({ visible: passes(item.tests.visible), held: passes(held), submitted: held.length > 0 && !r.error });
      return;
    }
    if (pass) { setPassed(true); writeDraft(key, null); onAnswered({ correct: true }, { hints, tries: fails, revealed: seen, seconds: Math.round((now() - t0.current) / 1000) }); }
    else if (held.length) setFails((n) => n + 1);
  };
  const leave = () => {
    if (!passed && fails > 0) onAnswered({ correct: false }, { hints, tries: fails, revealed: seen, seconds: Math.round((now() - t0.current) / 1000) });
    onNext();
  };
  const more = item.hints?.length || 0;
  const answerReady = fails > 0 || (more > 0 && hints >= more);
  const visible = out ? out.tests.filter((t) => item.tests.visible.some((v) => v.id === t.id)) : [];
  const hidden = out?.checked ? out.tests.filter((t) => !item.tests.visible.some((v) => v.id === t.id)) : [];
  const failedHidden = hidden.filter((t) => !out.run.tests.find((x) => x.id === t.id)?.passed);
  const shownOk = out && !out.run.error && visible.every((t) => out.run.tests.find((x) => x.id === t.id)?.passed);
  const body = html`
    <div class=${exam ? 'ct-cols' : `ct-cols q item-card bare k-${item.kind}`} data-item=${exam ? undefined : item.id} data-kind=${exam ? undefined : item.kind}>
      <div class="ct-task" data-content>
        <${Md} src=${item.prompt_md} class="q-prompt" />
        ${item.context_md && html`<div class="q-context"><${Md} src=${item.context_md} /></div>`}
        ${hints > 0 && html`<ol class="ct-hints" data-testid="code-hints">${item.hints.slice(0, hints).map((h, i) => html`<li><span class="fl-label">Hint ${i + 1}</span> <${Md} src=${h} inline /></li>`)}</ol>`}
        ${seen && html`<div class="solution ct-solution" data-testid="code-solution"><p class="fl-label">One way to do it</p><${Md} src=${item.solution_md} /></div>`}
      </div>
      <div class="ct-work">
        <${GivenFiles} item=${item} />
        <${YourFile} item=${item} file=${item.file || null} />
        <${Editor} value=${code} onInput=${type} label="Your code" api=${editor} />
        <div class="ct-actions">
          <${Button} variant=${gentle ? 'primary' : 'secondary'} icon="play" disabled=${!!busy} data-testid="code-run" onClick=${() => go(false)}>${busy === 'run' ? 'Running…' : 'Run'}</${Button}>
          ${!gentle && html`<${Button} variant=${passed ? 'secondary' : 'primary'} disabled=${!!busy || passed} data-testid="code-submit" onClick=${() => go(true)}>${busy === 'check' ? 'Checking…' : 'Check my code'}</${Button}>`}
          <${StopButton} busy=${!!busy} />
          <${Button} variant="ghost" icon="undo" disabled=${!!busy || code === starter} data-testid="code-reset" onClick=${reset}>Start again</${Button}>
          <span class="grow"></span>
          ${!exam && !passed && !answerReady && hints < more && html`<${Button} variant="quiet" data-testid="code-hint" onClick=${() => setHints(hints + 1)}>${hints ? 'Another hint' : 'A hint'}</${Button}>`}
        </div>
        <div class="ct-out" aria-live="polite">
          ${busy && py.state !== 'ready' && html`<p class="ct-wait" role="status"><span class="cc-spin" aria-hidden="true"></span> Starting Python. The first time takes a few seconds.</p>`}
          ${!busy && out && html`<div data-testid="code-result">
            <${Output} run=${out.run} code=${out.code} />
            ${!out.run.error && html`<${Checks} tests=${visible} results=${out.run.tests} facts=${gentle} code=${out.code} />`}
            ${out.offline && html`<p class="bad-text">The rest of the checks could not load, so this is not marked. Try Check again.</p>`}
            ${!exam && out.checked && !out.run.error && shownOk && failedHidden.length > 0 && html`<div class="ct-hidden"><p><b>It works on the data shown, but not on other data.</b></p><${Checks} tests=${failedHidden} results=${out.run.tests} code=${out.code} /></div>`}
            ${exam && out.checked && !out.offline && !out.run.error && hidden.length > 0 && html`<p class="small muted" data-testid="code-exam-hidden">${hidden.length - failedHidden.length} of ${hidden.length} checks on other data passed.</p>`}
            ${exam && out.checked && !out.offline && html`<p class="small muted" data-testid="code-exam-note">${out.run.error ? (ranTooLong(out.run.error) ? 'Change it, then check again.' : 'Fix the error, then check again.') : 'Your last check is what counts. If you change the code, check it again.'}</p>`}
            ${gentle && html`<p class="small muted" data-testid="code-gentle-note">${out.unavailable ? 'Python could not start just now. Your code is kept: try Run again in a moment.' : 'Run it as often as you like. When you hand this part in, the same code is tried on other data too, and you will see what was found.'}</p>`}
            ${!gentle && !out.checked && shownOk && !passed && html`<p class="small muted">The checks you can see pass. <b>Check my code</b> tries it on other data too.</p>`}
          </div>`}
          ${passed && !exam && html`<div class="verdict ok" data-testid="verdict"><b><${Icon} name="check" size=${16} /> Correct</b><span class="verdict-note small">Every check passes, on other data too.</span>
            ${!seen && item.solution_md && html`<${Button} variant="link" onClick=${() => setSeen(true)}>Compare with our answer</${Button}>`}</div>`}
          ${/* another try first: the worked answer stays one step further */ ''}
          ${!exam && !passed && answerReady && !busy && html`<div class="ct-again" data-testid="code-again">
            ${fails > 0 && html`<p><b>Have another go.</b> What came out is above; change it and check again.</p>`}
            <div class="ct-again-row">
              ${fails > 0 && html`<${Button} variant="secondary" icon="undo" data-testid="code-try-again" onClick=${() => editor.current?.focus()}>Try again</${Button}>`}
              ${hints < more && html`<${Button} variant="secondary" data-testid="code-again-hint" onClick=${() => setHints(hints + 1)}>${hints ? 'Another hint' : 'A hint'}</${Button}>`}
              <span class="grow"></span>
              ${!seen && item.solution_md && html`<${Button} variant="link" data-testid="code-show" onClick=${() => setSeen(true)}>Show one answer</${Button}>`}
            </div>
            ${fails > 0 && html`<p class="small muted" data-testid="code-note">Or go on: it comes back in a later practice.</p>`}
          </div>`}
        </div>
      </div>
    </div>`;
  if (exam) return html`<div class="ct ct-exam" data-testid="code-exam">${body}</div>`;
  return html`<${Card} as="article" class="runner-card ct" data-testid="runner-card">
    <div class="rc-meta"><${Dots} level=${item.level} /><span class="small muted">${/```/.test(item.solution_md || '') && item.kind === 'debug' ? 'Find and fix the fault' : 'Write the code'}</span></div>
    ${body}
    ${onNext && html`<footer class="rc-foot"><span class="grow"></span>
      <${Button} variant=${passed ? 'primary' : 'secondary'} data-testid="runner-next" onClick=${leave}>${passed ? (last ? 'See result' : 'Next') : 'Leave it for now'}</${Button}>
    </footer>`}
  </${Card}>`;
}
