// The questions of a practice, a quick check and a test, in every kind they have (app/core/items.js decides what is
// right). They are drawn with the parts a lesson's own questions have (question.js), so a question looks the same
// wherever it is asked. Shown once, with its answer, it stays as it was handed in.
import { html, Md, rng, shuffle } from '../../lib.js';
import { on } from '../../looks/kit.js';
import { leftRows, rightChoices, optionVerdict, COMPLEXITY_CLASSES, normBigO, rendererFor, unopened, noteFor, answerRows } from '../../core/items.js';
import { traceCells } from '../../core/stock.js';
import { unmark as plain } from '../../core/util.js';
import { displayOptions, AR } from '../../core/items.js';
import { fmtAmount, unitFor, unitGap } from '../../core/turn.js';
import { ChoiceMd } from './choice.js';
import { Order } from './question.js';


// v: the answer · set(v): null when it is closed · res: gradeItem's result, once it was looked at
// facts: a test shows only that it is closed, never what is right (res without `told`)
function Choice({ item, v, set, res, seed }) {
  const multi = item.kind === 'multi';
  const list = displayOptions(item, seed);
  const chosen = (id) => (multi ? (v || []).includes(id) : v === id);
  const pick = (id) => set?.(multi ? (chosen(id) ? v.filter((x) => x !== id) : [...(v || []), id]) : id);
  const move = (e, i) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d || !set) return;
    e.preventDefault();
    const next = (i + d + list.length) % list.length;
    if (!multi) pick(list[next].id);
    e.currentTarget.parentElement.querySelectorAll('.d-option')[next]?.focus();
  };
  const first = list.findIndex((o) => chosen(o.id));
  return html`<div class="d-options" role=${multi ? 'group' : 'radiogroup'} aria-label="Your answer" data-many=${on(multi)}>
    ${list.map((o, i) => {
      const is = !res ? undefined : o.correct ? 'right' : chosen(o.id) ? 'wrong' : undefined;
      // the one right answer he chose: its reason stands with the verdict below, not twice
      const why = res && o.why_md && (multi || !res.correct) && (multi || chosen(o.id) || o.correct);
      return html`<button type="button" key=${o.id} class="d-option" role=${multi ? 'checkbox' : 'radio'} aria-checked=${chosen(o.id)} data-option=${o.id} disabled=${!set} tabindex=${multi || i === Math.max(0, first) ? 0 : -1}
        data-verdict=${is} onClick=${() => pick(o.id)} onKeyDown=${(e) => move(e, i)}><${ChoiceMd} src=${item.kind === 'assert_reason' && !o.md ? AR[o.id] : o.md} />${res && o.correct && !chosen(o.id) && html`<small>the answer</small>`}</button>
        ${why && html`<p class="d-why" key=${`${o.id}-why`}>${multi && html`<b>${optionVerdict(!!o.correct, chosen(o.id))}.</b> `}<${Md} inline src=${multi ? unopened(o.why_md) : noteFor(o.why_md, chosen(o.id))} /></p>`}`;
    })}
  </div>`;
}

const Unit = ({ children }) => (children ? html`<span>${children}</span>` : null);
function Value({ item, v, set, res, onEnter }) {
  const a = item.answer || {};
  const number = typeof a.value === 'number';
  const is = res ? (res.correct ? 'right' : 'wrong') : undefined;
  const key = (e) => { if (e.key === 'Enter' && (number || e.metaKey || e.ctrlKey)) { e.preventDefault(); onEnter?.(); } };
  return html`<div class="d-typed" data-form=${number ? 'number' : 'output'}>
    ${number ? html`<label><input class="d-blank" inputmode="decimal" autocomplete="off" spellcheck=${false} aria-label="Your answer" data-testid="typed-number" value=${v ?? ''} disabled=${!set} data-verdict=${is} onInput=${(e) => set?.(e.target.value)} onKeyDown=${key} /><${Unit}>${a.unit}</${Unit}></label>`
    : html`<textarea class="d-blank d-lines" rows=${answerRows(v)} aria-label="Your answer" data-testid="typed-output" autocomplete="off" spellcheck=${false} data-verdict=${is} value=${v ?? ''} disabled=${!set} onInput=${(e) => set?.(e.target.value)} onKeyDown=${key}></textarea>`}
    ${res && !res.correct && html`<div class="d-right-one"><span class="d-soft">The answer</span>${number ? html`<b>${fmtAmount(a.value)}${unitGap(unitFor(a.value, a.unit))}${a.tolerance ? ` (give or take ${fmtAmount(a.tolerance)})` : ''}</b>` : html`<pre class="d-paper">${String(a.value)}</pre>`}</div>`}
  </div>`;
}

const Pick = ({ value, set, label, options, verdict }) => html`<select class="d-blank" aria-label=${label} value=${value || ''} disabled=${!set} data-verdict=${verdict} onChange=${(e) => set(e.target.value)}><option value="" disabled>choose</option>${options.map(([id, words]) => html`<option key=${id} value=${id}>${words}</option>`)}</select>`;

