import { PY_MODE, ensurePythonMode } from '../core/pymode.js';
import { labelVisible } from '../core/tracker.js';
import { html, useState, useEffect, useRef, Md, cx, Icon, rng, shuffle } from '../lib.js';
import { gradeItem, isAnswered, emptyResponse, rendererFor, leftRows, rightChoices, COMPLEXITY_CLASSES, normBigO, optionVerdict, noteFor, answerRows, shownCode } from '../core/items.js';
import { moveItem, ORDER_HINT } from '../core/turn.js';
import { traceCells } from '../core/stock.js';
import { runPython, warmPython } from '../runner.js';
import { GivenFiles, YourFile } from './given.js';
import { givenOf } from '../core/given.js';
import { practiceFile, programOf, stoppedIn } from '../core/cell.js';
import { Output, StopButton, StopSays } from './cell.js';
import { Button, IconButton, Input, Select, Textarea, Chip } from './kit.js';
import { Tick, ticked } from './ui.js';
import { CodeBox, shownKind } from './code.js';

export const KIND_LABEL = { single: 'Single choice', multi: 'Multiple correct', numeric: 'Numerical', passage: 'Passage', assert_reason: 'Assertion–Reason', match: 'Match the columns', order: 'Put in order', predict_output: 'Predict the output', trace: 'Trace the table', complexity: 'Complexity', estimate: 'Estimate', pattern_id: 'Name the pattern', case: 'Your call', debug: 'Debug', code: 'Code', design: 'Design', explain: 'Explain' };
export const AR = { a: 'Both true, and R explains A', b: 'Both true, but R does not explain A', c: 'A is true, R is false', d: 'A is false, R is true' };

export function Rung({ n }) {
  return html`<span class="rung-pips" title=${`Rung L${n}`}>${[1, 2, 3, 4, 5].map((i) => html`<i class=${cx(i <= n && 'on', `r${i}`)}></i>`)}<small>L${n}</small></span>`;
}

export function displayOptions(item, seed) {
  return item.kind === 'assert_reason' ? item.options : shuffle(item.options, rng(seed ? `opts:${seed}:${item.id}` : `opts:${item.id}`));
}

function ChoiceR({ item, value, set, res, locked, seed }) {
  const multi = item.kind === 'multi';
  return html`<div class="opts" role=${multi ? 'group' : 'radiogroup'}>${displayOptions(item, seed).map((o, i) => {
    const picked = multi ? (value || []).includes(o.id) : value === o.id;
    const st = res ? (o.correct ? 'right' : picked ? 'wrong' : '') : picked ? 'chosen' : '';
    return html`<div class=${cx('opt', st, picked && 'picked')}>
      <button class="opt-btn" data-option=${o.id} disabled=${locked} aria-pressed=${picked} onClick=${() => set(multi ? (picked ? value.filter((x) => x !== o.id) : [...(value || []), o.id]) : o.id)}>
        <span class="opt-mark">${res && o.correct ? html`<${Tick} /><span class="sr-only">${multi ? '' : String.fromCharCode(65 + i)} right answer</span>` : multi ? (picked ? html`<${Icon} name="check" size=${12} />` : '') : String.fromCharCode(65 + i)}</span>
        <${Md} src=${item.kind === 'assert_reason' && /^[abcd]$/.test(o.id) && !o.md ? AR[o.id] : o.md} inline /></button>
      ${res && (multi || picked || o.correct) && html`<div class="opt-why">${multi && html`<b class="opt-verdict">${optionVerdict(!!o.correct, picked)}.</b>`}<${Md} src=${noteFor(o.why_md, picked, multi || res.correct)} /></div>`}</div>`;
  })}</div>`;
}

function complexityChoices(item) {
  const extra = [item.answer?.time, item.answer?.space, ...(item.common_wrong || []).map((w) => w.value), 'O(d)', 'O(k)', 'O(n·d)', 'O(n·d + n log n)', 'O(n·d + n log k)', 'O(n²·d)'];
  const seen = new Set();
  return [...COMPLEXITY_CLASSES, ...extra].filter((x) => typeof x === 'string' && x && !seen.has(normBigO(x)) && seen.add(normBigO(x)));
}

