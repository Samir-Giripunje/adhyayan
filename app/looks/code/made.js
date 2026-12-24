// A file of the learner's own in Code: its lines, numbered and in colour, and what it printed when it last ran as it
// stands. On the finished lesson (pages.js), and beside words that are about no program (desk.js). Nothing is made up:
// no run of this very text, no print.
import { html, useState, useEffect } from '../../lib.js';
import { pyLines } from '../../core/codehtml.js';
import { readFile } from '../../files.js';
import { lastRun, when } from '../../views/pages/ran.js';
import { OWN_FILES } from '../data.js';

export const Lines = ({ text, dress = 'cm-s-read' }) => html`<ol class="cd-code">${pyLines(text.replace(/\n$/, '')).map((l, k) => html`<li key=${k}><code class=${dress} dangerouslySetInnerHTML=${{ __html: l || ' ' }}></code></li>`)}</ol>`;

export const ranAs = (ran) => (ran.how === 'done' ? `It printed, when you ran it ${when(ran.at)}${ran.printed > ran.rows.length ? ` (the last ${ran.rows.length} of ${ran.printed} lines)` : ''}:`
  : ran.how === 'error' ? `It stopped with ${ran.error || 'an error'} when you ran it ${when(ran.at)}:` : `It was stopped when you ran it ${when(ran.at)}:`);
export const Printed = ({ ran }) => html`<div class="cd-printed" data-testid="made-printed"><p>${ranAs(ran)}</p>
  ${ran.rows.length ? html`<pre>${ran.rows.map((r, k) => html`<span key=${k} data-is=${r.err ? 'error' : 'out'}>${r.text || ' '}</span>`)}</pre>` : html`<pre><span class="cd-com">nothing</span></pre>`}</div>`;

// made: { name, folder }, the file this page is about; without it his report, or the program of his first project.
const seen = new Map(); // what was read last, so that going from one screen to the next draws nothing twice
async function find(made) {
  for (const f of made ? [made] : OWN_FILES.map((name) => ({ name, folder: 'reports' }))) {
    const text = (await readFile(f.name, { folder: f.folder }).catch(() => null))?.text;
    if (text?.trim()) return { ...f, text };
  }
  return null;
}
// → undefined while it is looked for, null when there is none
export function useMade(made) {
  const key = made ? `${made.folder}/${made.name}` : '';
  const [file, setFile] = useState(() => seen.get(key));
  useEffect(() => {
    let live = true;
    find(made).then((f) => { seen.set(key, f); if (live) setFile(f); });
    return () => { live = false; };
  }, [key]);
  return file;
}

// The file on the desk, as a program stands there: its strip, its lines, and what it printed under it.
export function FileNow({ file }) {
  const ran = lastRun(file.name, file.text);
  return html`<div class="d-file-now" data-ran=${ran ? '' : undefined}>
    <p class="d-file-head"><i class="cd-file"></i><b>${file.name}</b><span>yours, as it stands now</span></p>
    <${Lines} text=${file.text} dress="cm-s-dark cm-s-desk" />
    ${ran && html`<${Printed} ran=${ran} />`}
  </div>`;
}
