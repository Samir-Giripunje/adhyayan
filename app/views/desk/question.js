// The questions of a lesson, in every form it asks them: choose one or several, type a number, fill a gap, put things
// into groups or into an order, move a slider, write a few sentences. What is right is decided in app/core/turn.js; this
// file only shows it. Nothing here is a mark or a score.
//
//   a guess    asked before the answer is on the page. Never wrong: his guess and the answer stand side by side.
//              With a program beside it the run gives the answer, so there is no key to press: he runs it.
//   a question checked when he asks for it. Not right: what is wrong about this try (too low or high, how many stand
//              right, the content's own reply to it) and another go, never the answer or the explanation, which holds it.
//              "Show me" is there from the first wrong try.
import { noteFor, unopened, answerRows } from '../../core/items.js';
import { html, Md, useRef, useState, useEffect } from '../../lib.js';
import { Ic, Key, Mark, on } from '../../looks/kit.js';
import { ChoiceMd } from './choice.js';
import { cleanTurn, cleanGuess, freshTurn, cleanOpen, freshOpen } from '../../core/kept.js';
import { gradeTurn, answerOfTurn, initialTurn, isTyped, typedBand, moveItem, fmtAmount, snap, normOutput, fmtNum, withUnit, unitFor } from '../../core/turn.js';
import { pyTokens } from '../../core/codehtml.js';
import { unmark as plain } from '../../core/util.js';
import { getState } from '../../store.js';
import { tutorStatus } from '../../core/tutor.js';
import { useTutorBridge, refreshTutor, judgeAnswer } from '../../tutor-client.js';

const S = (b) => b.spec || {};
const gap = (u) => (!u ? '' : /^[%°]/.test(u) ? u : ` ${u}`);

// ── the forms ── v: the value · set: change it (null: it is closed) · marks: { id: right? } once it was looked at
const verdict = (marks, id) => (marks && marks[id] != null ? (marks[id] ? 'right' : 'wrong') : undefined);

function Choose({ block, v, set, marks, label }) {
  const { options = [], multi, layout } = S(block);
  const chosen = (id) => (multi ? (v || []).includes(id) : v === id);
  const pick = (id) => set?.(multi ? (chosen(id) ? v.filter((x) => x !== id) : [...(v || []), id]) : id);
  const move = (e, i) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d || !set) return;
    e.preventDefault();
    const next = (i + d + options.length) % options.length;
    if (!multi) pick(options[next].id);
    e.currentTarget.parentElement.querySelectorAll('.d-option')[next]?.focus();
  };
  const first = options.findIndex((o) => chosen(o.id));
  return html`<div class="d-options" role=${multi ? 'group' : 'radiogroup'} aria-label=${label} data-chips=${on(layout === 'chips')} data-many=${on(multi)}>
    ${options.map((o, i) => html`<button type="button" key=${o.id} class="d-option" role=${multi ? 'checkbox' : 'radio'} aria-checked=${chosen(o.id)} data-option=${o.id} disabled=${!set} tabindex=${multi || i === Math.max(0, first) ? 0 : -1}
      data-verdict=${chosen(o.id) ? verdict(marks, o.id) : undefined} onClick=${() => pick(o.id)} onKeyDown=${(e) => move(e, i)}><${ChoiceMd} src=${o.md} /></button>
      ${marks && chosen(o.id) && marks[o.id] === false && o.why_md && html`<p class="d-why" key=${`${o.id}-why`}><${Md} inline src=${o.why_md} /></p>`}`)}
  </div>`;
}

function Typed({ block, v, set, marks, label, onEnter }) {
  const s = S(block);
  const g = gradeTurn(block, v);
  return html`<div class="d-typed"><label><input class="d-blank" inputmode="decimal" autocomplete="off" spellcheck=${false} aria-label=${label} data-testid="typed-number" value=${v ?? ''} disabled=${!set} data-verdict=${marks ? (g.correct ? 'right' : 'wrong') : undefined}
      onInput=${(e) => set?.(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.(); } }} />${s.unit && html`<span>${s.unit}</span>`}</label>
    ${set && g.unreadable && html`<p class="d-soft">That does not read as one number. 20000, 20,000 and 20k all do.</p>`}</div>`;
}

