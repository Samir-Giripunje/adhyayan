// Another text beside his program: what this screen starts from, or an earlier version of his file. It stands where the
// result stands, with the lines that differ marked. Nothing happens to his file until he asks for it, and what is in it
// then is kept among its earlier versions.
import { html, useMemo } from '../../lib.js';
import { Key, Surface, on } from '../../looks/kit.js';
import { pyLines } from '../../core/codehtml.js';

export function Other({ title, text, mine, words, onTake, onClose }) {
  const lines = useMemo(() => pyLines(text.replace(/\n$/, '')), [text]);
  const plain = text.replace(/\n$/, '').split('\n');
  const have = new Set(mine.split('\n').map((l) => l.trimEnd()));
  const news = plain.filter((l) => l.trim() && !have.has(l.trimEnd())).length;
  return html`<${Surface} name="other" aria-label=${title} data-testid="desk-other">
    <h2 class="d-other-name">${title}</h2>
    <p class="d-other-say">${news ? 'The marked lines are not in your file.' : 'Every line of it is in your file.'}</p>
    <ol class="d-listing cm-s-dark cm-s-desk">${lines.map((l, i) => html`<li key=${i} data-new=${on(plain[i].trim() && !have.has(plain[i].trimEnd()))}><code dangerouslySetInnerHTML=${{ __html: l || ' ' }}></code></li>`)}</ol>
    <footer class="d-other-foot"><${Key} name="take" data-testid="desk-take" onClick=${onTake}>${words}</${Key}><button type="button" class="d-quiet" data-testid="desk-other-close" onClick=${onClose}>Leave mine as it is</button><p class="d-soft">Your own text is kept: click the folder name to find it again.</p></footer>
  </${Surface}>`;
}
