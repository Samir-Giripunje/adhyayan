import { html, useState, useEffect, Md, cx, Icon, fmt } from '../lib.js';
import { noteFor } from '../core/items.js';
import { grade, initialOrder } from '../core/grade.js';
import { emit, useStore } from '../store.js';
import { Button, IconButton, Chip, Input, Textarea, EmptyState } from './kit.js';
import { cheerDiya } from './tutor.js';
import { CodeBox, shownKind } from './code.js';
import { inlineHtml } from '../core/codehtml.js';

const DIFF = ['', 'Recall', 'Apply', 'Analyse', 'Challenge'];
export function Diff({ n }) {
  return html`<span class="diff" title=${`Difficulty: ${DIFF[n]}`}>${[1, 2, 3, 4].map((i) => html`<i class=${i <= n ? 'on' : ''}></i>`)}</span>`;
}

export function Question({ q, ctx = 'lesson', topic, layer, mode = 'instant', value, onChange, graded, compact, extra, onResult }) {
  const { derived } = useStore();
  const prior = mode === 'instant' ? derived?.q[q.id] : null;
  const [choice, setChoiceLocal] = useState(() => (mode === 'sheet' ? value : prior?.lastChoice ?? (q.kind === 'multi' ? [] : q.kind === 'order' ? initialOrder(q) : '')));
  const [result, setResult] = useState(() => (prior && mode === 'instant' ? grade(q, prior.lastChoice) : null));
  const [confidence, setConfidence] = useState(null);
  const [showSol, setShowSol] = useState(false);
  const [hint, setHint] = useState(false);
  // fresh: answered just now (not a past answer shown again), so the right option's tick draws in and a miss nudges
  const [fresh, setFresh] = useState(false);
  const cur = mode === 'sheet' ? (value ?? (q.kind === 'multi' ? [] : q.kind === 'order' ? initialOrder(q) : '')) : choice;
  const setChoice = (v) => { if (mode === 'sheet') onChange?.(v); else setChoiceLocal(v); };
  const res = mode === 'sheet' ? (graded ? grade(q, cur) || { correct: false, label: '(blank)' } : null) : result;
  const locked = !!res;
  useEffect(() => { if (mode === 'sheet' && q.kind === 'order' && value == null) onChange?.(initialOrder(q)); }, []);

  const submit = () => {
    const r = grade(q, cur);
    if (!r) return;
    setResult(r);
    setFresh(true);
    if (r.correct && ctx === 'lesson') cheerDiya();
    emit('answer', { qid: q.id, kind: q.kind, ctx, correct: r.correct, choice: cur, confidence, kcs: q.kcs, misconception: r.misconception, topic, layer, difficulty: q.difficulty, hinted: hint, choiceLabel: r.label });
    onResult?.(r);
  };
  const retry = () => { setFresh(false); setResult(null); setShowSol(false); setConfidence(null); if (q.kind === 'order') setChoiceLocal(initialOrder(q)); else setChoiceLocal(q.kind === 'multi' ? [] : ''); };

  const isPredict = ctx === 'predict';
  return html`<div class=${cx('q', `q-${q.kind}`, compact && 'compact', res && (res.correct ? 'is-right' : isPredict ? 'is-predicted' : 'is-wrong'), fresh && res && 'is-fresh')} data-qid=${q.id}>
    <div class="q-head">
      <span class="q-kind">${isPredict ? html`<${Icon} name="eye" /> Guess first (optional)` : ctx === 'bridge' ? html`<${Icon} name="check" /> Did that clear it up?` : mode === 'sheet' ? null : html`<${Icon} name="target" /> Check`}</span>
      ${!isPredict && html`<${Diff} n=${q.difficulty} />`}
      ${extra}
    </div>
    <div data-content><${Md} src=${q.prompt_md} class="q-prompt" />
    ${q.code && html`<${CodeBox} class="q-code" bar=${false} code=${q.code} kind=${shownKind(q.code)} />`}</div>
    ${q.kind === 'mcq' || q.kind === 'multi' ? html`<div class="opts" role=${q.kind === 'mcq' ? 'radiogroup' : 'group'}>
      ${q.options.map((o) => {
        const chosen = q.kind === 'mcq' ? cur === o.id : (cur || []).includes(o.id);
        const st = res ? (o.correct ? 'right' : chosen ? 'wrong' : '') : chosen ? 'chosen' : '';
        const showWhy = res && (chosen || o.correct || isPredict || graded);
        return html`<div class=${cx('opt', st, chosen && 'picked')}>
          <button class="opt-btn" disabled=${locked} aria-pressed=${chosen} onClick=${() => setChoice(q.kind === 'mcq' ? o.id : chosen ? cur.filter((x) => x !== o.id) : [...(cur || []), o.id])}>
            <span class="opt-mark">${res && o.correct ? html`<${Tick} /><span class="sr-only">${q.kind === 'mcq' ? o.id.toUpperCase() : ''} right answer</span>` : q.kind === 'mcq' ? o.id.toUpperCase() : html`<${Icon} name=${chosen ? 'check' : 'dot'} size=${12} />`}</span><${Md} src=${o.md} inline />
          </button>
          ${showWhy && html`<div class="opt-why"><${Md} src=${noteFor(o.why_md, chosen, res.correct)} /></div>`}
        </div>`;
      })}
    </div>` : null}
    ${q.kind === 'numeric' && html`<div class="num-row">
      <${Input} class="num-in" inputmode="decimal" placeholder="your answer" value=${cur} disabled=${locked} onInput=${(e) => setChoice(e.target.value)} onKeyDown=${(e) => e.key === 'Enter' && mode === 'instant' && submit()} aria-label="numeric answer" />
      ${q.answer.unit && html`<span class="unit">${q.answer.unit}</span>`}
      ${res && html`<span class="num-key">answer: <b>${q.answer.value}</b>${q.answer.unit ? ` ${q.answer.unit}` : ''} (±${q.answer.tolerance})</span>`}
    </div>`}
    ${q.kind === 'order' && html`<ol class="order-list">${(cur || []).map((id, i) => { const o = q.options.find((x) => x.id === id); const ok = res && q.answer.sequence[i] === id; return html`<li class=${cx(res && (ok ? 'right' : 'wrong'))}>
      <span class="ord-n">${i + 1}</span><${Md} src=${o.md} inline />
      ${!locked && html`<span class="ord-btns"><${IconButton} icon="up" label="move up" disabled=${i === 0} onClick=${() => { const a = cur.slice(); [a[i - 1], a[i]] = [a[i], a[i - 1]]; setChoice(a); }} /><${IconButton} icon="down" label="move down" disabled=${i === cur.length - 1} onClick=${() => { const a = cur.slice(); [a[i + 1], a[i]] = [a[i], a[i + 1]]; setChoice(a); }} /></span>`}
      ${res && html`<div class="opt-why"><${Md} src=${o.why_md} /></div>`}
    </li>`; })}</ol>`}
    ${q.kind === 'short' && html`<${Textarea} class="short-in" rows="4" disabled=${locked} aria-label="Your answer" placeholder="Answer in your own words…" value=${cur} onInput=${(e) => setChoice(e.target.value)} />`}

    ${!res && mode === 'instant' && html`<div class="q-actions">
      ${!isPredict && ctx !== 'bridge' && html`<div class="conf" role="group" aria-label="confidence">
        <span>How sure?</span>${[['sure', 'Sure'], ['think', 'Think so'], ['guess', 'Guessing']].map(([k, l]) => html`<${Chip} on=${confidence === k} onClick=${() => setConfidence(confidence === k ? null : k)}>${l}</${Chip}>`)}
      </div>`}
      <span class="grow"></span>
      ${q.hint_md && !hint && html`<${Button} variant="ghost" size="sm" onClick=${() => setHint(true)}>Hint</${Button}>`}
      <${Button} size="sm" disabled=${grade(q, cur) == null} onClick=${submit}>${isPredict ? 'Check my guess' : 'Check'}</${Button}>
    </div>`}
    ${hint && !res && html`<div class="hint"><${Icon} name="spark" /> <${Md} src=${q.hint_md} inline /></div>`}

    ${res && html`<div class=${cx('verdict', res.correct ? 'ok' : isPredict ? 'neutral' : 'bad')}>
      <b>${isPredict ? (res.correct ? 'Good instinct.' : 'Interesting guess. Keep it in mind as you read.') : res.correct ? (prior && prior.attempts > 1 ? 'Correct (retry, no XP)' : 'Correct') : 'Not quite'}</b>
      ${res.commonWrong && html`<${Md} src=${res.commonWrong.why_md} />`}
      ${!res.correct && !res.commonWrong && q.answer?.wrong_md && html`<${Md} src=${q.answer.wrong_md} />`}
      ${res.rubric && html`<ul class="rubric">${res.rubric.results.map((r) => html`<li class=${r.covered ? 'ok' : 'miss'}><${Icon} name=${r.covered ? 'check' : 'x'} size=${13} /> ${r.point}${r.quote && html` <q>${r.quote}</q>`}</li>`)}</ul>`}
      <div class="verdict-actions">
        ${q.solution_md && html`<${Button} variant="ghost" size="sm" onClick=${() => setShowSol(!showSol)}>${showSol ? 'Hide' : 'Show'} worked solution</${Button}>`}
        ${mode === 'instant' && !res.correct && !isPredict && html`<${Button} size="sm" onClick=${retry}>Try again</${Button}>`}
        ${mode === 'instant' && res.correct && ctx === 'lesson' && html`<${Button} variant="ghost" size="sm" onClick=${retry}>Re-attempt</${Button}>`}
      </div>
      ${showSol && html`<div class="solution"><${Md} src=${q.solution_md} /></div>`}
    </div>`}
  </div>`;
}

