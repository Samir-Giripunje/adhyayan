// Turns: the small things a learner does inside a lesson (pick, number on a slider or typed, order, sort, fill, output,
// and in a screen lesson an open answer: app/views/open.js), the guess that opens it and the points that close it. Nothing here is scored or recorded as an answer: app/core/turn.js grades a
// turn only to say "Right." or to show the answer. A wrong check gets the reason and another go; after two, "Show me".
// Styles: app/css/flow.css. Every form is in the style guide (#/dev/kit?dev=1, "Lesson flow").
import { html, useState, useEffect, useRef, Md, mdToHtml, cx, Icon } from '../lib.js';
import { optionVerdict } from '../core/items.js';
import { gradeTurn, recased, answerOfTurn, initialTurn, snap, normOutput, normText, isTyped, fmtAmount, moveItem, orderMoved, ORDER_HINT } from '../core/turn.js';
import { OpenTurn, cleanOpen } from './open.js';
import { Button, IconButton, Segmented, Select, Input, Textarea } from './kit.js';
import { CodeBlock, CodeBox } from './code.js';
import { pyTokens } from '../core/codehtml.js';
import { Tick } from './ui.js';

const S = (b) => b?.spec || {};
const decs = (x) => (String(x ?? '').split('.')[1] || '').length;
export const fmtNum = (s, v) => (Number.isFinite(+v) ? (+v).toFixed(Math.max(decs(s.step), decs(s.min))) : '');
const unitGap = (u) => (!u ? '' : /^[%°]/.test(u) ? u : ` ${u}`);
export const withUnit = (s, v) => `${fmtNum(s, v)}${unitGap(s.unit)}`;
// Markdown as words for a screen reader: code keeps every character (underscores too), emphasis marks go.
const plain = (md) => String(md ?? '').split(/(`[^`]*`)/).map((x) => (x.startsWith('`') && x.endsWith('`') && x.length > 1 ? x.slice(1, -1) : x.replace(/\*/g, '').replace(/(?<![\w])_+(?=\S)|(?<=\S)_+(?![\w])/g, ''))).join('');

// One state per turn, saved with the learner's place: v (the value), s (idle · wrong · right · shown), n (wrong checks).
export const freshTurn = (block) => ({ v: initialTurn(block), s: 'idle', n: 0 });
export const attempted = (rec) => !!rec && (rec.s !== 'idle' || rec.n > 0);

// ── saved state against changed content ─────────────────────────────────────────────────────────────────────────────
// A saved answer comes back only onto the same question: the page keeps a short signature of the content beside each
// saved state (hashOf), and a value of the wrong shape for the question as it is now never reaches a form.
export function hashOf(x) {
  const str = JSON.stringify(x ?? null);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
export const turnSig = (block) => hashOf({ form: block?.form, spec: block?.spec ?? null });
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const isStr = (x) => typeof x === 'string';
export function validTurnValue(block, v) {
  const s = S(block);
  switch (block?.form) {
    case 'pick': {
      const ids = new Set((s.options || []).map((o) => o.id));
      return s.multi ? Array.isArray(v) && v.every((x) => ids.has(x)) && new Set(v).size === v.length : v === '' || (isStr(v) && ids.has(v));
    }
    case 'number': return s.typed === true ? isStr(v) && v.length <= 80 : typeof v === 'number' && Number.isFinite(v) && v >= s.min && v <= s.max;
    case 'open': return isObj(v) && isStr(v.text) && (v.again == null || isStr(v.again)) && (v.ticks == null || (isObj(v.ticks) && Object.values(v.ticks).every((x) => typeof x === 'boolean')));
    case 'order': {
      const ids = (s.items || []).map((x) => x.id);
      return Array.isArray(v) && v.length === ids.length && new Set(v).size === v.length && ids.every((id) => v.includes(id));
    }
    case 'sort': {
      const items = new Set((s.items || []).map((x) => x.id));
      const buckets = new Set((s.buckets || []).map((b) => b.id));
      return isObj(v) && Object.keys(v).every((k) => items.has(k) && buckets.has(v[k]));
    }
    case 'fill': return isObj(v) && Object.keys(v).every((k) => {
      const b = (s.blanks || []).find((x) => String(x.id) === k);
      return !!b && isStr(v[k]) && (!b.options || v[k] === '' || b.options.map(String).includes(v[k]));
    });
    case 'output': return isStr(v) && (!s.options || v === '' || s.options.includes(v));
    default: return false;
  }
}
// A saved turn as it can be shown now, or null (then the turn starts fresh).
export function cleanTurn(block, rec) {
  if (block?.form === 'open') return cleanOpen(block, rec, validTurnValue(block, rec?.v));
  if (!isObj(rec) || !['idle', 'wrong', 'right', 'shown'].includes(rec.s)) return null;
  const n = Number.isInteger(rec.n) && rec.n >= 0 ? rec.n : 0;
  if (rec.s === 'shown') return { v: answerOfTurn(block), s: 'shown', n };
  if (!validTurnValue(block, rec.v)) return null;
  const g = gradeTurn(block, rec.v);
  if (rec.s === 'right' && !g.correct) { const v = recased(block, rec.v); return v ? { v, s: 'right', n } : null; }
  if (rec.s === 'wrong' && !g.complete) return null;
  return { v: rec.v, s: rec.s, n };
}
export function cleanGuess(block, rec) {
  if (!isObj(rec) || !['idle', 'locked', 'skipped'].includes(rec.s)) return null;
  const ok = validTurnValue(block, rec.v);
  if (rec.s === 'skipped') return { v: ok ? rec.v : initialTurn(block), s: 'skipped' };
  if (!ok || (rec.s === 'locked' && !gradeTurn(block, rec.v).complete)) return null;
  return { v: rec.v, s: rec.s };
}

// Text inside a choice (a button, a row that moves, a sort item): formatting only. Links and glossary terms become
// plain text, so there is never a control inside a control.
const plainCache = new Map();
function choiceHtml(src) {
  const key = String(src ?? '');
  if (plainCache.has(key)) return plainCache.get(key);
  const t = document.createElement('template');
  t.innerHTML = mdToHtml(key, true);
  for (const el of t.content.querySelectorAll('a, button, input, select, textarea, label, details, summary, [tabindex], [href]')) {
    const span = document.createElement('span');
    if (el.classList.contains('term')) span.className = 'term-text';
    span.append(...el.childNodes);
    el.replaceWith(span);
  }
  const out = t.innerHTML;
  plainCache.set(key, out);
  return out;
}
export const ChoiceMd = ({ src }) => html`<span class="md-inline fl-choice-md" dangerouslySetInnerHTML=${{ __html: choiceHtml(src) }}></span>`;

// "Try again" keeps what was right and clears what was not.
function keepRight(block, v, marks) {
  const s = S(block);
  switch (block.form) {
    case 'pick': return s.multi ? (v || []).filter((id) => marks[id] !== false) : '';
    case 'sort': case 'fill': return Object.fromEntries(Object.entries(v || {}).filter(([k]) => marks[k] === true));
    case 'output': return s.options ? '' : v;
    default: return v;
  }
}

// A tick or a cross, always with a word.
export const Mark = ({ ok, yes = 'Right', no = 'Not this one' }) => html`<span class=${cx('fl-mark', ok ? 'ok' : 'no')}><${Icon} name=${ok ? 'check' : 'x'} size=${13} /><span>${ok ? yes : no}</span></span>`;

// What a wrong check says, in words, without giving the answer away.
function wrongLine(block, v, g) {
  const s = S(block);
  const marks = Object.values(g.marks);
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  switch (block.form) {
    case 'pick': {
      if (!s.multi) return 'That is not the one. Have another look.';
      const right = (s.options || []).filter((o) => o.correct === true);
      const found = right.filter((o) => (v || []).includes(o.id)).length;
      const extra = (v || []).filter((id) => !right.some((o) => o.id === id)).length;
      return `You picked ${found} of the ${right.length} right ${right.length === 1 ? 'one' : 'ones'}${extra ? `. ${extra === 1 ? 'One of your picks does' : `${extra} of your picks do`} not belong` : ''}.`;
    }
    case 'number':
      if (s.typed === true) return g.wrong ? 'Not quite.' : `Not quite: ${fmtAmount(g.value)}${unitGap(s.unit)} is ${g.value < s.answer ? 'too low' : 'too high'}.`;
      return `The answer is ${+v < s.answer ? 'higher' : 'lower'} than ${withUnit(s, v)}.`;
    case 'order': return `${marks.filter(Boolean).length} of ${marks.length} are in the right place.`;
    case 'sort': return `${marks.filter(Boolean).length} of ${marks.length} are in the right group.`;
    case 'fill': return marks.length > 1 ? `${marks.filter(Boolean).length} of ${marks.length} blanks are right.` : 'That does not fit. Have another look.';
    case 'output': return 'It prints something else. Have another look.';
    default: return '';
  }
}

// ── the forms ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Each gets the value, set (null while locked), view (null · 'marks' after a wrong check · 'solved' once right or shown)
// and the grade's marks.
function PickList({ block, v, set, view, marks }) {
  const s = S(block);
  const toggle = (id) => set(s.multi ? ((v || []).includes(id) ? v.filter((x) => x !== id) : [...(v || []), id]) : id);
  return html`<div class="opts fl-opts" role="group" aria-label="Choices">${(s.options || []).map((o, i) => {
    const chosen = s.multi ? (v || []).includes(o.id) : v === o.id;
    const st = view === 'solved' ? (chosen ? 'right' : '') : view === 'marks' ? (chosen ? (marks[o.id] ? 'right' : 'wrong') : '') : chosen ? 'chosen' : '';
    return html`<div class=${cx('opt', st, chosen && 'picked')} key=${o.id}>
      <button type="button" class="opt-btn" disabled=${!set} aria-pressed=${String(chosen)} data-option=${o.id} onClick=${() => set && toggle(o.id)}>
        <span class="opt-mark" aria-hidden="true">${st === 'right' ? html`<${Tick} />` : st === 'wrong' ? html`<${Icon} name="x" size=${14} />` : s.multi ? (chosen ? html`<${Icon} name="check" size=${12} />` : '') : String.fromCharCode(65 + i)}</span>
        <${ChoiceMd} src=${o.md} />
        ${view === 'marks' && st && html`<${Mark} ok=${st === 'right'} />`}
      </button>
      ${view === 'marks' && st === 'wrong' && o.why_md && html`<div class="opt-why"><${Md} src=${o.why_md} /></div>`}
      ${view === 'solved' && s.multi && o.why_md && html`<div class="opt-why" data-testid="opt-why"><b class="opt-verdict">${o.correct === true ? 'One of them' : 'Not one of them'}.</b><${Md} src=${o.why_md} /></div>`}
    </div>`;
  })}</div>`;
}

// Chips sit in equal columns, never leaving one alone on a last row: 10 short chips are one row of 10 on a desktop and
// two rows of 5 on a phone. Longer labels get fewer columns.
export function chipCols(n, max) {
  for (let rows = Math.ceil(n / max); rows <= n; rows++) {
    const cols = Math.ceil(n / rows);
    if (cols <= max && (n % cols !== 1 || cols === 1)) return cols;
  }
  return 1;
}
function chipGrid(opts) {
  const len = Math.max(1, ...opts.map((o) => plain(o.md).length));
  const wide = len <= 3 ? 10 : len <= 8 ? 5 : len <= 14 ? 4 : 3;
  const phone = len <= 3 ? 5 : len <= 8 ? 3 : 2;
  return `--cols:${chipCols(opts.length, wide)};--cols-phone:${chipCols(opts.length, phone)}`;
}
function PickChips({ block, v, set, view, marks }) {
  const s = S(block);
  const picked = Array.isArray(v) ? v : v ? [v] : [];
  const toggle = (id) => set(s.multi ? (picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]) : id);
  return html`<div class="fl-chips" role="group" aria-label="Choices" style=${chipGrid(s.options || [])}>${(s.options || []).map((o) => {
    const chosen = picked.includes(o.id);
    const st = view === 'solved' ? (chosen ? 'right' : '') : view === 'marks' ? (chosen ? (marks[o.id] ? 'right' : 'wrong') : '') : '';
    return html`<button type="button" key=${o.id} class=${cx('fl-chip', chosen && 'on', st)} aria-pressed=${String(chosen)} disabled=${!set} data-option=${o.id} onClick=${() => set && toggle(o.id)}>
      <${ChoiceMd} src=${o.md} />
      ${st && html`<span class="fl-chip-mark" aria-hidden="true"><${Icon} name=${st === 'right' ? 'check' : 'x'} size=${12} /></span><span class="sr-only">${st === 'right' ? ', right' : ', not one of them'}</span>`}
    </button>`;
  })}</div>`;
}

const pct = (s, x) => `${((x - s.min) / (s.max - s.min)) * 100}%`;
// A number line with "you" above it and the answer below it.
export function NumberLine({ s, you, answer }) {
  return html`<div class="fl-line" role="img" aria-label=${`${you != null ? `You: ${withUnit(s, you)}. ` : ''}${answer != null ? `The answer: ${withUnit(s, answer)}.` : ''}`}>
    <div class="fl-line-track"></div>
    ${you != null && html`<i class="fl-dot you" style=${`--at:${pct(s, you)}`}></i><span class="fl-pin you" style=${`--at:${pct(s, you)}`}><b>You</b> ${withUnit(s, you)}</span>`}
    ${answer != null && html`<i class="fl-dot ans" style=${`--at:${pct(s, answer)}`}></i><span class="fl-pin ans" style=${`--at:${pct(s, answer)}`}><b>Answer</b> ${withUnit(s, answer)}</span>`}
    <span class="fl-line-end lo">${withUnit(s, s.min)}</span><span class="fl-line-end hi">${withUnit(s, s.max)}</span>
  </div>`;
}

// A typed number: a box, the unit after it. 20,000, 20000, 2e4 and 20k all read as 20000 (app/core/turn.js parseAmount).
// Enter checks. Text that cannot be read as one number says so instead of being marked wrong.
function TypedForm({ block, v, set, view, label, onEnter }) {
  const s = S(block);
  const g = gradeTurn(block, v);
  const st = view === 'solved' ? 'right' : view === 'marks' ? 'wrong' : '';
  return html`<div class="fl-typed">
    <label class="fl-typed-row"><span class="sr-only">${label || 'Your answer'}</span>
      <${Input} class=${cx('fl-typed-in', st)} inputmode="decimal" autocomplete="off" spellcheck="false" data-testid="typed-number" value=${v ?? ''} disabled=${!set} placeholder="Type a number"
        aria-invalid=${g.unreadable ? 'true' : undefined} onInput=${(e) => set && set(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } }} />
      ${s.unit && html`<span class="fl-typed-unit">${s.unit}</span>`}
      ${view === 'marks' && html`<${Mark} ok=${false} no="Not this" />`}</label>
    ${set && g.unreadable && html`<p class="small fl-typed-help" data-testid="typed-unreadable">That doesn't read as one number. Try 20000, 20,000, 2e4 or 20k.</p>`}
  </div>`;
}

function NumberForm({ block, v, set, view, label }) {
  const s = S(block);
  const val = Number.isFinite(+v) ? +v : initialTurn(block);
  return html`<div class="fl-num">
    <output class="fl-readout" aria-hidden="true">${fmtNum(s, val)}${s.unit && html`<small>${s.unit}</small>`}</output>
    ${view === 'solved' ? html`<${NumberLine} s=${s} you=${val} answer=${s.answer} />` : html`
      <input type="range" class="fl-range" min=${s.min} max=${s.max} step=${s.step} value=${val} disabled=${!set} aria-label=${label || 'Your answer'} aria-valuetext=${withUnit(s, val)}
        onInput=${(e) => set && set(snap(s, +e.target.value))} />
      <div class="fl-range-ends" aria-hidden="true"><span>${withUnit(s, s.min)}</span><span>${withUnit(s, s.max)}</span></div>
      ${view === 'marks' && html`<${NumberLine} s=${s} you=${val} />`}`}
  </div>`;
}

function OrderForm({ block, v, set, view, marks }) {
  const s = S(block);
  const list = Array.isArray(v) && v.length ? v : initialTurn(block);
  const ref = useRef();
  const refocus = useRef(null);
  // slot numbers show only once the learner has moved something (a saved, already-moved answer counts), and always when the
  // answer is marked or solved: numbers on the starting order read as "the order given"
  const [touched, setTouched] = useState(() => orderMoved(block, list));
  const [drag, setDrag] = useState(null); // { id, over }: the item being dragged and the item it is over
  useEffect(() => {
    const f = refocus.current;
    if (!f) return;
    refocus.current = null;
    const row = ref.current?.querySelector(`[data-item="${CSS.escape(f.id)}"]`);
    const btn = row?.querySelector(`[data-move="${f.dir}"]:not(:disabled)`) || row?.querySelector('[data-move]:not(:disabled)');
    btn?.focus();
  });
  const put = (i, to, dir) => { if (!set) return; refocus.current = dir ? { id: list[i], dir } : null; setTouched(true); set(moveItem(list, i, to)); };
  const md = (id) => (s.items || []).find((x) => x.id === id)?.md;
  const showN = view === 'solved' || view === 'marks' || touched;
  const endDrag = () => setDrag(null);
  return html`<div class="fl-order-wrap">
    ${set && html`<p class="ord-hint small muted" data-testid="order-hint">${ORDER_HINT}</p>`}
    <ol class=${cx('order-list', 'fl-order', set && 'is-live')} ref=${ref}>${list.map((id, i) => {
      const st = view === 'solved' ? 'right' : view === 'marks' ? (marks[id] ? 'right' : 'wrong') : '';
      return html`<li key=${id} data-item=${id} class=${cx(st, drag?.id === id && 'dragging', drag && drag.id !== id && drag.over === id && 'drop-here')}
        onDragOver=${set && ((e) => { if (!drag) return; e.preventDefault(); if (drag.over !== id) setDrag({ ...drag, over: id }); })}
        onDrop=${set && ((e) => { e.preventDefault(); if (drag && drag.id !== id) put(list.indexOf(drag.id), i); endDrag(); })}>
        ${set && html`<span class="ord-grip" draggable="true" title="Drag to move" aria-hidden="true" data-testid="order-grip"
          onDragStart=${(e) => { setDrag({ id, over: null }); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); const li = e.currentTarget.closest('li'); if (li && e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(li, 12, 12); }}
          onDragEnd=${endDrag}><${Icon} name="grip" size=${16} /></span>`}
        ${showN && html`<span class="ord-n" aria-hidden="true">${i + 1}</span>`}<span class="fl-order-text"><${ChoiceMd} src=${md(id)} /></span>
        ${view === 'marks' && html`<${Mark} ok=${st === 'right'} yes="In place" no="Not here" />`}
        ${set && html`<span class="ord-btns">
          <${IconButton} icon="up" size=${16} label=${`Move “${plain(md(id))}” up`} data-move="up" disabled=${i === 0} onClick=${() => put(i, i - 1, 'up')} />
          <${IconButton} icon="down" size=${16} label=${`Move “${plain(md(id))}” down`} data-move="down" disabled=${i === list.length - 1} onClick=${() => put(i, i + 1, 'down')} /></span>`}
      </li>`;
    })}</ol></div>`;
}

function SortForm({ block, v, set, view, marks }) {
  const s = S(block);
  const val = v || {};
  const opts = (s.buckets || []).map((b) => ({ value: b.id, label: b.label, disabled: !set }));
  return html`<ul class="fl-sort">${(s.items || []).map((x) => {
    const st = view === 'solved' ? 'right' : view === 'marks' && marks[x.id] != null ? (marks[x.id] ? 'right' : 'wrong') : '';
    return html`<li key=${x.id} class=${cx(st)}>
      <div class="fl-sort-item"><${ChoiceMd} src=${x.md} />${view === 'marks' && st && html`<${Mark} ok=${st === 'right'} yes="Right group" no="Other group" />`}</div>
      <${Segmented} radio class="fl-sort-seg" label=${plain(x.md)} value=${val[x.id] ?? null} options=${opts} onChange=${(b) => set && set({ ...val, [x.id]: b })} />
      ${view === 'marks' && st === 'wrong' && x.why_md && html`<div class="opt-why fl-sort-why"><${Md} src=${x.why_md} /></div>`}
    </li>`;
  })}</ul>`;
}

// The sentence split at its {{n}} slots: text, then a slot id, then text…
const pieces = (text) => String(text ?? '').split(/\{\{(\d+)\}\}/);
function MdBit({ src }) {
  const lead = /^\s/.test(src) ? ' ' : '';
  const tail = /\s$/.test(src) && src.trim() ? ' ' : '';
  return src.trim() ? html`${lead}<${Md} src=${src.trim()} inline />${tail}` : src;
}
function FillForm({ block, v, set, view, marks }) {
  const s = S(block);
  const val = v || {};
  const blank = (k) => (s.blanks || []).find((b) => String(b.id) === k) || {};
  const many = (s.blanks || []).length > 1;
  const slot = (k) => {
    const b = blank(k);
    const st = view === 'solved' ? 'right' : view === 'marks' && marks[k] != null ? (marks[k] ? 'right' : 'wrong') : '';
    const name = many ? `Blank ${k}` : 'The blank';
    const ctl = b.options
      ? html`<${Select} class="fl-sel" wrapClass=${cx('fl-slot', st)} aria-label=${name} placeholder="Choose" value=${val[k] ?? ''} disabled=${!set} options=${b.options.map((o) => [o, o])} onChange=${(e) => set && set({ ...val, [k]: e.target.value })} />`
      : html`<${Input} class=${cx('fl-blank', st, s.code && 'mono')} aria-label=${name} value=${val[k] ?? ''} disabled=${!set} size=${Math.max(14, String(val[k] ?? '').length + 2)} autocomplete="off" spellcheck="false" onInput=${(e) => set && set({ ...val, [k]: e.target.value })} />`;
    return html`<span class="fl-slot-wrap">${ctl}${view === 'marks' && st && html`<${Mark} ok=${st === 'right'} yes="Right" no="Not this" />`}</span>`;
  };
  // A line break in the template is a new line (item 7): the code form keeps it in its <pre>; the prose form breaks the
  // text around it with <br>, since inline Markdown would join the lines ("POST /orders HTTP/1.1" above "Host: …").
  const prose = (p) => p.split(/\r?\n/).flatMap((line, j) => (j ? [html`<br class="fl-br" />`, html`<${MdBit} src=${line} />`] : [html`<${MdBit} src=${line} />`]));
  // A program with blanks is coloured as the whole program, with each blank standing for a name.
  const painted = () => {
    const bits = pieces(s.text);
    const marked = bits.map((p, i) => (i % 2 ? `__blank${(i - 1) / 2}__` : p)).join('');
    return pyTokens(marked).flatMap(([t, style]) => String(t).split(/(__blank\d+__)/).map((x, j) => (j % 2 ? slot(bits[2 * Number(x.slice(7, -2)) + 1])
      : x && style ? html`<span class=${`cm-${style.replace(/ +/g, ' cm-')}`}>${x}</span>` : x)));
  };
  const parts = s.code ? painted() : pieces(s.text).map((p, i) => (i % 2 ? slot(p) : prose(p)));
  return s.code ? html`<pre class="fl-fill code cm-s-adhy"><code>${parts}</code></pre>` : html`<p class="fl-fill">${parts}</p>`;
}

// The learner predicts what the code prints and the turn compares that with the output the lesson states. The code is
// shown, never run: lesson content does not execute in the app.
function OutputForm({ block, v, set, view }) {
  const s = S(block);
  return html`<div class="fl-output">
    <${CodeBlock} block=${{ lang: s.lang || 'python', code: s.code }} />
    ${s.options ? html`<div class="opts fl-opts" role="group" aria-label="What it prints">${s.options.map((o, i) => {
      const chosen = normOutput(v) === normOutput(o) && !!normOutput(v);
      const right = normOutput(o) === normOutput(s.answer);
      const st = view === 'solved' ? (chosen ? 'right' : '') : view === 'marks' ? (chosen ? (right ? 'right' : 'wrong') : '') : chosen ? 'chosen' : '';
      return html`<div class=${cx('opt', st, chosen && 'picked')} key=${i}><button type="button" class="opt-btn" disabled=${!set} aria-pressed=${String(chosen)} onClick=${() => set && set(o)}>
        <span class="opt-mark" aria-hidden="true">${st === 'right' ? html`<${Tick} />` : st === 'wrong' ? html`<${Icon} name="x" size=${14} />` : String.fromCharCode(65 + i)}</span><span class="fl-out-opt">${o}</span>
        ${view === 'marks' && st && html`<${Mark} ok=${st === 'right'} />`}</button></div>`;
    })}</div>`
      : html`<${Textarea} class="fl-out-in" rows=${Math.max(4, String(v || '').split('\n').length + 1)} aria-label="What it prints" placeholder="What it prints" spellcheck="false" value=${v || ''} disabled=${!set} onInput=${(e) => set && set(e.target.value)} />`}
    ${view === 'solved' && html`<div class="fl-printed"><span class="fl-label">It prints</span><${CodeBox} bar=${false} code=${String(s.answer)} kind=${{ kind: 'printed' }} /></div>`}
  </div>`;
}

export function TurnControl({ block, v, set, view, marks, label, onEnter }) {
  const p = { block, v, set, view, marks: marks || {}, label };
  switch (block.form) {
    case 'pick': return S(block).layout === 'chips' ? html`<${PickChips} ...${p} />` : html`<${PickList} ...${p} />`;
    case 'number': return isTyped(block) ? html`<${TypedForm} ...${p} onEnter=${onEnter} />` : html`<${NumberForm} ...${p} />`;
    case 'order': return html`<${OrderForm} ...${p} />`;
    case 'sort': return html`<${SortForm} ...${p} />`;
    case 'fill': return html`<${FillForm} ...${p} />`;
    case 'output': return html`<${OutputForm} ...${p} />`;
    default: return null;
  }
}

// ── a turn ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// rec: the saved state (freshTurn when none). lead: this is the next thing to do on the page, so Check is the one
// marigold button. A turn whose step has no text carries the step's title (step_title); the page shows it as the h2.
// kicker: what the card says above the prompt (a screen lesson's marked turns say "Your turn"). An open answer has
// its own card (app/views/open.js); `tutor` is what it sends when the learner asks the tutor to check it.
export function Turn(props) {
  return props.block?.form === 'open' ? html`<${OpenTurn} ...${props} />` : html`<${Checked} ...${props} />`;
}
function Checked({ block, rec, onChange, lead = false, testid = 'turn', kicker = 'Your turn · no marks' }) {
  const r = cleanTurn(block, rec) || freshTurn(block);
  const ref = useRef();
  const seen = useRef(r.s);
  const s = S(block);
  const g = gradeTurn(block, r.v);
  const set = r.s === 'idle' ? (v) => onChange({ ...r, v }) : null;
  const view = r.s === 'wrong' ? 'marks' : r.s === 'right' || r.s === 'shown' ? 'solved' : null;
  const check = () => { const x = gradeTurn(block, r.v); if (x.complete) onChange(x.correct ? { ...r, s: 'right' } : { ...r, s: 'wrong', n: r.n + 1 }); };
  const again = () => onChange({ ...r, s: 'idle', v: keepRight(block, r.v, g.marks) });
  const show = () => onChange({ ...r, s: 'shown', v: answerOfTurn(block) });
  // focus follows the turn: to "Try again" after a miss, to the words after "Right." or "Show me", back to the
  // control after "Try again"
  useEffect(() => {
    if (seen.current === r.s) return;
    seen.current = r.s;
    const el = ref.current;
    if (!el) return;
    const to = r.s === 'wrong' ? el.querySelector('[data-act="again"]') : r.s === 'idle' ? el.querySelector('.fl-turn-body :is(button, input, select, textarea):not(:disabled)') : el.querySelector('.fl-fb');
    to?.focus({ preventScroll: true });
  }, [r.s]);
  // a wrong pick's reason is shown once, under the option picked (PickList), never again in the feedback box; with a
  // reason of its own, the box says nothing more on screen (no generic "Have another look") and only tells a screen
  // reader. Chips have no room for reasons: their box shows the reason instead of the generic line.
  const chosenWhy = block.form === 'pick' && !s.multi ? (s.options || []).find((o) => o.id === r.v)?.why_md : null;
  const ownWhy = r.s === 'wrong' && chosenWhy ? (s.layout === 'chips' ? 'box' : 'option') : null;
  // a wrong number, blank, order or output says why: what the author wrote about that answer, else the explanation
  const typedWhy = r.s === 'wrong' && isTyped(block) && g.wrong?.why_md ? g.wrong.why_md : ownWhy === 'box' ? chosenWhy
    : r.s === 'wrong' && ['number', 'fill', 'order', 'output'].includes(block.form) ? block.explain_md : null;
  return html`<section class=${cx('fl-turn', `fl-f-${block.form}`, isTyped(block) && 'fl-f-typed')} ref=${ref} data-testid=${testid} data-form=${block.form} data-state=${r.s} data-turn=${block.id} aria-label="Your turn">
    <p class="fl-kicker"><${Icon} name="pen" size=${13} /> ${kicker}</p>
    <${Md} src=${block.prompt_md} class="fl-prompt" />
    <div class="fl-turn-body"><${TurnControl} block=${block} v=${r.v} set=${set} view=${view} marks=${g.marks} label=${plain(block.prompt_md)} onEnter=${check} /></div>
    <div class="fl-fb-slot" aria-live="polite">
      ${r.s === 'wrong' && (ownWhy === 'option'
        ? html`<div class="sr-only" data-testid="turn-wrong" data-own-reason="">Not this one. ${plain(chosenWhy)}</div>`
        : html`<div class="fl-fb wrong" tabindex="-1" data-testid="turn-wrong"><p class="fl-fb-head"><${Icon} name="loop" size=${15} /><span>${ownWhy === 'box' ? 'Not this one.' : wrongLine(block, r.v, g)}</span></p>
        ${typedWhy && html`<${Md} src=${typedWhy} class="fl-fb-md" />`}</div>`)}
      ${r.s === 'right' && html`<div class="fl-fb right" tabindex="-1"><p class="fl-fb-head"><span class="fl-tick"><${Tick} /></span><span>Right.</span></p>
        ${chosenWhy && html`<${Md} src=${chosenWhy} class="fl-fb-md" />`}${block.explain_md && html`<${Md} src=${block.explain_md} class="fl-fb-md" />`}</div>`}
      ${r.s === 'shown' && html`<div class="fl-fb shown" tabindex="-1"><p class="fl-label">The answer${isTyped(block) ? `: ${fmtAmount(s.answer)}${unitGap(s.unit)}` : ''}</p>${block.explain_md ? html`<${Md} src=${block.explain_md} class="fl-fb-md" />` : html`<p class="fl-fb-md">It is filled in above.</p>`}</div>`}
    </div>
    ${(r.s === 'idle' || r.s === 'wrong') && html`<div class="fl-actions">
      ${r.s === 'idle' ? html`<${Button} variant=${lead ? 'primary' : 'secondary'} disabled=${!g.complete} data-act="check" data-testid="turn-check" onClick=${check}>Check</${Button}>`
        : html`<${Button} data-act="again" data-testid="turn-again" icon="undo" onClick=${again}>Try again</${Button}>`}
      ${r.n >= 2 && html`<${Button} variant="ghost" data-testid="turn-show" onClick=${show}>Show me</${Button}>`}
      ${r.s === 'idle' && !g.complete && html`<span class="small muted fl-hint">${hintOf(block)}</span>`}
    </div>`}
  </section>`;
}
const hintOf = (b) => (b.form === 'pick' ? (S(b).multi ? 'Pick one or more.' : 'Pick one.') : b.form === 'sort' ? 'Place every item.' : b.form === 'fill' ? 'Fill every blank.' : b.form === 'output' ? (S(b).options ? 'Pick one.' : 'Type what it prints.') : isTyped(b) ? 'Type a number.' : '');

// A turn on its own (the Block switch, the style guide): it keeps its state while it is on screen.
export function TurnBlock({ block, initial, kicker }) {
  const [rec, setRec] = useState(() => initial || freshTurn(block));
  return html`<${Turn} block=${block} rec=${rec} onChange=${setRec} ...${kicker ? { kicker } : {}} />`;
}

// ── the guess ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Never marked wrong: "Your guess" sits beside "The answer". rec: { v, s: idle · locked · skipped }.
const answerText = (block) => {
  const s = S(block);
  if (block.form === 'number') return withUnit(s, s.answer);
  return (s.options || []).filter((o) => o.correct === true).map((o) => o.md).join(', ');
};
const guessText = (block, v) => {
  const s = S(block);
  if (block.form === 'number') return withUnit(s, v);
  const ids = Array.isArray(v) ? v : [v];
  return (s.options || []).filter((o) => ids.includes(o.id)).map((o) => o.md).join(', ');
};
export function GuessCard({ block, rec, onChange, lead = false, answered = false, kicker = 'Guess first · no marks', testid = 'flow-guess', label = 'Guess first' }) {
  const r = cleanGuess(block, rec) || { v: initialTurn(block), s: 'idle' };
  const s = S(block);
  const ref = useRef();
  const seen = useRef(r.s);
  const done = r.s !== 'idle';
  const g = gradeTurn(block, r.v);
  // what the author wrote about the choice itself (each picked option's why_md, or a known wrong number's)
  // (with several right answers every option is listed below instead)
  const own = r.s !== 'locked' || s.multi ? [] : block.form === 'pick' ? (s.options || []).filter((o) => o.id === r.v).map((o) => o.why_md).filter(Boolean) : [g.wrong?.why_md].filter(Boolean);
  useEffect(() => { if (seen.current !== r.s) { seen.current = r.s; if (done) ref.current?.querySelector('.fl-compare')?.focus({ preventScroll: true }); } }, [r.s]);
  return html`<section class=${cx('fl-guess', done && 'is-done')} ref=${ref} data-testid=${testid} data-form=${block.form} data-state=${r.s} data-turn=${block.id} aria-label=${label}>
    <p class="fl-kicker"><${Icon} name="eye" size=${13} /> ${kicker}</p>
    <${Md} src=${block.prompt_md} class="fl-prompt" />
    ${!done && html`<div class="fl-turn-body"><${TurnControl} block=${block} v=${r.v} set=${(v) => onChange({ ...r, v })} view=${null} label=${plain(block.prompt_md)} /></div>
      <div class="fl-actions">
        <${Button} variant=${lead ? 'primary' : 'secondary'} disabled=${!g.complete} data-testid="guess-lock" onClick=${() => onChange({ ...r, s: 'locked' })}>Lock in my guess</${Button}>
        ${!answered && html`<${Button} variant="quiet" data-testid="guess-skip" onClick=${() => onChange({ ...r, s: 'skipped' })}>Skip, just show me</${Button}>`}
      </div>`}
    <div aria-live="polite">${done && html`<div class="fl-compare-wrap">
      <dl class="fl-compare" tabindex="-1">
        <div class="fl-stat mine"><dt>Your guess</dt><dd>${r.s === 'skipped' ? html`<span class="muted">Skipped</span>` : html`<${Md} src=${guessText(block, r.v)} inline />`}</dd></div>
        <div class="fl-stat ans"><dt>The answer</dt><dd><${Md} src=${answerText(block)} inline /></dd></div>
      </dl>
      ${block.form === 'number' && html`<${NumberLine} s=${s} you=${r.s === 'locked' ? r.v : null} answer=${s.answer} />`}
      ${own.map((why) => html`<div data-testid="guess-own"><${Md} src=${why} class="fl-fb-md fl-guess-why" /></div>`)}
      ${s.multi && block.form === 'pick' && html`<ul class="fl-each" data-testid="guess-each">${(s.options || []).map((o) => html`<li key=${o.id}><${Md} src=${o.md} inline /> <b>${optionVerdict(o.correct === true, r.s === 'locked' && [r.v].flat().includes(o.id))}.</b>${o.why_md && html`<${Md} src=${o.why_md} class="small" />`}</li>`)}</ul>`}
      ${block.explain_md && html`<${Md} src=${block.explain_md} class="fl-fb-md fl-guess-why" />`}
    </div>`}</div>
  </section>`;
}

// ── the points to remember ──────────────────────────────────────────────────────────────────────────────────────────
// block: a remember block (ask, points, pitfall, formula). answer: the lesson's one line. shown/onShow: controlled by
// the lesson page; without onShow it is open. seen: text the page already shows (a flow lesson's answer box): the
// "In one line" row is left out when it would repeat it word for word.
// After "Show the points", focus moves to the points (a labelled region), so a screen reader reads them out.
const sameText = (a, b) => normText(String(a ?? '').replace(/[*_`]/g, '')) === normText(String(b ?? '').replace(/[*_`]/g, ''));
export function RecapCard({ block, answer, shown = true, onShow, headingProps = {}, seen = [], testid = 'flow-recap', kicker = 'Remember' }) {
  const line = answer && !seen.some((x) => sameText(x, answer)) ? answer : null;
  const open = shown || !onShow;
  const body = useRef();
  const asked = useRef(false);
  useEffect(() => { if (open && asked.current) { asked.current = false; body.current?.focus({ preventScroll: true }); } }, [open]);
  return html`<section class=${cx('fl-recap', open && 'is-open')} data-testid=${testid} data-state=${open ? 'shown' : 'asked'} aria-label="Points to remember">
    <p class="fl-kicker"><${Icon} name="spark" size=${13} /> ${kicker}</p>
    ${block.ask && html`<h2 class="fl-recap-ask" ...${headingProps}><${Md} src=${block.ask} inline /></h2>`}
    ${!open && html`<p class="fl-recap-think muted">Think of your answer, then look.</p>
      <div class="fl-actions"><${Button} data-testid="recap-show" onClick=${() => { asked.current = true; onShow(); }}>Show the points</${Button}></div>`}
    ${open && html`<div class="fl-recap-body" ref=${body} role="region" aria-label="The points" tabindex="-1" data-testid="recap-points">
      ${line && html`<div class="fl-recap-row" data-testid="recap-line"><p class="fl-label">In one line</p><${Md} src=${line} class="fl-recap-line" /></div>`}
      ${block.points?.length > 0 && html`<ol class="fl-points">${block.points.map((p) => html`<li><${Md} src=${p} inline /></li>`)}</ol>`}
      ${block.pitfall && html`<div class="fl-watch"><span class="fl-watch-label"><${Icon} name="bolt" size=${14} /> Watch out</span><${Md} src=${block.pitfall} inline /></div>`}
      ${block.formula && html`<div class="fl-formula"><span class="fl-label">Formula</span><code>${block.formula}</code></div>`}
    </div>`}
  </section>`;
}
