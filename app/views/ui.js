import { html, useState, useEffect, useMemo, Md, cx, Icon, rng, shuffle, gradeRubric, fmt } from '../lib.js';
import { emit, getDerived, useStore } from '../store.js';

export function grade(q, choice) {
  if (choice == null || choice === '' || (Array.isArray(choice) && !choice.length && q.kind !== 'order')) return null;
  switch (q.kind) {
    case 'mcq': {
      const o = q.options.find((x) => x.id === choice);
      return { correct: !!o?.correct, misconception: o?.misconception, label: o ? stripMd(o.md) : '' };
    }
    case 'multi': {
      const want = new Set(q.options.filter((o) => o.correct).map((o) => o.id));
      const got = new Set(choice);
      const correct = want.size === got.size && [...want].every((x) => got.has(x));
      const wrongPick = q.options.find((o) => got.has(o.id) && !o.correct);
      return { correct, misconception: wrongPick?.misconception, label: [...got].join(',') };
    }
    case 'numeric': {
      const x = parseFloat(String(choice).replace(/,/g, '').replace(/[^0-9eE+\-.]/g, ''));
      if (!Number.isFinite(x)) return null;
      const a = q.answer;
      const correct = Math.abs(x - a.value) <= a.tolerance + 1e-9 * Math.max(1, Math.abs(a.value));
      const cw = !correct && (a.common_wrong || []).find((w) => Math.abs(x - w.value) <= Math.max(a.tolerance, Math.abs(w.value) * 0.01, 0.005));
      return { correct, misconception: cw?.misconception, commonWrong: cw, label: String(x), value: x };
    }
    case 'order': {
      const correct = q.answer.sequence.every((id, i) => choice[i] === id);
      return { correct, label: choice.join('→') };
    }
    case 'short': {
      const r = gradeRubric(String(choice), q.answer.rubric);
      const n = r.results.filter((x) => x.covered).length;
      return { correct: n >= q.answer.pass, rubric: r, label: `${n}/${q.answer.rubric.length} points` };
    }
    default: return null;
  }
}