function Grows({ item, v, set, res }) {
  const extra = [item.answer?.time, item.answer?.space, ...(item.common_wrong || []).map((w) => w.value), 'O(d)', 'O(k)', 'O(n·d)', 'O(n·d + n log n)', 'O(n·d + n log k)', 'O(n²·d)'];
  const seen = new Set();
  const list = [...COMPLEXITY_CLASSES, ...extra].filter((x) => typeof x === 'string' && x && !seen.has(normBigO(x)) && seen.add(normBigO(x)));
  return html`<ul class="d-sort">${['time', 'space'].map((k) => html`<li key=${k} class="d-item" data-verdict=${res ? (res.parts?.[k] ? 'right' : 'wrong') : undefined}><span class="d-item-words">${k === 'time' ? 'Time' : 'Space'}</span>
    <${Pick} label=${k} value=${v?.[k]} set=${set && ((x) => set({ ...v, [k]: x }))} options=${list.map((c) => [c, c])} />${res && !res.parts?.[k] && html`<p class="d-why">The answer: <b>${item.answer[k]}</b></p>`}</li>`)}</ul>`;
}

function initialOrder(item) {
  const s = shuffle(item.options.map((o) => o.id), rng(item.id));
  return s.every((id, i) => id === item.answer.sequence[i]) ? s.slice(1).concat(s[0]) : s;
}
export const startOf = (item, v) => (item.kind === 'order' && !Array.isArray(v) ? initialOrder(item) : v);
function InOrder({ item, v, set, res }) {
  const marks = res && Object.fromEntries(item.answer.sequence.map((id, i) => [id, v[i] === id]));
  return html`<${Order} block=${{ spec: { items: item.options } }} v=${v} set=${set} marks=${marks} />
    ${res && !res.correct && html`<div class="d-right-one"><span class="d-soft">The right order</span><ol class="d-in-order">${item.answer.sequence.map((id) => { const o = item.options.find((x) => x.id === id); return html`<li key=${id}><${ChoiceMd} src=${o.md} />${o.why_md && html`<p class="d-why"><${Md} inline src=${o.why_md} /></p>`}</li>`; })}</ol></div>`}`;
}

function Pairs({ item, v, set, res }) {
  const rights = rightChoices(item);
  return html`<ul class="d-sort">${leftRows(item).map((l) => {
    const row = res?.rows?.find((r) => r.id === l.id);
    return html`<li key=${l.id} class="d-item" data-verdict=${row && (row.ok ? 'right' : 'wrong')}><span class="d-item-words"><${ChoiceMd} src=${l.md} /></span>
      <${Pick} label=${`What belongs to ${plain(l.md)}`} value=${v?.[l.id]} set=${set && ((x) => set({ ...v, [l.id]: x }))} options=${rights.map((r) => [r.id, plain(r.md)])} />
      ${res && html`<p class="d-why">${!row?.ok && html`<b>${plain(rights.find((r) => r.id === item.answer.rows[l.id])?.md)}.</b> `}<${Md} src=${l.why_md} inline /></p>`}</li>`;
  })}</ul>`;
}

function Grid({ item, v, set, res }) {
  const { header, body } = traceCells(item.context_md);
  const ok = Object.fromEntries((res?.cells || []).map((c) => [c.key, c.ok]));
  return html`<div class="d-block d-table d-grid"><table><thead><tr>${header.map((h, i) => html`<th key=${i}><${Md} src=${h} inline /></th>`)}</tr></thead>
    <tbody>${body.map((r, i) => html`<tr key=${i}>${r.map((c, j) => {
      const k = `${i},${j}`;
      return c !== '?' ? html`<td key=${j}><${Md} src=${c} inline /></td>` : html`<td key=${j}><input class="d-blank" aria-label=${`${plain(header[j])}, row ${i + 1}`} data-blank=${k} autocomplete="off" spellcheck=${false} data-verdict=${res ? (ok[k] ? 'right' : 'wrong') : undefined} disabled=${!set} value=${v?.[k] || ''} onInput=${(e) => set?.({ ...v, [k]: e.target.value })} />${res && !ok[k] && html`<small>${item.answer.cells[k]}</small>`}</td>`;
    })}</tr>`)}</tbody></table></div>`;
}

function Parts({ item, v, set, res, seed, profiles }) {
  return html`<ol class="d-parts">${item.parts.map((p, i) => html`<li key=${p.id}><${Md} src=${p.prompt_md} />
    ${p.code && html`<pre class="d-paper">${p.code}</pre>`}
    <${ItemForm} item=${p} profiles=${profiles} seed=${seed} v=${v?.[p.id]} set=${set && ((x) => set({ ...v, [p.id]: x }))} res=${res?.parts?.[i]?.result} /></li>`)}</ol>`;
}

const FORMS = { choice: Choice, value: Value, order: InOrder, match: Pairs, grid: Grid, parts: Parts };
const BY_KIND = { single: 'choice', multi: 'choice', assert_reason: 'choice', pattern_id: 'choice', case: 'choice', numeric: 'value', predict_output: 'value', estimate: 'value', complexity: 'grows', order: 'order', match: 'match', trace: 'grid', passage: 'parts' };
export function ItemForm(p) {
  const kind = p.item.kind === 'complexity' ? 'grows' : (p.profiles && rendererFor(p.item, p.profiles)) || BY_KIND[p.item.kind];
  const Shape = kind === 'grows' ? Grows : FORMS[kind] || FORMS[BY_KIND[p.item.kind]];
  return Shape ? html`<${Shape} ...${p} v=${startOf(p.item, p.v)} />` : html`<p class="d-soft">This question cannot be shown here.</p>`;
}

const LEFT = { multi: 'Choose one or more.', numeric: 'Type a number.', estimate: 'Type a number.', trace: 'Fill in every empty place.', match: 'Give each one its partner.', complexity: 'Choose both.', passage: 'Answer every part.', predict_output: 'Type what you expect.', order: '' };
export const leftToDo = (item) => LEFT[item.kind] ?? 'Choose one.';