function Slider({ block, v, set, label }) {
  const s = S(block);
  const at = Number.isFinite(+v) ? +v : initialTurn(block);
  const share = (x) => `${((x - s.min) / (s.max - s.min)) * 100}%`;
  return html`<div class="d-slider" style=${`--at:${share(at)};--right:${share(s.answer)}`}>
    <output><b>${fmtNum(s, at)}</b>${gap(unitFor(at, s.unit))}</output>
    <input type="range" min=${s.min} max=${s.max} step=${s.step} value=${at} disabled=${!set} aria-label=${label} aria-valuetext=${withUnit(s, at)} onInput=${(e) => set?.(snap(s, +e.target.value))} />
    <p class="d-ends"><span>${withUnit(s, s.min)}</span>${!set && html`<span class="d-here" data-is="right">${withUnit(s, s.answer)}</span>`}<span>${withUnit(s, s.max)}</span></p>
  </div>`;
}

export function Order({ block, v, set, marks }) {
  const list = Array.isArray(v) && v.length ? v : initialTurn(block);
  const host = useRef();
  const back = useRef(null);
  const [drag, setDrag] = useState(null);
  useEffect(() => { const f = back.current; back.current = null; if (f) host.current?.querySelector(`[data-item="${CSS.escape(f.id)}"] [data-way="${f.way}"]`)?.focus(); });
  const go = (i, to, way) => { if (to < 0 || to >= list.length) return; back.current = way && { id: list[i], way }; set(moveItem(list, i, to)); };
  return html`<ol class="d-order" ref=${host}>${list.map((id, i) => html`<li key=${id} class="d-item" data-item=${id} data-verdict=${verdict(marks, id)} data-over=${on(drag?.over === id && drag.id !== id)} draggable=${!!set}
      onDragStart=${(e) => { setDrag({ id }); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); }} onDragEnd=${() => setDrag(null)}
      onDragOver=${(e) => { if (drag) { e.preventDefault(); if (drag.over !== id) setDrag({ ...drag, over: id }); } }} onDrop=${(e) => { e.preventDefault(); if (drag && drag.id !== id) go(list.indexOf(drag.id), i); setDrag(null); }}>
    <span class="d-item-words"><${ChoiceMd} src=${S(block).items.find((x) => x.id === id)?.md} /></span>
    ${set && html`<span class="d-item-ways"><button type="button" class="d-step-key" data-way="up" aria-label="Up" disabled=${!i} onClick=${() => go(i, i - 1, 'up')}><${Ic} n="up" /></button><button type="button" class="d-step-key" data-way="down" aria-label="Down" disabled=${i === list.length - 1} onClick=${() => go(i, i + 1, 'down')}><${Ic} n="down" /></button></span>`}
  </li>`)}</ol>`;
}

function Sort({ block, v, set, marks }) {
  const { items = [], buckets = [] } = S(block);
  const at = v || {};
  return html`<ul class="d-sort">${items.map((x) => html`<li key=${x.id} class="d-item" data-verdict=${verdict(marks, x.id)}>
    <span class="d-item-words"><${ChoiceMd} src=${x.md} /></span>
    <span class="d-groups" role="radiogroup" aria-label="Its group">${buckets.map((b) => html`<button type="button" key=${b.id} class="d-group" role="radio" aria-checked=${at[x.id] === b.id} data-bucket=${b.id} disabled=${!set} onClick=${() => set({ ...at, [x.id]: b.id })}>${b.label}</button>`)}</span>
    ${marks && marks[x.id] === false && x.why_md && html`<p class="d-why"><${Md} inline src=${x.why_md} /></p>`}
  </li>`)}</ul>`;
}