const stripMd = (m) => (Array.isArray(m) ? m.join(' ') : String(m)).replace(/[*_`]/g, '').slice(0, 120);

function initialOrder(q) {
  const r = rng(q.id);
  let s = shuffle(q.options.map((o) => o.id), r);
  if (s.every((id, i) => id === q.answer.sequence[i])) s = s.slice(1).concat(s[0]);
  return s;
}

const DIFF = ['', 'Recall', 'Apply', 'Analyse', 'Challenge'];
export function Diff({ n }) {
  return html`<span class="diff" title=${DIFF[n]}>${[1, 2, 3, 4].map((i) => html`<i class=${i <= n ? 'on' : ''}></i>`)}<small>${DIFF[n]}</small></span>`;
}

export function Question({ q, ctx = 'lesson', topic, layer, mode = 'instant', value, onChange, graded, compact, extra, onResult }) {
  const { derived } = useStore();
  const prior = mode === 'instant' ? derived?.q[q.id] : null;
  const [choice, setChoiceLocal] = useState(() => (mode === 'sheet' ? value : prior?.lastChoice ?? (q.kind === 'multi' ? [] : q.kind === 'order' ? initialOrder(q) : '')));
  const [result, setResult] = useState(() => (prior && mode === 'instant' ? grade(q, prior.lastChoice) : null));
  const [confidence, setConfidence] = useState(null);
  const [showSol, setShowSol] = useState(false);
  const [hint, setHint] = useState(false);
  const cur = mode === 'sheet' ? (value ?? (q.kind === 'multi' ? [] : q.kind === 'order' ? initialOrder(q) : '')) : choice;
  const setChoice = (v) => { if (mode === 'sheet') onChange?.(v); else setChoiceLocal(v); };
  const res = mode === 'sheet' ? (graded ? grade(q, cur) || { correct: false, label: '(blank)' } : null) : result;
  const locked = !!res;
  useEffect(() => { if (mode === 'sheet' && q.kind === 'order' && value == null) onChange?.(initialOrder(q)); }, []);

  const submit = () => {
    const r = grade(q, cur);
    if (!r) return;
    setResult(r);
    emit('answer', { qid: q.id, kind: q.kind, ctx, correct: r.correct, choice: cur, confidence, kcs: q.kcs, misconception: r.misconception, topic, layer, difficulty: q.difficulty, hinted: hint, choiceLabel: r.label });
    onResult?.(r);
  };
  const retry = () => { setResult(null); setShowSol(false); setConfidence(null); if (q.kind === 'order') setChoiceLocal(initialOrder(q)); else setChoiceLocal(q.kind === 'multi' ? [] : ''); };

  const isPredict = ctx === 'predict';
  return html`<div class=${cx('q', `q-${q.kind}`, compact && 'compact', res && (res.correct ? 'is-right' : isPredict ? 'is-predicted' : 'is-wrong'))} data-qid=${q.id}>
    <div class="q-head">
      <span class="q-kind">${isPredict ? html`<${Icon} name="eye" /> Predict first` : ctx === 'bridge' ? html`<${Icon} name="bridge" /> Does the bridge hold?` : mode === 'sheet' ? null : html`<${Icon} name="target" /> Check`}</span>
      ${!isPredict && html`<${Diff} n=${q.difficulty} />`}
      ${extra}
    </div>
    <${Md} src=${q.prompt_md} class="q-prompt" />
    ${q.code && html`<pre class="q-code"><code>${q.code}</code></pre>`}
    ${q.kind === 'mcq' || q.kind === 'multi' ? html`<div class="opts" role=${q.kind === 'mcq' ? 'radiogroup' : 'group'}>
      ${q.options.map((o) => {
        const chosen = q.kind === 'mcq' ? cur === o.id : (cur || []).includes(o.id);
        const st = res ? (o.correct ? 'right' : chosen ? 'wrong' : '') : chosen ? 'chosen' : '';
        const showWhy = res && (chosen || o.correct || isPredict || graded);
        return html`<div class=${cx('opt', st, chosen && 'picked')}>
          <button class="opt-btn" disabled=${locked} aria-pressed=${chosen} onClick=${() => setChoice(q.kind === 'mcq' ? o.id : chosen ? cur.filter((x) => x !== o.id) : [...(cur || []), o.id])}>
            <span class="opt-mark">${q.kind === 'mcq' ? o.id.toUpperCase() : html`<${Icon} name=${chosen ? 'check' : 'dot'} size=${12} />`}</span><${Md} src=${o.md} inline />
          </button>
          ${showWhy && html`<div class="opt-why"><${Md} src=${o.why_md} /></div>`}
        </div>`;
      })}
    </div>` : null}
    ${q.kind === 'numeric' && html`<div class="num-row">
      <input class="num-in" inputmode="decimal" placeholder="your answer" value=${cur} disabled=${locked} onInput=${(e) => setChoice(e.target.value)} onKeyDown=${(e) => e.key === 'Enter' && mode === 'instant' && submit()} aria-label="numeric answer" />
      ${q.answer.unit && html`<span class="unit">${q.answer.unit}</span>`}
      ${res && html`<span class="num-key">answer: <b>${q.answer.value}</b>${q.answer.unit ? ` ${q.answer.unit}` : ''} (±${q.answer.tolerance})</span>`}
    </div>`}
    ${q.kind === 'order' && html`<ol class="order-list">${(cur || []).map((id, i) => { const o = q.options.find((x) => x.id === id); const ok = res && q.answer.sequence[i] === id; return html`<li class=${cx(res && (ok ? 'right' : 'wrong'))}>
      <span class="ord-n">${i + 1}</span><${Md} src=${o.md} inline />
      ${!locked && html`<span class="ord-btns"><button class="icon-btn" aria-label="move up" disabled=${i === 0} onClick=${() => { const a = cur.slice(); [a[i - 1], a[i]] = [a[i], a[i - 1]]; setChoice(a); }}>↑</button><button class="icon-btn" aria-label="move down" disabled=${i === cur.length - 1} onClick=${() => { const a = cur.slice(); [a[i + 1], a[i]] = [a[i], a[i + 1]]; setChoice(a); }}>↓</button></span>`}
      ${res && html`<div class="opt-why"><${Md} src=${o.why_md} /></div>`}
    </li>`; })}</ol>`}
    ${q.kind === 'short' && html`<textarea class="short-in" rows="4" disabled=${locked} placeholder="Answer in your own words…" value=${cur} onInput=${(e) => setChoice(e.target.value)}></textarea>`}

    ${!res && mode === 'instant' && html`<div class="q-actions">
      ${!isPredict && ctx !== 'bridge' && html`<div class="conf" role="radiogroup" aria-label="confidence">
        <span>How sure?</span>${[['sure', 'Sure'], ['think', 'Think so'], ['guess', 'Guessing']].map(([k, l]) => html`<button class=${cx('chip', confidence === k && 'on')} onClick=${() => setConfidence(confidence === k ? null : k)}>${l}</button>`)}
      </div>`}
      <span class="grow"></span>
      ${q.hint_md && !hint && html`<button class="btn ghost sm" onClick=${() => setHint(true)}>Hint</button>`}
      <button class="btn primary sm" disabled=${grade(q, cur) == null} onClick=${submit}>${isPredict ? 'Lock in prediction' : 'Check'}</button>
    </div>`}
    ${hint && !res && html`<div class="hint"><${Icon} name="spark" /> <${Md} src=${q.hint_md} inline /></div>`}

    ${res && html`<div class=${cx('verdict', res.correct ? 'ok' : isPredict ? 'neutral' : 'bad')}>
      <b>${isPredict ? (res.correct ? 'Good instinct.' : 'Interesting guess. Keep it in mind as you read.') : res.correct ? (prior && prior.attempts > 1 ? 'Correct (retry, no XP)' : 'Correct') : 'Not quite'}</b>
      ${res.commonWrong && html`<${Md} src=${res.commonWrong.why_md} />`}
      ${!res.correct && !res.commonWrong && q.answer?.wrong_md && html`<${Md} src=${q.answer.wrong_md} />`}
      ${res.rubric && html`<ul class="rubric">${res.rubric.results.map((r) => html`<li class=${r.covered ? 'ok' : 'miss'}><${Icon} name=${r.covered ? 'check' : 'x'} size=${13} /> ${r.point}${r.quote && html` <q>${r.quote}</q>`}</li>`)}</ul>`}
      <div class="verdict-actions">
        ${q.solution_md && html`<button class="btn ghost sm" onClick=${() => setShowSol(!showSol)}>${showSol ? 'Hide' : 'Show'} worked solution</button>`}
        ${mode === 'instant' && !res.correct && !isPredict && html`<button class="btn sm" onClick=${retry}>Try again</button>`}
        ${mode === 'instant' && res.correct && ctx === 'lesson' && html`<button class="btn ghost sm" onClick=${retry}>Re-attempt</button>`}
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

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return html`<div class="modal-back" onClick=${(e) => e.target === e.currentTarget && onClose()}>
    <div class=${cx('modal', wide && 'wide')} role="dialog" aria-modal="true" aria-label=${title}>
      <div class="modal-head"><h3>${title}</h3><button class="icon-btn" aria-label="close" onClick=${onClose}><${Icon} name="close" /></button></div>
      <div class="modal-body">${children}</div>
    </div>
  </div>`;
}

export function Empty({ icon = 'spark', title, children }) {
  return html`<div class="empty"><${Icon} name=${icon} size=${28} /><h4>${title}</h4><div>${children}</div></div>`;
}

export const pct = (x) => `${Math.round((x || 0) * 100)}%`;
export { fmt };