export function Ring({ frac = 0, size = 38, stroke = 4, color = 'var(--accent)', children, track = 'var(--line)' }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return html`<span class="ring" style=${`width:${size}px;height:${size}px`}>
    <svg width=${size} height=${size} viewBox="0 0 ${size} ${size}"><circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" stroke=${track} stroke-width=${stroke} />
    <circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" stroke=${color} stroke-width=${stroke} stroke-linecap="round" stroke-dasharray=${`${c * Math.max(0, Math.min(1, frac))} ${c}`} transform=${`rotate(-90 ${size / 2} ${size / 2})`} /></svg>
    <span class="ring-in">${children}</span></span>`;
}

export function Bar({ frac, cls }) {
  return html`<span class=${cx('bar', cls)}><i style=${`width:${Math.round(Math.max(0, Math.min(1, frac || 0)) * 100)}%`}></i></span>`;
}

export function Health({ r, label }) {
  const tier = r == null ? 'none' : r >= 0.9 ? 'fresh' : r >= 0.8 ? 'fading' : 'rusty';
  return html`<span class=${`health h-${tier}`} title=${r == null ? 'not studied yet' : `recall ≈ ${Math.round(r * 100)}%`}><i></i>${label ?? (r == null ? 'new' : tier)}</span>`;
}

// The Modal is the kit's Overlay (app/views/kit.js): focus trap, Escape, focus return, scroll lock and motion.
export { Modal } from './kit.js';

// The tick that draws in on the right option (CSS: .tick-draw in components.css).
export const Tick = () => html`<svg class="tick-draw" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>`;

// Nothing here yet: the kit's EmptyState (Diya, a title, the words, an action).
export function Empty({ icon = 'spark', title, children, action }) {
  return html`<${EmptyState} icon=${icon} title=${title} action=${action}>${children}</${EmptyState}>`;
}

export const pct = (x) => `${Math.round((x || 0) * 100)}%`;
export { fmt };

// A check's name is plain text that may hold `code`: shown as code, never with its backticks as characters.
export const ticked = (text) => String(text ?? '').split('`').map((part, i) => {
  if (!(i % 2)) return part;
  const { python, html: painted } = inlineHtml(part);
  return html`<code class=${python ? 'cm-s-read' : null} dangerouslySetInnerHTML=${{ __html: painted }}></code>`;
});