// A sentence, or a program, with gaps: {{1}}, {{2}} …
const pieces = (text) => String(text ?? '').split(/\{\{(\d+)\}\}/);
function Words({ src }) {
  if (!src.trim()) return src;
  return html`${/^\s/.test(src) ? ' ' : ''}<${Md} src=${src.trim()} inline />${/\s$/.test(src) ? ' ' : ''}`;
}
function Fill({ block, v, set, marks }) {
  const s = S(block);
  const at = v || {};
  // what was found right stays marked while he mends the others, until he changes it
  const found = useRef({});
  if (marks) found.current = Object.fromEntries(Object.entries(marks).filter(([, ok]) => ok).map(([k]) => [k, at[k]]));
  const slot = (k) => {
    const b = (s.blanks || []).find((x) => String(x.id) === k) || {};
    const put = (e) => set?.({ ...at, [k]: e.target.value });
    const is = verdict(marks, k) || (k in found.current && found.current[k] === at[k] ? 'right' : undefined);
    const props = { class: 'd-blank', 'aria-label': is ? `Gap ${k}, ${is === 'right' ? 'right' : 'not right yet'}` : `Gap ${k}`, 'data-verdict': is, disabled: !set, 'data-blank': k };
    // a tick or a cross beside the gap: which is which does not rest on the colour of its edge
    const mark = is && html`<span class="d-gap-mark" data-is=${is} aria-hidden="true"></span>`;
    if (b.options) return html`<span class="d-gap"><select ...${props} value=${at[k] ?? ''} onChange=${put}><option value="" disabled>choose</option>${b.options.map((o) => html`<option key=${o} value=${o}>${o}</option>`)}</select>${mark}</span>`;
    const wide = Math.max(8, String(b.answer ?? '').length + 3, String(at[k] ?? '').length + 1);
    return html`<span class="d-gap"><input ...${props} style=${`width:${wide + 2}ch`} value=${at[k] ?? ''} autocomplete="off" spellcheck=${false} onInput=${put} />${mark}</span>`;
  };
  const bits = pieces(s.text);
  if (!s.code) return html`<p class="d-fill">${bits.map((p, i) => (i % 2 ? slot(p) : p.split('\n').map((l, j) => html`${j ? html`<br />` : ''}<${Words} src=${l} />`)))}</p>`;
  // a program is coloured as a whole, each gap standing for a name
  const whole = bits.map((p, i) => (i % 2 ? `__gap${(i - 1) / 2}__` : p)).join('');
  return html`<pre class="d-fill"><code class="cm-s-dark cm-s-desk">${pyTokens(whole).flatMap(([t, style]) => String(t).split(/(__gap\d+__)/).map((x, j) => (j % 2 ? slot(bits[2 * Number(x.slice(5, -2)) + 1]) : x && style ? html`<span class=${`cm-${style.replace(/ +/g, ' cm-')}`}>${x}</span>` : x)))}</code></pre>`;
}

