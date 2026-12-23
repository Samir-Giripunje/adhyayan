// Given files above a code editor (app/core/given.js): what somebody else wrote and the learner's program uses. Each is
// one folded line with its name and its note; opened, it is code to read, never to change. The learner's own editor gets
// a heading of its own (YourFile), so it is plain at a glance which box is theirs.
import { html, useState, useRef, Md, Icon, cx, useOverflowX } from '../lib.js';
import { givenOf, givenLines } from '../core/given.js';
import { CodeBox } from './code.js';
import { kindOf } from '../core/codekind.js';

function GivenFile({ file, all }) {
  const [opened, setOpened] = useState(false);
  const open = all || opened;
  const pre = useRef();
  const text = file.code.replace(/\n+$/, '');
  const kind = kindOf({ lang: file.name.endsWith('.py') ? 'python' : file.name.split('.').pop(), code: text, name: file.name });
  const wide = useOverflowX(pre, [open, file.code]);
  const n = givenLines(file.code);
  const head = html`<${Icon} name="lock" size=${13} /><code class="given-name">${file.name}</code><span class="given-n"> · ${n} line${n === 1 ? '' : 's'} · read only</span>`;
  return html`<li class=${cx('given-file', all && 'is-all')} data-testid="given-file" data-given=${file.name} data-open=${open ? '' : undefined}>
    ${all ? html`<p class="given-bar">${head}</p>` : html`<button type="button" class="given-bar" aria-expanded=${String(open)} data-testid="given-toggle" onClick=${() => setOpened(!opened)}>
      ${head}<span class="given-cta">${open ? 'Hide' : 'Look inside'}</span></button>`}
    ${file.note_md && html`<div class="given-note"><${Md} src=${file.note_md} inline /></div>`}
    ${open && html`<${CodeBox} class="given-code" bar=${false} preRef=${pre} preProps=${{ tabindex: '0', 'aria-label': `${file.name}, read only` }} code=${text} kind=${kind} />`}
    ${open && wide && html`<p class="given-more code-more">Scroll for more <${Icon} name="arrow" size=${12} /></p>`}
  </li>`;
}

// all: "Show the whole lesson" shows every file open, as it shows folded code.
export function GivenFiles({ item, all = false }) {
  const files = givenOf(item);
  if (!files.length) return null;
  return html`<div class="given" data-testid="given-files">
    <p class="given-h">${files.length === 1 ? 'Given file' : 'Given files'} <span>· already written, and your program can use ${files.length === 1 ? 'it' : 'them'}</span></p>
    <ul>${files.map((f) => html`<${GivenFile} key=${f.name} file=${f} all=${all} />`)}</ul>
  </div>`;
}

// The heading over the learner's own editor, only where there are given files to tell it from.
export function YourFile({ item, file = null, readonly = false }) {
  if (!givenOf(item).length) return null;
  return html`<p class="yours-h" data-testid="yours-heading"><${Icon} name=${readonly ? 'eye' : 'pen'} size=${13} />
    <span>${readonly ? 'The program' : 'Your code'}${file ? html` · <code>${file}</code>` : ''}</span>${!readonly && html`<span class="yours-note">you change this one</span>`}</p>`;
}
