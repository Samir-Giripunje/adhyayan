// The right side of a practice task, below: every case the program was tried with. A list of them, and the one he looks
// at in full: what was given, what it should print, what came, what each name held at the end, and what that says.
// One list and one card: one look sets them side by side and tells the case in the card, the other makes the list a table
// and leaves the card to the names (data-twin: shown once, there or here).
import { html, Md, useState, useEffect } from '../../lib.js';
import { Ic, Mark, Name, Surface, mac, on, useLook } from '../../looks/kit.js';
import { casesWord, givenLines } from '../../core/cases.js';
import { compareOutput } from '../../core/result.js';
import { pyTokens } from '../../core/codehtml.js';
import { Marked } from './match.js';
import { runOf } from '../../core/command.js';

const Coloured = ({ text }) => pyTokens(text).map(([t, s], i) => (s ? html`<span key=${i} class=${`cm-${s.trim().replace(/ +/g, ' cm-')}`}>${t}</span>` : t));
const Given = ({ c }) => html`<span class="cm-s-dark cm-s-desk">${givenLines(c.given).map((l, i) => html`${i ? '\n' : ''}<${Coloured} text=${l} />`)}</span>`;
const linesOf = (text) => String(text ?? '').replace(/\n$/, '');

// What came, line by line, the letters that differ marked, each with the line that printed it.
function Came({ c, look }) {
  if (c.error) return html`<span class="d-case-broke">${c.error.type}${c.error.line ? `, line ${c.error.line}` : ''}</span>`;
  if (c.kept) return html`<span class="d-soft">not tried</span>`;
  const rows = c.ok === false ? compareOutput(c.want, c.got).rows.filter((r) => r.got != null) : null;
  if (!c.rows?.length) return html`<span class="d-soft">nothing</span>`;
  return c.rows.map((r, i) => html`<span key=${i} class="d-case-line" data-by=${r.line ? look.voice.printedBy(r.line) : undefined}>${rows?.[i] ? html`<${Marked} text=${r.text} marks=${rows[i].marks.got} />` : r.text}</span>`);
}

const WORD = { ok: 'right', ne: 'not yet', open: '' };
const NAMES = 8;

export function Cases({ rows, file, starter, sentence, old, onPoint }) {
  const look = useLook();
  const cases = rows.filter((r) => r.kind === 'case');
  const checks = rows.filter((r) => r.kind === 'check');
  const wrong = cases.findIndex((r) => r.is === 'ne');
  const [at, setAt] = useState(Math.max(0, wrong));
  useEffect(() => setAt(Math.max(0, wrong)), [rows]);
  const c = cases[Math.min(at, cases.length - 1)];
  const step = (e, i) => {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const next = (i + d + cases.length) % cases.length;
    setAt(next);
    e.currentTarget.closest('ol').querySelectorAll('.d-case')[next]?.focus();
  };
  const long = cases.some((r) => [r.want, r.got].some((t) => t && (linesOf(t).split('\n').length > 2 || linesOf(t).split('\n').some((l) => l.length > 60))));
  const given = new Set((c?.given || []).map(([k]) => k));
  const names = c?.names ? Object.entries(c.names).filter(([, v]) => v.length <= 44).sort((a, b) => given.has(b[0]) - given.has(a[0])).slice(0, NAMES) : [];
  return html`<${Surface} name="result" data-old=${on(old)} aria-label="The cases">
    <h2 class="d-result-name" data-extra><${Ic} n="box" />${cases.length ? casesWord(cases.length) : 'What it has to do'}</h2>
    <code class="d-command">${mac ? 'python3' : 'python'} ${runOf(file, { starter })}</code>
    <div class="d-said" tabindex="-1" data-testid="desk-result" onMouseOver=${(e) => { const n = /\d+/.exec(e.target.closest?.('[data-by]')?.dataset.by || ''); onPoint?.(n && !old ? +n[0] : null); }} onMouseLeave=${() => onPoint?.(null)}>
      <div class="d-sentence" data-is=${sentence.is} role="status" data-testid="desk-sentence"><${Mark} is=${sentence.is} /><h3>${sentence.head}</h3>${sentence.more && html`<p>${sentence.more}</p>`}</div>
      ${c && html`<div class="d-cases" data-long=${on(long)} data-testid="desk-cases">
        <div class="d-case-table"><p class="d-case-head" data-extra><span></span><span></span><span>Given</span><span data-twin>It should print</span><span data-twin>What came</span></p>
          <ol>${cases.map((r, i) => html`<li key=${r.key}><button type="button" class="d-case" aria-pressed=${r === c} data-is=${r.is} data-testid="desk-case" onClick=${() => setAt(i)} onKeyDown=${(e) => step(e, i)}>
            <${Mark} is=${r.is} /><b class="d-case-name">${look.voice.case(r)}</b>
            <code class="d-case-cell" data-extra><${Given} c=${r} /></code><code class="d-case-cell" data-extra data-twin>${linesOf(r.want)}</code><code class="d-case-cell" data-extra data-twin>${r.is === 'open' ? '' : html`<${Came} c=${r} look=${look} />`}</code>
            <small class="d-case-word" data-extra>${WORD[r.is]}</small></button></li>`)}</ol></div>
        <div class="d-case-card" data-is=${c.is}>
          <h4 class="d-case-title" data-extra>Case ${c.n}${names.length > 0 && html`, the names your script made`}</h4>
          <dl class="d-case-facts" data-extra data-twin>
            <div><dt>Given</dt><dd><code><${Given} c=${c} /></code></dd></div>
            <div><dt>It should print</dt><dd><code>${linesOf(c.want)}</code></dd></div>
            ${c.is !== 'open' && html`<div><dt>What came</dt><dd class="d-case-came"><code><${Came} c=${c} look=${look} /></code></dd></div>`}
          </dl>
          ${names.length > 0 && html`<div class="d-case-names"><span class="d-soft">At the end</span><ul>${names.map(([name, v]) => html`<${Name} key=${name} name=${name} repr=${v} type=${/^['"]/.test(v) ? 'str' : 'number'} odd=${c.is === 'ne' && c.odd?.includes(name)} />`)}</ul></div>`}
          ${c.error && html`<p class="d-case-say"><span>${c.error.type}: ${c.error.message}</span></p>`}
          ${c.say && html`<p class="d-case-say" data-testid="desk-case-say"><span><${Md} inline src=${c.say} /></span></p>`}
        </div>
      </div>`}
      ${checks.length > 0 && html`<ul class="d-checks" data-testid="desk-checks">${checks.map((r) => html`<li key=${r.key} data-is=${r.is} data-testid="desk-check"><${Mark} is=${r.is} /><p><${Md} inline src=${r.name} /></p>${r.say && html`<p class="d-case-say"><span><${Md} inline src=${r.say} /></span></p>`}</li>`)}</ul>`}
    </div>
  </${Surface}>`;
}