function Prints({ block, v, set }) {
  const s = S(block);
  if (s.options) return html`<${Choose} block=${{ spec: { options: s.options.map((o) => ({ id: o, md: `\`${o}\`` })) } }} v=${s.options.find((o) => normOutput(o) === normOutput(v))} set=${set} label="What it prints" />`;
  return html`<textarea class="d-blank d-lines" rows=${answerRows(v)} aria-label="What it prints" spellcheck=${false} value=${v || ''} disabled=${!set} onInput=${(e) => set?.(e.target.value)}></textarea>`;
}

const FORM = { pick: Choose, order: Order, sort: Sort, fill: Fill, output: Prints };
const Answer = (p) => html`<${p.block.form === 'number' ? (isTyped(p.block) ? Typed : Slider) : FORM[p.block.form] || Choose} ...${p} />`;

// ── in words ──
export const guessWords = (block, v) => {
  const s = S(block);
  if (block.form === 'number') return withUnit(s, v);
  const ids = [v].flat();
  return (s.options || []).filter((o) => ids.includes(o.id)).map((o) => o.md).join(', ');
};
export const answerWords = (block) => (block.form === 'number' ? withUnit(S(block), S(block).answer) : (S(block).options || []).filter((o) => o.correct === true).map((o) => o.md).join(', '));

function notYet(block, v, g) {
  const s = S(block);
  const marks = Object.values(g.marks || {});
  const right = marks.filter(Boolean).length;
  if (block.form === 'pick') {
    if (!s.multi) return 'Not this one.';
    const all = s.options.filter((o) => o.correct === true);
    const extra = v.filter((id) => !all.some((o) => o.id === id)).length;
    return `You have ${v.length - extra} of the ${all.length} that belong here${extra ? `, and ${extra === 1 ? 'one that does not' : `${extra} that do not`}` : ''}.`;
  }
  if (block.form === 'number') return isTyped(block) ? `Not quite: ${fmtAmount(g.value)}${gap(unitFor(g.value, s.unit))} is too ${g.value < typedBand(s)[0] ? 'low' : 'high'}.` : `It is ${+v < s.answer ? 'more' : 'less'} than ${withUnit(s, v)}.`;
  if (block.form === 'order') return right ? `${right} of ${marks.length} stand in the right place.` : `None of the ${marks.length} stands in its place yet.`;
  if (block.form === 'sort') return `${right} of ${marks.length} are in the right group.`;
  if (block.form === 'fill') {
    if (marks.length < 2) return 'That does not fit yet.';
    const wrong = marks.length - right;
    return right ? `${right} of ${marks.length} gaps ${right === 1 ? 'is' : 'are'} right. Change ${wrong === 1 ? 'the one' : 'the ones'} marked ≠.` : `Not yet: none of the ${marks.length} gaps is right.`;
  }
  return s.options ? 'It prints something else.' : otherLines(v, s.answer);
}
// Where a printed answer of several lines first goes another way, said without printing what stands there.
function otherLines(v, answer) {
  const mine = normOutput(v).split('\n'), theirs = normOutput(answer).split('\n');
  const at = mine.findIndex((l, i) => l !== theirs[i]);
  if (theirs.length === 1 && mine.length === 1) return 'It prints something else.';
  if (at < 0) return 'Right as far as it goes, but it prints more.';
  if (at >= theirs.length) return 'It stops sooner than that.';
  return at ? `The first ${at === 1 ? 'line is' : `${at} lines are`} right; line ${at + 1} is not.` : 'The first line is already different.';
}
const TODO = { sort: 'Give each one its group.', fill: 'Fill every gap.', output: 'Say what it prints.', number: 'Type a number.' };
const keepRight = (block, v, marks) => (block.form === 'pick' ? (S(block).multi ? v.filter((id) => marks[id] !== false) : '') : ['sort', 'fill'].includes(block.form) ? Object.fromEntries(Object.entries(v || {}).filter(([k]) => marks[k] === true)) : v);

// His guess beside the answer, and why.
export function Told({ block, rec, came = 'The answer' }) {
  const s = S(block);
  const chosen = rec?.s === 'locked' && block.form === 'pick' && !s.multi ? s.options.find((o) => o.id === rec.v) : null;
  const known = block.form === 'number' ? gradeTurn(block, rec?.v).wrong?.why_md : null;
  // an option's own word may only be a "Thanks, now press Run" from before the run: then it is over
  const own = [chosen?.why_md, known].find((x) => x && !/^\s*thanks\b/i.test(x));
  return html`<dl class="d-told" data-testid="desk-told">
    <div><dt>You guessed</dt><dd>${rec?.s === 'locked' ? html`<${Md} inline src=${guessWords(block, rec.v)} />` : 'nothing yet'}</dd></div>
    <div><dt>${came}</dt><dd><${Md} inline src=${answerWords(block)} /></dd></div>
    ${own && html`<div class="d-told-why"><dd><${Md} inline src=${own} /></dd></div>`}
    ${s.multi && html`<div class="d-told-why"><dd><ul>${s.options.filter((o) => o.why_md).map((o) => html`<li key=${o.id}><${Md} inline src=${o.md} />: <${Md} inline src=${noteFor(o.why_md, rec?.s === 'locked' && [rec.v].flat().includes(o.id))} /></li>`)}</ul></dd></div>`}
    ${block.explain_md && html`<div class="d-told-why"><dd><${Md} inline src=${block.explain_md} /></dd></div>`}
  </dl>`;
}

// What is asked, as it was written: the first paragraph is the heading, and paragraphs and lists that follow stay
// paragraphs and lists. (A question with a piece of code in it is drawn whole, by Md.)
const MORE = /\n[ \t]*\n|\n(?=[ \t]*(?:[-*+]|\d+[.)])[ \t])/;
function Asked({ src, place, children }) {
  const at = String(src).includes('```') ? null : MORE.exec(src);
  return html`<h2 data-place=${place}>${children}<${Md} inline src=${at ? src.slice(0, at.index) : src} /></h2>${at && html`<div class="d-asked-more"><${Md} src=${src.slice(at.index).replace(/^\n+/, '')} /></div>`}`;
}