function ValueR({ item, value, set, res, locked }) {
  if (item.kind === 'complexity') {
    const choices = complexityChoices(item);
    return html`<div class="cx-row">${['time', 'space'].map((k) => html`<label class="cx-sel"><span>${k}</span>
      <${Select} disabled=${locked} value=${value?.[k] || ''} onChange=${(e) => set({ ...value, [k]: e.target.value })} aria-label=${`${k} complexity`} placeholder="choose…" options=${choices.map((c) => [c, c])} />
      ${res && html`<span class=${res.parts?.[k] ? 'ok-text' : 'bad-text'}>${res.parts?.[k] ? '✓' : `answer: ${item.answer[k]}`}</span>`}</label>`)}</div>`;
  }
  const a = item.answer || {};
  // (a question that asks for a name or a version is not asking what something prints)
  const ask = item.kind === 'predict_output' && /print|output|show|display/i.test(item.prompt_md || '') ? 'exactly what it prints' : 'your answer';
  return html`<div class="num-row">
    ${item.kind === 'predict_output' && typeof a.value === 'string'
      // what a program prints may run over several lines, so Enter starts a new one
      ? html`<${Textarea} class="num-in wide" rows=${answerRows(value)} spellcheck="false" placeholder=${ask} value=${value} disabled=${locked} onInput=${(e) => set(e.target.value)} aria-label="answer" />`
      : html`<${Input} class="num-in" inputmode=${typeof a.value === 'number' ? 'decimal' : 'text'} placeholder=${ask} value=${value} disabled=${locked} onInput=${(e) => set(e.target.value)} aria-label="answer" />`}
    ${a.unit && html`<span class="unit">${a.unit}</span>`}
    ${res && html`<span class="num-key">Answer: <b>${String(a.value)}</b>${a.unit ? ` ${a.unit}` : ''}${a.tolerance ? ` (± ${a.tolerance})` : ''}</span>`}</div>`;
}

function initialOrder(item) {
  let s = shuffle(item.options.map((o) => o.id), rng(item.id));
  if (s.every((id, i) => id === item.answer.sequence[i])) s = s.slice(1).concat(s[0]);
  return s;
}

function OrderR({ item, value, set, res, locked }) {
  const cur = value || initialOrder(item);
  useEffect(() => { if (!value) set(cur); }, []);
  const [touched, setTouched] = useState(false); // slot numbers only after the first move: numbers on the starting order read as the order given
  return html`${!locked && html`<p class="ord-hint small muted">${ORDER_HINT}</p>`}<ol class="order-list">${cur.map((id, i) => {
    const o = item.options.find((x) => x.id === id);
    const ok = res && item.answer.sequence[i] === id;
    const swap = (j) => { setTouched(true); set(moveItem(cur, i, j)); };
    return html`<li class=${cx(res && (ok ? 'right' : 'wrong'))}>${(touched || locked || res) && html`<span class="ord-n">${i + 1}</span>`}<${Md} src=${o.md} inline />
      ${!locked && html`<span class="ord-btns"><${IconButton} icon="up" label="move up" disabled=${i === 0} onClick=${() => swap(i - 1)} /><${IconButton} icon="down" label="move down" disabled=${i === cur.length - 1} onClick=${() => swap(i + 1)} /></span>`}
      ${res && html`<div class="opt-why"><${Md} src=${o.why_md} /></div>`}</li>`;
  })}</ol>`;
}

