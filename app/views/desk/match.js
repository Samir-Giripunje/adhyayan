// "It should print | What came", line by line. It stands there before the first run, so he knows what he is writing
// for, and fills while the lines come. A sign says how a line did: it agrees, it is not finished yet, it is different.
import { html, Md, useState, useEffect, useMemo } from '../../lib.js';
import { on } from '../../looks/kit.js';
import { compareOutput, noteWords } from '../../core/result.js';
import { printedOf } from './use-check.js';
import { ownRows } from '../../core/run-record.js';

const KEEP = 6; // so many agreeing lines are shown; more of them fold into one

// Letters that differ are marked only while most of the line agrees; else it is simply another line.
export function Marked({ text, marks }) {
  const odd = marks.reduce((n, [a, b]) => n + b - a, 0);
  if (!marks.length || odd * 2 > text.length) return text;
  const out = [];
  let at = 0;
  for (const [a, b] of marks) { out.push(text.slice(at, a), html`<mark>${text.slice(a, b)}</mark>`); at = b; }
  return html`${out}${text.slice(at)}`;
}

// How each line stands. over: the run has ended (before that a missing line is only not there yet).
export function rowsNow(want, rec, shown, over) {
  const have = rec ? ownRows(rec, over ? undefined : shown) : [];
  const c = compareOutput(want, rec ? (over ? printedOf(rec) : have.length ? `${have.map((r) => r.text).join('\n')}\n` : '') : '');
  return {
    ...c,
    rows: c.rows.map((r, i) => ({
      ...r, line: have[i]?.line ?? null,
      is: r.status === 'same' ? 'ok' : r.status === 'missing' ? (over ? 'pen' : 'open') : r.status === 'differs' ? (r.want.startsWith(r.got.trimEnd()) ? 'pen' : 'ne') : 'ne',
    })),
  };
}

const SAYS = { ok: 'agrees', pen: 'not there yet', ne: 'different', open: '' };

export function Match({ want, notes = [], play, look }) {
  const over = !!play?.arrived;
  const c = useMemo(() => rowsNow(want, play?.rec, play?.printed || 0, over), [want, play, play?.printed, over]);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [play]);
  const first = c.rows.findIndex((r) => r.is !== 'ok');
  const same = first < 0 ? c.rows.length : first;
  const cut = over && !open && same > KEEP + 1 ? same - 2 : 0;
  return html`<div class="d-match" data-over=${on(over)} data-testid="desk-match">
    <table><thead><tr><th scope="col">It should print</th><th class="d-match-sign"></th><th scope="col">What came</th></tr></thead>
      <tbody>
        ${cut > 0 && html`<tr class="d-match-fold"><td colspan="3"><button type="button" class="d-fold" onClick=${() => setOpen(true)}>${cut} lines came as they should. <u>Show them</u></button></td></tr>`}
        ${c.rows.slice(cut).map((r) => html`<tr key=${r.n} data-is=${r.is} data-line=${r.line ?? undefined}>
          <td class="d-want">${r.want == null ? html`<span class="d-soft">nothing more</span>` : html`<span><${Marked} text=${r.want} marks=${over ? r.marks.want : []} /></span>`}${notes[r.n - 1] && html`<small><${Md} inline src=${notes[r.n - 1]} /></small>`}</td>
          <td class="d-match-sign"><i class="d-mark" data-is=${r.is} role=${SAYS[r.is] && over ? 'img' : undefined} aria-label=${over ? SAYS[r.is] : undefined}></i></td>
          <td class="d-got" data-by=${r.line ? look.voice.printedBy(r.line) : undefined}>${r.got == null ? '' : html`<span><${Marked} text=${r.got} marks=${over ? r.marks.got : []} /></span>`}</td></tr>`)}
      </tbody></table>
    ${over && c.notes.map((n) => html`<p class="d-soft">${noteWords(n)}</p>`)}
  </div>`;
}