// block, rec, onChange: as app/views/turns.js. guess: it is a guess. byRun: a program beside it gives the answer.
// closed: that run has happened. asked: it is his next move. lit: its key is the lit one. next: the words after a guess.
export function Question({ block, rec: saved, onChange, guess = false, byRun = false, closed = false, asked = false, lit = false, next = '', tutor = null, name, children }) {
  if (block.form === 'open') return html`<${Written} block=${block} rec=${saved} onChange=${onChange} asked=${asked} lit=${lit} tutor=${tutor} />`;
  const rec = guess ? cleanGuess(block, saved) || { v: initialTurn(block), s: 'idle' } : cleanTurn(block, saved) || freshTurn(block);
  const g = gradeTurn(block, rec.v);
  const { s } = rec;
  const over = guess ? s !== 'idle' || closed : s === 'right' || s === 'shown';
  const head = (extra) => html`<${Asked} src=${block.prompt_md} place=${over ? undefined : 'guess'}>${extra}</${Asked}>`;
  if (guess && over) {
    return html`<div class="d-block d-question" data-is="guess" data-closed data-form=${block.form} data-turn=${block.id} data-state=${s} data-testid="desk-guess">${head()}${children}
      ${byRun ? html`<p>${s === 'locked' || (s === 'idle' && g.complete) ? html`<span class="d-soft">You guessed:</span> <${Md} inline src=${guessWords(block, rec.v)} />` : 'You ran it without a guess.'}</p>` : html`<${Told} block=${block} rec=${rec} />`}
    </div>`;
  }
  const check = () => { if (g.complete) onChange(g.correct ? { ...rec, s: 'right' } : { ...rec, s: 'wrong', n: rec.n + 1 }); };
  const change = over ? null : (v) => onChange({ ...rec, v, s: 'idle' });
  const marks = s === 'wrong' || over ? g.marks || {} : null;
  const mine = block.form === 'pick' && !S(block).multi ? S(block).options.find((o) => o.id === rec.v)?.why_md : null;
  const why = s === 'wrong' && !mine ? g.wrong?.why_md : null;
  // the content's own word on a gap that is not right, where it has one
  const gapWhys = s === 'wrong' && block.form === 'fill' ? (S(block).blanks || []).filter((b) => b.why_md && marks[String(b.id)] === false) : [];
  // what was said about a try is brought into view with the keys under it
  const said = useRef();
  useEffect(() => { if (s === 'wrong') said.current?.querySelector('.d-ways')?.scrollIntoView({ block: 'nearest' }); }, [s, rec.n]);
  return html`<div ref=${said} class="d-block d-question" data-is=${guess ? 'guess' : 'turn'} data-form=${block.form} data-turn=${block.id} data-state=${s} data-asked=${on(asked)} data-closed=${on(over)} data-testid=${guess ? 'desk-guess' : 'desk-turn'}>${head()}${children}
    <${Answer} block=${block} v=${rec.v} set=${change} marks=${marks} label=${plain(block.prompt_md)} onEnter=${guess ? undefined : check} />
    <div class="d-reply" aria-live="polite">
      ${guess && g.complete && byRun && next && html`<p class="d-guess-said"><${Md} inline src=${next} /></p>`}
      ${s === 'wrong' && html`<div class="d-verdict" data-is="wait"><${Mark} is="wait" /><div><p><b>${notYet(block, rec.v, g)}</b>${why && html` <${Md} inline src=${why} />`}</p>${gapWhys.map((b) => html`<p key=${b.id}><${Md} inline src=${b.why_md} /></p>`)}</div></div>`}
      ${over && html`<div class="d-verdict" data-is="ok"><${Mark} is="ok" /><p><b>${s === 'right' ? 'Right.' : `The answer${isTyped(block) ? `: ${fmtAmount(S(block).answer)}${gap(unitFor(S(block).answer, S(block).unit))}` : ''}.`}</b> ${s === 'right' && mine && html`<${Md} inline src=${unopened(mine)} /> `}${block.explain_md && html`<${Md} inline src=${s === 'right' ? unopened(block.explain_md) : block.explain_md} />`}</p></div>`}
    </div>
    ${!over && !(guess && byRun) && html`<div class="d-ways">
      ${guess ? html`<${Key} name="hand" lit=${lit} place="answer" disabled=${!g.complete} data-testid="guess-lock" onClick=${() => onChange({ ...rec, s: 'locked' })}>See the answer</${Key}><button type="button" class="d-quiet" data-testid="guess-skip" onClick=${() => onChange({ ...rec, s: 'skipped' })}>Skip, just show me</button>`
      : s === 'wrong' ? html`<${Key} name="hand" lit=${lit} place="answer" data-testid="turn-again" onClick=${() => onChange({ ...rec, s: 'idle', v: keepRight(block, rec.v, g.marks || {}) })}>Try again</${Key}>`
      : html`<${Key} name="hand" lit=${lit} place="answer" disabled=${!g.complete} data-testid="turn-check" onClick=${check}>Check</${Key}>`}
      ${!guess && rec.n >= 1 && html`<button type="button" class="d-quiet" data-testid="turn-show" onClick=${() => onChange({ ...rec, s: 'shown', v: answerOfTurn(block) })}>Show me</button>`}
      ${!guess && !g.complete && s === 'idle' && html`<span class="d-soft">${TODO[block.form] || (S(block).multi ? 'Choose one or more.' : 'Choose one.')}</span>`}
    </div>`}
  </div>`;
}