function MatchR({ item, value, set, res, locked }) {
  const rights = rightChoices(item);
  return html`<div class="match-grid">${leftRows(item).map((l) => {
    const row = res?.rows?.find((r) => r.id === l.id);
    return html`<div class=${cx('match-row', row && (row.ok ? 'right' : 'wrong'))}><div class="match-l"><${Md} src=${l.md} inline /></div>
      <${Select} disabled=${locked} value=${value?.[l.id] || ''} onChange=${(e) => set({ ...value, [l.id]: e.target.value })} aria-label=${`match for row ${l.id}`} placeholder="choose…" options=${rights.map((r) => [r.id, r.md.replace(/\*\*|[`$]/g, '')])} />
      ${res && html`<div class="opt-why small">${row?.ok ? '' : html`<b>Key:</b> ${rights.find((r) => r.id === item.answer.rows[l.id])?.md} · `}<${Md} src=${l.why_md} inline /></div>`}</div>`;
  })}</div>`;
}

function GridR({ item, value, set, res, locked }) {
  const { header, body } = traceCells(item.context_md);
  const cellRes = Object.fromEntries((res?.cells || []).map((c) => [c.key, c.ok]));
  return html`<div class="tbl-scroll"><table class="trace-tbl grid-in"><thead><tr>${header.map((h) => html`<th><${Md} src=${h} inline /></th>`)}</tr></thead>
    <tbody>${body.map((r, i) => html`<tr>${r.map((c, j) => {
      const k = `${i},${j}`;
      return c === '?' ? html`<td class=${cx('blank', res && (cellRes[k] ? 'right' : 'wrong'))}><input disabled=${locked} value=${value?.[k] || ''} onInput=${(e) => set({ ...value, [k]: e.target.value })} aria-label=${`cell ${k}`} />${res && !cellRes[k] && html`<small>${item.answer.cells[k]}</small>`}</td>` : html`<td><${Md} src=${c} inline /></td>`;
    })}</tr>`)}</tbody></table></div>`;
}

function PartsR({ item, value, set, res, locked, seed }) {
  return html`<div class="pparts">${item.parts.map((p, i) => html`<div class="ppart"><span class="part-n">${String.fromCharCode(97 + i)}</span>
    <${ItemCard} item=${p} embedded optSeed=${seed} value=${value?.[p.id]} onChange=${(v) => set({ ...value, [p.id]: v })} result=${res?.parts?.[i]?.result} locked=${locked} /></div>`)}</div>`;
}

function CodeR({ item, value, set, locked, onCode, heldOut }) {
  const host = useRef();
  const cm = useRef();
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);
  useEffect(() => {
    warmPython();
    if (window.CodeMirror && host.current && !cm.current) {
      cm.current = (ensurePythonMode(window.CodeMirror), window.CodeMirror)(host.current, { value: value || item.code, mode: PY_MODE, lineNumbers: true, indentUnit: 4, matchBrackets: true, viewportMargin: Infinity });
      cm.current.on('change', () => set(cm.current.getValue()));
      if (!value) set(item.code);
    }
  }, []);
  const code = () => (cm.current ? cm.current.getValue() : value || item.code);
  const run = async (submit) => {
    setBusy(true);
    const held = submit ? await heldOut() : [];
    const text = code();
    const r = await runPython({ prelude: '', code: text, tests: [...item.tests.visible, ...held], file: practiceFile(item), given: givenOf(item), run: programOf(item) });
    const ids = new Set(held.map((t) => t.id));
    const vis = item.tests.visible.map((t) => !!r.tests.find((x) => x.id === t.id)?.passed);
    const hid = held.map((t) => !!r.tests.find((x) => x.id === t.id)?.passed);
    setOut({ ...r, submit, held: held.length, code: text });
    if (r.error?.type === 'Stopped') { setBusy(false); return ids; }
    onCode({ visible: vis, held: hid, submitted: submit && !r.error });
    setBusy(false);
    return ids;
  };
  return html`<div class="code-item">
    <${GivenFiles} item=${item} />
    <${YourFile} item=${item} file=${item.file || null} />
    <div class="cm-host" ref=${host}>${!window.CodeMirror && html`<textarea class="short-in mono" rows="10" value=${value || item.code} onInput=${(e) => set(e.target.value)}></textarea>`}</div>
    <div class="btn-row"><${Button} size="sm" disabled=${busy || locked} onClick=${() => run(false)}><${Icon} name="play" size=${13} /> Run visible tests</${Button}>
      <${Button} variant="primary" size="sm" disabled=${busy || locked} onClick=${() => run(true)}>Submit (adds held-out tests)</${Button}><${StopButton} busy=${busy} />${busy && html`<span class="small muted">Running…</span>`}</div>
    ${out && html`<div class="test-out">${out.error || out.stdout ? html`<${Output} run=${out} code=${out.code} />` : null}
      ${item.tests.visible.map((t) => { const r = out.tests.find((x) => x.id === t.id); return !out.error && html`<div class=${cx('test-row', r?.passed ? 'ok' : 'bad')}><${Icon} name=${r?.passed ? 'check' : 'x'} size=${13} /> ${ticked(t.name)}${r?.raised ? html`<${StopSays} error=${r.raised} code=${out.code} />` : !r?.passed && !stoppedIn(r) && t.fail_md ? html` · <${Md} src=${t.fail_md} inline />` : ''}</div>`; })}
      ${out.submit && html`<div class="test-row muted small">${out.tests.filter((x) => !item.tests.visible.some((v) => v.id === x.id)).filter((x) => x.passed).length}/${out.held} held-out tests passed</div>`}</div>`}
  </div>`;
}

function TextR({ item, value, set, res, locked }) {
  return html`<div><${Textarea} class="short-in" rows="7" disabled=${locked} aria-label="Your answer" placeholder="Answer in your own words. You will be judged against the rubric, with quotes from your answer." value=${value} onInput=${(e) => set(e.target.value)} />
    ${res && html`<div class="rubric-out"><div class="mock-tag"><${Icon} name="terminal" size=${12} /> Rough check by keywords, not a real grader. Written answers don't count toward your progress.</div>
      <ul class="rubric">${res.criteria.map((c) => html`<li class=${c.covered ? 'ok' : 'miss'}><${Icon} name=${c.covered ? 'check' : 'x'} size=${13} /> ${c.text} <small class="muted">(${c.weight})</small>${c.quote && html` <q>${c.quote}</q>`}</li>`)}</ul></div>`}</div>`;
}

const RENDER = { choice: ChoiceR, value: ValueR, order: OrderR, match: MatchR, grid: GridR, parts: PartsR, code: CodeR, text: TextR };

export async function fetchHeldOut(item) {
  const [file, key] = (item.tests?.held_out_ref || '').split('#');
  try { const r = await fetch(`atlas/topics/${item.topic}/${file}`, { cache: 'no-cache' }); return r.ok ? (await r.json())[key] || [] : []; } catch { return []; }
}

export function rendererOf(item, profiles) {
  return RENDER[rendererFor(item, profiles || { kinds: KINDS_FALLBACK }) || RENDERER_BY_KIND[item.kind]] || null;
}

export function ItemBody({ item, profiles, value, set, result, locked, seed, onCode, labelCtx }) {
  const R = rendererOf(item, profiles);
  if (!R) return html`<div class="q unknown-kind" data-item=${item.id}>This question can't be shown.</div>`;
  return html`${item.labels?.pattern && html`<div class="pattern-label" data-testid="item-pattern">${labelVisible(item, labelCtx || {}) ? html`<span class="chip pattern-chip">Pattern: ${item.labels.pattern}</span>` : html`<span class="chip">Pattern hidden: name it</span>`}</div>`}
    <div data-content><${Md} src=${item.prompt_md} class="q-prompt" />
    ${item.kind === 'passage' && item.context_md && html`<div class="passage"><${Md} src=${item.context_md} /></div>`}
    ${item.kind !== 'trace' && item.kind !== 'passage' && item.context_md && html`<div class="q-context"><${Md} src=${item.context_md} /></div>`}
    ${!['code', 'debug'].includes(item.kind) && shownCode(item) && html`<${CodeBox} class="q-code" bar=${false} code=${item.code} kind=${shownKind(item.code)} />`}
    <${R} item=${item} value=${value} set=${set} res=${result} locked=${locked} seed=${seed} onCode=${onCode} heldOut=${() => fetchHeldOut(item)} /></div>`;
}

export function ItemCard({ item, profiles, embedded, value: outerValue, onChange, result: outerResult, locked: outerLocked, onResult, extra, label, optSeed, labelCtx }) {
  const [inner, setInner] = useState(() => emptyResponse(item));
  const [res, setRes] = useState(null);
  const [hints, setHints] = useState(0);
  const [conf, setConf] = useState(null);
  const [sol, setSol] = useState(false);
  const [code, setCode] = useState(null);
  const value = embedded ? outerValue ?? emptyResponse(item) : inner;
  const set = embedded ? onChange : setInner;
  const result = embedded ? outerResult : res;
  const locked = embedded ? outerLocked : !!res;
  const renderer = rendererFor(item, profiles || { kinds: KINDS_FALLBACK }) || RENDERER_BY_KIND[item.kind];
  const R = RENDER[renderer];
  const judged = item.class === 'judged';
  const submit = () => {
    const r = gradeItem(item, value, { code });
    if (!r) return;
    setRes(r);
    onResult?.(r, { hints, confidence: conf, response: value });
  };
  const ready = ['code', 'debug'].includes(item.kind) ? code?.submitted : isAnswered(item, value);
  const verdict = result && (judged ? 'neutral' : result.correct ? 'ok' : 'bad');
  if (!R) return html`<div class="q unknown-kind" data-item=${item.id}><b>Unregistered kind ${item.kind}</b>: rejected by G0 (L23).</div>`;
  return html`<div class=${cx('q', 'item-card', `k-${item.kind}`, embedded && 'embedded', result && verdict && `is-${verdict === 'ok' ? 'right' : verdict === 'bad' ? 'wrong' : 'judged'}`)} data-item=${item.id} data-kind=${item.kind}>
    ${!embedded && html`<div class="q-head"><span class="q-kind"><${Icon} name="target" /> ${label || KIND_LABEL[item.kind]}</span><${Rung} n=${item.level} />${extra}</div>`}
    ${item.labels?.pattern && html`<div class="pattern-label" data-testid="item-pattern">${labelVisible(item, labelCtx || {}) ? html`<span class="chip pattern-chip">Pattern: ${item.labels.pattern}</span>` : html`<span class="chip">pattern hidden: name it</span>`}</div>`}
    <${Md} src=${item.prompt_md} class="q-prompt" />
    ${item.kind === 'passage' && item.context_md && html`<div class="passage"><${Md} src=${item.context_md} /></div>`}
    ${item.kind !== 'trace' && item.kind !== 'passage' && item.context_md && html`<div class="q-context"><${Md} src=${item.context_md} /></div>`}
    ${!['code', 'debug'].includes(item.kind) && shownCode(item) && html`<${CodeBox} class="q-code" bar=${false} code=${item.code} kind=${shownKind(item.code)} />`}
    <${R} item=${item} value=${value} set=${set} res=${result} locked=${locked} seed=${optSeed} onCode=${setCode} heldOut=${() => fetchHeldOut(item)} />
    ${!embedded && !result && html`<div class="q-actions">
      ${!judged && html`<div class="conf" role="group" aria-label="confidence"><span>How sure?</span>${[['sure', 'Sure'], ['think', 'Think so'], ['guess', 'Guessing']].map(([k, l]) => html`<${Chip} on=${conf === k} onClick=${() => setConf(conf === k ? null : k)}>${l}</${Chip}>`)}</div>`}
      <span class="grow"></span>
      ${hints < 2 && item.hints && html`<${Button} variant="ghost" size="sm" onClick=${() => setHints(hints + 1)} title="Hints are logged; they mark the attempt assisted">${hints ? 'Stronger hint' : 'Hint'}</${Button}>`}
      <${Button} variant="primary" size="sm" disabled=${!ready} onClick=${submit}>${judged ? 'Submit for judging' : 'Check'}</${Button}></div>`}
    ${!embedded && hints > 0 && !result && html`<div class="hint">${item.hints.slice(0, hints).map((h) => html`<div><${Icon} name="spark" /> <${Md} src=${h} inline /></div>`)}</div>`}
    ${!embedded && result && html`<div class=${cx('verdict', verdict)}>
      <b>${judged ? 'Judged (mock): never counts toward proof' : result.correct ? 'Correct' : result.partial != null ? `Not quite: ${Math.round(result.partial * 100)}% right` : 'Not quite'}</b>
      ${result.commonWrong && html`<${Md} src=${result.commonWrong.why_md} />`}
      <div class="verdict-actions">${item.solution_md && html`<${Button} variant="ghost" size="sm" onClick=${() => setSol(!sol)}>${sol ? 'Hide' : 'Show'} worked solution</${Button}>`}</div>
      ${sol && html`<div class="solution"><${Md} src=${item.solution_md} /></div>`}</div>`}
  </div>`;
}

const RENDERER_BY_KIND = { single: 'choice', multi: 'choice', assert_reason: 'choice', pattern_id: 'choice', case: 'choice', numeric: 'value', predict_output: 'value', complexity: 'value', estimate: 'value', order: 'order', match: 'match', trace: 'grid', passage: 'parts', code: 'code', debug: 'code', design: 'text', explain: 'text' };
const KINDS_FALLBACK = Object.fromEntries(Object.entries(RENDERER_BY_KIND).map(([k, renderer]) => [k, { renderer }]));