// A few sentences of his own. Nobody marks them: he lays them beside a model answer and ticks what his does.
function Written({ block, rec: saved, onChange, asked, lit, tutor }) {
  const rec = cleanOpen(block, saved, !!saved?.v && typeof saved.v.text === 'string') || freshOpen();
  const s = S(block);
  const set = (v) => onChange({ ...rec, v: { ...rec.v, ...v } });
  const done = rec.s === 'review';
  const box = (key, label, rows) => html`<textarea class="d-blank d-lines" rows=${rows} aria-label=${label} data-testid=${`open-${key}`} value=${rec.v[key]} onInput=${(e) => set({ [key]: e.target.value })}></textarea>`;
  const met = (s.rubric || []).filter((r) => rec.v.ticks[r.id]).length;
  return html`<div class="d-block d-question" data-is="turn" data-form="open" data-turn=${block.id} data-state=${rec.s} data-asked=${on(asked)} data-closed=${on(done)} data-testid="desk-turn">
    <${Asked} src=${block.prompt_md} place=${done ? undefined : 'guess'} />
    ${rec.s === 'idle' ? box('text', 'Your answer', s.lines || 4) : html`<div class="d-own"><h3>Your answer</h3><p>${rec.v.text}</p></div>`}
    ${rec.s === 'pushback' && html`<div class="d-pushback"><${Md} src=${s.pushback.md} />${box('again', 'Your answer to that', 3)}</div>`}
    ${done && s.pushback && html`<div class="d-own"><h3><${Md} inline src=${s.pushback.md} /></h3><p>${rec.v.again}</p></div>`}
    ${done && html`<div class="d-model"><h3>One good answer</h3><${Md} src=${s.model_md} />${s.pushback?.model_md && html`<${Md} src=${s.pushback.model_md} />`}</div>
      <fieldset class="d-points"><legend>Tick what yours says too</legend>
        ${(s.rubric || []).map((r) => html`<label key=${r.id} data-point=${r.id}><input type="checkbox" data-testid="open-tick" checked=${!!rec.v.ticks[r.id]} onChange=${(e) => set({ ticks: { ...rec.v.ticks, [r.id]: e.target.checked } })} /><span><${Md} inline src=${r.md} /></span></label>`)}
        <p class="d-soft">${met === (s.rubric || []).length ? 'Yours says all of it.' : `${met} of ${(s.rubric || []).length}. The points left unticked are the ones to say next time.`}</p>
      </fieldset>`}
    ${done && tutor && html`<${TutorCheck} block=${block} rec=${rec} onChange=${onChange} tutor=${tutor} />`}
    <div class="d-ways">
      ${rec.s === 'idle' && html`<${Key} name="hand" lit=${lit} place="answer" disabled=${!rec.v.text.trim()} data-testid="open-submit" onClick=${() => onChange({ ...rec, s: s.pushback ? 'pushback' : 'review' })}>${s.pushback ? 'That is my answer' : 'Compare with a good answer'}</${Key}>${!rec.v.text.trim() && html`<span class="d-soft">Write it as you would say it. Nobody marks it.</span>`}`}
      ${rec.s === 'pushback' && html`<${Key} name="hand" lit=${lit} place="answer" disabled=${!rec.v.again.trim()} data-testid="open-again-submit" onClick=${() => onChange({ ...rec, s: 'review' })}>Compare with a good answer</${Key}>`}
      ${done && html`<button type="button" class="d-quiet" data-testid="open-rewrite" onClick=${() => { const { tutor: _, ...rest } = rec; onChange({ ...rest, s: 'idle', n: rec.n + 1 }); }}>Write it again</button>`}
    </div>
  </div>`;
}

const SAYS = { pass: 'it does', revise: 'not yet', uncertain: 'hard to say' };
// Only when his own AI tutor is running: it reads the answer against the same points. It never counts for anything.
function TutorCheck({ block, rec, onChange, tutor }) {
  const [busy, setBusy] = useState(false);
  const { bridge, health } = useTutorBridge();
  useEffect(() => { refreshTutor(); }, []);
  const st = tutorStatus({ bridge, health, settings: getState().settings, t: Date.now() });
  const s = S(block);
  const t = rec.tutor;
  if (!t && !st?.live) return null;
  const ask = async () => {
    setBusy(true);
    const second = s.pushback && rec.v.again.trim();
    try {
      const j = await judgeAnswer({
        provider: st.provider, model: st.model, effort: st.effort, packet: tutor.packet, round: rec.n + 1,
        task: { format: 'written', question_md: block.prompt_md, model_md: [s.model_md, s.pushback?.model_md].filter(Boolean).join('\n\n'), rubric: (s.rubric || []).map((x) => ({ id: x.id, text: x.md })), followup: true },
        response: rec.v.text.trim() + (second ? `\n\nFollow-up question: ${s.pushback.md}\nMy answer: ${second}` : ''),
      });
      onChange({ ...rec, tutor: { verdicts: j.verdicts || [], feedback: j.feedback || '', followup: j.followup || '', provider: j.provider || st.provider, model: j.model || null } });
    } catch (e) {
      onChange({ ...rec, tutor: { error: e.code === 'quota' ? 'Your AI tutor has reached its limit for now. The points above are enough to check it yourself.' : 'The tutor could not read it just now. The points above are enough to check it yourself.' } });
    } finally { setBusy(false); }
  };
  if (!t) return html`<p><button type="button" class="d-quiet" disabled=${busy} data-testid="open-ask-tutor" onClick=${ask}>${busy ? 'Diya is reading it…' : 'Let Diya read it too'}</button></p>`;
  if (t.error) return html`<p class="d-soft" data-testid="open-tutor-error">${t.error}</p>`;
  return html`<div class="d-model" data-is="tutor" data-testid="open-tutor"><h3>What Diya says</h3>
    ${t.feedback && html`<p>${t.feedback}</p>`}
    ${t.verdicts.length > 0 && html`<ul>${t.verdicts.map((v) => { const r = (s.rubric || []).find((x) => x.id === v.criterion); return r && html`<li key=${v.criterion}><${Md} inline src=${r.md} /> <b>${SAYS[v.verdict] || ''}</b></li>`; })}</ul>`}
    ${t.followup && html`<p>Think about this next: ${t.followup}</p>`}
    <p class="d-soft">An AI wrote this. It can be wrong, and it never counts.</p></div>`;
}
